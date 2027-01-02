# Changing a cluster's networking from the Network page

Admins can block traffic into a namespace of a running cluster from the Network page. The controller does the work; its steps, limits and rollback rules are in the controller's `docs/network-changes.md`.

**Where.** Click a cluster on the Network page. Under its numbers, **Block traffic into a namespace** lists the cluster's namespaces, leaving out `kube-system`, `kube-public` and `kube-node-lease`. It is disabled while the cluster cannot be reached.

**Review.** **Review change** shows what the change does and warns about what would stop working: load balancers, node ports, ingresses and pods in that namespace. Nothing has changed yet. **Discard** drops the plan.

**Apply with a timer.** Choose how long until it undoes itself (30 seconds to 10 minutes) and **Apply**. A countdown shows. Check that your services still work, then **Keep it**, or **Undo now**. If you do neither, the controller undoes the change when the timer ends, even if you closed the page.

**Stop blocking.** A kept block is listed with **Stop blocking**, which goes through the same review, timer and choice to keep or undo.

**Who.** Only admins see the section. A cluster cannot switch its network plugin or address ranges once it is running, so those are not offered here.
