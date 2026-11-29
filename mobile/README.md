# Mobile app (iOS)

The Loop consumer app, built with SwiftUI. It's the optional companion to the wallet card: people
use it to find loyalty programs nearby, keep all their cards in one place, and see what they've
saved. Product spec: [`../PRD.md`](../PRD.md), section 8.7. API contract: [`../docs/api.md`](../docs/api.md).

## What's in the app

| Tab | What it does |
|---|---|
| **Discover** | Today's deals as a swipeable carousel of photo cards over a wash of the current photo's colours (offers at places you collect at first, then cards close to a reward, then other offers), the reward that's ready (with **Gift** and **Show code**), every place nearby, and an invite row. The header shows the area you're in, what you've saved (tap for Savings), and your account menu. |
| **Map** | Laid out like Apple Maps: a full-screen map with the system controls, round photo pins (an orange dot means an offer is running), and a glass panel with search and a row of places that follows the selected pin. |
| **Friends** | Inviting friends, and what friends did recently and where. |

**Cards**, **Savings** and **Inbox** are pages, not tabs: they slide in over Discover from its header
(the savings pill and the account menu) and from links and notifications, with a normal back button.
Keep it that way, because an iPhone tab view with more than five tabs moves the rest into a system
"More" screen.

The tab bar is the standard system one. Scan is its prominent tab: on iOS 27 and later it sits in its
own round button beside the tabs, and on earlier versions it's an ordinary tab. Either way, choosing it
opens the scanner instead of switching tabs.

Also in the app:

- **Business pages** with hours, offers, directions, contact details and program terms. Joining takes one
  tap, with a switch for promotional messages.
- **Onboarding** that explains location and notification access before iOS asks for them.
- **Notifications** for new messages, and optional **nearby alerts** when you walk past a place where a
  reward is waiting, you're one or two stamps away, or there's an offer you've agreed to hear about.
- **Scan to collect**: the Cards tab can scan the QR code on the counter (or take a pasted link) and send
  the tap from inside the app, so the stamp lands on this app's card.
- **Deep links** for tap links, businesses, cards and tabs.
- **Settings** for the server address, notifications, muted categories, per-business offers, a privacy
  summary, and resetting the app.

## Stack

