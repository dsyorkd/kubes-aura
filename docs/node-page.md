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
