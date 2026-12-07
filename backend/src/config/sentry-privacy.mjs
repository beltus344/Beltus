const environments = new Set(['development', 'test', 'staging', 'preview', 'production']);
const exceptionTypes = new Set(['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'AbortError', 'TimeoutError', 'AggregateError', 'HttpError']);
const operations = new Set(['http.server', 'http.client', 'pageload', 'navigation', 'resource.script', 'resource.css', 'resource.img', 'db', 'db.mongodb', 'db.redis', 'queue.process', 'function', 'ui.interaction.click']);
const sources = new Set(['frontend-api', 'express', 'bullmq-job', 'bullmq-worker', 'socket', 'verification']);
const components = new Set(['browser', 'next-server', 'next-edge', 'backend', 'worker']);
const queues = new Set(['email', 'notification', 'report', 'cleanup']);
const operationsBySource = new Set(['contact-delivery', 'contact-confirmation', 'newsletter', 'crm-proxy', 'adapter-subscribe', 'authenticate', 'socket-error', 'redis-publisher']);
const publicPaths = new Set(['/', '/about', '/blog', '/careers', '/contact', '/login', '/portfolio', '/portal', '/prices', '/privacy-policy', '/reset-password', '/services', '/terms', '/robots.txt', '/sitemap.xml']);
const apiGroups = new Set(['auth', 'blogs', 'clients', 'employees', 'health', 'ops', 'packages', 'projects', 'public', 'quotes', 'uploads']);
const httpMethods = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);

export function sentryRate(value, fallback) {
  if (!value?.trim()) return fallback;
  const rate = Number(value);
  return Number.isFinite(rate) && rate >= 0 && rate <= 1 ? rate : fallback;
}

export function sentryOptions({ dsn, environment, nodeEnv, release, traces, component }) {
  const stage = environments.has(environment) ? environment : (environments.has(nodeEnv) ? nodeEnv : 'development');
  return {
    dsn,
    environment: stage,
    release: /^[a-f0-9]{7,64}$/i.test(release || '') ? release : undefined,
    tracesSampleRate: sentryRate(traces, stage === 'production' ? 0.05 : 0.1),
    traceLifecycle: 'static',
    tracePropagationTargets: [],
    strictTraceContinuation: true,
    enableLogs: false,
    sendClientReports: false,
    sendDefaultPii: false,
    maxBreadcrumbs: 0,
    dataCollection: {
      userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false,
      databaseQueryData: false, queues: false, stackFrameVariables: false, frameContextLines: 0,
      graphQL: { document: false, variables: false }, genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
    },
    initialScope: { tags: { component } },
  };
}

function route(value) {
  if (typeof value !== 'string') return 'Application operation';
  const [method, target] = value.includes(' ') ? value.split(' ', 2) : ['', value];
  let pathname;
  try {
    pathname = new URL(target, 'https://beltus.invalid').pathname;
  } catch {
    return 'Application operation';
  }
  const [, first, second, third] = pathname.split('/');
  let label = 'Application operation';
  if (publicPaths.has(pathname)) label = pathname;
  else if (['blog', 'services', 'portfolio'].includes(first) && second) label = `/${first}/[slug]`;
  else if (first === 'api' && ['contact', 'newsletter', 'chat'].includes(second)) label = `/api/${second}`;
  else if (first === 'api' && second === 'v1' && apiGroups.has(third)) label = `/api/v1/${third}`;
  else if (first === 'socket.io') label = '/socket.io';
  else if (queues.has(value)) label = `queue:${value}`;
  return httpMethods.has(method) ? `${method} ${label}` : label;
}

const number = (value) => Number.isFinite(value) ? value : undefined;
const id = (value) => typeof value === 'string' && /^(?:[a-f0-9]{16}|[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(value) ? value : undefined;
const op = (value) => operations.has(value) ? value : 'operation';

function codePath(value) {
  if (typeof value !== 'string') return undefined;
  const path = value.split(/[?#]/, 1)[0];
  const match = path.match(/(?:^|\/)((?:_next\/static|\.next|backend\/src|src|app|components|lib|node_modules)\/[\w./()[\]@+~-]+\.[cm]?[jt]sx?)$/);
  return match ? `app:///${match[1]}` : undefined;
}

function frame(value) {
  return {
    filename: codePath(value.filename || value.abs_path),
    function: typeof value.function === 'string' && /^[\w.$<>]{1,100}$/.test(value.function) ? value.function : undefined,
    lineno: number(value.lineno),
    colno: number(value.colno),
    in_app: typeof value.in_app === 'boolean' ? value.in_app : undefined,
  };
}

function debugImages(images) {
  return (images || []).filter(({ type, code_file, debug_id }) => type === 'sourcemap' && codePath(code_file) && id(debug_id))
    .map(({ type, code_file, debug_id }) => ({ type, code_file: codePath(code_file), debug_id }));
}

function trace(context = {}) {
  return {
    trace_id: id(context.trace_id),
    span_id: id(context.span_id),
    parent_span_id: id(context.parent_span_id),
    op: op(context.op),
    status: ['ok', 'internal_error', 'unknown_error', 'cancelled', 'deadline_exceeded', 'unavailable'].includes(context.status) ? context.status : undefined,
  };
}

function eventPayload(event) {
  const tags = event.tags || {};
  const safeTags = {
    component: components.has(tags.component) ? tags.component : undefined,
    source: sources.has(tags.source) ? tags.source : undefined,
    queue: queues.has(tags.queue) ? tags.queue : undefined,
    operation: operationsBySource.has(tags.operation) ? tags.operation : undefined,
  };
  const data = {
    event_id: id(event.event_id),
    timestamp: number(event.timestamp),
    platform: 'javascript',
    environment: environments.has(event.environment) ? event.environment : undefined,
    release: /^[a-f0-9]{7,64}$/i.test(event.release || '') ? event.release : undefined,
    contexts: {},
    tags: safeTags,
  };
  if (event.contexts?.trace) data.contexts.trace = trace(event.contexts.trace);
  const profilerId = id(event.contexts?.profile?.profiler_id);
  if (profilerId) data.contexts.profile = { profiler_id: profilerId };

  if (event.type === 'transaction') {
    data.type = 'transaction';
    data.transaction = route(event.transaction);
    data.transaction_info = { source: 'route' };
    data.start_timestamp = number(event.start_timestamp);
    data.spans = (event.spans || []).map((span) => ({
      ...trace(span),
      start_timestamp: number(span.start_timestamp),
      timestamp: number(span.timestamp),
      description: route(span.description),
      data: {
        'http.response.status_code': number(span.data?.['http.response.status_code']),
      },
    }));
  } else {
    data.level = 'error';
    data.transaction = event.transaction ? route(event.transaction) : undefined;
    data.exception = {
      values: (event.exception?.values || [{}]).map((exception) => ({
        type: exceptionTypes.has(exception.type) ? exception.type : 'Error',
        value: 'Beltus application error',
        ...(exception.stacktrace?.frames && { stacktrace: { frames: exception.stacktrace.frames.map(frame) } }),
        ...(typeof exception.mechanism?.handled === 'boolean' && {
          mechanism: { type: 'generic', handled: exception.mechanism.handled },
        }),
      })),
    };
    const images = debugImages(event.debug_meta?.images);
    if (images.length) data.debug_meta = { images };
  }
  return data;
}

function profilePayload(chunk) {
  const { profile } = chunk;
  return {
    version: '2',
    platform: 'node',
    chunk_id: id(chunk.chunk_id),
    profiler_id: id(chunk.profiler_id),
    release: /^[a-f0-9]{7,64}$/i.test(chunk.release || '') ? chunk.release : undefined,
    environment: environments.has(chunk.environment) ? chunk.environment : undefined,
    client_sdk: { name: 'sentry.javascript.node', version: sdkVersion(chunk.client_sdk?.version) },
    profile: {
      frames: profile.frames.map((entry) => {
        const safe = frame({ ...entry, filename: entry.file });
        return { file: safe.filename || '[redacted]', function: safe.function || '[redacted]', lineno: safe.lineno, colno: safe.colno };
      }),
      stacks: profile.stacks.map((stack) => stack.map(number)),
      samples: profile.samples.map((sample) => ({
        stack_id: number(sample.stack_id),
        timestamp: number(sample.timestamp),
        thread_id: '0',
      })),
      thread_metadata: { 0: { name: 'main' } },
    },
  };
}

const sdkVersion = (value) => /^\d+\.\d+\.\d+$/.test(value || '') ? value : undefined;

// Filter at send time after integrations have attached their data. Drop unknown envelope types.
export function sanitizeSentryEnvelope(envelope) {
  const [header, items] = envelope;
  const cleanItems = [];
  for (const [{ type }, payload] of items) {
    if (type === 'event' || type === 'transaction') {
      cleanItems.push([{ type }, eventPayload(payload)]);
    } else if (type === 'profile_chunk' && payload.profile?.frames && payload.profile?.stacks && payload.profile?.samples) {
      cleanItems.push([{ type, platform: 'node' }, profilePayload(payload)]);
    }
  }
  envelope[0] = {
    event_id: id(header.event_id),
    sent_at: /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(header.sent_at || '') ? header.sent_at : undefined,
    ...(header.trace && { trace: {
      trace_id: id(header.trace.trace_id),
      public_key: id(header.trace.public_key),
      org_id: /^\d+$/.test(header.trace.org_id || '') ? header.trace.org_id : undefined,
      transaction: route(header.trace.transaction),
      environment: environments.has(header.trace.environment) ? header.trace.environment : undefined,
    } }),
  };
  envelope[1] = cleanItems;
}
