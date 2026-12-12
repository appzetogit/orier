# Orier Backend — Build Plan

Backend for the Orier mobile app (`Orier/`), the admin panel (`frontend/src/admin`) and the landing page (`frontend/src/landing`).
Goal: one backend that serves all three, works for **10 lakh (1M) registered users**, and is fully tested. Each phase removes the mock data from the screens it powers.

---

## 1. What exists today (analysis)

### 1.1 User app (React Native, `Orier/src`)
Clubhouse-style live audio rooms for professionals. Everything is local/mock; every network point is marked `TODO(backend-integration)`.

| Area | Screens | What it does now | Mock source |
|---|---|---|---|
| Onboarding | PhoneInput → OtpVerify → PersonalDetails → WorkDetails → PhotoUpload → Terms | +91, 10 digits; 6-digit OTP, 59 s resend; name/gender/DOB; position/company (optional); photo (required to continue); must open Terms + Privacy before consent | `authStore` (MMKV only, no server) |
| Home | HomeScreen | Greeting, "People to connect with" (Connect), daily + weekly event cards (Join room), "Live now" rooms, interest tiles | `home/mockData.ts` |
| Explore | ExploreScreen, FilterSheet | Search name/role/company, voice search (Android), filters industry/location/experience/gender | `EXPLORE_ROWS`, hardcoded `LOCATIONS`/`INDUSTRIES` |
| Rooms | HostRoomSheet, RoomScreen, RoomDetails, Participants, RoomChat, AddLinkModal, ReportRoomSheet | Create (title 15–60, desc 20–120), speaker grid, mic toggle, raise hand, host: make host / remove / end, WhatsApp link, room chat (send, like, @mention), details, participants (Hosts/Speakers/Listeners), share, mute notifications, report (8 reasons) | `roomData.ts`, chat `SEED`, `roomPrefsStore` |
| Chat (DM) | ChatList, ChatDetail | Conversations, search, text + photo messages, reply, online dot | `chatStore` `SEED` (in-memory) |
| Notifications | NotificationsScreen | New/Today sections, mark read, mark all read, clear all | `notificationData.ts` |
| Profile | MyProfile, EditProfile, UserProfile, ProfileView | Followers/following, edit (name, work, location, links, bio, about, website, 6 photos, experiences), Connect/withdraw, Message, share, copy link, save, notify on/off | `profileData.profileFromPerson` (same fake bio for everyone) |
| Legal | LegalScreen | Terms + Privacy | bundled `legalContent.ts` |

**Bugs / debt found in the app**
- `apiClient` base URL is `https://api.clubhouse.com/v1`; MMKV id `clubhouse-storage` with a hardcoded encryption key in the bundle.
- `locationStore`, `orderTrackingStore`, `vegStore` are dead code from another app (nothing imports them) → delete.
- Room id is derived from the title (`roomIdFor`) → two rooms with the same title share mute/report state.
- `chatStore.ensure()` matches conversations by **name** → two people with the same name share one chat.
- Notifications open profiles using the actor's *name* as id.
- Room details listener count is fake (`participants + 220`); event cards always show "Live".
- Interest label mismatch (`Ai & Tech` app vs `AI & Tech` admin); gender: app has Male/Female, Explore filter + admin also have Other.

**Product decisions (2026-12-09)** — gaps found in the UI and what we decided:
1. **Connections**: add Accept/Decline on the connection notification and on UserProfile when a request is incoming. Followers/following counts are replaced by one **Connections** count (no follow concept).
2. **Stage**: add "Bring on stage" to the host's menu for listeners with a raised hand; listener gets an accept prompt. Room grid splits into **Stage + Audience**.
3. **Industry / interests are not collected** → remove the Industry filter from Explore and industry/interest audiences from admin broadcasts. Experience level is computed from the experiences list.
4. **Delete account** in the header menu; **Block user** in the UserProfile menu.
5. **DMs = message requests**: a non-connection's first message lands in the recipient's *Requests* box; accept opens the chat, decline hides it. Connections chat directly.
6. **Networking events**: admin assigns a host user; at event time the backend opens the room; "Join room" joins it, otherwise shows next time + RSVP.
7. **Gender**: Male/Female only (remove Other from Explore filter and admin).
8. **Interest tiles**: HostRoomSheet gets a topic picker; tapping a Home interest tile lists that topic's live rooms.
9. **"Turn on notifications"** on UserProfile stays = alert me when this person starts a room (no counts).
10. **Save Profile** removed (no screen shows saved profiles).
11. Notification kinds `comment`, `pin`, `like` dropped (no feature creates them). Real kinds: connection request/accepted, DM request, live alert, @mention in room chat, broadcast/news, event reminder.
12. Admin: no Team page — one seeded Owner, more admins via a CLI command. Password login (no 2FA for now).

