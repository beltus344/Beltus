import assert from 'node:assert/strict';
import test from 'node:test';
import { sanitizeBlogHtml, youtubeVideoId } from '../src/config/blog-content.mjs';

test('blog HTML preserves editor formatting, table cells and uploaded images', () => {
  const html = sanitizeBlogHtml('<h2 style="text-align: center">Heading</h2><p><u>Underlined</u></p>'
    + '<table><tbody><tr><th colspan="2">Header</th></tr></tbody></table>'
    + '<div class="blog-gallery" data-blog-gallery><img src="https://res.cloudinary.com/demo/image/upload/photo.jpg" alt="Photo"></div>');
  assert.match(html, /<h2 style="text-align:center">Heading<\/h2>/);
  assert.match(html, /<u>Underlined<\/u>/);
  assert.match(html, /<th colspan="2">Header<\/th>/);
  assert.match(html, /data-blog-gallery/);
  assert.match(html, /alt="Photo"/);
});

test('blog HTML removes scripts, active embeds, unsafe links and external images', () => {
  const html = sanitizeBlogHtml('<script>alert(1)</script><iframe src="https://www.youtube.com/embed/example"></iframe>'
    + '<p onclick="alert(1)" style="background:url(https://example.test/pixel)">Text</p>'
    + '<img src="https://example.test/pixel.png" onerror="alert(1)">'
    + '<img src="//res.cloudinary.com/demo/untrusted.png">'
    + '<a href="javascript:alert(1)">Link</a>');
  assert.doesNotMatch(html, /script|iframe|onclick|background|example\.test|<img|javascript/i);
  assert.match(html, /<a rel="noopener noreferrer">Link<\/a>/);
});

test('video embeds use valid IDs from supported HTTPS YouTube routes only', () => {
  assert.equal(youtubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youtubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=30'), 'dQw4w9WgXcQ');
  assert.equal(youtubeVideoId('https://youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youtubeVideoId('https://www.youtube.com.example.test/watch?v=dQw4w9WgXcQ'), '');
  assert.equal(youtubeVideoId('http://www.youtube.com/watch?v=dQw4w9WgXcQ'), '');
});
