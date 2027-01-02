# The node page

The Overview tab of a node starts with four cards from the controller's own history: **CPU**, **Memory**, **Disk** and **Temperature**.

- CPU and memory show the latest reading, a small chart of the last hour, and how far it moved in percentage points (an arrow; for CPU and memory, down is the good direction). Colours turn amber from 70% and red from 90%.
- Disk is the root filesystem, with a bar that turns amber at 80% and red at 95%.
- Temperature turns amber from 65 °C and red from 80 °C, when a Raspberry Pi slows itself down.
- Viewers see CPU and memory only. Disk and temperature are for operators and admins.
- When the controller can't reach the node's agent, the cards say "Not reachable" and the Live metrics card says why and when the node last answered. When readings have not started yet they say "Collecting readings".
- History is kept in the controller's memory for about a day and starts again when the controller restarts. Only the node serving the fleet keeps it.

Below the cards are the details (address, model, memory, versions, last seen as an age with the exact time), the live metrics charts, cluster assignment and GPIO, as before.

## Quiet nodes

A reading is shown as current only while the node's agent answers and the newest point is at most five minutes old. Otherwise the card is muted, has no arrow or colour band, and says "No new readings. Last was 40%, 12 min ago". The fleet cards on the dashboard follow the same five-minute rule.

## Tabs

The node page is split by task. Each tab has its own address, so a link or a reload opens the same view:

| Tab | Address | Sections |
| --- | --- | --- |
| Overview | `/nodes/:id` | Usage cards, details, history, cluster, GPIO |
| Software | `/nodes/:id/software` | Services, Updates, Processes, Jobs, Logs, Files, Modules, Kernel, Language |
| Storage | `/nodes/:id/storage` | Storage, Memory |
| Network | `/nodes/:id/network` | Time and DNS, Names, Firewall |
| Security | `/nodes/:id/security` | SSH, Security, Access control, Users, Certificates |
| Hardware | `/nodes/:id/hardware` | Sensors, Devices, Boot, Firmware, Power |

- A tab with more than one section shows them as a second row of buttons. The section is in the address as `?s=Names`; the first section needs no query.
- Every section of the old System view is in exactly one tab (`src/nodes/tabs.ts`, tested). Who may open a section is unchanged: operators see Storage, Services, Updates, Time and DNS and Sensors; admins see all; viewers see the Overview only.
- An unknown tab, or one the signed-in role cannot open, goes to the Overview.
- The Operating system card (system, hostname, architecture, packages, when it was read, with Refresh) is on the Overview, for operators and admins, and is not repeated on the system tabs. A network-boot warning and what the read could not see stay at the top of the system tabs, since they matter when changing things. Each section still loads only when it is selected.
- Leaving a section or tab with text typed and not saved asks first; see `docs/unsaved-changes.md`.

## Searching and sorting the long lists
The Users, Scheduled jobs (systemd timers and cron) and Devices (USB and PCI) sections use the shared `DataGrid` (`@/components/display`): a search box, filters (user state and shell; timer state; cron user; device class and driver), a sort choice with a reverse button, and paging. Each list opens in the order the node gave it (users by user id, timers by next run, cron by file, devices by port or address). The users list keeps its per-user actions; the grid takes a `renderRow` function for lists whose rows hold forms. Those rows all stay mounted and a row that a search, filter or page leaves out is only hidden, so text typed into it is kept and leaving the page still asks about it. The search and filter fields are not edits, so they never trigger the unsaved-changes question.

## Readings that have stopped
The history charts under Live metrics follow the same rule as the cards above them (#212). A series whose newest point is more than five minutes old, or any series while the node's agent is unreachable or rejected, is muted and says "No new readings. Last was 59%, 20 min ago". The chart of the past stays, since it is still worth seeing, but the number is never shown as current. Each series is judged on its own.
