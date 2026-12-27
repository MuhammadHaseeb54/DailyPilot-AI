import { ApiClient, ApiError } from "../src/services/apiClient";
import {
  clearOfflineQueue,
  getQueuedMutations,
  setOfflineStorageAdapter,
} from "../src/services/offlineQueue";

describe("ApiClient authentication, caching, and offline queue behavior", () => {
  const store = new Map<string, string>();

  beforeEach(async () => {
    store.clear();
    setOfflineStorageAdapter({
      async getItem(k) {
        return store.get(k) ?? null;
      },
      async setItem(k, v) {
        store.set(k, v);
      },
      async removeItem(k) {
        store.delete(k);
      },
    });
    await clearOfflineQueue();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("caches GET responses and returns cached data when offline", async () => {
    const client = new ApiClient("http://localhost:8000/api/v1");
    client.setTokens("access-1", "refresh-1");

    const fetchMock = jest
      .spyOn(global, "fetch")
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => [{ id: "t1", title: "Study ML" }],
      } as Response)
      .mockRejectedValueOnce(new TypeError("Network request failed"));

    const onlineTasks = await client.request<Array<{ id: string; title: string }>>("/tasks", {
      cacheKey: "tasks:all",
    });
    expect(onlineTasks).toHaveLength(1);
    expect(client.isOffline).toBe(false);

    // Offline fallback returns cached payload
    const cachedTasks = await client.request<Array<{ id: string; title: string }>>("/tasks", {
      cacheKey: "tasks:all",
    });
    expect(cachedTasks[0].title).toBe("Study ML");
    expect(client.isOffline).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("queues offline mutations and replays them when connectivity is restored", async () => {
    const client = new ApiClient("http://localhost:8000/api/v1");
    client.setTokens("access-1", "refresh-1");

    jest
      .spyOn(global, "fetch")
      .mockRejectedValueOnce(new TypeError("Offline"))
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ id: "t2", title: "Offline Task" }),
      } as Response);

    await expect(
      client.request("/tasks", {
        method: "POST",
        body: { title: "Offline Task" },
        queueIfOffline: true,
      })
    ).rejects.toMatchObject({ code: "OFFLINE_QUEUED", isNetworkError: true });

    const queued = await getQueuedMutations();
    expect(queued).toHaveLength(1);
    expect(queued[0].path).toBe("/tasks");

    const syncRes = await client.syncOfflineQueue();
    expect(syncRes).toEqual({ synced: 1, remaining: 0 });
    expect(await getQueuedMutations()).toHaveLength(0);
  });

  it("rotates JWT token automatically on 401 and retries original request", async () => {
    const client = new ApiClient("http://localhost:8000/api/v1");
    client.setTokens("expired-access", "valid-refresh");

    const onUpdated = jest.fn();
    client.tokens.onTokensUpdated = onUpdated;

    jest
      .spyOn(global, "fetch")
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ error: { code: "INVALID_TOKEN", message: "Expired" } }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ access_token: "fresh-access", refresh_token: "fresh-refresh" }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ id: "u1", email: "pilot@daypilot.ai" }),
      } as Response);

    const profile = await client.request<{ email: string }>("/users/me");
    expect(profile.email).toBe("pilot@daypilot.ai");
    expect(onUpdated).toHaveBeenCalledWith("fresh-access", "fresh-refresh");
    expect(client.tokens.accessToken).toBe("fresh-access");
  });

  it("propagates structured backend API errors cleanly", async () => {
    const client = new ApiClient("http://localhost:8000/api/v1");
    jest.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: false,
      status: 403,
      json: async () => ({
        error: { code: "FORBIDDEN", message: "Access denied" },
      }),
    } as Response);

    try {
      await client.request("/tasks/private");
      fail("Expected ApiError");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).status).toBe(403);
      expect((err as ApiError).code).toBe("FORBIDDEN");
    }
  });
});