### 1.2 Admin panel (`frontend/src/admin`)
React + Mantine. Pages: Dashboard, Users, UserDetail, Rooms, RoomMonitor, Reports, Events, Broadcasts (push), Taxonomy (interests/industries/locations), Legal (versioned publish), Landing editor (7 sections), Settings (password, general, rooms, moderation).

Architecture today: one `Snapshot` (all users, rooms, reports…) loaded into a zustand store, then `LiveEvent`s over WebSocket (or the built-in simulator). Every filter, sort, count and CSV export runs in the browser.

**Problems at 1M users**
- The snapshot contains **every user** → impossible at 1M. Users, rooms (ended), reports, audit, broadcasts must become **server-side paginated/filtered/sorted** endpoints; only *live* data (dashboard counters, live rooms, new reports, activity) stays on the socket.
- Login is a demo: password in `localStorage` (default `123456`; README says `orier-admin`), session id in `sessionStorage`, no server check.
- Audit entries are created by the browser → must be written by the server.
- Landing images and event images are base64 data URLs in `localStorage` → move to object storage.
- No team management page although `setAdmins` exists (Owner/Moderator/Support roles) — decided: remove `setAdmins`, admins added by CLI.

### 1.3 Landing page (`frontend/src/landing`)
Fully driven by `shared/landingContent.ts` (hero, topics, how, host, safety, FAQ, footer) — content is per-browser `localStorage`, so an admin edit is visible only in that admin's browser. `LegalPage` renders the bundled legal copy, not the admin-published version.
Needs: public read endpoint (cacheable), admin write endpoint, uploads, and `/room/:id`, `/u/:id` share links that open the app (App Links / Universal Links files).

---

## 2. Architecture

**Modular monolith**, TypeScript, one codebase, two process types:
- `api` — HTTP + WebSocket (stateless, scale horizontally behind a load balancer)
- `worker` — background jobs + crons (push fan-out, broadcasts, image processing, stats, cleanups)

Modules own their tables and expose a small service API; no module queries another module's tables. Any module can later be split into its own service (the realtime gateway would be first) without rewriting.

| Concern | Choice | Why |
|---|---|---|
| Runtime | Node.js LTS + TypeScript | Same language as both frontends; shared types |
| HTTP | Fastify | Fast, schema validation built in, first-party plugins for everything below |
| Validation + docs | Zod schemas → OpenAPI (`/docs`) | One schema = validation + types + API docs |
| Database | MongoDB Atlas (string UUIDv7 `_id`s, regex search) | Switched from PostgreSQL on 2026-12-10 at the owner's request; API unchanged |
| DB access | Drizzle ORM + SQL migrations | Typed, thin, close to SQL |
| Cache / rate limits / presence / pub-sub | Redis | Shared state across API nodes |
| Realtime | Socket.IO + Redis adapter, websocket-only transport | Rooms, acks, reconnect; websocket-only avoids sticky sessions |
| Jobs | BullMQ (Redis) | Retries, scheduling, crons |
| Live audio ("mics") | LiveKit Cloud (WebRTC SFU) | Backend issues tokens with publish rights only for stage members; mute/kick via server API; speaking indicator comes from the SDK |
| Media | VPS local disk: multipart upload to the API, re-encoded with sharp, served by nginx (static) | Decided: no cloud storage. `UPLOAD_DIR` is configurable; with >1 API server it must be a shared volume |
| OTP SMS | SMS Hub India (HTTP API); dev = log to console | |
| Push | Firebase Cloud Messaging | Android + iOS |
| Logs / metrics | pino (PII redacted) + Prometheus `/metrics`, `/health`, `/ready` | |
| Tests | Vitest + Fastify `inject` + socket.io-client, real MongoDB/Redis | |
| Load tests | autocannon (HTTP) + socket.io load script | |

