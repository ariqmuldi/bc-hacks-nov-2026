# Loop mobile API (v1)

The contract between the web backend (`web/`) and the iOS app (`mobile/`). The web app
implements it under `web/src/app/api/v1/`; the iOS app consumes it from `mobile/Loop/Services/`.
Change this file in the same PR as any change to either side.

## Conventions

- **Base URL:** `{APP_URL}/api/v1`. In local development that is `http://localhost:3000/api/v1`.
- **Format:** JSON, UTF-8, `camelCase` keys.
- **Dates:** ISO 8601 UTC strings with milliseconds, for example `"2026-11-28T08:15:00.000Z"`.
- **Money:** integer cents (`valueCents`). Currency is CAD everywhere for now.
- **IDs:** opaque strings. Never parse them.
- **Nulls:** optional values are sent as explicit `null`, never omitted.
- **Unknown fields:** clients must ignore fields they don't know. Unknown enum values should
  fall back to a sensible default (`other`) instead of failing to decode.

### Authentication

Every endpoint except `GET /health` and `POST /devices` requires:

```
Authorization: Bearer <deviceToken>
```

A device token identifies one app install. It maps to an anonymous *consumer*, the
cross-business identity that owns loyalty cards. There are no accounts or passwords.

### Errors

Any non-2xx response has this body:

```json
{ "error": { "code": "not_found", "message": "That business doesn't exist." } }
```

| HTTP | `code` | Meaning |
|---|---|---|
| 400 | `invalid_request` | Body or query failed validation. |
| 401 | `unauthorized` | Missing or unknown device token. Register again. |
| 403 | `forbidden` | The card belongs to someone else, or is blocked. |
| 404 | `not_found` | No such business or card. |
| 404 | `wallet_passes_unavailable` | Pass signing isn't configured on this server. |
| 409 | `conflict` | The action can't be applied in the current state. |
| 429 | `rate_limited` | Too many requests. |
| 500 | `server_error` | Unexpected failure. |

## Endpoints

### `GET /health` (no auth)

```json
{ "ok": true, "name": "loop", "version": "0.1.0", "walletPassesEnabled": false }
```

`walletPassesEnabled` says whether `GET /cards/{id}/pass` can return a signed pass.

### `POST /devices` (no auth)

Registers an app install and returns its token. Store the token in the Keychain.

Request (`platform` is `"ios"` or `"android"`; `appVersion` and `pushToken` are optional):

```json
{ "platform": "ios", "appVersion": "0.1.0", "pushToken": null }
```

Registrations are limited to 60 per network every 10 minutes (`429 rate_limited` beyond that).

Response `201`:

```json
{ "deviceToken": "ldt_3f9c…", "consumerId": "con_01HZ…" }
```

### `PATCH /devices/me`

Updates the APNs token (or clears it with `null`).

Request: `{ "pushToken": "a1b2c3…" }` → Response `200`: `{ "ok": true }`

### `GET /businesses`

Lists businesses that are live, verified by a Loop admin, and have a location on the map.

| Query | Type | Notes |
|---|---|---|
| `lat`, `lng` | number | Optional. When both are present, results are sorted by distance and `distanceMeters` is filled in. Otherwise sorted by name. |
| `category` | `Category` | Optional filter. |
| `q` | string | Optional case-insensitive search over name, tagline and category. |

Response `200`: `{ "businesses": [BusinessSummary] }`

### `GET /businesses/{id}`

Response `200`: `{ "business": BusinessDetail }`. Accepts the same optional `lat`/`lng`.

### `POST /businesses/{id}/join`

Creates the caller's card for that business (join source `app`). The welcome stamp is applied
if the program has one. Joining twice is safe: the existing card comes back with `200`.

Request: `{ "marketingOptIn": true }`

Response `201` (or `200` if already a member): `{ "card": Card }`

Someone who left the program and joins again gets their old card back, stamps included (`200`).
A business that is paused or not live yet answers `409 conflict`.

### `GET /cards`

The caller's cards, excluding removed ones, sorted by fewest stamps left until a reward
(cards with a reward waiting come first).

Response `200`: `{ "cards": [Card] }`

### `GET /cards/{id}`

