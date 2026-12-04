# tafaul-backend

The admin API for Tafaul Real Estate (تفاؤل العقارية). Staff sign in, change plot
prices and statuses, follow up leads, and record reservations and sales. The
public website (`tafaul-real-estate`) reads live inventory from it and sends its
interest-form leads to it; an admin app (separate repo) is its other client.

NestJS 11, Sequelize 6 (`Model.init`, no decorators), umzug migrations, JWT
bearer auth. Conventions are copied from `hhc-backend`; the departures are
listed at the end.

## Setup

```bash
source ~/.nvm/nvm.sh && nvm use 22   # Node 22 (.nvmrc)
yarn install                         # yarn 1.22
cp .env.example .env                 # then set JWT_SECRET at least
yarn migrate up                      # creates data/dev.sqlite and every table
yarn seed                            # loads the site's plan data (once)
yarn create-admin --email you@example.com --name "Your Name"
yarn start:dev                       # http://localhost:3001
```

`create-admin` prints a temporary password unless you pass `--password`. Every
other account is created by an Admin through `POST /users`.

Check it:

```bash
curl -s localhost:3001/public/projects/imtidad-wali-al-ahd-1/inventory | head -c 300
```

API docs (Swagger) are at `/documentation` when `ENABLE_DOCUMENTATION=true`.
Outside development they also need `SWAGGER_USER` and `SWAGGER_PASSWORD`
(Basic Auth); without them the docs are not published.

## Scripts

| Script | What it does |
|---|---|
| `yarn start:dev` | Development server with watch |
| `yarn build` | Compile to `dist/` (seed data is copied along) |
| `yarn start:prod` | `migrate up`, then `node dist/main.js` |
| `yarn lint` | ESLint (`--fix`) and the route authorization check |
| `yarn typecheck` | `tsc --noEmit` |
| `yarn test` | Unit specs (`src/**/*.spec.ts`), on in-memory SQLite built by the real migrations |
| `yarn test:e2e` | HTTP tests (`test/*.e2e-spec.ts`) against a fresh `data/e2e.sqlite` |
| `yarn migrate status\|up\|down` | Show, apply or revert migrations (`--yes` for a remote database) |
| `yarn migrate create <description>` | New `src/database/migrations/YYYYMMDDHHMMSS-<description>.ts` |
| `yarn migrate:dist <command>` | The same from the build |
| `yarn seed` | Load the plan snapshot into an empty database (no-op otherwise) |
| `yarn create-admin --email … --name … [--password …] [--phone …]` | Create an Admin |
| `yarn check:route-authz` | Every route has guards + `@Roles`, or `// authz: public - <reason>` |

## Environment

All variables are listed, grouped, in `.env.example` (secrets left empty).