**Deliberately not doing** (add when the trigger happens): microservices, Kafka, Elasticsearch (trigger: search p95 > 300 ms on pg_trgm), GraphQL, table partitioning (trigger: messages table > ~200M rows), Kubernetes manifests (trigger: hosting decided).

### 2.1 Folder layout
```
backend/
  src/
    main.ts            api process (http + socket)
    worker.ts          worker process (jobs + crons)
    config.ts          env, validated with zod
    db/                client, schema/, migrations/
    lib/               errors, auth hooks, pagination, redis, storage, sms, push, livekit, audit
    modules/
      auth/            OTP, tokens, sessions
      users/           me, profiles, search, discovery (home/explore)
      social/          connections, live alerts, blocks
      rooms/           lifecycle, stage, LiveKit tokens + webhooks, room chat
      chat/            DM conversations + messages
      notifications/   inbox, devices, push
      events/          networking events, RSVPs
      moderation/      reports, sanctions, auto-suspend
      content/         settings, taxonomy, legal, landing, app config
      media/           uploads to local disk, image re-encode
      admin/           admin auth + RBAC, user mgmt, dashboard, broadcasts, audit, admin:create CLI
      realtime/        socket gateway, presence
  test/                helpers, factories, load/
  docker-compose.yml   mongo (replica set), redis (dev + tests)
```
Each module: `routes.ts`, `service.ts`, `schema.ts`, `*.test.ts`.

### 2.2 Scaling to 10 lakh users
Assumed peak: ~20% DAU, ~5–10% concurrent → **50k–100k sockets, 2–5k req/s**.
- Stateless API nodes; ~10k sockets per node; Redis adapter fans out room/user events across nodes.
- Postgres primary + read replica, PgBouncer (transaction pooling). **Keyset (cursor) pagination everywhere** — no `OFFSET` on big tables.
- Indexes designed per query (listed in §3). Search: `pg_trgm` GIN on name/company/position.
- Hot reads cached in Redis: home feed per user (5 min), live-room list (sorted set by listeners), config/taxonomy/landing/legal (invalidated on admin publish), admin counts (30 s).
- Counters denormalized (connections, room peak listeners); live listener counts in Redis, written to Postgres on room end.
- Presence: Redis sorted set `online` scored by last heartbeat → `ZCOUNT` for "online now", no stale users after a node crash.
- Broadcast to 1M: worker pages through matching users by id and sends FCM in batches of 500; inbox rows inserted in chunks.
- Live audio scales in LiveKit, not in our API.
- Graceful shutdown (drain sockets, finish jobs); health/readiness probes.

---

## 3. Data model (designed for PostgreSQL; now MongoDB collections with the same fields in camelCase, see src/lib/db.ts + src/db/migrate.ts)

