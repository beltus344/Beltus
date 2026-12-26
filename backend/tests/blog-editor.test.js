import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';

const mongoUri = process.env.BLOG_TEST_MONGO_URI;
if (mongoUri && !/^mongodb:\/\/127\.0\.0\.1:\d+\/?$/.test(mongoUri)) {
  throw new Error('Use a disposable loopback MongoDB server for this test.');
}

test('blog drafts, scheduling, revisions and stale edits use the existing admin access rules', { skip: !mongoUri }, async () => {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    MONGODB_URI: mongoUri,
    JWT_ACCESS_SECRET: 'blog-test-access-secret-with-more-than-32-characters',
    JWT_REFRESH_SECRET: 'blog-test-refresh-secret-with-more-than-32-characters',
    REDIS_URL: '',
  });
  const { default: mongoose } = await import('mongoose');
  const { default: jwt } = await import('jsonwebtoken');
  const { app } = await import('../src/app.js');
  const { User } = await import('../src/models/user.model.js');
  const { Role } = await import('../src/models/role.model.js');
  await mongoose.connect(mongoUri, { dbName: `blog_editor_test_${randomUUID().replaceAll('-', '')}` });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const role = await Role.create({ name: 'Super Admin', permissions: ['system.manage'] });
    const user = await User.create({
      employeeId: 'TEST-BLOG', email: 'editor@example.invalid', passwordHash: 'test',
      firstName: 'Blog', lastName: 'Editor', roles: [role._id],
    });
    const token = jwt.sign({}, process.env.JWT_ACCESS_SECRET, {
      subject: String(user._id), issuer: 'beltuz-crm-api', audience: 'beltuz-crm', expiresIn: '5m',
    });
    const base = `http://127.0.0.1:${server.address().port}/api/v1/blogs`;
    const request = (path, method, body) => fetch(base + path, {
      method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      ...(body && { body: JSON.stringify(body) }),
    });
    const draft = { title: 'First draft', slug: 'first-draft', excerpt: '', content: '', contentHtml: '', category: 'web-development', author: 'Blog Editor', status: 'draft' };
    const created = await request('', 'POST', draft);
    assert.equal(created.status, 201);
    const { blog } = (await created.json()).data;
    const libraryPath = '/admin?view=library';
    assert.equal((await fetch(base + libraryPath)).status, 401);
    const library = (await (await request(libraryPath)).json()).data;
    assert.equal(library.blogs.length, 1);
    assert.equal(library.blogs[0].title, draft.title);
    assert.equal(library.blogs[0].content, undefined);
    assert.equal(library.blogs[0].contentHtml, undefined);
    assert.equal(library.next, null);
    const next = await request(libraryPath + '&after=' + blog._id);
    assert.deepEqual((await next.json()).data.blogs, []);
    const detail = await request('/admin/' + blog._id);
    assert.equal((await detail.json()).data.blog.contentHtml, '');
    assert.equal((await fetch(base + '/' + blog.slug)).status, 404);
    assert.equal((await request('/' + blog._id + '/status', 'PATCH', { status: 'published' })).status, 422);

    const article = {
      ...draft, title: 'Scheduled article', status: 'published',
      excerpt: 'A short article summary.', content: 'A visual post.',
      contentHtml: '<p>A <strong>visual</strong> post.</p><script>alert(1)</script>',
      publishedAt: new Date(Date.now() + 86400000).toISOString(), baseUpdatedAt: blog.updatedAt,
    };
    const update = await request('/' + blog._id, 'PUT', article);
    assert.equal(update.status, 200);
    const updated = (await update.json()).data.blog;
    assert.equal(updated.contentHtml, '<p>A <strong>visual</strong> post.</p>');
    const scheduled = (await (await request(libraryPath)).json()).data.blogs[0];
    assert.equal(scheduled.publishedAt, article.publishedAt);
    assert.equal(scheduled.contentHtml, undefined);
    assert.equal((await fetch(base + '/' + blog.slug)).status, 404);
    assert.equal((await request('/' + blog._id, 'PUT', article)).status, 409);

    const revisionUrl = `/admin/${blog._id}/revisions`;
    assert.equal((await fetch(base + revisionUrl)).status, 401);
    const { revisions } = (await (await request(revisionUrl, 'GET')).json()).data;
    assert.equal(revisions[0].snapshot.title, 'First draft');

    const publish = await request('/' + blog._id, 'PUT', {
      ...article, publishedAt: null, baseUpdatedAt: updated.updatedAt,
    });
    assert.equal(publish.status, 200);
    const publicResponse = await fetch(base + '/' + blog.slug);
    assert.equal(publicResponse.status, 200);
    assert.equal((await publicResponse.json()).data.blog.revisions, undefined);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
});
