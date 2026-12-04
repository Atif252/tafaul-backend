# Public API contract

What the public website (`tafaul-real-estate`) calls. These two routes need no
token. The site parses the inventory with zod (`src/types/inventory.ts` there),
so the shapes below are a contract: never rename, remove or retype a field
without changing the site first.

Base URL: the site's `TAFAUL_API_URL`.

## Envelopes

Every response uses the same envelopes as the rest of the API.

Success:

```json
{ "success": true, "message": "…", "data": { … } }
```

Error:

```json
{
  "code": "PROJECT_NOT_FOUND",
  "message": "No project with the slug \"x\"",
  "errors": ["…"],
  "details": { "slug": "x" },
  "statusCode": 404,
  "timestamp": "2026-12-03T10:00:00.000Z",
  "path": "/public/projects/x/inventory"
}
```

`errors` is present only when there is more than one line to show (validation).
`details` is present only on errors that name specific records. Every code and
its `details` shape is listed in [errors.md](errors.md).

## GET /public/projects/:slug/inventory

A project's live plot statuses and prices.

| Slug | Name | Priced |
|---|---|---|
| `imtidad-wali-al-ahd-1` | جوهرة العاصمة | yes |
| `rawabi-aljumum` | روابي الجموم | no |

Response `200`:

```json
{
  "success": true,
  "message": "Inventory fetched successfully",
  "data": {
    "project": { "slug": "imtidad-wali-al-ahd-1", "name": "جوهرة العاصمة", "priced": true },
    "blocks": [
      { "no": 3, "wholeSale": false, "price": null },
      { "no": 19, "wholeSale": true, "price": 9365082 }
    ],
    "plots": [
      {
        "no": 56,
        "block": 3,
        "use": "residential",
        "sale": "individual",
        "status": "available",
        "area": 762.16,
        "price": 914592,
        "frontage": null
      }
    ],
    "updatedAt": "2026-12-03T10:00:00.000Z"
  }
}
```

| Field | Type | Notes |
|---|---|---|
| `project.slug`, `project.name` | string | |
| `project.priced` | boolean | `true`: every available plot has a price (or its block does) |
| `blocks[].no` | integer > 0 | Every block any plot is in, sorted by number |
| `blocks[].wholeSale` | boolean | The block is sold only as a whole |
| `blocks[].price` | number > 0 or `null` | Riyals. The whole block's price, for `wholeSale` blocks |
| `plots[].no` | integer > 0 | Unique in the project, sorted by number |
| `plots[].block` | integer > 0 | Block number |
| `plots[].use` | `residential` \| `mixed` | |
| `plots[].sale` | `individual` \| `developer` \| `block` | `block`: sold only with its whole block |
| `plots[].status` | `available` \| `reserved` \| `sold` | |
| `plots[].area` | number > 0 or `null` | Square metres |
| `plots[].price` | number > 0 or `null` | Riyals, base price before RETT and brokerage |
| `plots[].frontage` | number > 0 or `null` | Metres (developer plots) |
| `updatedAt` | ISO 8601 string | Latest change to the project, a block or a plot |

Guarantees the backend enforces before saving any change:

- In a priced project, an `available` plot whose `sale` is not `block` has a `price`.
- In a priced project, a `wholeSale` block with `available` plots has a `price`.
- All plots of a `wholeSale` block share one `status` (a block sold whole is
  never split).
- Numbers are never `0`: a missing value is `null`.

Errors: `404 PROJECT_NOT_FOUND` for an unknown slug.

The response carries `Cache-Control: no-store`; the site caches it itself
(`'use cache'` with the tag `project:<slug>`), and the backend tells it when to
drop that copy (below).

## POST /public/leads

The interest form. The rules mirror the site's zod schema
(`src/modules/Interest/interest.validation.ts`), so anything the form accepts is
accepted here.

Headers the website's server sends when it forwards the form:

| Header | Value |
|---|---|
| `x-site-secret` | `REVALIDATE_SECRET`, the secret shared by the site and the backend |
| `x-client-ip` | The visitor's address as the site saw it (IPv4 or IPv6) |

The per-IP limiter keys on `x-client-ip` only when `x-site-secret` matches
(compared in constant time) and `x-client-ip` is a valid address. Without them,
or with a wrong secret or a malformed address, it keys on the connecting
address, as for any other caller. A caller can't choose its own bucket without
the secret.

Request:

```json
{
  "name": "محمد العتيبي",
  "mobile": "0551234567",
  "broker": "1100012345",
  "project": "imtidad-wali-al-ahd-1",
  "plot": "56",
  "consentText": "أوافق على …",
  "website": ""
}
```

| Field | Required | Rule |
|---|---|---|
| `name` | yes | Trimmed, 2 to 80 characters |
| `mobile` | yes | Arabic-Indic (٠-٩) and Persian (۰-۹) digits become 0-9, spaces and dashes are removed, then it must match `^05\d{8}$`. Stored normalised. |
| `broker` | no | Trimmed, up to 20 characters of `A-Z a-z 0-9 -`. Empty = not given |
| `project` | no | Up to 60 characters. Kept (as the lead's project) when it is a known slug, otherwise ignored |
| `plot` | no | Up to 60 characters, free text (the plot or block they named) |
| `consentText` | yes | The exact consent wording the person agreed to |
| `website` | no | Honeypot, hidden from people. Non-empty: the request gets the normal `201` with `id: 0` and nothing is saved |

Unknown fields are dropped.

Response `201`:

```json
{ "success": true, "message": "Thank you, we will be in touch", "data": { "id": 42 } }
```

Errors:

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | A rule above fails; `errors` lists each one |
| 429 | `RATE_LIMITED` | More than `INTEREST_LIMIT_PER_HOUR` (default 10) leads for this mobile in the last hour, or too many requests from one IP (`PUBLIC_LEADS_RATE_LIMIT_*`) |

The per-IP ceiling is `PUBLIC_LEADS_RATE_LIMIT_MAX` per
`PUBLIC_LEADS_RATE_LIMIT_WINDOW_MS` (20 an hour by default), per visitor when
the site forwards the headers above. If the site forwards without them, every
lead shares the site's own address and one bucket.

## The revalidate webhook (backend → site)

After any change to a plot's or block's price or status (a price edit, a bulk
change, a reservation, a completed or cancelled sale), the backend calls:

```http
POST ${SITE_REVALIDATE_URL}
content-type: application/json
x-revalidate-secret: ${REVALIDATE_SECRET}

{ "tags": ["project:imtidad-wali-al-ahd-1"] }
```

`REVALIDATE_SECRET` is the one secret shared by the two sides, used both ways:
here, and as `x-site-secret` on forwarded interest forms. Set the same value on
both.

The site checks the secret and calls `revalidateTag` for each tag, so its next
request fetches the inventory again. The call is fire-and-forget with a
5-second timeout: if the site is down or answers an error, the change is still
saved and the failure is logged. With `SITE_REVALIDATE_URL` empty the webhook
is skipped.