| Table | Key columns | Indexes / constraints |
|---|---|---|
| `users` | id, phone_e164, full_name, gender (Male/Female), dob, position, company, location, avatar_url, bio, about, website, linkedin, instagram, extra_links[], photos[], experiences jsonb, experience_years, verified, status (active/suspended/banned/deleted), status_reason, suspended_until, onboarding_step, consent_at, terms_version, privacy_version, connections_count, created_at, last_active_at | unique(phone_e164); trgm GIN(full_name, company, position); (status, onboarding_step, created_at); location; experience_years |
| `sessions` | id, user_id, refresh_hash, family_id, device_id, platform, ip, user_agent, created_at, last_used_at, revoked_at | (user_id); unique(refresh_hash) |
| `devices` | user_id, push_token, platform, updated_at | unique(push_token) |
| `connections` | requester_id, addressee_id, status (pending/accepted), created_at, responded_at | pk(requester, addressee); (addressee_id, status) |
| `live_alerts` | user_id, target_id, created_at ("notify me when they go live") | pk; (target_id) |
| `blocks` | blocker_id, blocked_id, created_at | pk |
| `rooms` | id, title, description, interest_id, host_id, event_id, status (live/ended), started_at, ended_at, ended_by, whatsapp_link, featured, peak_listeners, total_joins | (status, started_at); (host_id); partial index on live |
| `room_participants` | room_id, user_id, role (host/speaker/listener), joined_at, left_at, kicked | pk(room_id, user_id); (user_id) |
| `room_messages` | id, room_id, user_id, text, likes, created_at, deleted_at, deleted_by | (room_id, id desc) |
| `room_message_likes` | message_id, user_id | pk |
| `room_mutes` | user_id, room_id | pk |
| `reports` | id, room_id, reporter_id, target_id, reason, details, status, resolution, handled_by, handled_at, created_at | unique(room_id, reporter_id); (status, created_at); (target_id) |
| `conversations` | id, user_low, user_high, status (request/accepted/declined), requested_by, last_message_at, last_message_preview | unique(user_low, user_high); (user_low, last_message_at), (user_high, last_message_at) |
| `conversation_reads` | conversation_id, user_id, last_read_at, cleared_at | pk |
| `messages` | id, conversation_id, sender_id, text, image_url, reply_to_id, created_at, deleted_at | (conversation_id, id desc) |
| `notifications` | id, user_id, kind, actor_id, entity_type, entity_id, data jsonb, read_at, created_at | (user_id, id desc); partial unread |
| `networking_events` | id, title, description, image_url, cadence, time, weekday, date, active, host_id | |
| `event_rsvps` | event_id, user_id | pk |
| `broadcasts` | id, kind, title, body, image_url, read_time, audience jsonb, status, reach, opened, sent_by, sent_at | (sent_at desc) |
| `taxonomy` | kind (interest/location), id, label, icon_url, position | pk(kind, id) |
| `legal_versions` | doc, version, title, intro, effective_date, sections jsonb, note, published_by, published_at | pk(doc, version) |
| `landing_sections` | section, data jsonb, updated_by, updated_at | pk(section) |
| `app_settings` | single row jsonb (maintenance, signupsOpen, minAppVersion, room limits, maxSpeakers, autoEndEmptyMins, autoSuspendReports, chatProfanityFilter) | |
| `admins` | id, name, email, password_hash (argon2id), role (Owner/Moderator/Support), disabled, last_seen_at | unique(lower(email)) |
| `admin_sessions` | id, admin_id, token_hash, expires_at, ip | |
| `audit_log` | id, at, admin_id, action, target_type, target_id, target_label, detail jsonb, ip | (target_type, target_id, at desc); (at desc) |
| `daily_stats` | date, signups, dau, rooms, messages, onboarding funnel counts | pk(date) |

OTP codes, rate-limit buckets, presence, live room state (stage, hands, listener counts) live in **Redis**.

---

## 4. API

All routes under `/v1`. JSON errors: `{ error: { code, message, details? } }`. Lists: `?cursor=&limit=` → `{ items, nextCursor }`.

### 4.1 App API (Bearer access token)
| Module | Endpoints |
|---|---|
| auth | `POST /auth/otp/send` · `POST /auth/otp/verify` → access + refresh token, `isNew` · `POST /auth/refresh` · `POST /auth/logout` |
| config | `GET /config` (settings, limits, taxonomy, legal versions, minAppVersion, maintenance) · `GET /legal/:doc` |
| me | `GET /me` · `PATCH /me` (profile + onboarding step) · `POST /me/consent` · `POST /me/devices` · `DELETE /me` |
| media | `POST /media` (multipart, kind) → `{ url }` · the URL is passed back in `PATCH /me`, messages, etc. |
| discovery | `GET /home` (people, events, live rooms, interests) · `GET /explore` · `GET /users/search?q&location&experience&gender&cursor` |
| users | `GET /users/:id` (profile + relationship + mutuals) · `GET /users/:id/mutuals` |
| social | `POST|DELETE /users/:id/connect` · `POST /connections/:userId/accept|decline` · `GET /connections?status=` · `PUT|DELETE /users/:id/alert` · `PUT|DELETE /users/:id/block` |
| rooms | `GET /rooms/live?interest=` · `POST /rooms` (title, description, interest) · `GET /rooms/:id` · `POST /rooms/:id/join` (LiveKit token + state) · `POST /rooms/:id/leave` · `POST /rooms/:id/end` · `PATCH /rooms/:id` (WhatsApp link) · `POST /rooms/:id/hand` · `POST /rooms/:id/stage/:userId/invite` · `POST /rooms/:id/stage/accept` · `DELETE /rooms/:id/stage/:userId` · `POST /rooms/:id/hosts/:userId` · `DELETE /rooms/:id/participants/:userId` · `GET /rooms/:id/participants` · `GET|POST /rooms/:id/messages` · `PUT|DELETE /rooms/:id/messages/:mid/like` · `POST /rooms/:id/reports` · `POST /livekit/webhook` (signed) |
| chat | `GET /conversations?box=inbox|requests` · `POST /conversations` (ensure by userId) · `GET|POST /conversations/:id/messages` · `POST /conversations/:id/accept|decline` · `POST /conversations/:id/read` |
| notifications | `GET /notifications` · `GET /notifications/unread-count` · `POST /notifications/read` (ids or all) · `DELETE /notifications` |
| events | `GET /events` · `PUT|DELETE /events/:id/rsvp` |

