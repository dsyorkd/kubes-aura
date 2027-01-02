import { StatCard } from "@/components/display";
import { useCertRequests, useIssuedCerts } from "./hooks";
import { certCounts, requestCounts } from "./summary";

/**
 * Four numbers at the top of the page: requests waiting for a decision, certificates issued, those inside the warning window
 * and those already expired. A card whose request failed is left out, and the lists below still say everything.
 */
export default function CertKpis() {
  const reqs = useCertRequests(true);
  const issued = useIssuedCerts();
  const waiting = reqs.data ? requestCounts(reqs.data.requests ?? []).pending : undefined;
  const c = issued.data ? certCounts(issued.data.certificates, issued.data.warn_days) : undefined;
  const loading = (reqs.isLoading || issued.isLoading) ? "Loading" : undefined;
  if (reqs.error && issued.error) return null;
  return (
    <section aria-label="Certificates at a glance" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {!reqs.error && <StatCard label="Waiting for you" value={waiting ?? "–"} tone={waiting === undefined ? "muted" : waiting > 0 ? "warn" : "ok"}
        hint={loading ?? (waiting ? "requests to approve or deny" : "no requests waiting")} />}
      {!issued.error && <>
        <StatCard label="Certificates" value={c?.total ?? "–"} tone={c ? undefined : "muted"}
          hint={loading ?? (c && c.unknown > 0 ? `${c.unknown} with no readable expiry` : c && c.nextDays !== undefined ? (c.nextDays < 1 ? "next one expires within a day" : `next one expires in ${c.nextDays} days`) : "issued from here")} />
        <StatCard label="Expiring soon" value={c?.soon ?? "–"} tone={c ? (c.soon > 0 ? "warn" : "ok") : "muted"}
          hint={loading ?? `within ${issued.data?.warn_days ?? 30} days`} />
        <StatCard label="Expired" value={c?.expired ?? "–"} tone={c ? (c.expired > 0 ? "bad" : "ok") : "muted"}
          hint={loading ?? (c && c.expired > 0 ? "reissue these" : "none")} />
      </>}
    </section>
  );
}
