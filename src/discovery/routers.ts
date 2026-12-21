/** Router types we can give step-by-step instructions for. */
export interface RouterKind { id: string; label: string }

export const ROUTERS: RouterKind[] = [
  { id: "unifi", label: "UniFi (by hand)" },
  { id: "dnsmasq", label: "OpenWrt or GL.iNet" },
  { id: "pihole", label: "Pi-hole" },
  { id: "opnsense", label: "OPNsense or pfSense" },
  { id: "unbound", label: "Unbound" },
  { id: "other", label: "Something else" },
];

export interface RouterGuide { steps: string[]; snippet?: string }

/** The default fleet domain: home.arpa is reserved for home networks (RFC 8375), unlike .local, which is mDNS. */
export const DEFAULT_DOMAIN = "fleet.home.arpa";

const ips = (list: string[]) => (list.length ? list : ["<node address>"]);

/**
 * What to do on a router that Pi Controller cannot configure itself. Every
 * guide forwards only the fleet domain: the router stays everyone's resolver,
 * so if the nodes go off, only lookups under this domain fail.
 */
export function routerGuide(kind: string, domain: string, forwarders: string[]): RouterGuide {
  const addrs = ips(forwarders);
  switch (kind) {
    case "unifi":
      return {
        steps: [
          "In the UniFi Network app, open the DNS policies (under the Policy Table; menu names change between versions).",
          `Add a "Forward Domain" policy for ${domain}.`,
          `Point it at ${addrs[0]}. Add one more policy per extra node so one node being off changes nothing: ${addrs.slice(1).join(", ") || "none listed yet"}.`,
        ],
      };
    case "dnsmasq":
      return {
        steps: [
          "SSH into the router and run these commands. They add one forwarding line per node and restart DNS.",
        ],
        snippet: [
          ...addrs.map((a) => `uci add_list dhcp.@dnsmasq[0].server='/${domain}/${a}'`),
          "uci commit dhcp && /etc/init.d/dnsmasq restart",
        ].join("\n"),
      };
    case "pihole":
      return {
        steps: [
          "Pi-hole v6: open Settings, All settings, Miscellaneous, and add these lines to the dnsmasq lines list. Older Pi-hole: save them in /etc/dnsmasq.d/05-fleet.conf.",
          "Then restart DNS (pihole restartdns). Ordinary lookups still go through Pi-hole as before.",
        ],
        snippet: addrs.map((a) => `server=/${domain}/${a}`).join("\n"),
      };
    case "opnsense":
      return {
        steps: [
          `OPNsense: Services, Unbound DNS, Query Forwarding, add ${domain} with each node's address. pfSense: Services, DNS Resolver, Domain Overrides, add ${domain} with each node's address.`,
          `Nodes to use: ${addrs.join(", ")}.`,
        ],
      };
    case "unbound":
      return {
        steps: ["Add this to your Unbound config and reload it."],
        snippet: [`forward-zone:`, `  name: "${domain}."`, ...addrs.map((a) => `  forward-addr: ${a}`)].join("\n"),
      };
    default:
      return {
        steps: [
          `Find your router's "conditional forwarding", "domain override" or "forward zone" setting.`,
          `Forward only ${domain} to ${addrs.join(" and ")}. Leave every other lookup with your normal DNS.`,
          "Do not make a node your router's main DNS server.",
        ],
      };
  }
}

/** The command that shows whether a machine can see the nodes through DNS. */
export const checkCommand = (domain: string) => `dig +short PTR _pi-controller._tcp.${domain}`;
