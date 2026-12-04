# Error codes

Every error response has the same envelope:

```json
{
  "code": "BLOCK_SOLD_WHOLE",
  "message": "Block 19 is sold whole: all 12 of its plots go together (missing plot 247, 248).",
  "errors": ["…"],
  "details": { "blockNo": 19, "plotNos": [245, 246, 247], "missingPlotNos": [247, 248] },
  "statusCode": 400,
  "timestamp": "2026-12-04T10:00:00.000Z",
  "path": "/sales"
}
```

- `code` is always present. Clients switch on it, so a code is never renamed
  once shipped.
- `message` is one readable string, in English. The admin app shows its own
  wording for the codes it knows.
- `errors` lists the separate lines when there is more than one: every failed
  field of a `VALIDATION_ERROR`, or every rule a change broke.
- `details` is present only on errors that name specific records. It holds
  numbers a client can act on, for example to highlight plots on the plan.
  Plots and blocks are given by their **numbers** (`plotNos`, `blockNo`), as on
  the plan and the site. The exception is `PLOT_NOT_FOUND`: those plots don't
  exist, so they are given by the ids that were sent. When one change breaks
  several rules, `code` and `details` describe the first one, and `errors` lists
  them all.

## Codes

| Code | Status | `details` | When |
|---|---|---|---|
| `GENERAL_ERROR` | 500 | none | Anything unexpected (the cause is logged, not sent) |
| `VALIDATION_ERROR` | 400 | none (see `errors`) | A request body or query failed validation |
| `INVALID_INPUT` | 400 | none, or `{ blockNo }` | A malformed request. `{ blockNo }`: `PATCH /blocks/:id` with a price, on a block that is not sold whole |
| `UNAUTHORIZED` | 401 | none | No token, an expired or revoked session, or the wrong token type |
| `INVALID_CREDENTIALS` | 401 | none | Wrong email or password, or wrong current password |
| `ACCOUNT_INACTIVE` | 401 | none | Right password, but the account is deactivated |
| `FORBIDDEN` | 403 | none | The role may not do this, or the record isn't the caller's (Sales) |
| `NOT_FOUND` | 404 | none | An unknown route, or a record behind an ownership check |
| `CONFLICT` | 409 | none | A generic conflict |
| `RATE_LIMITED` | 429 | none | A rate limit, or the interest form's per-mobile limit |
| `PASSWORD_UNCHANGED` | 400 | none | The new password equals the current one |
| `EMAIL_TAKEN` | 409 | none | Another account (deleted ones included) has this email |
| `CANNOT_CHANGE_SELF` | 400 | none | An admin deactivating, deleting, demoting or resetting the password of their own account |
| `USER_NOT_FOUND` | 404 | `{ userId }` | An unknown or deleted staff account (as the target, an assignee or a salesperson) |
| `USER_HAS_RECORDS` | 409 | `{ leads, sales }` | `DELETE /users/:id` on someone with leads assigned (`leads`: how many) or sales as salesperson (`sales`: how many, any status) |
| `USER_INACTIVE` | 400 | `{ userId }` | Assigning a lead, or recording a sale, for a deactivated account |
| `PROJECT_NOT_FOUND` | 404 | `{ slug }` | An unknown project slug |
| `BLOCK_NOT_FOUND` | 404 | `{ blockNo }` or `{ blockId }` | `{ blockNo }`: a bulk change by `blockNo` names a block not in the project. `{ blockId }`: `PATCH /blocks/:id` with an unknown id |
| `PLOT_NOT_FOUND` | 404 | `{ plotIds }` | Plot ids that don't exist, or aren't in the project named in the request |
| `PLOT_PRICE_REQUIRED` | 400 | `{ plotNos }` | In a priced project, a change would leave these available plots (sold on their own) without a price |
| `BLOCK_PRICE_REQUIRED` | 400 | `{ blockNo }` | In a priced project, a block sold whole with available plots would have no block price |
| `BLOCK_SOLD_WHOLE` | 400 | `{ blockNo, plotNos, missingPlotNos? }` | A change would split a block sold whole. `plotNos` lists every plot of the block. `missingPlotNos` (reserve, complete or cancel) lists the ones the request left out |
| `PLOT_NOT_AVAILABLE` | 409 | `{ plotNos }` | Reserving plots that are not available, or another user changed one of these plots a moment earlier |
| `PLOT_IN_OPEN_SALE` | 409 | `{ plotNos, saleIds }` | Setting the status directly on plots that an open reservation holds. `saleIds` are the reservations holding them |
| `PLOT_PROJECT_MISMATCH` | 400 | `{ plotNos }` | A reservation includes plots from another project (`plotNos` are those plots' numbers in their own project) |
| `LEAD_NOT_FOUND` | 404 | `{ leadId }` | An unknown or deleted lead |
| `SALE_NOT_FOUND` | 404 | `{ saleId }` | An unknown sale |
| `INVALID_STATUS_TRANSITION` | 409 | `{ saleId, status }` | Completing or cancelling a sale that is no longer reserved. `status` is its current status |

All `*No`/`*Nos` values are plot or block numbers. All `*Id`/`*Ids` values are
database ids. Number lists are sorted in ascending order.
