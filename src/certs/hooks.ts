import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import type { CaInfo, CertRequest } from "@/api/types";

export const useCa = () => useQuery({ queryKey: ["ca"], queryFn: () => api.get<CaInfo>("/ca") });

export const useCertRequests = (enabled: boolean) =>
  useQuery({
    queryKey: ["ca", "requests"],
    queryFn: () => api.get<{ requests: CertRequest[] }>("/ca/requests"),
    enabled,
    refetchInterval: 10_000,
  });

export function useCaMutations() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["ca"] });
  return {
    create: useMutation({ mutationFn: () => api.post<CaInfo>("/ca", {}), onSuccess: refresh }),
    approve: useMutation({ mutationFn: (id: string) => api.post<CertRequest>(`/ca/requests/${id}/approve`, {}), onSuccess: refresh }),
    deny: useMutation({ mutationFn: (id: string) => api.post<CertRequest>(`/ca/requests/${id}/deny`, {}), onSuccess: refresh }),
  };
}
