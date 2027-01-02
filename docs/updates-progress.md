# Update progress on the Updates page

The card for an update that is going, or the last one, now shows how far it has got. Nothing else on the page changed.

- **Whole update.** One bar and "N of M nodes finished". A node is finished only when it was updated and is still updated (a node let go after its update counts). A node that was skipped, is being rolled back or was rolled back is not finished and adds nothing to the bar, so an update with one skipped node tops out below 100%. The bar is red if a node failed, green only when the update is finished and every node is done, amber when it was stopped (the caption then says "update stopped") or finished with nodes that are not updated, and cyan while it goes.
- **Counts.** done, updating, failed and waiting always; rolling back, rolled back and skipped when there are any. Each node is in exactly one. While an update is paused nothing is "updating". The states follow the same order as the node's own line, so the words and the counts agree.
- **Each node.** A small bar beside its line: green when done, cyan while it is the node being updated, red when it stopped on an error, amber while it is being rolled back, grey otherwise (waiting, skipped, rolled back).

Every action stays: Pause after this node, Resume, Skip this node, Stop the update, Roll back and Keep as it is, each with its confirmation, and the whole-cluster rollback card. The words the controller's browser test waits for ("Done", "Stopped", "Rolled back", "Paused", "Finished", "Update of <cluster>", "Updating: ...") are unchanged, and the counts are written as "2 done" so they never read as one of them on their own.