**Socket `/app`** — server → client: `dm.message`, `dm.read`, `notification`, `connection.updated`, `room.state`, `room.member`, `room.hand`, `room.stage`, `room.chat`, `room.chat.like`, `room.chat.deleted`, `room.updated`, `room.ended`, `room.kicked`, `session.revoked`. Client → server: `room.subscribe`, `room.unsubscribe`, `room.chat.send` (acked).

### 4.2 Admin API (`/v1/admin`, httpOnly session cookie, RBAC)
| Area | Endpoints |
|---|---|
| auth | `POST /auth/login` · `POST /auth/logout` · `GET /auth/me` · `POST /auth/password` |
| dashboard | `GET /dashboard` (stats, 30-day series, funnel, reports by reason, users by city, activity) |
| users | `GET /users?q&status&online&location&experience&gender&sort&cursor` · `GET /users/export` (CSV stream, Owner) · `GET /users/:id` (+ rooms, reports, audit) · `PATCH /users/:id` · `POST /users/actions` (verify/unverify/suspend/ban/reinstate, bulk) · `DELETE /users/:id/avatar` · `DELETE /users/:id` · `POST /users/:id/push` |
| rooms | `GET /rooms?status&q&sort&cursor` · `GET /rooms/:id` · `POST /rooms/:id/end` · `PATCH /rooms/:id` (featured, remove link) · `POST /rooms/:id/speakers/:userId/mute|remove|make-host` · `DELETE /rooms/:id/messages/:mid` |
| reports | `GET /reports?status&reason&cursor` · `GET /reports/counts` · `PATCH /reports` (bulk status + resolution) |
| events | `GET|POST /events` · `PUT|DELETE /events/:id` |
| broadcasts | `GET /broadcasts` · `POST /broadcasts/reach` (audience: all / location / user → count) · `POST /broadcasts` |
| content | `GET|PUT /taxonomy/:kind` (interests, locations) · `GET /legal/:doc` · `POST /legal/:doc/publish` · `GET|PATCH /settings` · `GET /landing` · `PUT /landing/:section` · `POST /media` |
| audit | `GET /audit?targetType&targetId&cursor` · admins are created with `npm run admin:create` (no API) |

**Socket `/admin`** — on connect: live snapshot (live rooms, counters, open-report count, recent activity). Then the existing `LiveEvent` types for live data only: `tick`, `room.started/updated/ended`, `room.chat(.deleted)`, `report.created/updated`, `audit`, activity. Monitor page subscribes to one room.

### 4.3 Public API (landing, CDN-cacheable with ETag)
`GET /v1/public/landing` · `GET /v1/public/legal/:doc` · `/.well-known/assetlinks.json` + `apple-app-site-association` (served from the landing domain) for `/room/:id` and `/u/:id` links.

---

## 5. Security

- **OTP**: `crypto.randomInt` 6 digits, stored as HMAC in Redis (5 min TTL), max 5 attempts per code, constant-time compare, same response whether the number exists or not. Dev mode logs the code.
- **App tokens**: access JWT 15 min; refresh token = 256-bit random, stored SHA-256 hashed, **rotated on every use with reuse detection** (reuse → revoke the whole family). Refresh token kept in Keychain/Keystore on device.
- **Sanctions take effect immediately**: ban/suspend → revoke sessions, add to Redis denylist checked by the auth hook, disconnect sockets, kick from LiveKit.
- **Admin**: argon2id passwords, httpOnly + Secure + SameSite=Strict cookie, Origin check on mutations, RBAC per route (Owner: everything; Moderator: users/rooms/reports/events; Support: read + single-user push), every mutation audited **by the server**, login lockout.
- **Validation**: zod on every body/query/param, unknown keys stripped, limits mirror the UI (room title/desc limits come from settings), URLs restricted to http(s), WhatsApp link regex enforced server-side.
- **Authorization**: every query scoped to the caller (room host checks, conversation membership, block list honoured in DMs/search/profile).
- **Uploads**: multipart, 5 MB cap, type checked from the file bytes (not the header), re-encoded to WebP with sharp (strips EXIF/GPS, kills polyglot files), random filename, served as static files with `nosniff`.
- **Transport/headers**: helmet, CORS allowlist (landing + admin origins), 100 KB JSON limit, `X-App-Version` check → 426 below `minAppVersion`, 503 in maintenance mode (admins exempt).
- **Data**: parameterized SQL only; logs redact phone/OTP/tokens; account deletion = immediate soft delete + PII scrub job after 30 days; consent stored with legal document versions (DPDP Act).
- Chat profanity filter when the setting is on.

