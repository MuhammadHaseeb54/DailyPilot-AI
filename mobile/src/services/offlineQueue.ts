/**
 * Offline read-through cache and pending mutation queue (Section 10.3 & 17).
 * Allows viewing cached tasks/schedules offline and queuing task creations or
 * check-ins to sync automatically when connectivity returns.
 */

export interface StorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const memoryFallback = new Map<string, string>();

const defaultMemoryStorage: StorageAdapter = {
  async getItem(key: string) {
    return memoryFallback.get(key) ?? null;
  },
  async setItem(key: string, value: string) {
    memoryFallback.set(key, value);
  },
  async removeItem(key: string) {
    memoryFallback.delete(key);
  },
};

let activeStorage: StorageAdapter | null = null;

function getStorage(): StorageAdapter {
  if (activeStorage) return activeStorage;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const asyncStorage = require("@react-native-async-storage/async-storage").default;
    if (asyncStorage && typeof asyncStorage.getItem === "function") {
      activeStorage = asyncStorage as StorageAdapter;
      return activeStorage;
    }
  } catch {
    // Fall back to in-memory storage in Node/Jest environments
  }
  activeStorage = defaultMemoryStorage;
  return activeStorage;
}

export function setOfflineStorageAdapter(adapter: StorageAdapter): void {
  activeStorage = adapter;
}

export interface QueuedMutation {
  id: string;
  method: "POST" | "PATCH" | "DELETE";
  path: string;
  body?: unknown;
  createdAt: string;
}

const QUEUE_KEY = "daypilot:offline_queue:v1";
const CACHE_PREFIX = "daypilot:cache:v1:";

export async function saveCache<T>(key: string, data: T): Promise<void> {
  const storage = getStorage();
  await storage.setItem(
    `${CACHE_PREFIX}${key}`,
    JSON.stringify({ savedAt: new Date().toISOString(), data })
  );
}

export async function loadCache<T>(key: string): Promise<{ savedAt: string; data: T } | null> {
  const storage = getStorage();
  const raw = await storage.getItem(`${CACHE_PREFIX}${key}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as { savedAt: string; data: T };
  } catch {
    return null;
  }
}

export async function getQueuedMutations(): Promise<QueuedMutation[]> {
  const storage = getStorage();
  const raw = await storage.getItem(QUEUE_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as QueuedMutation[];
  } catch {
    return [];
  }
}

export async function enqueueMutation(
  mutation: Omit<QueuedMutation, "id" | "createdAt">
): Promise<QueuedMutation> {
  const storage = getStorage();
  const existing = await getQueuedMutations();
  const item: QueuedMutation = {
    ...mutation,
    id: `mut_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
  };
  existing.push(item);
  await storage.setItem(QUEUE_KEY, JSON.stringify(existing));
  return item;
}

export async function flushMutationQueue(
  executor: (item: QueuedMutation) => Promise<void>
): Promise<{ synced: number; remaining: number }> {
  const storage = getStorage();
  const queue = await getQueuedMutations();
  if (queue.length === 0) return { synced: 0, remaining: 0 };

  const remaining: QueuedMutation[] = [];
  let synced = 0;

  for (const item of queue) {
    try {
      await executor(item);
      synced += 1;
    } catch {
      remaining.push(item);
    }
  }

  await storage.setItem(QUEUE_KEY, JSON.stringify(remaining));
  return { synced, remaining: remaining.length };
}

export async function clearOfflineQueue(): Promise<void> {
  const storage = getStorage();
  await storage.removeItem(QUEUE_KEY);
}
