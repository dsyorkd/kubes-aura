import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { login as apiLogin, refreshSession, session } from "@/api/client";
import type { Role, User } from "@/api/types";

const RANK: Record<Role, number> = { viewer: 0, operator: 1, admin: 2 };

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  /** True when the signed-in user has at least the given role. */
  can: (min: Role) => boolean;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => { session.clear(); setUser(null); }, []);

  useEffect(() => {
    session.onLost(logout);
    // Restore a session from the stored refresh token, if any.
    refreshSession().then((pair) => setUser(pair?.user ?? null)).finally(() => setLoading(false));
  }, [logout]);

  const value = useMemo<AuthState>(() => ({
    user, loading, logout,
    login: async (u, p) => setUser(await apiLogin(u, p)),
    can: (min) => !!user && RANK[user.role] >= RANK[min],
  }), [user, loading, logout]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used inside AuthProvider");
  return v;
}
