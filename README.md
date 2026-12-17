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
