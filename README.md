# Photrail (影迹)

[![CI](https://github.com/JacksonGao188/map-and-photo/actions/workflows/ci.yml/badge.svg)](https://github.com/JacksonGao188/map-and-photo/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

English | [简体中文](README.zh-CN.md) | [Website](https://jacksongao188.github.io/Photrail/)

> Turn the roads you've walked into light on the map.

A web platform built around **AI travel guides + route planning + photo sharing**: generate actionable itineraries with AI, connect sights on a map, and turn photos, videos, and written posts into shareable travel journals.

Monorepo architecture: React frontend, Go backend, PostgreSQL + Redis for data, and AMap (Gaode Maps) integrated by default for maps (automatically falls back to an offline schematic map when no key is configured).

---

## Screenshots

<img src="docs/screenshots/home-feed-en.webp" alt="Photrail home feed with story circles, posts, and recommendations" width="100%" />

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/explore-en.webp" alt="Explore page browsing posts and attractions by city" /><br /><b>Explore</b> — browse travel posts and attractions by city</td>
    <td width="50%"><img src="docs/screenshots/ai-guide-en.webp" alt="AI travel guide detail page with day-by-day itinerary and map" /><br /><b>AI travel guide</b> — day-by-day itinerary, budget breakdown, and map</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/route-plan-en.webp" alt="Route detail page with numbered waypoints, distance, and duration" /><br /><b>AI route planning</b> — numbered waypoints, distance, duration, and transport modes</td>
    <td width="50%"><img src="docs/screenshots/footprints-en.webp" alt="Footprints map lighting up every place the traveler has visited" /><br /><b>Footprints</b> — every geotagged post lights up a point on the world map</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/photo-post-en.webp" alt="Photo post detail page with watermark and parsed EXIF metadata" /><br /><b>Photo post</b> — watermarks, filters, and parsed camera EXIF</td>
    <td width="50%"><img src="docs/screenshots/watermark-settings-en.webp" alt="English settings page with live watermark template preview" /><br /><b>Watermark settings</b> — 20 Leica- and Hasselblad-style templates with live preview, plus Simplified Chinese / English interface language</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/create-post-en.webp" alt="Create page for publishing a photo-text travel journal" /><br /><b>Create post</b> — publish photo, video, or photo-text journals with cover templates</td>
  </tr>
</table>

---

## Features

### AI travel guides
- Enter a city, number of days, budget, interests, pace, travel companions, and extra requirements to generate a day-by-day itinerary
- Output includes themes, a timeline, transport suggestions, costs, tips, a budget breakdown, and a packing list
- Save as a public guide in one click, which also creates an interactive guide post
- With `AI_API_KEY` configured, calls an online model (Claude / DeepSeek and other compatible services); without it, a built-in offline Chinese guide engine produces complete, demoable results
- Identical request parameters are cached in Redis, returning instantly for 30 minutes

### AI route planning
- Pick 2–12 attractions in a city, reorder them manually, or let AI adjust the order
- 8 transport modes: walking / cycling / motorcycle / taxi / driving / public transit / boat / flight, each with its own icon and estimation model; you can also pick "Let AI decide" and let AI choose the main mode based on stop distances and preferences
- AI takes the user's selected preferences (save money, save time, less walking, photogenic spots, family-friendly, slow travel), budget, and notes into account, reorders the stops, and offers 3–4 trade-off alternatives; "AI decide" picks walking, cycling, transit, taxi, or driving by distance; when the model is unavailable it falls back to a rule engine
- With `AMAP_WEB_KEY` configured, calls AMap Web Services for real driving, walking, and cycling routes; non-road modes such as transit, boat, and flight fall back to a local distance model
- Routes are shown segment by segment with distance, duration, and transport mode; click any numbered waypoint on the map to view details, copy the address, jump to AMap navigation, or scan a QR code to send it to AMap on your phone
- Save as a route journal and generate a post; the AI strategy, suggestions, segments, and tips are all persisted

### Photo sharing
- Three post types: photo, video, and photo-text; up to 9 images per post
- Instagram-style filters: 10 presets with live preview before upload, baked into the exported image with Canvas
- **Original files and EXIF are preserved together**: the filtered image is used for display while the original file is stored separately; the server parses camera, lens, aperture, shutter, ISO, focal length, capture time, and GPS
- Video posts carry a cover image and duration
- Likes, saves, comments, follows, profiles, search, and city/attraction aggregation

### Profile & watermarks
- 20 selectable photo watermark templates, grouped by design language into 10 Leica-style templates (Silver Signature / Backplate Rule / Plain Two-Line / Vertical Side Tag / Double-Line Bracket / Hairline Frame / Diagonal Pair / Monospace Plaque / Split Footer / Top-Right Mark) and 10 Hasselblad-style templates (Axis Inscription / Bottom-Right Minimal / Vertical Rail / Single-Line Slash / Split Plaque / Duo Above Line / Index Entry / Thin-Box Plaque / Centered Caption / Top-Left Ledger), plus "No watermark"
- Template definitions (id / name / description / `family` / `layout` / dark-background ink `ink` / light-background ink `inkOnLight` / `accent`) are maintained in `WATERMARK_TEMPLATES` in `packages/shared`, and the backend `GET /api/watermarks/templates` serves the same list
- Template ids are append-only: legacy configs (`classic` / `film` / `minimal` / `badge` / `postcard` / `ticket` / `frame` / `ribbon` / `hud` / `none`) stay compatible (visual redesign only, ids unchanged); unknown ids fall back to the default `classic` template on read
- Watermark signatures show the user's gender: `@username · 男` / `@username · 女` (mapped by `genderLabel()`); when gender is unset, it is omitted without a placeholder
- The settings page previews and switches templates live; template changes and the on/off toggle persist immediately via `PUT /api/watermarks/config`
- Watermarks only affect the presentation layer; the server always keeps the unwatermarked original and its EXIF
- Watermarks can be toggled independently

### Maps & discovery
- Browse attractions by city on the Explore page; attraction details aggregate related travel posts and maps
- AMap JS API renders markers and routes; with no key or on load failure it falls back to a numbered waypoint schematic so the page never breaks
- In dark mode, AMap switches to a dark basemap automatically, and the offline schematic switches colors to match

### Interface & themes
- Instagram Web style: left navigation, story circles, single-column post feed, three-column square photo grid, and thin-bordered cards
- Light "Day" theme with black text on white + pink (`#D02F66`) accent, plus a "Dark" theme; no theme gradients
- The settings page offers three modes: Day / Dark / Follow system; the choice is stored in `localStorage` (`photrail.theme`; the legacy key `trailog.theme` is read for compatibility and migrated automatically)
- Theme definitions (ID / class name / status bar color) are maintained in `THEMES` in `packages/shared`, and the backend `GET /api/themes` serves the same list
- Values read from `localStorage` are validated; invalid values fall back to the system theme, and when unset the app follows `prefers-color-scheme`
- The theme (including `theme-color`) is applied before first paint to avoid flashing
- Full interface internationalization: Simplified Chinese / English switch in Settings → Appearance, stored in `localStorage` (`photrail.locale`), covering all pages, dialogs, toasts, and navigation; demo / user content keeps its original language

---

## Tech stack

| Layer | Choices |
| --- | --- |
| Frontend | React 18 · Vite 6 · TypeScript (strict) · React Router 6 · TanStack Query 5 · Tailwind CSS 4 · lucide-react |
| Maps | AMap JS API (`@amap/amap-jsapi-loader`) |
| Backend | Go 1.24+ · Gin · pgx/v5 · go-redis/v9 · JWT · bcrypt · goexif |
| AI | Anthropic official Go SDK; supports Claude and services compatible with the Anthropic Messages protocol (DeepSeek can be plugged in today), with a built-in offline engine fallback |
| Storage | PostgreSQL 16 · Redis 7 · local disk (default) / MinIO S3 (optional) |
| Tooling | pnpm workspaces · embedded SQL migrations · Docker Compose |

### Directory layout

```
.
├── apps
│   ├── web                 # React frontend
│   │   ├── public
│   │   └── src
│   │       ├── components  # Layout / PhotoEditor / MapView / PostCard / Watermark ...
│   │       ├── pages       # Feed / Explore / Create / AI Guide / Routes / Detail / Profile / Settings
│   │       ├── lib         # API client, utilities
│   │       └── auth        # Auth context
│   └── api                 # Go API
│       ├── cmd/server
│       └── internal
│           ├── ai          # Claude calls + offline guide engine
│           ├── config      # Environment variables and .env loading
│           ├── media       # EXIF parsing, local / S3 storage
│           ├── model       # Domain models
│           ├── planner     # AMap / local route planning
│           ├── server      # Gin routes and handlers
│           └── store       # PostgreSQL data access and migrations
├── packages/shared         # Shared TS contracts (types, filters, watermarks, cities)
├── scripts                 # bootstrap / dev / infra / seed / Go toolchain
├── docker-compose.yml
└── .env.example
```

---

## Quick start

Prerequisites: Docker Desktop, Node 22+, pnpm (can be installed automatically via corepack). If Go is not installed, the scripts download an official Go toolchain to `~/.local/go` — no sudo required.

```bash
# One shot: Go toolchain → pnpm → .env → PostgreSQL/Redis → dependencies → build
./scripts/bootstrap.sh

# Start API (:8080) and frontend (:5173)
pnpm dev
```

Open <http://localhost:5173>.

Demo account:

```
Email:    traveler@photrail.app
Password: demo1234
```

### Common commands

| Command | Description |
| --- | --- |
| `pnpm dev` | Start the Go API and Vite together (Ctrl+C stops both) |
| `pnpm dev:web` / `pnpm dev:api` | Start either one alone |
| `pnpm build` | Build the frontend and Go binary (`bin/photrail-api`) |
| `pnpm typecheck` | Frontend type check |
| `pnpm infra:up` / `infra:down` | Start / stop Docker infrastructure |
| `pnpm infra:reset` | Wipe data volumes and recreate them |
| `pnpm db:seed` | Idempotently load demo data |
| `pnpm db:backup` | Back up PostgreSQL to `backups/` (default: keep 14 copies) |
| `pnpm db:restore` | Restore from a backup; requires `--force` (deletes and recreates the database) |
| `pnpm logs` | View infrastructure logs |

### Data persistence and backups

PostgreSQL / Redis use named Docker volumes (`photrail_pgdata`, `photrail_redisdata`); `pnpm infra:down`, restarting containers, and upgrading images never wipe data. Only these delete data:

- `pnpm infra:reset` (i.e. `infra-down.sh --volumes`, the script prints a clear warning)
- Resetting / deleting data during Docker Desktop uninstall or troubleshooting ("Reset to factory defaults" or "Delete data")

Backup files are written to the host repository's `backups/` directory, outside the Docker volumes, so they survive even a Docker Desktop reset:

```bash
pnpm db:backup                     # creates backups/photrail-<timestamp>.sql.gz
./scripts/db-restore.sh --force    # restore by overwriting with the latest backup
```

For scheduled backups, add `./scripts/db-backup.sh` to cron / launchd.

### Ports

| Service | Port | Notes |
| --- | --- | --- |
| Web | 5173 | Vite dev server; `/api` and `/uploads` proxy to 8080 |
| API | 8080 | `http://localhost:8080/api/health` |
| PostgreSQL | 5433 | Mapped from container 5432 to avoid conflicts with local databases |
| Redis | 6380 | Mapped from container 6379 |
| MinIO (optional) | 9000 / 9001 | `docker compose --profile s3 up -d` |

---

## Configuration

All configuration lives in the root `.env` (copied from `.env.example`); both Go and Vite read it.

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `postgres://photrail:photrail_dev@localhost:5433/photrail?sslmode=disable` | PostgreSQL |
| `REDIS_URL` | `redis://localhost:6380/0` | Cache and rate limiting; degrades to no-op when unavailable |
| `JWT_SECRET` | Local demo value | Must be replaced in production |
| `STORAGE_DRIVER` | `local` | `local` disk or `s3` MinIO |
| `PUBLIC_API_URL` | `http://localhost:8080` | Base URL for absolute media URLs |
| `AI_API_KEY` | empty | Enables online model itinerary generation |
| `AI_MODEL` | `claude-opus-5-5` | Model ID (for DeepSeek use `deepseek-flash`) |
| `AI_BASE_URL` | empty (Claude official) | Endpoint compatible with the Anthropic Messages protocol, e.g. `https://api.deepseek.com/anthropic` |
| `AI_ASSISTANT_WORKERS` | `32` | Worker count consuming AI assistant tasks per instance; total across pods = instances × this value |
| `AI_ASSISTANT_USER_CONCURRENCY` | `10` | Max conversations queued or running simultaneously per user |
| `VITE_API_URL` | `http://localhost:8080/api` | Frontend API base URL |
| `VITE_AMAP_KEY` / `VITE_AMAP_SECURITY_CODE` | empty | AMap JS API key and security code |
| `AMAP_WEB_KEY` | empty | Server-side route planning key |
| `SEED_DEMO` | `true` | Seed demo data on startup |

### Degradation behavior for the three optional keys

| Key | When missing |
| --- | --- |
| `AI_API_KEY` | Uses the built-in offline Chinese guide engine, still producing structured day-by-day itineraries |
| `VITE_AMAP_KEY` | The map component renders an offline numbered schematic map; waypoints and routes remain visible |
| `AMAP_WEB_KEY` | Route planning uses haversine distance + nearest neighbor + 2-opt optimization |

So **every feature can be exercised end-to-end with no keys configured**.

> DeepSeek's model list API returns the ID `deepseek-flash` with the display name DeepSeek-V4.1-Flash; just set `AI_MODEL` to it, no code changes needed. Legacy `ANTHROPIC_*` variables remain supported, with `AI_*` taking precedence.

---

## API overview

All endpoints are prefixed with `/api`; none require login unless marked. Auth uses `Authorization: Bearer <JWT>`.

| Method | Path | Description | Auth |
| --- | --- | --- | --- |
| GET | `/health` | Health check (DB / Redis / storage / AI mode) | |
| POST | `/auth/register` · `/auth/login` | Register / log in | |
| GET | `/auth/me` | Current user | ✓ |
| GET | `/users/:username` | User profile and stats | |
| PATCH | `/users/me` | Update profile, watermark template, and toggle | ✓ |
| POST | `/users/:username/follow` | Follow / unfollow | ✓ |
| GET | `/me/stats` | My stats and visited cities | ✓ |
| GET | `/cities` · `/pois` · `/pois/:id` · `/search` | Cities, attractions, and search | |
| GET/POST | `/posts` | List / create posts | Create requires login |
| GET/DELETE | `/posts/:id` | Detail / delete | Delete requires login and authorship |
| POST | `/posts/:id/like` · `/save` | Like / save (idempotent toggle) | ✓ |
| GET/POST | `/posts/:id/comments` | List / add comments | Add requires login |
| POST | `/uploads` | Upload image or video; returns URL and EXIF | ✓ |
| GET | `/watermarks/templates` | Watermark template list (id / name / description / family / layout / ink / inkOnLight / accent) | |
| GET/PUT | `/watermarks/config` | Current user's watermark config (template, toggle, gender) read / save | ✓ |
| POST | `/ai/guide` | Generate a guide | ✓ |
| GET/POST | `/guides` · `/guides/:id` | Guide list / save / detail | Save requires login |
| POST | `/ai/route` | Plan a route | ✓ |
| GET/POST | `/routes` · `/routes/:id` | Route list / save / detail | Save requires login |
| GET/POST | `/ai/assistant/conversations` | Conversation list (pinned first) / create | ✓ |
| PATCH/DELETE | `/ai/assistant/conversations/:id` | Rename, pin / delete conversation | ✓ |
| POST/DELETE | `/ai/assistant/conversations/:id/share` | Enable / stop read-only sharing | ✓ |
| GET | `/ai/assistant/share/:token` | Read-only shared conversation content | |

The upload endpoint uses `multipart/form-data`: `file` (display file), `original` (optional original for EXIF parsing), `kind=image|video`, `filter`, `durationSec`.

### User `gender` field contract

- **Values**: `male` / `female` / `""` (unset). Database column `users.gender text NOT NULL DEFAULT ''`, guarded by the `users_gender_check` constraint in `migrations/016_user_gender.sql` (only these three values allowed). Only machine values are stored in the database and API; Chinese labels exist only in the presentation layer.
- **Accepted in**: `POST /auth/register` (optional), `PATCH /users/me` (optional; `""` clears it).
- **Returned by**: `GET /auth/me`, `GET /users/:username`, `PATCH /users/me`, `GET /users/:username/followers|following`, `GET /users/:username/footprints`, `GET /messages/users` (find someone to chat with), and the `user` summary in posts / comments / guides / conversation members; post-card snapshots in direct messages (`PostSnapshot.author`) also carry `gender` for watermark display in chat cards.
- **Validation**: only `male` / `female` / `""` accepted. Anything else (including `MALE`, ` male`, `female `, `男`) returns 400 with body `{"error":{"code":"invalid_gender","message":"性别只能选择男或女"}}`; the server does not trim or case-correct to avoid dirty data.
- **Display mapping**: `genderLabel()` in `packages/shared` (`male → 男`, `female → 女`, empty → none) is the single source of truth, used by the profile page, cards, settings, and photo watermarks.
- **Compatibility**: non-breaking change. `gender` is an optional new field; updates from older frontends that omit it leave the existing value untouched; the empty string still means "unset", so the settings page's "Do not specify" option can still clear it. Only if we later require empty values to 400 would we update the frontend and release it as a breaking change.

---

## Implementation notes

### Filters and EXIF
On upload, the frontend bakes the selected filter into the display image with Canvas and also uploads the **original file** as `original`. The server stores both: the processed image is served for display, while the original is used only for EXIF parsing and kept. Thus "visible filter" and "complete metadata" are not mutually exclusive. A parse failure never blocks the upload; `exif` is simply empty.

### Watermarks
Watermarks are overlaid at render time from `user.watermarkTemplate` without modifying media files. Template layout is determined by `WATERMARK_TEMPLATES[].layout` in the shared package, and the frontend `<Watermark>` renders twenty clearly distinct layouts accordingly.
The 20 templates are grouped into two design families (the `family` field), and the settings page previews them in these two groups too:

- **Leica family (`family=leica`, 10 templates)**: light sans-serif / serif mixing, very tight tracking (from `0.02em`), bottom-left or bottom-right whitespace, a two-line structure "model + aperture / shutter / ISO", with an optional restrained small red dot (appearing once per template);
- **Hasselblad family (`family=hasselblad`, 10 templates)**: centered or bottom-right minimal layout, thin separators (1px hairline), wide-tracked uppercase (`0.2em`+), slash-separated parameters, low overall contrast (80% white / 60% black).

Neither family uses heavy shadows or outlines; contrast comes only from whitespace, opacity, and hairlines; the three-level type hierarchy is consistent: "model > parameters > copyright"; each template has its own palette, and `ink` (dark background) / `inkOnLight` (light background) are delivered as a pair so the settings page can switch previews between "dark background / light background".

| layout | Template (id) | Family | Look |
| --- | --- | --- | --- |
| `leica-signature` | Leica · Silver Signature (`classic`) | leica | Bottom-left three lines: a red dot before the model, serif italic parameters, faintest copyright |
| `leica-rule` | Leica · Backplate Rule (`film`) | leica | Bottom-right: serif model over a hairline rule, monospace parameters right below |
| `leica-plain` | Leica · Plain Two-Line (`minimal`) | leica | Bottom-left two white lines, no dot or line, tightest tracking |
| `leica-side` | Leica · Vertical Side Tag (`badge`) | leica | Left side three vertical columns (model / parameters / copyright), small red dot at the bottom |
| `leica-bracket` | Leica · Double-Line Bracket (`postcard`) | leica | Bottom-left: model and parameters split left/right, bracketed by two hairlines |
| `leica-frame` | Leica · Hairline Frame (`silhouette`) | leica | Inset hairline frame on all four sides, model and parameters in the bottom-left inside the frame |
| `leica-diagonal` | Leica · Diagonal Pair (`diagonal`) | leica | Model and red dot top-left, parameters and copyright bottom-right, echoing across the diagonal |
| `leica-mono` | Leica · Monospace Plaque (`mono`) | leica | Bottom-left two monospace lines, parameters in square brackets, copyright prefixed by a short dash |
| `leica-footer` | Leica · Split Footer (`footer`) | leica | Full-width hairline at the bottom: model left, parameters right above it, copyright below on the right |
| `leica-mark` | Leica · Top-Right Mark (`mark`) | leica | Top-right two right-aligned lines, a vertical hairline on the right edge, copyright omitted |
| `hasselblad-center` | Hasselblad · Axis Inscription (`ticket`) | hasselblad | Bottom-centered: uppercase model, thin divider, slash-separated parameters and copyright |
| `hasselblad-corner` | Hasselblad · Bottom-Right Minimal (`frame`) | hasselblad | Bottom-right three right-aligned lines, no dividers |
| `hasselblad-rail` | Hasselblad · Vertical Rail (`ribbon`) | hasselblad | Bottom-left: a thin vertical divider to the left of the text |
| `hasselblad-inline` | Hasselblad · Single-Line Slash (`hud`) | hasselblad | Bottom-centered single line: model and parameters all chained with slashes |
| `hasselblad-pair` | Hasselblad · Split Plaque (`square`) | hasselblad | Bottom-right: model and parameters in two columns divided by a thin vertical line |
| `hasselblad-duo` | Hasselblad · Duo Above Line (`axis`) | hasselblad | Bottom-centered: model, slash-separated parameters, a full-width hairline, copyright |
| `hasselblad-index` | Hasselblad · Index Entry (`column`) | hasselblad | Bottom-right three right-aligned lines, each starting with a small middle dot |
| `hasselblad-box` | Hasselblad · Thin-Box Plaque (`plinth`) | hasselblad | Bottom-right hairline box with model and slash-separated parameters on two lines inside |
| `hasselblad-caption` | Hasselblad · Centered Caption (`caption`) | hasselblad | Bottom-centered two lines: model on top, parameters and copyright slash-chained below |
| `hasselblad-ledger` | Hasselblad · Top-Left Ledger (`ledger`) | hasselblad | Top-left left-aligned, parameters and copyright each line prefixed with a short dash |
| `none` | No watermark (`none`) | none | Keeps the photo's original composition |

Readability: rather than vignettes or outlines, text color is chosen by photo brightness — dark photos use the template's `ink` (light text) and light photos use `inkOnLight` (dark text), so the same template works on both; the renderer then uses opacity to separate the three tiers (model / parameters / copyright) (Leica slightly higher, Hasselblad capped at 80% white / 60% black). Template ids are append-only: `classic` / `film` / `minimal` / `badge` / `none` and `postcard` / `ticket` / `frame` / `ribbon` / `hud`, as well as the later `square` / `silhouette` / `diagonal` / `mono` / `footer` / `mark` / `axis` / `column` / `plinth` / `caption` / `ledger`, all keep their old values — visuals were redone while the config structure stayed unchanged.

The settings page previews templates on real photos; switching templates or toggling watermarks immediately persists via `PUT /api/watermarks/config` and takes effect in public views; when toggled off nothing is overlaid. Signatures include the author's gender: `@username · 男` / `@username · 女` (mapped by `genderLabel()`); when gender is unset (empty string) only `@username` is shown, with no placeholder. Template ids are append-only, so visual redesigns don't break saved configs; unknown ids outside the list fall back to `classic` (now Leica · Silver Signature) in both the frontend `findWatermarkTemplate()` and backend `normalizeWatermark()`.

### Caching and rate limiting
Guides are cached for 30 minutes by request-parameter hash; AI generation is rate-limited per user per hour. When Redis is unavailable, caching and rate limiting degrade automatically without affecting the main flow.

### AI assistant task queue
- Strictly serial per conversation: one question runs at a time within a conversation; different conversations can run in parallel; per user, up to 10 tasks may be queued or running by default (`AI_ASSISTANT_USER_CONCURRENCY`)
- Tasks live only in Redis; after the model and tools finish, the "user question + assistant reply" pair is written to PostgreSQL in one go and the Redis data is deleted; history lives only in PG and survives restarts
- Completion events are broadcast to all instances via Redis Pub/Sub, then pushed to local WebSockets; the frontend uses WS push instead of polling, and re-checks in-flight tasks once after reconnecting
- Multi-pod deployment: execution leases (2-minute TTL, renewed every 30 seconds by the worker) ensure each task is executed by exactly one instance; if an instance crashes, its lease expires naturally and recovery loops on other instances re-enqueue the task without duplicating tool calls

### AI assistant conversation management
- Conversation list is ordered by "pinned → recently updated"; the frontend further groups them into Today / Last 7 days / Earlier; renaming only changes the title and does not move the conversation in the list
- Pin and share state live in `ai_conversations` (`pinned_at`, `share_token`) and disappear with the conversation
- Sharing is read-only: enabling it generates a random token that lets anyone with the link view the full conversation; copying again returns the same link, and stopping sharing invalidates it immediately

### Security
- Passwords hashed with bcrypt, JWT HS256 with a 7-day default lifetime
- Uploads are content-sniffed; size limits differ for images and videos
- Posting, commenting, and following all require login; deleting a post checks authorship
- Media URLs only accept http/https

---

## Troubleshooting

**`docker` command not found**
The scripts auto-detect Docker Desktop's CLI path. If that still fails, make sure Docker Desktop is running, or add `docker` to `PATH` manually.

**Go dependency download timeouts**
`scripts/go-env.sh` defaults to the proxy chain `https://goproxy.cn,https://proxy.golang.org,direct`. To customize, set `GOPROXY` explicitly in your shell.

**Port already in use**
PostgreSQL / Redis already use 5433 / 6380. If 8080 or 5173 is taken, change `PORT` in `.env` and the port / proxy target in `apps/web/vite.config.ts`.

**Images upload but EXIF is empty**
Some social apps strip EXIF when exporting images; the frontend must also upload the `original` file. Run `go test ./internal/media/` to verify the parser.

**Switching to MinIO**
```bash
docker compose --profile s3 up -d
# set STORAGE_DRIVER=s3 in .env
```

---

## License

This project is licensed under the [MIT License](LICENSE).

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md), the [Code of Conduct](CODE_OF_CONDUCT.md), and our [Security Policy](SECURITY.md).

Demo images come from public image hosts; replace them with your own assets for production use.