Response `200`:

```json
{ "card": Card, "activity": [ActivityItem], "messages": [Message] }
```

`activity` and `messages` are newest first, at most 50 each.

### `PATCH /cards/{id}`

Request: `{ "marketingOptIn": false }` → Response `200`: `{ "card": Card }`

Opting out stops promotional messages. Stamp and reward updates still arrive.

### `DELETE /cards/{id}`

Leaves the program. Response `204` with no body. The card disappears from `GET /cards`.

### `GET /cards/{id}/pass`

Response `200` with `Content-Type: application/vnd.apple.pkpass` and the signed pass bytes, ready
for `PKAddPassesViewController`. Responds `404 wallet_passes_unavailable` when the server has no
signing certificate; in that case the card lives in the app only.

### `GET /messages`

Messages across all the caller's cards, newest first, at most 100.

| Query | Type | Notes |
|---|---|---|
| `since` | ISO date | Optional. Only messages sent strictly after this instant. |

Response `200`: `{ "messages": [Message] }`

The app polls this while in the foreground and turns new items into local notifications when
remote push isn't available.

### `GET /savings`

Response `200`: `{ "savings": Savings }`

### `POST /nearby-promotions/{id}/trigger`

The app calls this when the user walks into one of a nearby promotion's spots
(`Card.nearbyPromotions`). The request has no body and carries no location: only which
promotion fired. The server applies the same guardrails as every other promotion (consent,
audience, the weekly message cap, the promotion's once-a-day cooldown, holdout, quiet hours and
the promotion's active hours) and answers what to show.

Response `200` when the alert should be shown:

```json
{ "message": Message, "reason": null }
```

Post `message.body` as a local notification titled with `message.businessName`, with the
identifier `message-<message.id>` so showing it twice replaces rather than stacks. The message is
also recorded, so it appears in `GET /messages` with `shownAsNearbyAlert: true`.

Calling again on the same day (in the business's time zone) after a message was sent answers the
**same** message, and nothing new is sent or counted. That lets the app retry when the first
response was lost. The app shows at most one nearby alert per business per day on its own.

Response `200` when nothing should be shown:

```json
{ "message": null, "reason": "frequency_cap" }
```

`reason` is one of `"ended"`, `"outside_hours"`, `"not_in_audience"`, `"opted_out"`,
`"card_removed"`, `"blocked"`, `"frequency_cap"`, `"budget"`, `"cooldown"`, `"duplicate"`,
`"holdout"` or `"quiet_hours"`. Treat any other value the same way: show nothing.

A refused entry is not stored, so the business never sees when a member walked by. The dashboard
shows only totals for nearby promotions.

`404 not_found` when the promotion doesn't exist or the caller has no card at its business.
Limited to 30 calls a minute per device (`429 rate_limited`).

A nearby alert never changes the card's `latestMessage` or its Wallet pass, so the lock screen
doesn't announce the same message a second time.

### `POST /taps`

Lets the app handle a Loop tap link itself (a deep link from an NFC tag or the counter QR code)
instead of opening the browser.

Request: `{ "url": "https://loop.example/t/k_8dj2…?k=Zx81…" }`

Response `200`: `{ "result": TapResult }`

A tap that is rejected for a business reason (cooldown, expired code) still returns `200` with
the matching `outcome`. Only malformed requests return an error status. Taps are limited to 30 a
minute per device (`429 rate_limited`).

What a valid tap does depends on the caller's card at that business:

| Card | Result |
|---|---|
| None yet | Creates it with the welcome stamp: `joined`. |
| Has a reward waiting | Nothing changes yet: `reward_available` with a `tapSession`. Ask the customer, then call `POST /taps/complete`. |
| Otherwise | Adds a stamp: `stamped`, or `cooldown` if it is too soon or today's limit is reached. |

A tap proof (one-time code or secure-tag counter) is used up by this call, even when the outcome
is `cooldown`.

### `POST /taps/complete`

Finishes a tap that answered `reward_available`. The customer either uses the reward now or
keeps it and collects a stamp for this visit.

Request:

```json
{ "tapSession": "ts_3kQ…", "action": "redeem" }
```

`action` is `"redeem"` or `"stamp"`. A `tapSession` works once and expires 5 minutes after the tap.

Response `200`: `{ "result": TapResult }` with `outcome`:

- `redeemed`: the oldest waiting reward was used. Show the customer's screen to staff as proof.
- `stamped` or `cooldown`: for `"action": "stamp"`, exactly as for a normal tap.
- `invalid`: the session is unknown, expired or already used. Tap again.

## Types

### `Category`

`"coffee" | "bubble_tea" | "bakery" | "restaurant" | "dessert" | "barber" | "salon" | "fitness" | "retail" | "other"`

### `StampIcon`

`"cup" | "star" | "heart" | "leaf" | "scissors" | "paw" | "bolt" | "donut" | "bowl" | "dumbbell"`

### `Brand`

```json
{
  "backgroundColor": "#1F3A2E",
  "foregroundColor": "#FFFFFF",
  "labelColor": "#B9D1C4",
  "accentColor": "#E8B04A",
  "stampIcon": "cup",
  "logoText": "LC",
  "logoUrl": null,
  "heroImageUrl": null
}
```

Colors are always `#RRGGBB`. `logoText` is a 1–3 character monogram to draw when `logoUrl` is
`null`. Image URLs are absolute.

### `Program`

```json
{
  "id": "prg_01HZ…",
  "name": "Coffee card",
  "summary": "Buy 9, get your 10th coffee free",
  "stampsRequired": 10,
  "rewardTitle": "Free coffee",
  "rewardValueCents": 550
}
```

### `Offer`

```json
{
  "id": "off_01HZ…",
  "kind": "double_stamps",
  "title": "Double stamps",
  "description": "Earn 2 stamps per visit through Friday.",
  "endsAt": "2026-12-04T07:59:59.000Z"
}
```

`kind`: `"double_stamps" | "bonus_stamps" | "free_item" | "percent_off" | "bogo"`. `endsAt` may be `null`.

### `MembershipSummary`

```json
{ "cardId": "crd_01HZ…", "stamps": 7, "stampsRequired": 10, "rewardsAvailable": 0 }
```

### `BusinessSummary`

```json
{
  "id": "biz_01HZ…",
  "slug": "the-library-cafe",
  "name": "The Library Café",
  "category": "coffee",
  "tagline": "Slow-bar espresso next to the stacks",
  "address": "3297 University Way",
  "city": "Kelowna, BC",
  "latitude": 49.9404,
  "longitude": -119.3953,
  "distanceMeters": 240,
  "isOpenNow": true,
  "todayHours": "7:00 AM – 6:00 PM",
  "brand": Brand,
  "program": Program,
  "activeOffer": null,
  "memberCount": 184,
  "isNew": false,
  "membership": null
}
```

- `distanceMeters` is `null` when the request had no `lat`/`lng`.
- `latitude`/`longitude` are always real coordinates in `GET /businesses`. Inside a `Card`, a
  business that never set a location has `0`/`0`; treat that as "no location".
- `isOpenNow` and `todayHours` are `null` when the business hasn't set hours. `todayHours` is
  `"Closed"` on closed days.
- `activeOffer` is the business-wide offer currently running, or `null`.
- `membership` is the caller's card summary, or `null` when they haven't joined.

### `BusinessDetail`

Everything in `BusinessSummary`, plus:

```json
{
  "description": "Longer paragraph about the business.",
  "phone": "+1 250 555 0142",
  "website": "https://example.com",
  "hours": [
    { "day": 0, "opens": null, "closes": null },
    { "day": 1, "opens": "07:00", "closes": "18:00" }
  ],
  "offers": [Offer],
  "terms": "One stamp per visit. Rewards expire 90 days after they're earned."
}
```

`hours` always has 7 entries. `day` is `0` (Sunday) to `6` (Saturday). Times are 24-hour local
time; `null` opens/closes means closed that day.

### `Card`

```json
{
  "id": "crd_01HZ…",
  "businessId": "biz_01HZ…",
  "business": BusinessSummary,
  "stamps": 7,
  "stampsRequired": 10,
  "rewardsAvailable": 1,
  "rewards": [
    {
      "id": "rwd_01HZ…",
      "title": "Free coffee",
      "valueCents": 550,
      "earnedAt": "2026-11-20T18:02:11.000Z",
      "expiresAt": "2027-02-18T18:02:11.000Z"
    }
  ],
  "lifetimeVisits": 23,
  "totalSavedCents": 1100,
  "joinedAt": "2026-09-03T16:40:00.000Z",
  "lastVisitAt": "2026-11-26T17:12:45.000Z",
  "marketingOptIn": true,
  "scanCode": "LP-7K2M-9QXD",
  "latestMessage": { "body": "7/10. 3 more for a free coffee.", "sentAt": "2026-11-26T17:12:45.000Z" },
  "activeOffer": null,
  "walletPassAvailable": false,
  "webCardUrl": "http://localhost:3000/c/act_…",
  "nearbyPromotions": [NearbyPromotion],
  "referral": {
    "url": "http://localhost:3000/r/K7QX2MPA",
    "friendStamps": 1,
    "friendStartStamps": 2,
    "referrerStamps": 1,
    "friendsJoined": 3,
    "friendsRewarded": 2
  }
}
```

- `rewards` lists rewards that are earned and not yet used. `rewardsAvailable` is its length.
  `expiresAt` may be `null`.
- `scanCode` is what staff scan or type at the counter. Render it as a QR code and as text.
- `activeOffer` is an offer attached to this card, or else the business-wide one, or `null`.
- `latestMessage` and `lastVisitAt` may be `null`.
- `business.membership` inside a card is always filled in.
- `nearbyPromotions` lists the promotions this card should watch for. It is empty when the
  card has opted out of promotions, is blocked, or isn't in a promotion's audience.
- `referral` is this card's invite link (see [Referrals](#referrals)). It is `null` when the
  business has referrals turned off, or the card was removed or is blocked.

### `NearbyPromotion`

```json
{
  "id": "cmp_01HZ…",
  "spots": [
    { "id": "s1", "latitude": 49.94, "longitude": -119.3954, "radiusMeters": 200 }
  ],
  "activeHours": { "weekdays": [1, 2, 3, 4, 5], "startHour": 14, "endHour": 18, "timeZone": "America/Vancouver" }
}
```

- A business picks up to 5 spots anywhere on the map, each a circle of 100–1000 m.
- `activeHours` is `null` when the promotion runs at any time. Otherwise `weekdays` are
  `0` (Sunday) to `6`, the hours are whole hours in `timeZone`, and `endHour` `24` means midnight.
  The app can skip calling the server outside these hours; the server checks them again.
- Watch each spot with on-device region monitoring and call
  `POST /nearby-promotions/{id}/trigger` on entry. Never send coordinates to the server.

### `ActivityItem`

```json
{
  "id": "evt_01HZ…",
  "type": "stamp",
  "title": "+1 stamp",
  "detail": "Double stamps applied",
  "stampsDelta": 1,
  "occurredAt": "2026-11-26T17:12:45.000Z"
}
```

`type`: `"join" | "stamp" | "reward_earned" | "redeem" | "adjust" | "offer" | "referral" | "other"`. `detail` may be `null`.

`referral` is a bonus from inviting a friend: on the friend's card when they joined through an
invite, and on the inviter's card when that friend made their first visit.

### `Message`

```json
{
  "id": "msg_01HZ…",
  "cardId": "crd_01HZ…",
  "businessId": "biz_01HZ…",
  "businessName": "The Library Café",
  "kind": "marketing",
  "body": "We miss you! Double stamps through Friday.",
  "sentAt": "2026-11-25T19:30:00.000Z",
  "offer": null,
  "shownAsNearbyAlert": false
}
```

`kind`: `"transactional" | "marketing"`. `offer` is the offer the message carried, or `null`.
`shownAsNearbyAlert` is `true` for messages the app already showed itself as a nearby alert
(`POST /nearby-promotions/{id}/trigger`); don't notify about those again.

### `Savings`

```json
{
  "currency": "CAD",
  "totalSavedCents": 2750,
  "thisMonthCents": 550,
  "rewardsRedeemed": 5,
  "byBusiness": [
    { "businessId": "biz_01HZ…", "businessName": "The Library Café", "savedCents": 1650, "rewardsRedeemed": 3 }
  ]
}
```

### `TapResult`

```json
{
  "outcome": "stamped",
  "message": "7/10. 3 more for a free coffee.",
  "card": Card,
  "stampsEarned": 1,
  "rewardEarned": false,
  "retryAfterSeconds": null,
  "tapSession": null
}
```

`outcome`:

| Value | Meaning | `card` |
|---|---|---|
| `joined` | The tap created the caller's card (welcome stamp applied). | set |
| `stamped` | A stamp was added. `rewardEarned` is true when it completed the card. | set |
| `reward_available` | A reward is waiting and nothing was changed. `tapSession` is set; finish with `POST /taps/complete`. | set |
| `redeemed` | A reward was used (only from `POST /taps/complete`). | set |
| `cooldown` | Stamped too recently, or today's stamp limit is reached. `retryAfterSeconds` says when to try again. | set |
| `invalid` | The link isn't a valid or current tap (expired code, inactive key, unknown link, expired session). | `null`, or set when the card is known |
| `blocked` | The card can't earn at this business. | set |

- `message` is a short sentence to show the customer, in every outcome.
- `tapSession` is `null` except for `reward_available`.
- `retryAfterSeconds` is `null` except for `cooldown`.
- Clients must treat an outcome they don't know as `invalid`.

### Referrals

Every card can invite friends to the same business. Share `Card.referral.url`; it opens the
business's web join page, so the friend needs no app.

| Field | Meaning |
|---|---|
| `url` | The invite link to share (`{APP_URL}/r/{code}`). |
| `friendStamps` | Extra stamps the friend gets on top of the welcome stamp. |
| `friendStartStamps` | Stamps the friend's new card starts with (welcome + bonus). |
| `referrerStamps` | Stamps the caller gets once that friend makes a first in-person visit. |
| `friendsJoined` | Friends who got a card through this link. |
| `friendsRewarded` | Friends whose first visit has paid the caller so far. |

Rules the server enforces:

- Only a friend who is new to the business counts. Someone who has (or had) a card there, or the
  inviter themselves, joins normally with no bonus for either side.
- The inviter is paid at the friend's first in-person visit (a tap at the counter or a staff-mode
  stamp), not at sign-up. Joining by tapping at the counter is itself that visit.
- A card is paid for at most 5 friends in any 30 days. Friends beyond that still get their bonus.
- A friend has 60 days to make that first visit.
- The bonus amounts are fixed when the friend joins; the business changing them later doesn't
  change a promise already made.

## Push notifications

When the server has an APNs key (see `web/README.md`) and the device registered a `pushToken`,
each message is also sent as a visible push. The payload:

```json
{
  "aps": { "alert": { "title": "The Library Café", "body": "7/10. 3 more for a free coffee." }, "sound": "default" },
  "link": "loop://card/crd_01HZ…",
  "cardId": "crd_01HZ…",
  "businessId": "biz_01HZ…"
}
```

`link` is the deep link to open when the notification is tapped. Without push, the app finds the
same messages by polling `GET /messages?since=`.

## Related, outside `/api/v1`

These are not part of the app's JSON API but belong to the same contract:

| URL | What it is |
|---|---|
| `{APP_URL}/t/{tapKey}` | A tap link. Open it in the browser, or hand it to `POST /taps`. The app accepts `loop://tap?url=<encoded tap link>`. |
| `{APP_URL}/j/{slug}` | A business's public join page (the share link). |
| `{APP_URL}/r/{code}` | A member's invite link (`Card.referral.url`). Redirects to the join page with the invite applied. |
| `{APP_URL}/c/{token}` | The web version of one card (`Card.webCardUrl`). |
| `{APP_URL}/api/public/businesses/{id}/logo.png` | The business logo (`Brand.logoUrl` points here when a logo was uploaded). |
| `{APP_URL}/.well-known/apple-app-site-association` | Universal-link file for `/t/*`, served when `APPLE_TEAM_ID` is set. |
| `{APP_URL}/api/wallet/v1/…` | Apple's PassKit web service, called by Wallet itself to register for and fetch pass updates. |