- SwiftUI and Swift 6 (strict concurrency), iOS 18+
- [XcodeGen](https://github.com/yonaskolb/XcodeGen): the Xcode project is generated from `project.yml`
- Swift Testing for unit tests
- No third-party packages. MapKit, Swift Charts, PassKit, Core Location and User Notifications come with iOS.

## Getting started

Requires macOS and **Xcode** with an iOS simulator runtime (Xcode > Settings > Components).

```bash
brew install xcodegen
cd mobile
xcodegen generate
open Loop.xcodeproj
```

In Xcode, choose an iPhone simulator and press **⌘R**.

**Run `xcodegen generate` again whenever you:**
- pull changes that touch `project.yml` or add or remove files
- add, delete, or move a file yourself

`Loop.xcodeproj` and `Loop/Info.plist` are both generated from `project.yml` and git-ignored. Change
Info.plist keys in the `info` section of `project.yml`, never in the plist.

### Running on a real iPhone

In Xcode, open the **Loop** target, go to **Signing & Capabilities**, and pick your Team. Don't commit a
team ID to `project.yml`. Everyone signs with their own account.

## Connecting to the web app

The app talks to the Loop web app (`../web`) over the API in [`../docs/api.md`](../docs/api.md).

- **Default server:** `http://localhost:3000`, set by `LoopAPIBaseURL` in `project.yml`. The simulator can
  reach a dev server on your Mac at that address.
- **Changing it:** Settings (the gear on Discover) > **Server**. On a real iPhone, enter your Mac's address
  on the same Wi-Fi (for example `http://192.168.1.20:3000`) or a public `https` address such as a tunnel
  or a deployment.

The app always says where its data comes from:

| State | When | What you see |
|---|---|---|
| **Live** | The server answers `GET /api/v1/health`. | Real data. Everything works. |
| **Offline** | The server was reachable before and isn't now. | The data saved from the last refresh, with an "Offline" banner. Changes (joining, leaving, opting out) are paused. |
| **Sample data** | This server has never been reached. | The bundled example businesses and cards, with a "Sample data" banner on every tab and detail page. Joining and leaving work in memory so the app can be explored. |

In the last two states the app retries every few seconds and switches back to live data on its own.
Sample data is never saved as if it were the user's own.

### Simulator tips

The seed data is around the UBC Okanagan campus in Kelowna. To see sensible distances, put the simulator there:

```bash
xcrun simctl location booted set 49.9404,-119.3966
```

Without a location (or when you're far from every business) the map opens on the campus.

## Deep links

| Link | Opens |
|---|---|
| `loop://tap?url=<encoded tap link>` | Sends a tap link from an NFC tag or counter QR code to `POST /taps` and shows the result |
| `https://<server>/t/<key>…` | The same, when the link is handed to the app directly |
| `loop://business/<id>` | A business page |
| `loop://card/<id>` | One of your cards |
| `loop://discover`, `loop://map`, `loop://friends` | A tab |
| `loop://cards`, `loop://savings`, `loop://inbox` | That page, opened on Discover |

Try one in the simulator (iOS asks for confirmation the first time):

```bash
xcrun simctl openurl booted "loop://cards"
```

When a tap finds a reward waiting, the result sheet asks "Use my reward now" or "Save it and collect a
stamp" and finishes the tap with `POST /taps/complete`. A redemption shows a live clock so staff can
tell it from a screenshot.

Tap links in the wild open in Safari, not the app, until the app adds the Associated Domains capability
for the server's domain. The server already hosts the `apple-app-site-association` file for `/t/*`
once `APPLE_TEAM_ID` is set there.

## Notifications and nearby alerts

- **Messages.** While the app is open it asks the server for new stamps and messages every few seconds and
  posts a local notification for each new message. In the background, iOS wakes the app now and then to do
  the same (Background App Refresh), so delivery there isn't instant.
- **Remote push** is wired up but off by default: the app asks APNs for a token and sends it with
  `PATCH /devices/me`, which fails harmlessly without the push entitlement. To turn it on, add the Push
  Notifications capability (it needs a paid developer team, so it isn't in `project.yml`) and have the
  server send pushes to the stored tokens.
- **Nearby alerts** use Core Location region monitoring on the device. The app watches up to 20 circles in
  total: one around each business you've joined where a reward is waiting, you're a stamp or two away, or
  there's an offer, plus one per spot of each nearby promotion (`Card.nearbyPromotions`), the circles of
  100 to 1000 m a business drops anywhere on the map, like a library or a bus stop. Rewards come first,
  then promotions, then near misses, then offers, nearest first. Promotion spots are only watched for cards
  that accept promotions, in categories you haven't muted, with offer notifications on.
- **On entry**, the app posts at most one alert per business per day and three per day in total, and never
  while you're looking at the app (it checks when you walk in, so an app iOS relaunched in the background
  still alerts). Business alerts are written on the device and never come between 9pm and 9am, phone
  time. For a promotion spot, the business's own quiet hours apply instead, in its time zone, and the
  server checks them. The app skips the spot outside the promotion's active hours or when "Offers and
  promotions" is off in Settings (turning it off also stops watching the spots), then calls
  `POST /nearby-promotions/{id}/trigger`; the server applies its own guardrails and answers with the
  message to show, or a reason to show nothing. If the request gets no answer at all (a timeout), the
  app sends it once more; the server answers a repeat the same day with the same message, and the
  notification replaces rather than stacks. The app posts that message as a local notification. The
  server never pushes it and the Wallet card doesn't change, so there's no second notification, and the
  message comes back from `GET /messages` with `shownAsNearbyAlert: true`, which the app doesn't notify
  about again. Alerts when the app is closed need location set to "Always"; with "While Using" they only
  arrive while the app is open.
- **Location never leaves the phone.** Distances are worked out on the device, and the app does not send
  `lat`/`lng` to the server. For a nearby promotion the server learns which promotion fired, not where you
  are or which spot.

## Apple Wallet

When `walletPassAvailable` is `true` on a card, the app shows Apple's "Add to Apple Wallet" button, downloads
the signed pass from `GET /cards/{id}/pass`, and hands it to the system sheet. That needs pass signing set
up on the server. Without it, the card lives in the app and the screen says so.

## Command line

```bash
# format / lint
swift format --in-place --recursive Loop LoopTests
swift format lint --recursive Loop LoopTests
# build
xcodebuild -scheme Loop -destination 'platform=iOS Simulator,name=iPhone 17' build
# test
xcodebuild -scheme Loop -destination 'platform=iOS Simulator,name=iPhone 17' test
```

### Checking a server against the app

`LiveServerContractTests` walks every endpoint of a running server with the app's real client and
decoders. It's skipped unless you pass a server address:

```bash
TEST_RUNNER_LOOP_LIVE_SERVER=http://localhost:3000 xcodebuild test -scheme Loop \
  -destination 'platform=iOS Simulator,name=iPhone 17' -only-testing:LoopTests/LiveServerContractTests
```

It registers a throwaway device, joins a business, and leaves it again.

To see which simulators you have, run `xcrun simctl list devices available`. To create one:

```bash
xcrun simctl create "iPhone 17" "iPhone 17"
```

## Project structure

```
mobile/
├── project.yml              # XcodeGen spec (source of truth for the project and Info.plist)
├── .swift-format            # formatter config (4-space indent, 120 columns)
├── Scripts/
│   ├── generate-fixtures.mjs    # rebuilds the sample data in Loop/Resources/Fixtures
│   └── GenerateAppIcon.swift    # redraws the app icon
├── Loop/
│   ├── App/                 # entry point, AppModel (composition root), router, deep links
│   ├── Models/              # the types in docs/api.md
│   ├── Services/            # API clients, LoopStore, location, notifications, nearby alerts, storage
│   ├── Features/            # one folder per screen: Discover, Map, Business, Cards, Savings, Inbox, …
│   ├── Shared/
│   │   ├── Components/      # reusable views (loyalty card, stamp grid, rows, banners)
│   │   ├── Extensions/      # Type+Feature.swift
│   │   └── Formatting/      # distance, money, opening hours, color math
│   └── Resources/
│       ├── Assets.xcassets  # app icon and accent color
│       └── Fixtures/        # example API responses, used for sample data, previews and tests
├── LoopTests/               # unit tests, mirroring Loop/
└── CLAUDE.md                # coding conventions (also read by Claude Code)
```

### How data flows

`LiveLoopAPI` (URLSession) and `SampleLoopAPI` (bundled fixtures) both implement the `LoopAPI` protocol.
`LoopStore` owns one of each, decides which one is in use, and holds the businesses, cards, messages and
savings every screen reads. Views never call an API directly: they read from `AppModel` and `LoopStore`,
and their view models call back into the store.

### Sample data

The fixtures are example responses for every endpoint in the API contract. They're generated from one
script so they always agree with each other:

```bash
node Scripts/generate-fixtures.mjs
```

Change the script, not the JSON. If the contract changes, update the script, the models in `Loop/Models`
and `LoopTests/Models/ContractDecodingTests.swift` together.

## Friends, photos and avatars

- **Friends are sample data.** The API has no social graph yet, so friends (who has been where, recent
  activity) come from `Services/SampleSocial.swift` and only appear while the app shows sample data.
  With a live server they're hidden, so made-up friends never sit next to someone's real cards. Gift
  and Invite open the share sheet with a message; nothing is sent to the server.
- **Photos.** Ten sample businesses have a photo in `Resources/Assets.xcassets/Photos`, named
  `photo-<slug>`. `PlacePhoto` uses a business's `heroImageUrl` first, then the photo named
  after its slug, then a bundled photo for its category (so the web app's demo businesses, whose slugs
  differ, and any new business still get a picture), then its brand colour with the monogram. From Wikimedia Commons:

  | Business | Photo | Author | Licence |
  |---|---|---|---|
  | Tidewater Tea | [Thai Iced Bubble Tea, Sonoma Pho](https://commons.wikimedia.org/wiki/File:Thai_Iced_Bubble_Tea_-_Sonoma_Pho_-_Stierch_-_2019.jpg) | Missvain (Sarah Stierch) | CC BY 4.0 |
  | Noodle Theory | [Tsukemen at a Tokyo restaurant](https://commons.wikimedia.org/wiki/File:Tsukemen_at_a_Tokyo_restaurant.jpg) | City Foodsters | CC BY 2.0 |
  | The Library Café | [Latte art 4](https://commons.wikimedia.org/wiki/File:Latte_art_4.jpg) | Kim Sanso | CC0 |
  | Rise & Crumb Bakery | [Arsicault Bakery croissants](https://commons.wikimedia.org/wiki/File:Arsicault_Bakery_croissants_(24690473276).jpg) | Willis Lam | CC BY-SA 2.0 |
  | Sugar Rush Gelato | [Gelato ice cream](https://commons.wikimedia.org/wiki/File:Gelato_ice_cream.jpg) | rawpixel | CC0 |
  | Paper Lantern Books | [Interior of Cantys Bookshop](https://commons.wikimedia.org/wiki/File:Interior_of_Cantys_Bookshop_July_2022.jpg) | Nick-D | CC BY-SA 4.0 |
  | Dumpling Den | [Dumplings at Chinese restaurant in Tokyo Midtown 2](https://commons.wikimedia.org/wiki/File:Dumplings_at_Chinese_restaurant_in_Tokyo_Midtown_2.jpg) | Syced | CC0 |
  | Slice Society | [Paulie Gee's Slice Shop](https://commons.wikimedia.org/wiki/File:Paulie_Gee%27s_Slice_Shop_(35386).jpg) | Rhododendrites | CC BY-SA 4.0 |
  | Taqueria Luz | [Tacos on a plate](https://commons.wikimedia.org/wiki/File:Tacos_on_a_plate.jpg) | Evgeny Krivosheev | Public domain |
  | Kiyomi Sushi | [Sushi platter, Nikko, Japan](https://commons.wikimedia.org/wiki/File:Sushi_platter,_Nikko,_Japan.jpg) | Joli Rumi | CC BY-SA 4.0 |

  Photos were resized to 1080 px wide. The CC BY and CC BY-SA licences require this credit wherever the
  app is distributed.
- **Avatars** in `Resources/Assets.xcassets/Avatars` are faces from Microsoft's
  [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) (3D style, MIT licence), each set on a
  pastel circle at 320 px.
- **Location name.** The Discover title is the neighbourhood or city you're in. `LocationService` asks
  Apple's geocoder for it on the device, and asks again only after you move 500 m
  (`Shared/Formatting/AreaName.swift`). Loop's server never gets your coordinates.
- **Debug launch arguments:** `-LoopStartTab map` (or any tab name) opens that tab directly in Debug
  builds, for screenshots: `xcrun simctl launch booted com.loop.app -LoopStartTab friends`.
  `-LoopStartBusiness biz_tidewater_tea` opens that business's page.

## Name and bundle ID

"Loop" is a working name (see `../PRD.md`), and the bundle ID `com.loop.app` is a placeholder until we
register a real one. To rename the app, edit `project.yml` and the folder names, then run
`xcodegen generate` again.
