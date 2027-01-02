# Observe page

- **Fleet right now.** Nodes ready as a stat card (amber when a node needs a look), Fleet CPU and Fleet memory cards with a trend and a small chart from the controller's own history (the same cards as the dashboard, with the same range picker and the same "no new readings" rule when a fleet has gone quiet), the state ring, the ready-nodes line for this visit, and the per-node list with status badges.
- **Live metrics (Netdata).** Average CPU, average memory, network in and network out are stat cards, coloured by load (green below 70%, amber to 90%, red above). Only machines with a current reading count: one that reports an error, or whose newest point is over five minutes old, is left out of the averages and totals, and the card says how many counted ("across 2 of 3 machines"). With none counted the card shows a dash and says so, never 0. A machine's own card shows "no new readings. Last was 99%, 30 min ago" instead of the old value. The area charts are unchanged.
- **Left as text on purpose.** The three signals, the tools you connect (their addresses are saved in this browser) and the setup recipes are explanations and copy-paste configuration, not data.

The dashboard and this page share `src/observability/FleetSummary.tsx`.
