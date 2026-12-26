import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Gender, Me } from "@photrail/shared";
import * as api from "@/api";

type AuthMode = "login" | "register";

interface LoginInput {
  email: string;
  password: string;
}

interface RegisterInput {
  email: string;
  username: string;
  password: string;
  displayName?: string;
  gender?: Gender;
}

interface AuthContextValue {
  user: Me | null;
  loading: boolean;
  isAuthenticated: boolean;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => void;
  refresh: () => Promise<void>;
  setUser: (user: Me | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();

  useEffect(() => {
    let active = true;
    const token = api.getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .fetchMe()
      .then(({ user: me }) => {
        if (active) setUser(me);
      })
      .catch(() => {
        api.setToken(null);
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const finishAuth = useCallback(
    (token: string, me: Me) => {
      api.setToken(token);
      setUser(me);
      queryClient.clear();
    },
    [queryClient],
  );

  const login = useCallback(
    async (input: LoginInput) => {
      const res = await api.login(input);
      finishAuth(res.token, res.user);
    },
    [finishAuth],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const res = await api.register(input);
      finishAuth(res.token, res.user);
    },
    [finishAuth],
  );

  const logout = useCallback(() => {
    api.setToken(null);
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  const refresh = useCallback(async () => {
    if (!api.getToken()) return;
    const { user: me } = await api.fetchMe();
    setUser(me);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      isAuthenticated: Boolean(user),
      login,
      register,
      logout,
      refresh,
      setUser,
    }),
    [user, loading, login, register, logout, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

export type { AuthMode };
