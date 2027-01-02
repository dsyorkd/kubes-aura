# Update progress on the Updates page

The card for an update that is going, or the last one, now shows how far it has got. Nothing else on the page changed.

- **Whole update.** One bar and "N of M nodes finished". Each node counts by its share of the eleven steps the controller goes through, so the bar moves while a node is being updated. A skipped, rolled back or let-go node counts as complete. The bar is red if any node failed, green once the update is finished, cyan otherwise.
- **Counts.** done, updating, failed, waiting, and set aside (skipped, rolled back or let go) when there are any. While an update is paused nothing is "updating".
- **Each node.** A small bar beside its line: green when done, cyan while it is the node being updated, red when it stopped on an error, grey otherwise.

Every action stays: Pause after this node, Resume, Skip this node, Stop the update, Roll back and Keep as it is, each with its confirmation, and the whole-cluster rollback card. The words the controller's browser test waits for ("Done", "Stopped", "Rolled back", "Paused", "Finished", "Update of <cluster>", "Updating: ...") are unchanged, and the counts are written as "2 done" so they never read as one of them on their own.
