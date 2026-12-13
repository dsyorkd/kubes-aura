import type { ReactNode } from "react";
import type { Role } from "@/api/types";
import { useAuth } from "@/auth/AuthContext";

/** Renders children only for users with at least `min` role; mirrors the backend's role rules. */
export default function RequireRole({ min, children }: { min: Role; children: ReactNode }) {
  const { can } = useAuth();
  if (can(min)) return <>{children}</>;
  return (
    <div role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
      You need the {min} role to do this.
    </div>
  );
}
