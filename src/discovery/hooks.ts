import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import type { DnsSdStatus, UnifiStatus } from "@/api/types";

const DNS = "/discovery/dns-sd";

export const useDnsSd = () =>
  useQuery({ queryKey: ["dnssd"], queryFn: () => api.get<DnsSdStatus>(DNS), refetchInterval: 15_000 });

export function useDnsSdMutations() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["dnssd"] });
  return {
    save: useMutation({ mutationFn: (b: { domain: string; serve: boolean }) => api.put<{ domain: string; serve: boolean }>(DNS, b), onSuccess: refresh }),
    applyUnifi: useMutation({ mutationFn: () => api.post<{ added: unknown[] }>(`${DNS}/router/unifi`), onSuccess: refresh }),
    removeUnifi: useMutation({ mutationFn: () => api.del<void>(`${DNS}/router/unifi`), onSuccess: refresh }),
    /** Lets Pi Controller write to UniFi. The saved address and key are kept as they are. */
    allowUnifiChanges: useMutation({
      mutationFn: (u: UnifiStatus) => api.put<UnifiStatus>("/network/integrations/unifi", { url: u.url, insecure_tls: u.insecure_tls, allow_changes: true }),
      onSuccess: () => { refresh(); qc.invalidateQueries({ queryKey: ["network", "unifi"] }); },
    }),
  };
}