## 6. Rate limiting (Redis-backed, shared by all nodes)

| Scope | Limit |
|---|---|
| Global (per user, or per IP when anonymous) | 300 req/min |
| OTP send | 1 per 60 s per phone (matches the app's 59 s timer), 5/hour, 10/day; 20/hour per IP |
| OTP verify | 5 tries per code; 10 failures/hour per phone → 1 h lock |
| Refresh | 30/hour per session |
| Room create | 5/hour per user |
| Room chat (socket) | 1 msg/s, burst 5, per user per room |
| DM send | 30/min per user |
| Connection requests | 50/day |
| Reports | 20/day |
| Uploads | 30/hour |
| DM requests (to non-connections) | 20/day |
| Search | 60/min |
| Admin login | 5 per 15 min per IP+email, then lockout |

Responses: `429` with `Retry-After`. Socket limits drop the message and ack with an error.

---

## 7. Testing

- Every endpoint gets tests for: happy path, auth required, wrong role/owner, validation errors, rate limit (429), and its side effects (DB rows, socket events, audit entries).
- Socket tests: room join/leave, stage flow, chat, DM delivery across two clients, sanction disconnect.
- LiveKit, SMS and FCM are behind small adapters with fake implementations in tests.
- Real MongoDB + Redis in tests (same as prod), `*_test` database dropped and re-seeded per run.
- `npm run seed:load` generates 1M users / rooms / connections with SQL `generate_series`.
- Load scripts: home, search, profile, room join, DM send at target RPS; 10k+ concurrent sockets. **Pass criteria: p95 < 200 ms at 2k req/s, zero 5xx, stable memory.**
- Frontends: `tsc` clean in app + web after each phase; existing `engine.check.ts` kept for the live-event reducer.

---

## 8. Build phases (with mock removal)

Each phase is done when: its endpoints + tests pass, listed mocks are deleted, both frontends type-check.

| # | Backend | App screens wired (mocks deleted) | Admin / landing wired |
|---|---|---|---|
| 0 | Scaffold, config, Fastify, Postgres + migrations, Redis, errors, validation, rate-limit, security headers, logging, health/metrics, OpenAPI, test harness, docker-compose, seed | Delete `locationStore`, `orderTrackingStore`, `vegStore`; `apiClient` base URL from env + auth/refresh interceptor | — |
| 1 | auth (OTP via SMS Hub India, tokens, sessions), me, media uploads, config, admin auth + RBAC + `admin:create` CLI, delete account | Phone, OTP, Personal (Male/Female), Work, Photo, Terms → real; tokens in Keychain; `authStore` keeps only cache; "Delete account" in header menu | Login page real; demo password, `sessionStorage`, `setAdmins` removed |
| 2 | content: settings, taxonomy (interests, locations), legal versions, landing sections (seeded from current defaults) | LegalScreen + FilterSheet locations from API; Industry filter + Gender "Other" removed; delete app `legalContent.ts` | Legal, Taxonomy (industries removed), Settings, LandingEditor → API; landing + LegalPage read public API; `localStorage` landing storage removed |
| 3 | users, discovery, search, social (connect/accept/decline, live alerts, block), admin users + audit | Home people, Explore, UserProfile (Accept/Decline, Block, Save removed), MyProfile + ProfileView (Connections count), EditProfile; delete `profileData` fakes + `PEOPLE`/`EXPLORE_ROWS`/`MUTUALS` | Users (server paging/filter/sort/CSV, gender Other removed), UserDetail actions |
| 4 | realtime gateway + presence, rooms (topic), stage invite flow, LiveKit Cloud, room chat, reports, moderation, live alerts | Home live rooms + interest tiles → topic rooms, HostRoomSheet (topic picker), RoomScreen (real audio, Stage/Audience, Bring on stage), RoomDetails, Participants, RoomChat, AddLinkModal, ReportRoomSheet; delete `roomData`, chat `SEED`, `roomPrefsStore` local state, `roomIdFor` | Rooms, RoomMonitor, Reports, dashboard live counters; delete `seed.ts` + simulator |
| 5 | chat (DMs) + message requests + image messages | ChatList (Inbox / Requests), ChatDetail (accept/decline request); delete `chatStore` `SEED` | — |
| 6 | notifications + FCM push, broadcasts, networking events (host user) + RSVPs + auto event rooms | NotificationsScreen, Home events; delete `notificationData`, `DAILY_EVENT`/`WEEKLY_EVENT`, then `mockData.ts` | Broadcasts (audience all/location/user), Events (host picker) |
| 7 | worker jobs: daily stats, auto-end empty rooms, auto-suspend on reports, suspension expiry, account scrub, event room scheduler | — | Dashboard charts/funnel from `daily_stats` |
| 8 | Hardening: security review, load test to pass criteria, failure drills (Redis/DB down), backup + deploy docs | Deep links `/room/:id`, `/u/:id` | well-known files on landing domain |

New app dependencies this needs (native rebuild): `socket.io-client`, `@livekit/react-native` (+ WebRTC), `react-native-keychain`, `@react-native-firebase/messaging`. Admin: `socket.io-client`.

---

## 9. Infra decisions (2026-12-09)

- **Code first, run later**: no Docker/Postgres/Redis on the dev machine yet. Code and tests are written now; tests run once `docker compose up` (or any Postgres + Redis) is available.
- **Code style**: senior-level, minimal — no speculative layers, no boilerplate.
- **Live audio**: LiveKit Cloud (needs `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`).
- **SMS**: SMS Hub India (needs API key, sender ID, DLT template ID). Console OTP until then.
- **Media**: local disk on the VPS.
- **Push**: Firebase project for FCM (needs service-account JSON).
- **Deploy**: undecided — code works on one VPS (nginx + PM2) and on several (shared `UPLOAD_DIR`, same Redis/Postgres).

---

## 10. As built (where the code differs from the plan above)

- **One process type.** No `worker.ts`/BullMQ: jobs (`src/jobs.ts`) run inside every API node behind a Redis lock (`lib/jobs.ts`), so exactly one node runs each tick. Broadcasts resume from `broadcasts.cursor` after a crash.
- **MongoDB** via the official driver (replaced raw SQL/postgres.js on 2026-12-10). `npm run migrate` creates indexes only (safe to re-run); taxonomy, legal and landing content are added from the admin panel, the first admin via `npm run admin:create`.
- **Opaque access tokens in Redis** (15 min) instead of JWTs: revoke = delete key, effective on the next request. Refresh tokens rotate in `sessions` with reuse detection. Push tokens live on `sessions` (no `devices` table).
- **Admin sessions in Redis** (`adm:<hash>`, 12 h sliding) + httpOnly SameSite=Strict cookie + Origin check. Passwords: scrypt (node crypto, no native dep).
- **REST for every mutation, sockets push only** (`/` for the app, `/admin` for the panel). Room chat is sent over REST.
- Admin lists use page/perPage (OFFSET) with a 30 s cached total; app lists use keyset cursors.
- Dropped as agreed: saved profiles, `/users/:id/mutuals` (mutuals come inline on the profile), industries, gender "Other".
- Account deletion scrubs PII immediately (row kept so old chat shows "Deleted user"); the phone number is freed.
- FCM via an RS256 service-account JWT signed with node crypto (no firebase-admin).
- **Run it**: MongoDB (Atlas, or `docker compose up -d`) + Redis → `cp .env.example .env` → `npm run migrate` → `ADMIN_PASSWORD=… npm run admin:create -- you@x.com "Your Name" Owner` → `npm run dev`. Tests: `npm test` (drops and re-seeds `orier_test`; set TEST_MONGODB_URL / TEST_REDIS_URL).
- Dropped 2026-12-10: room notification mute (`/rooms/:id/mute`, table removed in 004).
- Added 2026-12-10: `GET /me/connections` (?q), `GET /me/blocks`, `GET /conversations?q=` (name or message text). Help center reads the landing `faq` + `footer` sections (seeded in 003_help.sql).
