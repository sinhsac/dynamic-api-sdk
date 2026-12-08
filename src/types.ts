export type JsonRecord = Record<string, unknown>;

export interface DynamicApiClientConfig {
  /** Base URL of your Dynamic API Platform instance (e.g. "https://hotrogiaiphapso.info") */
  baseUrl: string;
  /** Public API Key (ak_...) for Public Analytics, Batch Ingest & Headless CMS Read */
  apiKey?: string;
  /** JWT Bearer Token for Private CRUD, Schemas, Webhooks & Workspace management */
  token?: string;
  /** Active Project / Workspace slug sent via X-Project-Id (defaults to "default") */
  projectId?: string;
  /** Request timeout in milliseconds (default: 15000) */
  timeoutMs?: number;
  /** Automatic retries on transient network / 429 / 5xx errors (default: 2) */
  retries?: number;
  /** Initial retry delay in ms with exponential backoff (default: 400) */
  retryDelayMs?: number;
  /** Additional custom headers attached to every request */
  headers?: Record<string, string>;
  /** Custom fetch implementation (defaults to globalThis.fetch) */
  fetch?: typeof fetch;
  /** Optional hook invoked when a request receives HTTP 401 */
  onUnauthorized?: () => void;
}

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  base: string;
}

export interface UserProfile {
  id: string;
  username: string;
  email: string | null;
  role: 'user' | 'admin';
  plan: 'free' | 'pro' | 'business' | string;
  status?: 'active' | 'disabled';
  quota?: JsonRecord;
  created_at?: string | null;
  last_login_at?: string | null;
}

export interface LoginResponse {
  token: string;
  expires_in: number;
  user: UserProfile;
}

export interface AuthChallenge {
  challenge_id: string;
  pow_salt: string;
  pow_difficulty: number;
  captcha_enabled: boolean;
  captcha_svg?: string;
  registration_enabled: boolean;
  registration_mode: 'open' | 'invite_only' | 'closed';
  require_email?: boolean;
}

export interface DocumentItem<T extends JsonRecord = JsonRecord> {
  id: string;
  schema: string;
  project_id?: string;
  data: T;
  source?: string;
  created_at: string | null;
  updated_at: string | null;
}

export interface ListQueryOptions {
  /** Full-text keyword search across document fields (?q=) */
  q?: string;
  /** Start date/ISO timestamp (?from=) */
  from?: string;
  /** End date/ISO timestamp (?to=) */
  to?: string;
  /** Numeric range filter, e.g. "price:100..500" (?range=) */
  range?: string;
  /** Field projection list, e.g. ["title", "price"] (?fields=) */
  fields?: string[] | string;
  /** Mongo-safe equality filter object (?filter=) */
  filter?: JsonRecord;
  /** Max items per page */
  limit?: number;
  /** Pagination offset */
  skip?: number;
  /** Sort direction by created_at */
  order?: 'asc' | 'desc';
  /** Override workspace for this request only */
  projectId?: string;
}

export interface ListDocumentsResponse<T extends JsonRecord = JsonRecord> {
  data: DocumentItem<T>[];
  count: number;
  total: number;
  limit: number;
  skip: number;
}

export interface TrackOptions {
  /** Use navigator.sendBeacon in browser so events survive page unload (default: false) */
  beacon?: boolean;
  /** Override API Key for this call */
  apiKey?: string;
}

export interface TrackResponse {
  ok: boolean;
  id?: string;
  schema?: string;
  queued?: boolean;
}

export interface BatchEventItem {
  schema: string;
  data: JsonRecord;
}

export interface BatchResponse {
  ok: boolean;
  inserted: number;
}

export interface AutoPageviewOptions {
  /** Target schema name (default: "pageviews") */
  schema?: string;
  /** Track SPA pushState / popstate navigation (default: true) */
  trackSpa?: boolean;
  /** Extra properties merged into each pageview payload */
  extra?: JsonRecord | (() => JsonRecord);
}

export interface EventQueueOptions {
  /** Flush automatically every N ms (default: 5000) */
  flushIntervalMs?: number;
  /** Flush immediately when queue reaches N events (default: 20, max: 50) */
  maxBatchSize?: number;
  /** Optional error callback when a background flush fails */
  onError?: (error: unknown) => void;
}

export interface ProjectItem {
  slug: string;
  name: string;
  description?: string;
  is_default?: boolean;
  created_at?: string | null;
}

export interface SchemaFieldDefinition {
  name: string;
  type: 'string' | 'number' | 'integer' | 'boolean' | 'email' | 'url' | 'array' | 'object';
  required?: boolean;
  min?: number;
  max?: number;
  enum?: unknown[];
  label?: string;
  placeholder?: string;
}

export interface SchemaPayload {
  name?: string;
  description?: string;
  strict?: boolean;
  ttl_days?: number;
  fields?: SchemaFieldDefinition[];
  json_schema?: JsonRecord;
  hosted_form?: {
    enabled?: boolean;
    slug?: string;
    title?: string;
    description?: string;
    submit_label?: string;
    success_message?: string;
  };
}

export interface ApiKeyPayload {
  name: string;
  allowed_domains?: string[];
  allowed_schemas?: string[];
  scopes?: Array<'collect' | 'read'>;
  hidden_fields?: string[];
  active?: boolean;
}

export interface WebhookPayload {
  name: string;
  type?: 'http' | 'telegram';
  url?: string;
  bot_token?: string;
  chat_id?: string;
  events?: string[];
  schemas?: string[];
  active?: boolean;
}

export interface PlanDefinition {
  id: string;
  label: string;
  price_usd: number;
  price_vnd: number;
  description_vi?: string;
  description_en?: string;
  highlighted?: boolean;
  documents: number;
  api_keys: number;
  schemas: number;
  webhooks: number;
  projects: number;
  public_req_month: number;
}

export interface PlanUpgradeRequestPayload {
  requested_plan: 'pro' | 'business' | string;
  billing_cycle?: 'monthly' | 'yearly';
  contact_email?: string;
  contact_phone?: string;
  note?: string;
}
