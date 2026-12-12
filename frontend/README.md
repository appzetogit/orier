# Orier web

Landing page (`/`, `/terms`, `/privacy`) and admin panel (`/admin`) for the Orier app.
React 19 + Vite, Mantine 9, mantine-datatable, zustand, react-router.

```bash
npm install
npm run dev      # http://localhost:5173  ·  admin: /admin
npm run build
```

Both talk to the backend at `VITE_API_URL` (default `http://localhost:4000/v1`, see `.env.example`).
The backend's `CORS_ORIGINS` must include this site's origin.

## Admin

Sign in with an admin account created on the backend: `cd ../backend && npm run admin:create`.
Roles: Owner (everything), Moderator (users, rooms, reports, events), Support (read + message single members).

- `src/admin/data/api.ts` — cookie session, `useApi(path, pollMs)` for reads, `act()` for actions.
- `src/admin/data/model.ts` — the shapes `/v1/admin/*` returns.

Views poll (dashboard 5 s, room monitor 3 s, reports 10 s); every successful action refetches what is on screen.

## Landing page

All content (every section, including the hero phone mockup) comes from `/v1/public/landing`, stored in the database and
edited under "Manage Landing page" in the admin. `src/shared/landingContent.ts` only describes the fields; it holds no content.
The starting content is seeded by `npm run migrate` in the backend (`backend/src/db/seed.json`). `/terms` and `/privacy` show the latest version published in the admin.
