# Dynamic API SDK (`@sinhsac/dynamic-api-sdk`)

> 🌐 **Ngôn ngữ:** [English](./README.md) | **Tiếng Việt (Vietnamese)**

[![CI](https://github.com/sinhsac/dynamic-api-sdk/actions/workflows/ci.yml/badge.svg)](https://github.com/sinhsac/dynamic-api-sdk/actions/workflows/ci.yml)
[![Release](https://github.com/sinhsac/dynamic-api-sdk/actions/workflows/release.yml/badge.svg)](https://github.com/sinhsac/dynamic-api-sdk/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-indigo.svg)](./LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-emerald.svg)](./package.json)

Bộ **SDK TypeScript / JavaScript chính thức (0 dependency)** giúp tích hợp nhanh [**Dynamic API Platform**](https://github.com/sinhsac/php-mongo-jwt-api) (Cloud demo: **[hotrogiaiphapso.info](https://hotrogiaiphapso.info)**) vào mọi dự án khác chỉ trong vài phút.

Chạy mượt trên mọi môi trường: **Trình duyệt (HTML/JS thuần, React, Next.js, Vue, Nuxt)**, **Node.js 18+**, **Bun**, **Deno** và **Cloudflare Workers**.

---

## ✨ Tính năng nổi bật

- **Không phụ thuộc thư viện ngoài (Zero Dependencies)** — dùng trực tiếp `fetch`, `AbortController` và `navigator.sendBeacon` chuẩn trình duyệt/Node.
- **Hỗ trợ đa định dạng build** — ESM (`.mjs`), CommonJS (`.cjs`), khai báo TypeScript đầy đủ (`.d.ts`) và file nhúng trình duyệt rút gọn (`dynamic-api.global.js`).
- **Thu thập Analytics & Sự kiện** — `track()` hỗ trợ `sendBeacon` không mất dữ liệu khi đóng tab, `batch()` tự chia nhỏ >50 sự kiện, `pixelUrl()`, tự động đo lượt xem SPA (`autoPageviews()`) và hàng đợi `EventQueue`.
- **Đọc dữ liệu công khai (Headless CMS)** — `cms.list()` và `cms.get()` hỗ trợ tìm kiếm `?q=`, khoảng số `?range=`, chọn trường `?fields=` cùng Domain Whitelist.
- **Dynamic CRUD siêu gọn** — `client.collection<Order>('orders')` với đầy đủ `list`, `get`, `create`, `replace`, `update`, `delete`, `bulkImport`, `bulkDelete` và cô lập theo Workspace (`X-Project-Id`).
- **Bao phủ toàn bộ nền tảng** — Auth (JWT), Hosted Forms, Schemas, Projects, API Keys, Webhooks/Cảnh báo Telegram, Biểu đồ Analytics và Gói cước.
- **Tự động Retry & Bắt lỗi chuẩn** — Tự thử lại theo exponential backoff khi gặp lỗi tạm thời (`429`, `502`, `503`, `504`), hỗ trợ timeout và lớp lỗi `DynamicApiError` rõ ràng.

---

## 📦 Cài đặt

### Cách 1: Cài trực tiếp từ GitHub / GitHub Releases (Nhanh nhất)

```bash
# Cài trực tiếp từ GitHub
npm install github:sinhsac/dynamic-api-sdk

# Hoặc cài từ file gói .tgz trên GitHub Releases
npm install https://github.com/sinhsac/dynamic-api-sdk/releases/download/v1.0.0/sinhsac-dynamic-api-sdk-1.0.0.tgz
```

### Cách 2: Cài qua GitHub Packages (`@sinhsac/dynamic-api-sdk`)

Thêm dòng sau vào file `.npmrc` của dự án:

```ini
@sinhsac:registry=https://npm.pkg.github.com
```

Sau đó cài đặt:

```bash
npm install @sinhsac/dynamic-api-sdk
```

### Cách 3: Nhúng trực tiếp vào Website bằng thẻ `<script>` (Không cần build)

```html
<script src="https://github.com/sinhsac/dynamic-api-sdk/releases/latest/download/dynamic-api.global.js"></script>
<script>
  const api = new DynamicApi.DynamicApiClient({
    baseUrl: 'https://hotrogiaiphapso.info',
    apiKey: 'ak_api_key_cua_ban',
  });

  // Tự động ghi nhận lượt xem trang (hỗ trợ cả React/Vue SPA)
  api.public.autoPageviews({ schema: 'pageviews' });

  // Gửi sự kiện tuỳ chỉnh an toàn bằng sendBeacon
  api.track('leads', { name: 'Nguyễn Văn A', plan: 'pro' }, { beacon: true });
</script>
```

---

## 🚀 Bắt đầu nhanh (TypeScript / ESM / Node.js)

### 1. Thu thập dữ liệu & Hàng đợi sự kiện (API Key)

```ts
import { createDynamicApiClient } from '@sinhsac/dynamic-api-sdk';

const api = createDynamicApiClient({
  baseUrl: 'https://hotrogiaiphapso.info',
  apiKey: 'ak_public_key_cua_ban',
});

// Gửi 1 sự kiện (tự dùng sendBeacon trên trình duyệt khi beacon: true)
await api.track('leads', {
  email: 'khachhang@congty.vn',
  source: 'landing_hero',
}, { beacon: true });

// Hàng đợi gom nhóm sự kiện (tự gửi sau mỗi 5s, khi đủ 20 sự kiện, hoặc khi đóng tab)
const queue = api.public.createQueue({ flushIntervalMs: 5000, maxBatchSize: 20 });
queue.push('clicks', { button: 'xem_bang_gia' });
queue.push('clicks', { button: 'dang_ky' });
await queue.flush();
```

### 2. Đọc nội dung Headless CMS công khai (Scope `read`)

```ts
interface BaiViet {
  title: string;
  slug: string;
  published: boolean;
}

const { data, total } = await api.cms.list<BaiViet>('posts', {
  q: 'api',
  fields: ['title', 'slug'],
  limit: 10,
  order: 'desc',
});
```

### 3. CRUD dữ liệu riêng tư & Multi-Project Workspace (JWT)

```ts
import { DynamicApiClient, DynamicApiError } from '@sinhsac/dynamic-api-sdk';

interface DonHang {
  customer: string;
  amount: number;
  status: 'pending' | 'paid';
}

const api = new DynamicApiClient({
  baseUrl: 'https://hotrogiaiphapso.info',
  projectId: 'shop', // Tự động gắn header X-Project-Id
});

// Đăng nhập 1 lần — SDK tự lưu JWT cho các request sau
await api.auth.login('ten_dang_nhap', 'MatKhauManh123');

// Thao tác trực tiếp theo Collection
const orders = api.collection<DonHang>('orders');

const created = await orders.create({
  customer: 'Nguyễn Minh',
  amount: 490000,
  status: 'paid',
});

const list = await orders.list({
  q: 'minh',
  range: 'amount:100000..1000000',
  fields: ['customer', 'amount', 'status'],
});

await orders.update(created.data.id, { status: 'paid' });
await orders.delete(created.data.id);
```

### 4. Xử lý lỗi chi tiết

```ts
try {
  await api.auth.me();
} catch (err) {
  if (err instanceof DynamicApiError) {
    if (err.isUnauthorized) console.error('Phiên đăng nhập hết hạn.');
    if (err.isRateLimited) console.error(`Vượt giới hạn tốc độ, thử lại sau ${err.retryAfter}s`);
    if (err.isValidationError) console.error('Dữ liệu không khớp JSON Schema:', err.details);
  }
}
```

---

## 📚 Danh mục các Module API

| Module | Phương thức | Xác thực |
| --- | --- | --- |
| `api.public` | `track`, `batch`, `pixelUrl`, `autoPageviews`, `createQueue` | `X-API-Key` |
| `api.cms` | `list`, `get` | `X-API-Key` (scope `read`) |
| `api.forms` | `getConfig`, `submit` | Công khai |
| `api.auth` | `getChallenge`, `login`, `logout`, `me`, `changePassword` | Công khai / JWT |
| `api.collection(name)` | `list`, `get`, `create`, `replace`, `update`, `delete`, `bulkImport`, `bulkDelete` | JWT + `X-Project-Id` |
| `api.schemas` | `list`, `get`, `create`, `update`, `delete` | JWT |
| `api.projects` | `list`, `create`, `delete` | JWT |
| `api.apiKeys` | `list`, `get`, `create`, `update`, `rotate`, `delete` | JWT |
| `api.webhooks` | `list`, `create`, `update`, `delete`, `test`, `deliveries` | JWT |
| `api.analytics` | `summary`, `overview`, `recentEvents`, `listSchemas` | JWT |
| `api.plans` | `list`, `requestUpgrade`, `myRequests` | Công khai / JWT |
| `api.health()` | Kiểm tra trạng thái hệ thống | Công khai |

---

## ⚙️ Phát triển & Tự động đóng gói với GitHub Actions

```bash
npm install
npm run typecheck
npm test
npm run build
```

- **CI Workflow** (`.github/workflows/ci.yml`): Tự động kiểm tra kiểu TypeScript, chạy unit test, build `dist/` và đóng gói `.tgz` trên Node 20 & 22 mỗi khi push hoặc tạo PR.
- **Release Workflow** (`.github/workflows/release.yml`): Khi đẩy tag phiên bản mới (`git tag v1.0.1 && git push --tags`), GitHub Actions tự động build toàn bộ gói, phát hành `@sinhsac/dynamic-api-sdk` lên **GitHub Packages** (và **npm** nếu bạn thêm secret `NPM_TOKEN`), đồng thời tạo **GitHub Release** đính kèm file `.tgz`, `dynamic-api.global.js` và `SHA256SUMS.txt`.

---

## 🔗 Hệ sinh thái SDK chính thức & Liên kết

- **TypeScript / JavaScript:** [sinhsac/dynamic-api-sdk](https://github.com/sinhsac/dynamic-api-sdk) *(repo hiện tại)*
- **PHP 8.1+:** [sinhsac/dynamic-api-php](https://github.com/sinhsac/dynamic-api-php)
- **Python 3.9+:** [sinhsac/dynamic-api-python](https://github.com/sinhsac/dynamic-api-python)
- **Java 11+:** [sinhsac/dynamic-api-java](https://github.com/sinhsac/dynamic-api-java)
- **Mã nguồn nền tảng Backend:** [sinhsac/php-mongo-jwt-api](https://github.com/sinhsac/php-mongo-jwt-api)
- **Tài liệu OpenAPI tương tác:** [https://hotrogiaiphapso.info/docs](https://hotrogiaiphapso.info/docs)
- **Giấy phép:** [MIT](./LICENSE)
