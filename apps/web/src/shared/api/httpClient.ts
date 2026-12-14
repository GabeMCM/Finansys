import type {
  FinancialWarning,
  PaginatedEnvelope,
  PaginationMeta,
  RefreshResponse,
  SuccessEnvelope,
} from "@finance/contracts";
import { AppUiError, humanizeApiError } from "@/shared/errors/humanizeError.ts";

const API_BASE = "/api/v1";

type WarningsListener = (warnings: FinancialWarning[]) => void;
type UnauthorizedListener = () => void;

class ApiSessionState {
  private accessToken: string | null = null;
  private organizationId: string | null = null;
  private refreshPromise: Promise<string | null> | null = null;
  private warningsListeners = new Set<WarningsListener>();
  private unauthorizedListeners = new Set<UnauthorizedListener>();

  getAccessToken(): string | null {
    return this.accessToken;
  }

  getOrganizationId(): string | null {
    return this.organizationId;
  }

  setSession(accessToken: string | null, organizationId: string | null): void {
    this.accessToken = accessToken;
    this.organizationId = organizationId;
  }

  clearSession(): void {
    this.accessToken = null;
    this.organizationId = null;
  }

  onWarnings(listener: WarningsListener): () => void {
    this.warningsListeners.add(listener);
    return () => {
      this.warningsListeners.delete(listener);
    };
  }

  emitWarnings(warnings: FinancialWarning[] | undefined): void {
    if (!warnings || warnings.length === 0) return;
    for (const listener of this.warningsListeners) {
      listener(warnings);
    }
  }

  onUnauthorized(listener: UnauthorizedListener): () => void {
    this.unauthorizedListeners.add(listener);
    return () => {
      this.unauthorizedListeners.delete(listener);
    };
  }

  notifyUnauthorized(): void {
    this.clearSession();
    for (const listener of this.unauthorizedListeners) {
      listener();
    }
  }

  async singleFlightRefresh(): Promise<string | null> {
    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    this.refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/refresh`, {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
          },
        });
        if (!res.ok) {
          this.clearSession();
          return null;
        }
        const json = (await res.json()) as SuccessEnvelope<RefreshResponse>;
        this.accessToken = json.data.accessToken;
        this.organizationId = json.data.activeOrganization.id;
        return this.accessToken;
      } catch {
        return null;
      } finally {
        this.refreshPromise = null;
      }
    })();

    return this.refreshPromise;
  }
}

export const sessionState = new ApiSessionState();

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  idempotencyKey?: string;
  skipAuthRefresh?: boolean;
  isMultipart?: boolean;
}

function buildUrl(
  path: string,
  query?: Record<string, string | number | boolean | undefined | null>,
): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${API_BASE}${normalizedPath}`;
  if (!query) return url;

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") {
      params.set(key, String(value));
    }
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

async function parseErrorResponse(res: Response): Promise<AppUiError> {
  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  const humanized = humanizeApiError(payload);
  return new AppUiError(humanized.message, {
    code: humanized.code,
    fieldErrors: humanized.fieldErrors,
    isAuthRequired: res.status === 401,
    isForbidden: res.status === 403,
  });
}

async function executeFetch(
  path: string,
  options: RequestOptions,
  retried = false,
): Promise<Response> {
  const headers = new Headers();
  const token = sessionState.getAccessToken();
  const orgId = sessionState.getOrganizationId();

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (orgId) {
    headers.set("X-Organization-Id", orgId);
  }
  if (options.idempotencyKey) {
    headers.set("Idempotency-Key", options.idempotencyKey);
  }

  let bodyPayload: BodyInit | undefined;
  if (options.body !== undefined) {
    if (options.isMultipart && options.body instanceof FormData) {
      bodyPayload = options.body;
    } else {
      headers.set("Content-Type", "application/json");
      bodyPayload = JSON.stringify(options.body);
    }
  }

  let res: Response;
  try {
    res = await fetch(buildUrl(path, options.query), {
      method: options.method ?? "GET",
      credentials: "include",
      headers,
      body: bodyPayload,
    });
  } catch {
    throw new AppUiError(
      "Não foi possível conectar ao serviço financeiro neste momento. Verifique sua conexão e tente novamente.",
    );
  }

  if (res.status === 401 && !retried && !options.skipAuthRefresh) {
    const newToken = await sessionState.singleFlightRefresh();
    if (newToken) {
      return executeFetch(path, options, true);
    }
    sessionState.notifyUnauthorized();
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  return res;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<{
  data: T;
  warnings: FinancialWarning[];
  pagination?: PaginationMeta;
}> {
  const res = await executeFetch(path, options);
  if (res.status === 204) {
    return { data: undefined as T, warnings: [] };
  }

  const envelope = (await res.json()) as SuccessEnvelope<T> & {
    pagination?: PaginationMeta;
  };
  const warnings = envelope.meta?.warnings ?? [];
  sessionState.emitWarnings(warnings);
  return {
    data: envelope.data,
    warnings,
    pagination: envelope.pagination,
  };
}

export async function apiPaginatedRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<{ data: T[]; pagination: PaginationMeta; warnings: FinancialWarning[] }> {
  const res = await executeFetch(path, options);
  const envelope = (await res.json()) as PaginatedEnvelope<T>;
  const warnings = envelope.meta?.warnings ?? [];
  sessionState.emitWarnings(warnings);
  return {
    data: envelope.data,
    pagination: envelope.pagination,
    warnings,
  };
}

export async function apiDownloadBlob(path: string): Promise<Blob> {
  const res = await executeFetch(path, { method: "GET" });
  return res.blob();
}

export async function apiRequestTextDownload(
  path: string,
  options: RequestOptions = {},
): Promise<{ content: string; filename: string | null }> {
  const res = await executeFetch(path, options);
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const filename = match?.[1] ?? null;
  const content = await res.text();
  return { content, filename };
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
