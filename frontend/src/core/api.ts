import { ApiError, NetworkError, type PullPage, type PushOperation, type PushResult, type SyncApi } from './sync';
import type { Fields } from './store';
import type { Attachment, Role, Session } from './types';

export interface ApiOptions {
  baseUrl: () => string;
  /** Browsers use an HttpOnly cookie. Devices send the token from secure storage. */
  web: boolean;
  deviceId: string;
  token: () => string | null;
  /** Turns a stored photo into something FormData accepts on this platform. */
  photoFile: (photo: Attachment) => Promise<Blob>;
}

export interface Account { uuid: string; name: string; email: string; role: Role; is_active: boolean; last_login_at: string | null; created_at: string }
export interface Page<T> { data: T[]; meta: { current_page: number; last_page: number; total: number } }
export interface AuditEntry { id: number; action: string; entity: string | null; summary: string; account: string | null; old_values: Fields | null; new_values: Fields | null; created_at: string }
export interface Settings { organization_name: string; organization_address: string | null; risk_engine: string; risk_moderate_from: number; risk_high_from: number; default_ice_shelf_life_days: number; reading_valid_hours: number }
export interface ReportColumn { key: string; label: string; type: string }
export interface Report { key: string; title: string; description: string; period: { from: string; to: string }; applied_filters: Record<string, string>; columns: ReportColumn[]; rows: Record<string, string | number | null>[]; summary: [string, string | number][]; generated_at: string }
export interface ReportInfo { key: string; title: string; description: string; filters: ('species' | 'operator' | 'facility')[] }
export interface RiskStatus { active_engine: string; rules_version: string; model: { ready: boolean; reason?: string; model_version?: string; trained_at?: string; test_accuracy?: number; test_macro_f1?: number; test_batches?: number } }

type Query = Record<string, string | number | null | undefined>;

export class ApiClient implements SyncApi {
  constructor(private options: ApiOptions) {}

  async request<T>(method: string, path: string, init: { body?: unknown; query?: Query; form?: FormData; timeout?: number; raw?: boolean } = {}): Promise<T> {
    const { baseUrl, web, deviceId, token } = this.options;
    const query = Object.entries(init.query ?? {}).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&');
    const headers: Record<string, string> = { Accept: 'application/json', 'X-Device-Id': deviceId };
    if (web) headers['X-CatchTrace-Client'] = 'web';
    else if (token()) headers.Authorization = `Bearer ${token()}`;
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';

    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), init.timeout ?? 20000);
    let response: Response;
    let data: unknown;
    try {
      response = await fetch(`${baseUrl()}/${path}${query ? `?${query}` : ''}`, { method, headers, body: init.form ?? (init.body === undefined ? undefined : JSON.stringify(init.body)), credentials: web ? 'include' : 'omit', signal: abort.signal });
      // Reading the body can fail too when the connection drops halfway.
      data = init.raw && response.ok ? await response.arrayBuffer() : await response.text();
    } catch {
      throw new NetworkError('The server could not be reached.');
    } finally {
      clearTimeout(timer);
    }
    if (init.raw && response.ok) return data as T;
    let json: { message?: string; code?: string; errors?: Record<string, string[]> } | null = null;
    try {
      json = data ? JSON.parse(data as string) : null;
    } catch {
      // Not our API, for example a hotel Wi-Fi sign-in page that answers every address.
      throw new NetworkError('The server gave an unexpected answer.');
    }
    if (!response.ok) throw new ApiError(response.status, messageFor(response.status, json?.message), json?.code, json?.errors, json);
    return json as T;
  }

  status = () => this.request<{ setup_required: boolean; installation_id: string }>('GET', 'auth/status', { timeout: 6000 });
  setup = (body: { name: string; email: string; password: string; device_name: string }) => this.request<{ user: Session; token?: string }>('POST', 'auth/setup', { body });
  login = (body: { email: string; password: string; device_name: string }) => this.request<{ user: Session; token?: string }>('POST', 'auth/login', { body });
  logout = () => this.request('POST', 'auth/logout', { timeout: 6000 });
  me = () => this.request<Session>('GET', 'auth/me', { timeout: 8000 });
  changePassword = (body: { current_password: string; password: string }) => this.request('PUT', 'auth/password', { body });

  accounts = () => this.request<{ data: Account[]; limit: number }>('GET', 'accounts');
  createAccount = (body: Fields) => this.request<Account>('POST', 'accounts', { body });
  updateAccount = (uuid: string, body: Fields) => this.request<Account>('PATCH', `accounts/${uuid}`, { body });
  setAccountActive = (uuid: string, is_active: boolean) => this.request<Account>('PUT', `accounts/${uuid}/active`, { body: { is_active } });

  settings = () => this.request<Settings>('GET', 'settings');
  saveSettings = (body: Partial<Settings>) => this.request<Settings>('PUT', 'settings', { body });
  auditLogs = (query: Query) => this.request<Page<AuditEntry>>('GET', 'audit-logs', { query });
  riskStatus = () => this.request<RiskStatus>('GET', 'risk/status');
  assessRisk = (batchUuid: string) => this.request<Fields>('POST', `catch_batches/${batchUuid}/risk`);
  verifyInspection = (uuid: string, verified: boolean) => this.request<Fields>('POST', `inspections/${uuid}/verify`, { body: { verified } });

  reports = () => this.request<{ data: ReportInfo[] }>('GET', 'reports');
  report = (key: string, query: Query) => this.request<Report>('GET', `reports/${key}`, { query });
  exportReport = (key: string, format: 'pdf' | 'xlsx', query: Query) => this.request<ArrayBuffer>('GET', `reports/${key}/export`, { query: { ...query, format }, raw: true, timeout: 60000 });
  photo = (uuid: string) => this.request<ArrayBuffer>('GET', `attachments/${uuid}/file`, { raw: true });

  push = async (deviceId: string, operations: PushOperation[]) => (await this.request<{ results: PushResult[] }>('POST', 'sync/push', { body: { device_id: deviceId, operations }, timeout: 45000 })).results;
  pull = (deviceId: string, cursor: number, limit: number) => this.request<PullPage>('GET', 'sync/pull', { query: { device_id: deviceId, cursor, limit }, timeout: 45000 });
  resolveConflict = async (uuid: string, keep: 'server' | 'client') => (await this.request<{ record: Fields }>('POST', `sync/conflicts/${uuid}/resolve`, { body: { keep } })).record;

  async uploadPhoto(photo: Attachment): Promise<Fields> {
    const form = new FormData();
    form.append('uuid', photo.uuid);
    form.append('subject_type', photo.subject_type);
    form.append('subject_uuid', photo.subject_uuid);
    form.append('captured_at', photo.captured_at);
    form.append('file', await this.options.photoFile(photo), `${photo.uuid}.jpg`);
    return this.request<Fields>('POST', 'attachments', { form, timeout: 90000 });
  }
}

function messageFor(status: number, message?: string): string {
  if (status === 401) return 'Your session ended. Sign in again.';
  if (status === 429) return 'Too many attempts. Wait a minute and try again.';
  if (status >= 500) return 'The server had a problem. Try again in a moment.';
  return message ?? 'The request was not accepted.';
}
