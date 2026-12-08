# Dynamic API SDK (`@sinhsac/dynamic-api-sdk`)

> 🌐 **Languages:** **English** | [Tiếng Việt (Vietnamese)](./README.vi.md)

[![CI](https://github.com/sinhsac/dynamic-api-sdk/actions/workflows/ci.yml/badge.svg)](https://github.com/sinhsac/dynamic-api-sdk/actions/workflows/ci.yml)
[![Release](https://github.com/sinhsac/dynamic-api-sdk/actions/workflows/release.yml/badge.svg)](https://github.com/sinhsac/dynamic-api-sdk/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-indigo.svg)](./LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-emerald.svg)](./package.json)

Official **zero-dependency TypeScript / JavaScript SDK** for [**Dynamic API Platform**](https://github.com/sinhsac/php-mongo-jwt-api) (live cloud demo: **[hotrogiaiphapso.info](https://hotrogiaiphapso.info)**).

Works everywhere out of the box: **Browser (Vanilla JS, React, Next.js, Vue, Nuxt)**, **Node.js 18+**, **Bun**, **Deno**, and **Edge Workers**.

---

## ✨ Features

- **Zero runtime dependencies** — uses native `fetch`, `AbortController`, and `navigator.sendBeacon`.
- **Multi-format builds** — ESM (`.mjs`), CommonJS (`.cjs`), full TypeScript types (`.d.ts`), and minified Browser IIFE (`dynamic-api.global.js`).
- **Public Analytics & Collector** — `track()` with `sendBeacon` support, auto-chunked `batch()` (>50 events), `pixelUrl()`, 1-line SPA `autoPageviews()`, and buffered `EventQueue`.
- **Headless CMS Public Read** — `cms.list()` & `cms.get()` with `?q=` search, `?range=`, `?fields=`, and Domain Whitelist support.
- **Fluent Dynamic CRUD** — `client.collection<Order>('orders')` with `list`, `get`, `create`, `replace`, `update`, `delete`, `bulkImport`, and `bulkDelete` scoped per `X-Project-Id` workspace.
- **Complete Platform Coverage** — Auth (JWT login/logout/me/password), Hosted Forms, Schemas, Projects, API Keys, Webhooks/Telegram Alerts, Analytics Overview, and SaaS Plans.
- **Resilient by Default** — Automatic exponential-backoff retry on transient `429` / `502` / `503` / `504` errors, request timeouts, and typed `DynamicApiError`.

---

## 📦 Installation

### Option 1: Install from GitHub Releases / GitHub directly (No registry setup required)

```bash
# Install directly from GitHub
npm install github:sinhsac/dynamic-api-sdk

# Or install a specific version tarball from GitHub Releases
npm install https://github.com/sinhsac/dynamic-api-sdk/releases/download/v1.0.0/sinhsac-dynamic-api-sdk-1.0.0.tgz
```

### Option 2: Install from GitHub Packages (`@sinhsac/dynamic-api-sdk`)

Add `.npmrc` to your project:

```ini
@sinhsac:registry=https://npm.pkg.github.com
```

Then install:

```bash
npm install @sinhsac/dynamic-api-sdk
```

### Option 3: Browser CDN (`<script>` tag — Zero Build Step)

```html
<script src="https://github.com/sinhsac/dynamic-api-sdk/releases/latest/download/dynamic-api.global.js"></script>
<script>
  const api = new DynamicApi.DynamicApiClient({
    baseUrl: 'https://hotrogiaiphapso.info',
    apiKey: 'ak_your_api_key_here',
  });

  // Track pageviews automatically (supports SPA pushState)
  api.public.autoPageviews({ schema: 'pageviews' });

  // Track custom event safely with sendBeacon
  api.track('leads', { name: 'Alex', plan: 'pro' }, { beacon: true });
</script>
```

---

## 🚀 Quick Start (TypeScript / ESM / Node.js)

### 1. Public Analytics & Event Queue (API Key)

```ts
import { createDynamicApiClient } from '@sinhsac/dynamic-api-sdk';

const api = createDynamicApiClient({
  baseUrl: 'https://hotrogiaiphapso.info',
  apiKey: 'ak_your_public_key',
});

// Single event (uses navigator.sendBeacon in browsers when beacon: true)
await api.track('leads', {
  email: 'customer@company.com',
  source: 'landing_hero',
}, { beacon: true });

// High-frequency buffered queue (auto-flushes every 5s, at 20 events, or on tab hide)
const queue = api.public.createQueue({ flushIntervalMs: 5000, maxBatchSize: 20 });
queue.push('clicks', { button: 'cta_pricing' });
queue.push('clicks', { button: 'open_docs' });
await queue.flush();
```

### 2. Headless CMS — Public Read-Only Data (`read` scope)

```ts
interface BlogPost {
  title: string;
  slug: string;
  published: boolean;
  price?: number;
}

const { data, total } = await api.cms.list<BlogPost>('posts', {
  q: 'mongodb',
  fields: ['title', 'slug'],
  limit: 10,
  order: 'desc',
});
```

### 3. Authenticated Private CRUD & Multi-Project Workspaces (JWT)

```ts
import { DynamicApiClient, DynamicApiError } from '@sinhsac/dynamic-api-sdk';

interface Order {
  customer: string;
  amount: number;
  status: 'pending' | 'paid';
}

const api = new DynamicApiClient({
  baseUrl: 'https://hotrogiaiphapso.info',
  projectId: 'shop', // Scopes all calls via X-Project-Id
});

// Login once — JWT is stored automatically on the client
await api.auth.login('your_username', 'YourStrongPassword123');

// Typed fluent collection client
const orders = api.collection<Order>('orders');

const created = await orders.create({
  customer: 'Alex Nguyen',
  amount: 490000,
  status: 'paid',
});

const list = await orders.list({
  q: 'alex',
  range: 'amount:100000..1000000',
  fields: ['customer', 'amount', 'status'],
});

await orders.update(created.data.id, { status: 'paid' });
await orders.delete(created.data.id);
```

### 4. Error Handling

```ts
try {
  await api.auth.me();
} catch (err) {
  if (err instanceof DynamicApiError) {
    if (err.isUnauthorized) console.error('Session expired — please sign in again.');
    if (err.isRateLimited) console.error(`Rate limited. Retry after ${err.retryAfter}s`);
    if (err.isValidationError) console.error('Schema validation failed:', err.details);
  }
}
```

---

## 📚 API Modules Reference

| Module | Methods | Auth |
| --- | --- | --- |
| `api.public` | `track`, `batch`, `pixelUrl`, `autoPageviews`, `createQueue` | `X-API-Key` |
| `api.cms` | `list`, `get` | `X-API-Key` (`read` scope) |
| `api.forms` | `getConfig`, `submit` | Public |
| `api.auth` | `getChallenge`, `login`, `logout`, `me`, `changePassword` | Public / JWT |
| `api.collection(name)` | `list`, `get`, `create`, `replace`, `update`, `delete`, `bulkImport`, `bulkDelete` | JWT + `X-Project-Id` |
| `api.schemas` | `list`, `get`, `create`, `update`, `delete` | JWT |
| `api.projects` | `list`, `create`, `delete` | JWT |
| `api.apiKeys` | `list`, `get`, `create`, `update`, `rotate`, `delete` | JWT |
| `api.webhooks` | `list`, `create`, `update`, `delete`, `test`, `deliveries` | JWT |
| `api.analytics` | `summary`, `overview`, `recentEvents`, `listSchemas` | JWT |
| `api.plans` | `list`, `requestUpgrade`, `myRequests` | Public / JWT |
| `api.health()` | Health & latency ping | Public |

---

## ⚙️ Development & Automated Releases (GitHub Actions)

```bash
npm install
npm run typecheck
npm test
npm run build
```

- **CI Workflow** (`.github/workflows/ci.yml`): Runs TypeScript checks, unit tests, builds `dist/`, and packs `.tgz` artifacts on Node 20 & 22 for every push/PR.
- **Release Workflow** (`.github/workflows/release.yml`): Pushing any version tag (`git tag v1.0.1 && git push --tags`) automatically builds all bundles, publishes `@sinhsac/dynamic-api-sdk` to **GitHub Packages** (and **npm** if `NPM_TOKEN` secret is set), and creates a **GitHub Release** with downloadable `.tgz`, `dynamic-api.global.js`, and `SHA256SUMS.txt`.

---

## 🔗 Official SDK Family & Related Links

- **TypeScript / JavaScript:** [sinhsac/dynamic-api-sdk](https://github.com/sinhsac/dynamic-api-sdk) *(this repo)*
- **PHP 8.1+:** [sinhsac/dynamic-api-php](https://github.com/sinhsac/dynamic-api-php)
- **Python 3.9+:** [sinhsac/dynamic-api-python](https://github.com/sinhsac/dynamic-api-python)
- **Java 11+:** [sinhsac/dynamic-api-java](https://github.com/sinhsac/dynamic-api-java)
- **Backend Platform Repo:** [sinhsac/php-mongo-jwt-api](https://github.com/sinhsac/php-mongo-jwt-api)
- **Live Cloud & Interactive OpenAPI Docs:** [https://hotrogiaiphapso.info/docs](https://hotrogiaiphapso.info/docs)
- **License:** [MIT](./LICENSE)
