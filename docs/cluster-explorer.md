# Cluster explorer

## Changes in Kubernetes' own namespaces

`kube-system`, `kube-public` and `kube-node-lease` belong to Kubernetes itself, and a wrong change there can take
the cluster down. When a delete, scale, restart, apply, pod delete or Helm install or removal touches one of them,
the controller holds the request and the app asks a second time in its own dialog ("Change the cluster itself?"),
naming the namespaces.

- Choose **Make the change** and the same request is sent again with the namespaces named in the
  `X-Confirm-System-Namespace` header.
- Choose **Cancel** and nothing is sent. The request is left exactly as it was: the list does not refresh, the YAML
  editor keeps your draft and shows no "Saved", and no error appears.
- If the controller cannot tell which namespace a change targets (for example a Helm release it cannot read), the
  dialog says so and treats it as possibly a system namespace.

- Objects that apply to the whole cluster (ClusterRole, ClusterRoleBinding, CustomResourceDefinition, Node,
  PersistentVolume, StorageClass, webhook configurations and a few more) are held the same way and the dialog says
  so; the confirmation is sent as `cluster-wide`.

The controller enforces this itself (see `docs/cluster-explorer.md` in pi-controller), so the second question cannot
be skipped by calling the API directly without the header.
