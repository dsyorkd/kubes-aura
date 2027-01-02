# The Clusters page

The Clusters page lists every cluster the controller manages. Each cluster is one card, and the whole card opens the cluster.

## What the cards show

- A coloured dot and the status in words. Clusters are grouped as **healthy** (active), **starting** (pending or provisioning) and **needs a look** (degraded, failed, in maintenance, or any status this page does not know yet).
- **Nodes**: how many nodes belong to the cluster, and how many of them are servers. The count comes from the node list. If the node list cannot be read, the count shows a dash, a note says so, and the rest of the page keeps working.
- **Version** of Kubernetes, and **Setup**: `HA` for a cluster with an embedded-etcd control plane, `single` otherwise.
- When a cluster needs a look and the controller knows why, the reason is shown on the card.

Above the cards, two numbers and a ring show how many clusters are healthy, how many need a look, and how they split by state.

## Searching and filtering

- **Search** matches clusters whose name, description, endpoint or version contain every word you type (case does not matter).
- The **All / Healthy / Starting / Needs a look** buttons narrow the list to one state. Search and state combine: a cluster must pass both.
- When nothing matches, the page says so. Clear the search or pick **All** to see everything again.

Creating a cluster (**New cluster**) is for operators and admins; viewers see the list without the button.