| Group | Variables |
|---|---|
| Runtime | `NODE_ENV`, `TRANSPORT_PORT` (default 3001), `API_VERSION`, `CORS_ORIGIN` (comma-separated; the admin app's origin; `*` may stand for one host label) |
| Docs | `ENABLE_DOCUMENTATION`, `SWAGGER_USER`, `SWAGGER_PASSWORD` |
| Database | `DB_DIALECT` (`sqlite` \| `mysql` \| `postgres`), `DB_STORAGE` (sqlite, default `./data/dev.sqlite`), `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USERNAME`, `DB_PASSWORD`, `DB_LOGGING` |
| Auth | `JWT_SECRET` (required; the app refuses to start without it), `JWT_EXPIRES_IN` (1h), `JWT_EXPIRATION_REFRESH_TIME` (30d), `REFRESH_REUSE_ENFORCE`, `RBAC_ENFORCE` |
| Rate limits | `RATE_LIMIT_WINDOW_MS`/`RATE_LIMIT_MAX` (global), `AUTH_RATE_LIMIT_*` (`/auth/login`, failed attempts only), `PUBLIC_LEADS_RATE_LIMIT_*` (`POST /public/leads`, per visitor address; see docs/public-api.md), `INTEREST_LIMIT_PER_HOUR` (leads per mobile per hour, default 10) |
| Website | `SITE_REVALIDATE_URL` (the site's `POST /api/revalidate`; empty skips the webhook), `REVALIDATE_SECRET` (the secret shared by site and backend: sent to the webhook as `x-revalidate-secret`, expected from the site as `x-site-secret` with forwarded interest forms) |

## Database

SQLite while we build; MySQL or PostgreSQL at go-live. The dialect comes from
`DB_DIALECT`. Nothing in the code is SQLite-specific:

- Migrations use only `queryInterface` with `DataTypes` (no raw SQL), so the
  same files run on all three engines. `sync()` is never used.
- Enumerations are `DataTypes.ENUM` (native on MySQL, a type on PostgreSQL,
  TEXT on SQLite).
- Money is `BIGINT` halalas. PostgreSQL (and MySQL for very large values)
  return `BIGINT` and `DECIMAL` as strings; the response entities convert, so
  the API always sends numbers (riyals = halalas / 100).
- Searches use `LIKE` with the wildcards stripped from the input (SQLite has no
  default LIKE escape). On PostgreSQL `LIKE` is case-sensitive for Latin text;
  names and mobiles here are Arabic and digits.
- Reservations read plots `FOR UPDATE` (`LOCK.UPDATE`; a no-op on SQLite, which
  locks the whole database for a write) and then move them with a conditional
  update (`WHERE status = 'available'`) that must move every plot, so two
  people can never reserve the same plot on any engine.

### Switching engine at go-live

1. Add the driver: `yarn add mysql2` or `yarn add pg` (only `sqlite3` is
   installed now).
2. Create an empty database and a user for it.
3. Set `DB_DIALECT=mysql` (or `postgres`), `DB_HOST`, `DB_PORT`, `DB_NAME`,
   `DB_USERNAME`, `DB_PASSWORD`. Missing ones stop the app at boot.
4. `yarn migrate status`, then `yarn migrate up --yes` (any non-local target
   needs `--yes`). `start:prod` runs `migrate up` before starting.
5. `yarn seed` (or move the SQLite data across) and `yarn create-admin`.

Only SQLite has been run so far; the MySQL/PostgreSQL run is still to do
before go-live (Docker was not available when this was built).

### Seed data

`src/database/seeders/data/` is a snapshot of the site's `src/data/plots.json`,
`blocks.json` and Rawabi's `lots.json`/`blocks.json`. `yarn seed` loads it only
when there are no projects. Project 1's plots marked unavailable are seeded as
**sold** (an open question for the client: some may be reserved). Rawabi has no
prices yet. After seeding, the inventory endpoint reproduces the site's data
exactly (`src/database/seeders/seed.spec.ts`).

## Auth

- `POST /auth/login` with email and password returns an access token (1h) and a
  refresh token (30d), both JWTs with a `typ` claim (`access`/`refresh`) and the
  session id `sid`. Send the access token as `Authorization: Bearer …`. No
  cookies, so no CSRF surface.
- Each sign-in is a `user_sessions` row; a staff member can be signed in on
  several devices. Logout, deactivation and a password reset revoke sessions,
  and both JWT strategies refuse a token whose session is revoked, so access
  ends at once.
- `POST /auth/refresh-token` (refresh token in the body as `refreshToken`, or
  as the bearer) rotates: each refresh token works once. Presenting one that
  was already rotated away (outside a 60-second grace window for two tabs
  refreshing together) ends the session: someone else has a copy.
- The user's role is read from the database on every request, so a role change
  applies on the next call.
- Passwords: bcryptjs, cost 10, 8 to 72 characters. Accounts created or reset by
  an Admin get a 12-character temporary password, shown once, and
  `mustChangePassword: true` until `PATCH /auth/change-password`.

## Roles

| | Admin | Sales |
|---|---|---|
| Sign in, own profile, change own password | ✓ | ✓ |
| Projects, blocks and plots: read | ✓ | ✓ |
| Change prices, set statuses, bulk changes, block prices | ✓ | ✗ |
| Leads: list, read, change status, add notes | all | assigned to them |
| Leads: add by hand | ✓ (assign to anyone) | ✓ (assigned to themselves) |
| Leads: assign | ✓ | ✗ |
| Leads: delete, anonymise | ✓ | ✗ |
| Leads: CSV export | all | their own |
| Sales: list, read | all | where they are the salesperson |
| Reserve plots | ✓ (for any salesperson) | ✓ (as themselves, for their own leads) |
| Complete a sale | ✓ | their own |
| Cancel a sale | ✓ | ✗ |
| Staff accounts (create, edit, deactivate, delete) | ✓ | ✗ |
| Activity log | ✓ | ✗ |
| Dashboard | everything + recent activity | their own figures |

Enforced with `@UseGuards(JwtAuthGuard, RolesGuard)` + `@Roles(...)` on every
route, and for records a Sales user may only see when they own them, with
`assertOwnership()` / `ownerScope()` (`src/common/ownership/ownership.util.ts`).
`yarn lint` fails on a route with neither guards + `@Roles` nor a
`// authz: public - <reason>` comment.

## Endpoints

Envelope as in hhc-backend: `{ success, message, data }`, errors
`{ code, message, errors?, details?, statusCode, timestamp, path }`. Every
error code and its `details` (the plot and block numbers a rule refused) is in
[docs/errors.md](docs/errors.md). Lists take
`offset`, `limit`, `orderBy` (an allowlist per list), `order` and return
`{ count, offset, limit, orderBy, order, <items> }`. Prices are riyals.

| Method | Path | Who |
|---|---|---|
| POST | `/auth/login` | public |
| POST | `/auth/refresh-token` | refresh token |
| POST | `/auth/logout` | both |
| GET | `/auth/me` | both |
| PATCH | `/auth/change-password` | both |
| GET | `/users` (with per-person lead, reservation and sales figures) | Admin |
| POST | `/users` | Admin |
| PATCH | `/users/:id` (name, phone, role) | Admin |
| PATCH | `/users/:id/deactivate`, `/users/:id/activate` | Admin |
| POST | `/users/:id/reset-password` | Admin |
| DELETE | `/users/:id` (soft; only with no leads assigned and no sales, else 409 `USER_HAS_RECORDS`) | Admin |
| GET | `/projects` (counts and area by status, available stock value) | both |
| GET | `/projects/:slug/plots` (ids = comma-separated plot ids, max 200; block, status, use, sale, areaMin/Max, priceMin/Max, search = plot number) | both |
| POST | `/projects/:slug/plots/bulk` (`plotIds` or `blockNo`; `setStatus` \| `setPrice` \| `adjustPercent`) | Admin |
| GET | `/plots/:id` (with its open reservation and history) | both |
| PATCH | `/plots/:id` (price, status) | Admin |
| GET | `/projects/:slug/blocks` | both |
| PATCH | `/blocks/:id` (price of a block sold whole) | Admin |
| GET | `/leads` (status, source, projectSlug, assignedToId, search; duplicateMobileCount) | both |
| GET | `/leads/export.csv` | both |
| GET | `/leads/:id` (with notes) | both |
| POST | `/leads` | both |
| PATCH | `/leads/:id/assign` | Admin |
| PATCH | `/leads/:id/status` | both |
| POST | `/leads/:id/notes` | both |
| DELETE | `/leads/:id` (soft delete) | Admin |
| PATCH | `/leads/:id/anonymise` | Admin |
| GET | `/sales` (status, projectSlug, salespersonId, leadId) | both |
| GET | `/sales/:id` | both |
| POST | `/sales` (reserve) | both |
| PATCH | `/sales/:id/complete` | both |
| PATCH | `/sales/:id/cancel` | Admin |
| GET | `/dashboard` | both |
| GET | `/activity-logs` (actorId, action, entityType, entityId, projectSlug, startDate, endDate) | Admin |
| GET | `/public/projects/:slug/inventory` | public |
| POST | `/public/leads` | public |
| GET | `/health` | public |

"both" = Admin and Sales, with Sales limited to their own records as in the
roles table.

## Business rules

Ported from the site's `src/utils/buildCatalog.ts` into
`src/modules/plots/plots.helper.ts`, and checked before every price or status
is saved (a refused change saves nothing):

- A block sold whole (`wholeSale`) is never split: its plots always share a
  status, a reservation must take all of them (`BLOCK_SOLD_WHOLE`), and its
  sale completes or cancels them together.
- In a priced project, an available plot offered on its own needs a price
  (`PLOT_PRICE_REQUIRED`), and an available block sold whole needs a block price
  (`BLOCK_PRICE_REQUIRED`).
- Plot statuses: available → reserved (reserve), reserved → sold (complete),
  reserved → available (cancel, Admin). An Admin may also set a status directly,
  except on plots an open reservation holds (`PLOT_IN_OPEN_SALE`).
- A reservation's agreed price defaults to the listed price (plot prices, or the
  block price for a block sold whole).
- The lead follows the sale: reserved on reservation, won on completion, back to
  contacted on cancellation.

### Removing records

- `DELETE /leads/:id` soft-deletes (paranoid): the lead disappears from reads
  but stays in the figures, and still counts against its mobile's hourly limit.
- `PATCH /leads/:id/anonymise` removes the person and keeps the record. The name
  becomes 'عميل محذوف', and the mobile, broker and plot text are cleared (the API
  returns `mobile: null`). The notes are deleted, and the lead's earlier
  activity rows are blanked: their label, the name and mobile in descriptions,
  and those fields in `changes`. Status and assignment stay, so the figures stay
  right. Anonymised leads no longer count for the per-mobile limit or the
  duplicate-mobile flag. Sales the person bought keep their own buyer name and
  mobile.
- `DELETE /users/:id` soft-deletes an account with no leads assigned and no
  sales as salesperson. Otherwise it answers 409 `USER_HAS_RECORDS` with
  `{ leads, sales }`, so the admin reassigns the leads or deactivates instead.
  The account's sessions end, and its email stays taken.
- Every removal writes an activity row.

Every price, status, lead, sale and staff change writes an `activity_logs` row
with `{ field: { from, to } }` changes (prices in riyals), through
`ActivityLogService.safeLog`/`safeLogBulk`, which never throw. Each row also
carries `metadata.label`, a human label for its record ('قطعة 56', 'بلك 19',
the lead's or staff member's name, a sale's buyer), returned by
`GET /activity-logs` as `entityLabel` (null on rows written before labels).

## Public contract and the website's webhook

The two public routes and their exact shapes are in
[docs/public-api.md](docs/public-api.md).

After any change to a plot's or block's price or status, the backend calls the
site's revalidate route so its cached inventory is dropped and the public pages
show the change within seconds:

```http
POST ${SITE_REVALIDATE_URL}
x-revalidate-secret: ${REVALIDATE_SECRET}
content-type: application/json

{ "tags": ["project:<slug>"] }
```

It is fire-and-forget (`src/modules/revalidate/revalidate.service.ts`): a slow
or failing site never fails the change, the failure is only logged, and an
empty `SITE_REVALIDATE_URL` skips it. Set the same `REVALIDATE_SECRET` on both
sides.

## Structure

```
src/
  main.ts, app.setup.ts       bootstrap; helmet, CORS, rate limits, pipe, filter
  setup-swagger.ts
  configuration/              env getters (fail closed on JWT_SECRET, DB settings)
  common/                     Enums, guards, decorators, dtos, pipes, interceptors,
                              ownership, utils (money, Riyadh time, rate-limit key)
  shared/                     response-builder, http-exception.filter, error-codes,
                              validator (pagination, LIKE terms)
  database/                   connection, models registry, DatabaseService,
                              migrate CLI + migrator, migrations, seeders, testing helpers
  models/schemas/             one Model.init per table
  modules/<feature>/          controller, service, repository, interface
                              (ResponseEntity classes), constants, helper, dto/, specs
  scripts/create-admin.ts
scripts/check-route-authz.js  run by yarn lint
docs/public-api.md            the website's contract
docs/errors.md                every error code and its details
```

## Departures from hhc-backend

- **Database engine from env** (`DB_DIALECT`): hhc is MySQL only. Migrations
  are queryInterface-only, there is no SQL-dump baseline or schema fingerprint,
  and no MySQL advisory lock around `migrate up` (no portable equivalent: run
  migrations from one place, the deploy's `start:prod`).
- **Models registered in `database/models.ts`** rather than inside
  `DatabaseService`, so the seed and create-admin scripts share them.
  Associations carry no constraints; foreign keys come from the migration.
- **Plain `INTEGER` ids** instead of `INTEGER.UNSIGNED` (PostgreSQL has no
  unsigned).
- **No single-device sessions**: staff use a laptop and a phone at once.
- **Strict token types**: no transition window for tokens without `typ`, and
  refresh-reuse enforcement is on by default (there are no legacy tokens).
- **Role from the database** on each request, not from the token.
- **Change password always needs the current one**, even for a temporary
  password.
- **`activity_logs.projectId`** replaces hhc's `facilityId` as the dedicated
  indexed scope column; `projectSlug` is also kept in `metadata`. Filtering by
  project uses the column, because JSON-path queries differ per engine.
- **Error envelope on 429s** from express-rate-limit too (hhc sends a different
  shape there), and every error carries a `code`, including Passport's 401.
- **A failed database connection stops the boot** instead of being logged.
