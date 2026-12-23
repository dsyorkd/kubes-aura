# Pi Controller

Web UI for the [pi-controller](https://github.com/dsyorkd/pi-controller) control plane.
Vite + React + TypeScript + Tailwind + TanStack Query.

## Develop

```sh
npm install
PI_CONTROLLER_URL=http://localhost:8080 npm run dev   # proxies /api and /ws to the controller
npm run typecheck && npm run lint && npm run build
```

Run the controller with `PI_CONTROLLER_ENVIRONMENT=development`; the initial admin password is written to
`data/initial-admin-password` on first start.

## Notes

- API types in `src/api/types.ts` mirror pi-controller's snake_case JSON models.
- The access token is kept in memory; the refresh token is in `localStorage` so reloads keep the session.
- Controls are gated by role (`viewer` < `operator` < `admin`), matching the backend.

## Contributing

Pull requests must meet [docs/PR_REQUIREMENTS.md](docs/PR_REQUIREMENTS.md). A reviewer agent reviews each one, and the PR gate workflow registers the approval once the checks pass.
