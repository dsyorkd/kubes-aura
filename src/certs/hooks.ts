import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import type { CaInfo, CertRequest } from "@/api/types";
import type { IssuedList } from "./ServiceCerts";

export const useCa = () => useQuery({ queryKey: ["ca"], queryFn: () => api.get<CaInfo>("/ca") });

export const useCertRequests = (enabled: boolean) =>
  useQuery({
    queryKey: ["ca", "requests"],
    queryFn: () => api.get<{ requests: CertRequest[] }>("/ca/requests"),
    enabled,
    refetchInterval: 10_000,
  });

/** Every certificate issued from here, with days left. One query key, shared by the summary, the list and Replace the authority. */
export const useIssuedCerts = () => useQuery({ queryKey: ["ca", "issued"], queryFn: () => api.get<IssuedList>("/ca/issued") });

export function useCaMutations() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["ca"] });
  return {
    create: useMutation({ mutationFn: () => api.post<CaInfo>("/ca", {}), onSuccess: refresh }),
    approve: useMutation({ mutationFn: (id: string) => api.post<CertRequest>(`/ca/requests/${id}/approve`, {}), onSuccess: refresh }),
    deny: useMutation({ mutationFn: (id: string) => api.post<CertRequest>(`/ca/requests/${id}/deny`, {}), onSuccess: refresh }),
  };
}
