import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { login as apiLogin, onSignedOutElsewhere, refreshSession, session } from "@/api/client";
import { clearGeneratedSecrets } from "@/lib/sessionSecrets";
import type { Role, User } from "@/api/types";

const RANK: Record<Role, number> = { viewer: 0, operator: 1, admin: 2 };

interface AuthState {
  user: User | null;
  loading: boolean;
  /** The controller could not be reached to restore the session; it is kept and retried. */
  retrying: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  /** True when the signed-in user has at least the given role. */
  can: (min: Role) => boolean;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);

  const queryClient = useQueryClient();

  // Drop cached API data too, so the next user never sees the previous user's nodes/GPIO.
  const logout = useCallback(() => {
    session.clear(); queryClient.clear(); clearGeneratedSecrets(); setUser(null);
    setRetrying(false); setLoading(false); // also ends the "can't be reached" screen if this tab was retrying
  }, [queryClient]);

  useEffect(() => {
    session.onLost(logout);
    const stopWatching = onSignedOutElsewhere(logout); // another tab signed out: this one must not keep the session
    // Restore a session from the stored refresh token, if any. If the controller
    // cannot be reached (restarting, offline), keep the token and try again with
    // backoff rather than showing the login page.
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const restore = (attempt: number) => {
      void refreshSession().then((pair) => {
        if (cancelled) return;
        if (!pair && session.retrying) {
          setRetrying(true);
          timer = setTimeout(() => restore(attempt + 1), Math.min(30_000, 2000 * 2 ** attempt));
          return;
        }
        setRetrying(false);
        setUser(pair?.user ?? null);
        setLoading(false);
      });
    };
    restore(0);
    return () => { cancelled = true; clearTimeout(timer); stopWatching(); };
  }, [logout]);

  const value = useMemo<AuthState>(() => ({
    user, loading, retrying, logout,
    login: async (u, p) => setUser(await apiLogin(u, p)),
    can: (min) => !!user && RANK[user.role] >= RANK[min],
  }), [user, loading, retrying, logout]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used inside AuthProvider");
  return v;
}
