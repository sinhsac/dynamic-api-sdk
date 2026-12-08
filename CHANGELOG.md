# Changelog

## v1.0.0 (2026-12-08)

- Initial release of `@sinhsac/dynamic-api-sdk` (ESM, CJS, TypeScript `.d.ts`, and minified Browser IIFE bundle).
- Full API support for [Dynamic API Platform](https://github.com/sinhsac/php-mongo-jwt-api) v3.2:
  - Public Analytics (`track` with `sendBeacon`, auto-chunked `batch`, `pixelUrl`, `autoPageviews`, buffered `EventQueue`).
  - Public Headless CMS Read (`cms.list`, `cms.get`) with search `?q=`, range, fields & filters.
  - Hosted Forms (`forms.getConfig`, `forms.submit`).
  - JWT Authentication (`auth.login`, `auth.logout`, `auth.me`, `auth.changePassword`, `auth.getChallenge`).
  - Fluent Private CRUD Collections (`client.collection(schema)` + `bulkImport` / `bulkDelete` + `X-Project-Id` workspaces).
  - Schemas, Projects, API Keys, Webhooks/Telegram Alerts, Analytics Overview & SaaS Plans.
  - Typed `DynamicApiError`, `AbortController` timeouts, and automatic exponential-backoff retries on transient errors.
- Automated GitHub Actions CI & Release workflows (GitHub Packages + GitHub Releases tarball & browser bundle).
