# Observe page

- **Fleet right now.** Nodes ready as a stat card (amber when a node needs a look), Fleet CPU and Fleet memory cards with a trend and a small chart from the controller's own history (the same cards as the dashboard, with the same range picker and the same "no new readings" rule when a fleet has gone quiet), CPU and memory by node as bar charts (below), the state ring, the ready-nodes line for this visit, and the per-node list with status badges.
- **Live metrics (Netdata).** Average CPU, average memory, network in and network out are stat cards, coloured by load (green below 70%, amber to 90%, red above). Only machines with a current reading count: one that reports an error, or whose newest point is over five minutes old, is left out of the averages and totals, and the card says how many counted ("across 2 of 3 machines"). With none counted the card shows a dash and says so, never 0. A machine's own card shows "no new readings. Last was 99%, 30 min ago" instead of the old value. The area charts are unchanged.
- **Left as text on purpose.** The three signals, the tools you connect (their addresses are saved in this browser) and the setup recipes are explanations and copy-paste configuration, not data.

The dashboard and this page share `src/observability/FleetSummary.tsx`.

## CPU and memory by node
Two bar charts compare every node, busiest first, from the last reading the controller already holds. One request (`GET /metrics/nodes`) covers all nodes; the page never asks per node.

- A node counts as current by the node page's rule: its agent is not unreachable or rejected and its newest reading is at most five minutes old.
- A node with nothing current is not drawn. A line under the charts says "No new readings. Last was CPU 42%, memory 60%, 20 min ago", or "No readings yet". It never shows as a zero bar; a real 0% is drawn.
- A controller without that route (older than pi-controller #512) gives an error, and the charts are left out.
