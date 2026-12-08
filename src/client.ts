import { DynamicApiError } from './errors';
import type {
  ApiKeyPayload,
  AuthChallenge,
  AutoPageviewOptions,
  BatchEventItem,
  BatchResponse,
  DocumentItem,
  DynamicApiClientConfig,
  EventQueueOptions,
  HealthResponse,
  JsonRecord,
  ListDocumentsResponse,
  ListQueryOptions,
  LoginResponse,
  PlanDefinition,
  PlanUpgradeRequestPayload,
  ProjectItem,
  SchemaPayload,
  TrackOptions,
  TrackResponse,
  UserProfile,
  WebhookPayload,
} from './types';

function normalizeBaseUrl(url: string): string {
  const trimmed = (url || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('DynamicApiClient requires a non-empty baseUrl');
  }
  return trimmed;
}

function buildListQuery(opts: ListQueryOptions = {}): URLSearchParams {
  const params = new URLSearchParams();
  if (opts.q !== undefined && opts.q !== '') params.set('q', opts.q);
  if (opts.from) params.set('from', opts.from);
  if (opts.to) params.set('to', opts.to);
  if (opts.range) params.set('range', opts.range);
  if (opts.fields) {
    const joined = Array.isArray(opts.fields) ? opts.fields.join(',') : opts.fields;
    if (joined.trim()) params.set('fields', joined.trim());
  }
  if (opts.filter && Object.keys(opts.filter).length > 0) {
    params.set('filter', JSON.stringify(opts.filter));
  }
  if (opts.limit !== undefined) params.set('limit', String(opts.limit));
  if (opts.skip !== undefined) params.set('skip', String(opts.skip));
  if (opts.order) params.set('order', opts.order);
  return params;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

export class EventQueue {
  private buffer: BatchEventItem[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly maxBatchSize: number;
  private readonly flushIntervalMs: number;
  private readonly onError?: (error: unknown) => void;
  private readonly onVisibilityChange?: () => void;

  constructor(
    private readonly client: DynamicApiClient,
    options: EventQueueOptions = {}
  ) {
    this.maxBatchSize = Math.max(1, Math.min(50, options.maxBatchSize ?? 20));
    this.flushIntervalMs = Math.max(500, options.flushIntervalMs ?? 5000);
    this.onError = options.onError;

    this.timer = setInterval(() => {
      if (this.buffer.length > 0) {
        void this.flush().catch((err) => this.onError?.(err));
      }
    }, this.flushIntervalMs);

    const maybeNodeTimer = this.timer as unknown as { unref?: () => void } | null;
    if (maybeNodeTimer && typeof maybeNodeTimer.unref === 'function') {
      maybeNodeTimer.unref();
    }

    if (isBrowser()) {
      this.onVisibilityChange = () => {
        if (document.visibilityState === 'hidden' && this.buffer.length > 0) {
          void this.flush(true).catch((err) => this.onError?.(err));
        }
      };
      document.addEventListener('visibilitychange', this.onVisibilityChange);
      window.addEventListener('pagehide', this.onVisibilityChange);
    }
  }

  push(schema: string, data: JsonRecord): void {
    this.buffer.push({ schema, data });
    if (this.buffer.length >= this.maxBatchSize) {
      void this.flush().catch((err) => this.onError?.(err));
    }
  }

  get size(): number {
    return this.buffer.length;
  }

  async flush(useBeacon = false): Promise<BatchResponse> {
    if (this.buffer.length === 0) {
      return { ok: true, inserted: 0 };
    }
    const items = this.buffer.splice(0, this.buffer.length);
    return this.client.public.batch(items, { beacon: useBeacon });
  }

  async destroy(): Promise<void> {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (isBrowser() && this.onVisibilityChange) {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
      window.removeEventListener('pagehide', this.onVisibilityChange);
    }
    await this.flush(isBrowser());
  }
}

export class CollectionClient<T extends JsonRecord = JsonRecord> {
  constructor(
    private readonly client: DynamicApiClient,
    public readonly schema: string
  ) {}

  list(options: ListQueryOptions = {}): Promise<ListDocumentsResponse<T>> {
    return this.client.data.list<T>(this.schema, options);
  }

  get(id: string, projectId?: string): Promise<{ data: DocumentItem<T> }> {
    return this.client.data.get<T>(this.schema, id, projectId);
  }

  create(data: T, projectId?: string): Promise<{ message: string; data: DocumentItem<T> }> {
    return this.client.data.create<T>(this.schema, data, projectId);
  }

  replace(id: string, data: T, projectId?: string): Promise<{ message: string; data: DocumentItem<T> }> {
    return this.client.data.replace<T>(this.schema, id, data, projectId);
  }

  update(id: string, patch: Partial<T>, projectId?: string): Promise<{ message: string; data: DocumentItem<T> }> {
    return this.client.data.update<T>(this.schema, id, patch, projectId);
  }

  delete(id: string, projectId?: string): Promise<{ message: string }> {
    return this.client.data.delete(this.schema, id, projectId);
  }

  bulkImport(items: T[], projectId?: string): Promise<{ message: string; inserted: number }> {
    return this.client.data.bulkImport<T>(this.schema, items, projectId);
  }

  bulkDelete(ids: string[], projectId?: string): Promise<{ message: string; deleted: number }> {
    return this.client.data.bulkDelete(this.schema, ids, projectId);
  }
}

export class DynamicApiClient {
  public readonly baseUrl: string;
  private apiKey?: string;
  private token?: string;
  private projectId: string;
  private readonly timeoutMs: number;
  private readonly retries: number;
  private readonly retryDelayMs: number;
  private readonly customHeaders: Record<string, string>;
  private readonly fetchImpl: typeof fetch;
  private readonly onUnauthorized?: () => void;

  constructor(config: DynamicApiClientConfig) {
    this.baseUrl = normalizeBaseUrl(config.baseUrl);
    this.apiKey = config.apiKey;
    this.token = config.token;
    this.projectId = config.projectId || 'default';
    this.timeoutMs = config.timeoutMs ?? 15000;
    this.retries = Math.max(0, config.retries ?? 2);
    this.retryDelayMs = Math.max(50, config.retryDelayMs ?? 400);
    this.customHeaders = { ...(config.headers || {}) };
    this.onUnauthorized = config.onUnauthorized;

    const resolvedFetch = config.fetch ?? (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : undefined);
    if (!resolvedFetch) {
      throw new Error('No fetch implementation available. Use Node.js 18+ or pass config.fetch.');
    }
    this.fetchImpl = resolvedFetch;
  }

  // ==================== Configuration Helpers ====================

  setToken(token?: string): this {
    this.token = token || undefined;
    return this;
  }

  getToken(): string | undefined {
    return this.token;
  }

  setApiKey(apiKey?: string): this {
    this.apiKey = apiKey || undefined;
    return this;
  }

  setProject(projectId: string): this {
    this.projectId = projectId || 'default';
    return this;
  }

  getProject(): string {
    return this.projectId;
  }

  clearAuth(): this {
    this.token = undefined;
    return this;
  }

  /** Fluent typed collection accessor: `client.collection<Order>('orders').list()` */
  collection<T extends JsonRecord = JsonRecord>(schema: string): CollectionClient<T> {
    return new CollectionClient<T>(this, schema);
  }

  /** Shortcut for `client.public.track(...)` */
  track(schema: string, data: JsonRecord, options?: TrackOptions): Promise<TrackResponse> {
    return this.public.track(schema, data, options);
  }

  /** Health check endpoint (`GET /health`) */
  health(): Promise<HealthResponse> {
    return this.request<HealthResponse>('GET', '/health', { auth: 'none' });
  }

  // ==================== Core HTTP Engine ====================

  async request<T = unknown>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    options: {
      query?: URLSearchParams;
      body?: unknown;
      auth?: 'jwt' | 'apikey' | 'none';
      apiKey?: string;
      projectId?: string;
      headers?: Record<string, string>;
      keepalive?: boolean;
      retries?: number;
    } = {}
  ): Promise<T> {
    const authMode = options.auth ?? 'jwt';
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...this.customHeaders,
      ...(options.headers || {}),
    };

    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    if (authMode === 'jwt') {
      if (!this.token) {
        throw new DynamicApiError('Missing JWT token. Call client.auth.login() or client.setToken() first.', 401);
      }
      headers['Authorization'] = `Bearer ${this.token}`;
      const proj = options.projectId || this.projectId;
      if (proj) {
        headers['X-Project-Id'] = proj;
      }
    } else if (authMode === 'apikey') {
      const key = options.apiKey || this.apiKey;
      if (!key) {
        throw new DynamicApiError('Missing API Key. Pass apiKey in client config or call client.setApiKey().', 401);
      }
      headers['X-API-Key'] = key;
    }

    const qs = options.query && options.query.toString() ? `?${options.query.toString()}` : '';
    const url = `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}${qs}`;
    const maxRetries = options.retries ?? (method === 'GET' || method === 'POST' ? this.retries : 0);

    let lastError: unknown;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
      const timer = controller ? setTimeout(() => controller.abort(), this.timeoutMs) : undefined;

      try {
        const res = await this.fetchImpl(url, {
          method,
          headers,
          body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
          signal: controller?.signal,
          keepalive: options.keepalive,
        });

        if (timer) clearTimeout(timer);

        if (res.status === 204) {
          return { ok: true } as T;
        }

        const text = await res.text();
        let json: Record<string, unknown> = {};
        if (text) {
          try {
            json = JSON.parse(text) as Record<string, unknown>;
          } catch {
            json = { raw: text };
          }
        }

        if (!res.ok) {
          const retryAfterHeader = res.headers.get('Retry-After');
          const retryAfter = retryAfterHeader ? Number(retryAfterHeader) : (typeof json.retry_after === 'number' ? json.retry_after : undefined);
          const errMsg = typeof json.error === 'string' ? json.error : `HTTP ${res.status}`;
          const err = new DynamicApiError(errMsg, res.status, json, Number.isFinite(retryAfter) ? retryAfter : undefined);

          if (res.status === 401) {
            this.onUnauthorized?.();
          }

          const retryable = res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504;
          if (retryable && attempt < maxRetries) {
            const waitMs = retryAfter && retryAfter > 0 && retryAfter <= 10
              ? retryAfter * 1000
              : this.retryDelayMs * Math.pow(2, attempt);
            await sleep(waitMs);
            continue;
          }
          throw err;
        }

        return json as T;
      } catch (err) {
        if (timer) clearTimeout(timer);
        lastError = err;
        if (err instanceof DynamicApiError) {
          throw err;
        }
        if (attempt < maxRetries) {
          await sleep(this.retryDelayMs * Math.pow(2, attempt));
          continue;
        }
        const msg = err instanceof Error ? err.message : 'Network request failed';
        throw new DynamicApiError(msg, 0, { cause: msg });
      }
    }

    throw lastError instanceof Error ? lastError : new DynamicApiError('Request failed', 0);
  }

  // ==================== Auth Module ====================

  public readonly auth = {
    getChallenge: (): Promise<AuthChallenge> => {
      return this.request<AuthChallenge>('GET', '/auth/challenge', { auth: 'none' });
    },

    login: async (username: string, password: string): Promise<LoginResponse> => {
      const res = await this.request<LoginResponse>('POST', '/login', {
        auth: 'none',
        body: { username, password },
        retries: 0,
      });
      if (res.token) {
        this.setToken(res.token);
      }
      return res;
    },

    logout: async (): Promise<{ message: string }> => {
      try {
        return await this.request<{ message: string }>('POST', '/logout', { auth: 'jwt', retries: 0 });
      } finally {
        this.clearAuth();
      }
    },

    me: (): Promise<UserProfile> => {
      return this.request<UserProfile>('GET', '/me', { auth: 'jwt' });
    },

    changePassword: async (
      currentPassword: string,
      newPassword: string
    ): Promise<{ message: string; token: string; expires_in: number }> => {
      const res = await this.request<{ message: string; token: string; expires_in: number }>(
        'POST',
        '/me/password',
        {
          auth: 'jwt',
          body: { current_password: currentPassword, new_password: newPassword },
          retries: 0,
        }
      );
      if (res.token) {
        this.setToken(res.token);
      }
      return res;
    },
  };

  // ==================== Public Analytics & Collector ====================

  public readonly public = {
    /** Send a single analytics/lead event via POST /public/collect */
    track: async (
      schema: string,
      data: JsonRecord,
      options: TrackOptions = {}
    ): Promise<TrackResponse> => {
      const key = options.apiKey || this.apiKey;
      if (!key) {
        throw new DynamicApiError('Missing API Key for public.track()', 401);
      }

      if (options.beacon && isBrowser() && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        const url = `${this.baseUrl}/public/collect?api_key=${encodeURIComponent(key)}`;
        const payload = JSON.stringify({ schema, data, beacon: true });
        const sent = navigator.sendBeacon(url, new Blob([payload], { type: 'application/json' }));
        if (sent) {
          return { ok: true, schema, queued: true };
        }
      }

      return this.request<TrackResponse>('POST', '/public/collect', {
        auth: 'apikey',
        apiKey: key,
        body: { schema, data },
        keepalive: Boolean(options.beacon),
      });
    },

    /** Batch ingest events via POST /public/batch (automatically chunks >50 events) */
    batch: async (
      events: BatchEventItem[],
      options: TrackOptions = {}
    ): Promise<BatchResponse> => {
      if (!Array.isArray(events) || events.length === 0) {
        return { ok: true, inserted: 0 };
      }

      const key = options.apiKey || this.apiKey;
      if (!key) {
        throw new DynamicApiError('Missing API Key for public.batch()', 401);
      }

      let totalInserted = 0;
      for (let i = 0; i < events.length; i += 50) {
        const chunk = events.slice(i, i + 50);

        if (options.beacon && isBrowser() && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
          const url = `${this.baseUrl}/public/batch?api_key=${encodeURIComponent(key)}`;
          const payload = JSON.stringify({ events: chunk, beacon: true });
          const sent = navigator.sendBeacon(url, new Blob([payload], { type: 'application/json' }));
          if (sent) {
            totalInserted += chunk.length;
            continue;
          }
        }

        const res = await this.request<BatchResponse>('POST', '/public/batch', {
          auth: 'apikey',
          apiKey: key,
          body: { events: chunk },
          keepalive: Boolean(options.beacon),
        });
        totalInserted += Number(res.inserted ?? chunk.length);
      }

      return { ok: true, inserted: totalInserted };
    },

    /** Build a 1x1 transparent GIF pixel URL (/public/pixel.gif) */
    pixelUrl: (schema = 'pageviews', params: { url?: string; title?: string; apiKey?: string } = {}): string => {
      const key = params.apiKey || this.apiKey;
      if (!key) {
        throw new DynamicApiError('Missing API Key for public.pixelUrl()', 401);
      }
      const q = new URLSearchParams({ api_key: key, schema });
      if (params.url) q.set('url', params.url);
      if (params.title) q.set('t', params.title);
      return `${this.baseUrl}/public/pixel.gif?${q.toString()}`;
    },

    /** Create an auto-flushing buffered event queue for high-frequency browser/Node events */
    createQueue: (options?: EventQueueOptions): EventQueue => {
      return new EventQueue(this, options);
    },

    /** Enable 1-line automatic browser pageview tracking (returns cleanup function) */
    autoPageviews: (options: AutoPageviewOptions = {}): (() => void) => {
      if (!isBrowser()) {
        return () => {};
      }
      const schema = options.schema || 'pageviews';
      const sendView = () => {
        const extra = typeof options.extra === 'function' ? options.extra() : (options.extra || {});
        void this.public
          .track(
            schema,
            {
              path: window.location.pathname + window.location.search,
              title: document.title,
              referrer: document.referrer || undefined,
              ...extra,
            },
            { beacon: true }
          )
          .catch(() => {});
      };

      sendView();

      if (options.trackSpa === false) {
        return () => {};
      }

      const origPushState = window.history.pushState.bind(window.history);
      const patchedPushState: History['pushState'] = (...args) => {
        origPushState(...args);
        sendView();
      };
      window.history.pushState = patchedPushState;
      window.addEventListener('popstate', sendView);

      return () => {
        window.history.pushState = origPushState;
        window.removeEventListener('popstate', sendView);
      };
    },
  };

  // ==================== Public Headless CMS Read ====================

  public readonly cms = {
    list: <T extends JsonRecord = JsonRecord>(
      schema: string,
      options: ListQueryOptions = {},
      apiKey?: string
    ): Promise<ListDocumentsResponse<T>> => {
      const query = buildListQuery(options);
      return this.request<ListDocumentsResponse<T>>(
        'GET',
        `/public/data/${encodeURIComponent(schema)}`,
        { auth: 'apikey', apiKey, query }
      );
    },

    get: <T extends JsonRecord = JsonRecord>(
      schema: string,
      id: string,
      options: { fields?: string[] | string; apiKey?: string } = {}
    ): Promise<{ data: DocumentItem<T> }> => {
      const query = new URLSearchParams();
      if (options.fields) {
        query.set('fields', Array.isArray(options.fields) ? options.fields.join(',') : options.fields);
      }
      return this.request<{ data: DocumentItem<T> }>(
        'GET',
        `/public/data/${encodeURIComponent(schema)}/${encodeURIComponent(id)}`,
        { auth: 'apikey', apiKey: options.apiKey, query }
      );
    },
  };

  // ==================== Hosted Forms ====================

  public readonly forms = {
    getConfig: (slug: string): Promise<JsonRecord> => {
      return this.request<JsonRecord>('GET', `/public/forms/${encodeURIComponent(slug)}`, { auth: 'none' });
    },

    submit: (slug: string, payload: JsonRecord): Promise<JsonRecord> => {
      return this.request<JsonRecord>('POST', `/public/forms/${encodeURIComponent(slug)}`, {
        auth: 'none',
        body: payload,
        retries: 0,
      });
    },
  };

  // ==================== Private Dynamic CRUD Data ====================

  public readonly data = {
    list: <T extends JsonRecord = JsonRecord>(
      schema: string,
      options: ListQueryOptions = {}
    ): Promise<ListDocumentsResponse<T>> => {
      const query = buildListQuery(options);
      return this.request<ListDocumentsResponse<T>>(
        'GET',
        `/data/${encodeURIComponent(schema)}`,
        { auth: 'jwt', query, projectId: options.projectId }
      );
    },

    get: <T extends JsonRecord = JsonRecord>(
      schema: string,
      id: string,
      projectId?: string
    ): Promise<{ data: DocumentItem<T> }> => {
      return this.request<{ data: DocumentItem<T> }>(
        'GET',
        `/data/${encodeURIComponent(schema)}/${encodeURIComponent(id)}`,
        { auth: 'jwt', projectId }
      );
    },

    create: <T extends JsonRecord = JsonRecord>(
      schema: string,
      data: T,
      projectId?: string
    ): Promise<{ message: string; data: DocumentItem<T> }> => {
      return this.request<{ message: string; data: DocumentItem<T> }>(
        'POST',
        `/data/${encodeURIComponent(schema)}`,
        { auth: 'jwt', body: data, projectId }
      );
    },

    replace: <T extends JsonRecord = JsonRecord>(
      schema: string,
      id: string,
      data: T,
      projectId?: string
    ): Promise<{ message: string; data: DocumentItem<T> }> => {
      return this.request<{ message: string; data: DocumentItem<T> }>(
        'PUT',
        `/data/${encodeURIComponent(schema)}/${encodeURIComponent(id)}`,
        { auth: 'jwt', body: data, projectId }
      );
    },

    update: <T extends JsonRecord = JsonRecord>(
      schema: string,
      id: string,
      patch: Partial<T>,
      projectId?: string
    ): Promise<{ message: string; data: DocumentItem<T> }> => {
      return this.request<{ message: string; data: DocumentItem<T> }>(
        'PATCH',
        `/data/${encodeURIComponent(schema)}/${encodeURIComponent(id)}`,
        { auth: 'jwt', body: patch, projectId }
      );
    },

    delete: (schema: string, id: string, projectId?: string): Promise<{ message: string }> => {
      return this.request<{ message: string }>(
        'DELETE',
        `/data/${encodeURIComponent(schema)}/${encodeURIComponent(id)}`,
        { auth: 'jwt', projectId }
      );
    },

    bulkImport: <T extends JsonRecord = JsonRecord>(
      schema: string,
      items: T[],
      projectId?: string
    ): Promise<{ message: string; inserted: number }> => {
      return this.request<{ message: string; inserted: number }>(
        'POST',
        `/data/${encodeURIComponent(schema)}/bulk-import`,
        { auth: 'jwt', body: { items }, projectId, retries: 0 }
      );
    },

    bulkDelete: (
      schema: string,
      ids: string[],
      projectId?: string
    ): Promise<{ message: string; deleted: number }> => {
      return this.request<{ message: string; deleted: number }>(
        'POST',
        `/data/${encodeURIComponent(schema)}/bulk-delete`,
        { auth: 'jwt', body: { ids }, projectId, retries: 0 }
      );
    },
  };

  // ==================== Schemas, Projects, API Keys, Webhooks, Analytics, Plans ====================

  public readonly schemas = {
    list: (projectId?: string): Promise<{ data: JsonRecord[] }> =>
      this.request('GET', '/schemas', { auth: 'jwt', projectId }),
    get: (name: string, projectId?: string): Promise<{ data: JsonRecord }> =>
      this.request('GET', `/schemas/${encodeURIComponent(name)}`, { auth: 'jwt', projectId }),
    create: (payload: SchemaPayload, projectId?: string): Promise<JsonRecord> =>
      this.request('POST', '/schemas', { auth: 'jwt', body: payload, projectId, retries: 0 }),
    update: (name: string, payload: SchemaPayload, projectId?: string): Promise<JsonRecord> =>
      this.request('PUT', `/schemas/${encodeURIComponent(name)}`, { auth: 'jwt', body: payload, projectId }),
    delete: (name: string, projectId?: string): Promise<{ message: string }> =>
      this.request('DELETE', `/schemas/${encodeURIComponent(name)}`, { auth: 'jwt', projectId }),
  };

  public readonly projects = {
    list: (): Promise<{ data: ProjectItem[] }> =>
      this.request('GET', '/projects', { auth: 'jwt' }),
    create: (payload: { name: string; slug?: string; description?: string }): Promise<{ data: ProjectItem }> =>
      this.request('POST', '/projects', { auth: 'jwt', body: payload, retries: 0 }),
    delete: (slug: string): Promise<{ message: string }> =>
      this.request('DELETE', `/projects/${encodeURIComponent(slug)}`, { auth: 'jwt' }),
  };

  public readonly apiKeys = {
    list: (projectId?: string): Promise<{ data: JsonRecord[] }> =>
      this.request('GET', '/api-keys', { auth: 'jwt', projectId }),
    get: (id: string, projectId?: string): Promise<{ data: JsonRecord }> =>
      this.request('GET', `/api-keys/${encodeURIComponent(id)}`, { auth: 'jwt', projectId }),
    create: (payload: ApiKeyPayload, projectId?: string): Promise<JsonRecord> =>
      this.request('POST', '/api-keys', { auth: 'jwt', body: payload, projectId, retries: 0 }),
    update: (id: string, payload: Partial<ApiKeyPayload>, projectId?: string): Promise<JsonRecord> =>
      this.request('PUT', `/api-keys/${encodeURIComponent(id)}`, { auth: 'jwt', body: payload, projectId }),
    rotate: (id: string, projectId?: string): Promise<JsonRecord> =>
      this.request('POST', `/api-keys/${encodeURIComponent(id)}/rotate`, { auth: 'jwt', projectId, retries: 0 }),
    delete: (id: string, projectId?: string): Promise<{ message: string }> =>
      this.request('DELETE', `/api-keys/${encodeURIComponent(id)}`, { auth: 'jwt', projectId }),
  };

  public readonly webhooks = {
    list: (projectId?: string): Promise<{ data: JsonRecord[] }> =>
      this.request('GET', '/webhooks', { auth: 'jwt', projectId }),
    create: (payload: WebhookPayload, projectId?: string): Promise<JsonRecord> =>
      this.request('POST', '/webhooks', { auth: 'jwt', body: payload, projectId, retries: 0 }),
    update: (id: string, payload: Partial<WebhookPayload>, projectId?: string): Promise<JsonRecord> =>
      this.request('PUT', `/webhooks/${encodeURIComponent(id)}`, { auth: 'jwt', body: payload, projectId }),
    delete: (id: string, projectId?: string): Promise<{ message: string }> =>
      this.request('DELETE', `/webhooks/${encodeURIComponent(id)}`, { auth: 'jwt', projectId }),
    test: (id: string, projectId?: string): Promise<JsonRecord> =>
      this.request('POST', `/webhooks/${encodeURIComponent(id)}/test`, { auth: 'jwt', projectId, retries: 0 }),
    deliveries: (limit = 30, projectId?: string): Promise<{ data: JsonRecord[] }> => {
      const query = new URLSearchParams({ limit: String(limit) });
      return this.request('GET', '/webhooks/deliveries', { auth: 'jwt', query, projectId });
    },
  };

  public readonly analytics = {
    summary: (projectId?: string): Promise<JsonRecord> =>
      this.request('GET', '/dashboard/summary', { auth: 'jwt', projectId }),
    overview: (days: 7 | 14 | 30 = 7, projectId?: string): Promise<JsonRecord> => {
      const query = new URLSearchParams({ days: String(days) });
      return this.request('GET', '/analytics/overview', { auth: 'jwt', query, projectId });
    },
    recentEvents: (options: { limit?: number; schema?: string; projectId?: string } = {}): Promise<{ data: DocumentItem[] }> => {
      const query = new URLSearchParams();
      if (options.limit) query.set('limit', String(options.limit));
      if (options.schema) query.set('schema', options.schema);
      return this.request('GET', '/events/recent', { auth: 'jwt', query, projectId: options.projectId });
    },
    listSchemas: (projectId?: string): Promise<{ schemas: JsonRecord[] }> =>
      this.request('GET', '/data-schemas', { auth: 'jwt', projectId }),
  };

  public readonly plans = {
    list: (): Promise<{ plans: Record<string, PlanDefinition> }> =>
      this.request('GET', '/plans', { auth: 'none' }),
    requestUpgrade: (payload: PlanUpgradeRequestPayload): Promise<JsonRecord> =>
      this.request('POST', '/plan-requests', { auth: 'jwt', body: payload, retries: 0 }),
    myRequests: (): Promise<{ data: JsonRecord[] }> =>
      this.request('GET', '/plan-requests/mine', { auth: 'jwt' }),
  };
}

export function createDynamicApiClient(config: DynamicApiClientConfig): DynamicApiClient {
  return new DynamicApiClient(config);
}
