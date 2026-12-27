import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import { apiClient } from "../services/apiClient";
import { daypilotApi } from "../services/daypilotApi";
import type { UserProfile } from "../types/api";

const ACCESS_KEY = "daypilot_access_token";
const REFRESH_KEY = "daypilot_refresh_token";

async function secureSet(key: string, value: string): Promise<void> {
  if (Platform.OS === "web") {
    localStorage.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function secureGet(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    return localStorage.getItem(key);
  }
  return SecureStore.getItemAsync(key);
}

async function secureDelete(key: string): Promise<void> {
  if (Platform.OS === "web") {
    localStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

interface AuthContextValue {
  user: UserProfile | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName: string, timezone: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const clearSession = useCallback(async () => {
    apiClient.setTokens(null, null);
    await secureDelete(ACCESS_KEY);
    await secureDelete(REFRESH_KEY);
    setUser(null);
  }, []);

  const persistTokens = useCallback(async (access: string, refresh: string) => {
    apiClient.setTokens(access, refresh);
    await secureSet(ACCESS_KEY, access);
    await secureSet(REFRESH_KEY, refresh);
  }, []);

  const refreshProfile = useCallback(async () => {
    const profile = await daypilotApi.getMe();
    setUser(profile);
  }, []);

  useEffect(() => {
    apiClient.tokens.onTokensUpdated = persistTokens;
    apiClient.tokens.onUnauthorized = clearSession;

    (async () => {
      try {
        const [access, refresh] = await Promise.all([
          secureGet(ACCESS_KEY),
          secureGet(REFRESH_KEY),
        ]);
        if (access && refresh) {
          apiClient.setTokens(access, refresh);
          const profile = await daypilotApi.getMe();
          setUser(profile);
        }
      } catch {
        await clearSession();
      } finally {
        setIsLoading(false);
      }
    })();
  }, [clearSession, persistTokens]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await daypilotApi.login({ email, password });
      await persistTokens(res.access_token, res.refresh_token);
      const profile = await daypilotApi.getMe();
      setUser(profile);
    },
    [persistTokens]
  );

  const register = useCallback(
    async (email: string, password: string, displayName: string, timezone: string) => {
      const res = await daypilotApi.register({
        email,
        password,
        display_name: displayName,
        timezone,
      });
      await persistTokens(res.access_token, res.refresh_token);
      const profile = await daypilotApi.getMe();
      setUser(profile);
    },
    [persistTokens]
  );

  const logout = useCallback(async () => {
    try {
      await daypilotApi.logout(apiClient.tokens.refreshToken);
    } catch {
      // Clear local session even if server is unreachable
    } finally {
      await clearSession();
    }
  }, [clearSession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: Boolean(user),
        login,
        register,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
