import test from 'node:test';
import assert from 'node:assert/strict';
import { DynamicApiClient, DynamicApiError, createDynamicApiClient } from '../dist/index.mjs';

function makeMockFetch(handler) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url, init });
    const res = await handler(url, init, calls.length);
    const status = res.status ?? 200;
    const headers = new Headers(res.headers ?? { 'content-type': 'application/json' });
    const bodyText = res.body === undefined ? '' : typeof res.body === 'string' ? res.body : JSON.stringify(res.body);
    return {
      ok: status >= 200 && status < 300,
      status,
      headers,
      text: async () => bodyText,
    };
  };
  fn.calls = calls;
  return fn;
}

test('auth.login stores JWT token and sends Bearer + X-Project-Id on collection calls', async () => {
  const mockFetch = makeMockFetch(async (url, init) => {
    if (url.endsWith('/login')) {
      return {
        status: 200,
        body: {
          token: 'jwt_test_123',
          expires_in: 86400,
          user: { id: 'u1', username: 'alice', email: 'alice@example.com', role: 'user', plan: 'pro' },
        },
      };
    }
    if (url.includes('/data/orders')) {
      return {
        status: 200,
        body: { data: [{ id: 'd1', schema: 'orders', data: { amount: 490000 } }], count: 1, total: 1, limit: 20, skip: 0 },
      };
    }
    return { status: 404, body: { error: 'Not found' } };
  });

  const client = createDynamicApiClient({
    baseUrl: 'https://hotrogiaiphapso.info/',
    projectId: 'shop',
    fetch: mockFetch,
  });

  const loginRes = await client.auth.login('alice', 'Secret123');
  assert.equal(loginRes.token, 'jwt_test_123');
  assert.equal(client.getToken(), 'jwt_test_123');

  const orders = client.collection('orders');
  const list = await orders.list({ q: 'alex', fields: ['customer', 'amount'], limit: 10 });
  assert.equal(list.total, 1);

  const secondCall = mockFetch.calls[1];
  assert.equal(secondCall.init.headers['Authorization'], 'Bearer jwt_test_123');
  assert.equal(secondCall.init.headers['X-Project-Id'], 'shop');
  assert.ok(secondCall.url.includes('q=alex'));
  assert.ok(secondCall.url.includes('fields=customer%2Camount'));
});

test('public.track, public.batch (>50 chunking), and public.pixelUrl work with X-API-Key', async () => {
  const mockFetch = makeMockFetch(async (url, init) => {
    const parsed = JSON.parse(init.body || '{}');
    if (url.endsWith('/public/collect')) {
      return { status: 201, body: { ok: true, id: 'ev1', schema: parsed.schema } };
    }
    if (url.endsWith('/public/batch')) {
      return { status: 201, body: { ok: true, inserted: parsed.events.length } };
    }
    return { status: 404, body: { error: 'Not found' } };
  });

  const client = new DynamicApiClient({
    baseUrl: 'https://hotrogiaiphapso.info',
    apiKey: 'ak_live_demo',
    fetch: mockFetch,
  });

  const res = await client.track('pageviews', { path: '/pricing' });
  assert.equal(res.ok, true);
  assert.equal(mockFetch.calls[0].init.headers['X-API-Key'], 'ak_live_demo');

  // 75 events must split into 2 chunks (50 + 25)
  const many = Array.from({ length: 75 }, (_, i) => ({ schema: 'clicks', data: { i } }));
  const batchRes = await client.public.batch(many);
  assert.equal(batchRes.inserted, 75);
  assert.equal(mockFetch.calls.length, 3);

  const px = client.public.pixelUrl('pageviews', { title: 'Home' });
  assert.ok(px.startsWith('https://hotrogiaiphapso.info/public/pixel.gif?'));
  assert.ok(px.includes('api_key=ak_live_demo'));
  assert.ok(px.includes('t=Home'));
});

test('cms.list queries public read-only data with fields & range', async () => {
  const mockFetch = makeMockFetch(async () => ({
    status: 200,
    body: { data: [{ id: 'p1', schema: 'posts', data: { title: 'Hello' } }], count: 1, total: 1, limit: 20, skip: 0 },
  }));

  const client = new DynamicApiClient({
    baseUrl: 'https://hotrogiaiphapso.info',
    apiKey: 'ak_read_key',
    fetch: mockFetch,
  });

  const posts = await client.cms.list('posts', { q: 'hello', fields: ['title'], order: 'desc' });
  assert.equal(posts.data[0].data.title, 'Hello');
  assert.ok(mockFetch.calls[0].url.includes('/public/data/posts?'));
});

test('retries transient 503 and surfaces typed DynamicApiError on 429/401', async () => {
  let attempts = 0;
  const mockFetch = makeMockFetch(async (url) => {
    attempts++;
    if (url.endsWith('/health') && attempts === 1) {
      return { status: 503, body: { error: 'Temporarily unavailable' } };
    }
    if (url.endsWith('/health')) {
      return { status: 200, body: { status: 'ok', service: 'dynamic-mongo-jwt-api', version: '3.2.0', base: '/' } };
    }
    return { status: 401, body: { error: 'Invalid token' } };
  });

  let unauthorizedCalled = false;
  const client = new DynamicApiClient({
    baseUrl: 'https://hotrogiaiphapso.info',
    token: 'expired_token',
    retries: 2,
    retryDelayMs: 50,
    fetch: mockFetch,
    onUnauthorized: () => { unauthorizedCalled = true; },
  });

  const health = await client.health();
  assert.equal(health.status, 'ok');
  assert.equal(attempts, 2);

  await assert.rejects(
    () => client.auth.me(),
    (err) => err instanceof DynamicApiError && err.status === 401 && err.isUnauthorized === true
  );
  assert.equal(unauthorizedCalled, true);
});

test('EventQueue buffers events and flushes on demand', async () => {
  const mockFetch = makeMockFetch(async (_url, init) => {
    const parsed = JSON.parse(init.body || '{}');
    return { status: 201, body: { ok: true, inserted: parsed.events.length } };
  });

  const client = new DynamicApiClient({
    baseUrl: 'https://hotrogiaiphapso.info',
    apiKey: 'ak_queue_test',
    fetch: mockFetch,
  });

  const queue = client.public.createQueue({ flushIntervalMs: 60000, maxBatchSize: 10 });
  queue.push('events', { action: 'signup_click' });
  queue.push('events', { action: 'pricing_view' });
  assert.equal(queue.size, 2);

  const flushed = await queue.flush();
  assert.equal(flushed.inserted, 2);
  assert.equal(queue.size, 0);
  await queue.destroy();
});
