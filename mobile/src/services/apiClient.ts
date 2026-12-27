import { enqueueMutation, flushMutationQueue, loadCache, saveCache } from "./offlineQueue";

export class ApiError extends Error {
  status: number;
  code: string;
  isNetworkError: boolean;
  details?: unknown;

  constructor(
    message: string,
    status: number,
    code = "API_ERROR",
    isNetworkError = false,
    details?: unknown
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.isNetworkError = isNetworkError;
    this.details = details;
  }
}

export interface TokenStore {
  accessToken: string | null;
  refreshToken: string | null;
  onTokensUpdated?: (accessToken: string, refreshToken: string) => Promise<void> | void;
  onUnauthorized?: () => Promise<void> | void;
}

const DEFAULT_API_URL =
  (typeof process !== "undefined" && process.env?.EXPO_PUBLIC_API_URL) ||
  "http://localhost:8000/api/v1";

export class ApiClient {
  baseUrl: string;
  tokens: TokenStore = { accessToken: null, refreshToken: null };
  isOffline = false;
  private refreshingPromise: Promise<boolean> | null = null;

  constructor(baseUrl = DEFAULT_API_URL) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
  }

  setTokens(accessToken: string | null, refreshToken: string | null): void {
    this.tokens.accessToken = accessToken;
    this.tokens.refreshToken = refreshToken;
  }

  private async tryRefreshToken(): Promise<boolean> {
    if (!this.tokens.refreshToken) return false;
    if (this.refreshingPromise) return this.refreshingPromise;

    this.refreshingPromise = (async () => {
      try {
        const resp = await fetch(`${this.baseUrl}/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh_token: this.tokens.refreshToken }),
        });
        if (!resp.ok) return false;
        const data = (await resp.json()) as { access_token: string; refresh_token: string };
        this.tokens.accessToken = data.access_token;
        this.tokens.refreshToken = data.refresh_token;
        await this.tokens.onTokensUpdated?.(data.access_token, data.refresh_token);
        return true;
      } catch {
        return false;
      } finally {
        this.refreshingPromise = null;
      }
    })();

    return this.refreshingPromise;
  }

  async request<T>(
    path: string,
    options: {
      method?: "GET" | "POST" | "PATCH" | "DELETE";
      body?: unknown;
      auth?: boolean;
      cacheKey?: string;
      queueIfOffline?: boolean;
    } = {}
  ): Promise<T> {
    const method = options.method ?? "GET";
    const requiresAuth = options.auth ?? true;

    const executeFetch = async (): Promise<Response> => {
      const headers: Record<string, string> = {
        Accept: "application/json",
      };
      if (options.body !== undefined) {
        headers["Content-Type"] = "application/json";
      }
      if (requiresAuth && this.tokens.accessToken) {
        headers.Authorization = `Bearer ${this.tokens.accessToken}`;
      }
      return fetch(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
    };

    try {
      let response = await executeFetch();
      this.isOffline = false;

      if (response.status === 401 && requiresAuth && this.tokens.refreshToken) {
        const refreshed = await this.tryRefreshToken();
        if (refreshed) {
          response = await executeFetch();
        } else {
          await this.tokens.onUnauthorized?.();
        }
      }

      if (!response.ok) {
        let errCode = `HTTP_${response.status}`;
        let errMessage = `Request failed with status ${response.status}`;
        let details: unknown;
        try {
          const errJson = (await response.json()) as {
            error?: { code?: string; message?: string; details?: unknown };
            detail?: string;
          };
          if (errJson.error) {
            errCode = errJson.error.code ?? errCode;
            errMessage = errJson.error.message ?? errMessage;
            details = errJson.error.details;
          } else if (errJson.detail) {
            errMessage = String(errJson.detail);
          }
        } catch {
          // Ignore non-JSON error body
        }
        throw new ApiError(errMessage, response.status, errCode, false, details);
      }

      const data = (await response.json()) as T;
      if (method === "GET" && options.cacheKey) {
        await saveCache(options.cacheKey, data);
      }
      return data;
    } catch (err) {
      if (err instanceof ApiError) {
        throw err;
      }

      // Network / offline error handling
      this.isOffline = true;
      if (method === "GET" && options.cacheKey) {
        const cached = await loadCache<T>(options.cacheKey);
        if (cached) {
          return cached.data;
        }
      }
      if (method !== "GET" && options.queueIfOffline) {
        await enqueueMutation({ method, path, body: options.body });
        throw new ApiError(
          "You appear to be offline. This change has been queued and will sync when connectivity returns.",
          0,
          "OFFLINE_QUEUED",
          true
        );
      }
      throw new ApiError(
        "Unable to reach DayPilot AI server. Check your internet connection and retry.",
        0,
        "NETWORK_ERROR",
        true
      );
    }
  }

  async syncOfflineQueue(): Promise<{ synced: number; remaining: number }> {
    return flushMutationQueue(async (item) => {
      await this.request(item.path, {
        method: item.method,
        body: item.body,
        auth: true,
        queueIfOffline: false,
      });
    });
  }
}

export const apiClient = new ApiClient();
