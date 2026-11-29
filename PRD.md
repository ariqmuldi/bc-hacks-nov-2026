# Loop — Product Requirements Document

> **Working name:** "Loop" is a placeholder.
> **Status:** Draft v0.1 · 2026-11-28
> **Scope:** Product features and behavior only. Tech stack and architecture are out of scope.

---

## 1. Summary

Loop replaces paper stamp cards with digital loyalty cards that live in Apple Wallet and Google Wallet. A customer joins by having their phone tapped at the counter. They don't need an app or an account, and they don't type anything. Every later visit is the same tap, and the card in their wallet updates within seconds.

Once a card is in someone's wallet, the business can reach that person on their lock screen. **This is the main thing we sell: a free, direct marketing channel that independent businesses have never had.** The business dashboard turns that channel into automated, personalized campaigns ("We miss you, double stamps this week", "One more visit and your next coffee is free"). It also shows the owner how much revenue those campaigns brought in.

An optional consumer app lists every participating business nearby. It browses like a food-delivery app, but for local loyalty programs. Every card advertises the app, and the app leads people to add more cards. More cards give every business on the network more reach.

---

## 2. Problem

**For customers**
- Paper cards get lost, left at home, or put through the wash, and the progress goes with them.
- People carry a stack of half-stamped cards and never know how close they are to a reward.
- There's no easy way to see which nearby places run a loyalty program or what they're offering.

**For businesses**
- Paper cards are cheap to print but they cost the business in other ways. Anyone with a similar stamp can fake them, they produce no data, and they can't be updated after they're handed out.
- The owner can't tell who the regulars are, who has stopped coming, or whether the loyalty program pays for itself.
- The marketing a small business can afford (social posts, flyers, paid ads) reaches existing customers poorly or costs too much. Building an email or SMS list takes work, and most small businesses never do it.
- Most digital loyalty tools make customers download a separate app for each business, and most customers won't.

**The opportunity**
Every smartphone already has a wallet app. Wallet cards need no download, and they can show a notification on the lock screen when they update. Add a tap at the counter, and a small business gets the convenience of a big chain's loyalty app with very little effort.

**Why start on campus**
Cafés and restaurants on and around university campuses already run paper stamp cards. Their customers are students who visit often, rely on their phones, and recommend places to each other. That makes campuses the best place to launch.

---

## 3. Vision and the growth loop

**Vision.** Local businesses still rely on old paper tools to keep customers coming back: stamp cards, coupons, membership cards, gift cards, event tickets. We want to make each of them digital, effortless for the customer, and useful as a marketing channel for the business. Stamp cards come first.

```
   Tap at the counter ──────► Card lands in Wallet ──────► Smart messages bring them back
          ▲                                                            │
          │                                                            ▼
   Add more cards ◄──────── Discover nearby offers ◄──────── "Get the app" on every card
```

1. **Tap to join.** The first visit puts a card in the customer's wallet.
2. **Card lives in the wallet.** Progress is always visible and can't be lost.
3. **Smart messages bring them back.** Win-back, "one more for free", and reward-ready messages arrive on the lock screen.
4. **Each card promotes the app.** "Find more rewards near you" appears on the back of every card and on every tap screen.
5. **The app shows nearby businesses.** Customers add more cards with one tap each and turn on nearby alerts.
6. **The network grows.** More cards per customer give businesses more reach. New businesses join because the network sends them new customers.

Businesses get two kinds of value: **retention** (bringing existing customers back) and **acquisition** (new customers who find them through the app). Customers get savings and never lose a card.

### Design principles

1. **Near-zero customer effort.** The tap is the whole experience. Earning and redeeming never require an app, an account, or a form.
2. **One motion for staff.** Nothing may slow down a rush-hour line.
3. **Every message has to be worth receiving.** Each one should be something the customer is glad to get. Caps and guardrails are on by default, because a removed card is a lost channel to that customer.
4. **Show the money.** Every feature should connect to visits and revenue the owner can see.
5. **Good defaults instead of setup work.** A business can go live in 15 minutes on sensible defaults and fine-tune later.

---

## 4. Users

| Persona | Context | What they need |
|---|---|---|
| **Business owner / manager** | Runs an independent café, bubble tea shop, bakery, or barbershop. Short on time, watches costs, isn't a marketer. | Set up in minutes, see proof it's working, and have marketing that runs on its own. |
| **Staff** | A barista or cashier during a rush, with a line out the door. | One motion per customer, no typing, and a clear sign of success or failure. Friends can't use them to game the system. |
| **Customer** | A student who is always on their phone, loses paper cards, likes deals, and hates spam. | No app or signup to start, progress they can always see, and only useful messages. |
| **Deal seeker (app user)** | Actively looks for offers and new places nearby. | One place showing every program nearby, how much they've saved, and which rewards are close. |
| **Platform admin (internal)** | Our team. | Verify businesses, handle support and abuse, and protect notification quality across the network. |

**Launch market:** independent cafés and restaurants on and around one university campus.

---

## 5. Goals, non-goals, success metrics

### Goals
1. Replace the paper stamp card with something faster at the counter.
2. Give businesses an automated way to send marketing straight to their customers' lock screens.
3. Prove ROI by showing each business the revenue that the program and its campaigns produced.
4. Build a network where each new business and each new card makes the next one easier to win.

### Non-goals (for now)
- **Ordering, delivery, or payments.** The consumer app borrows the browsing feel of a delivery app, but it does not take orders.
- **Replacing the point-of-sale system.** POS integrations come later.
- **A general email/SMS marketing tool.** Wallet updates and app push come first.
- **Chains that already have their own loyalty apps.** We serve independent businesses.
- **Reading wallet cards over NFC the way Apple Pay works.** That needs special platform approval and certified terminals (see §10).

### Success metrics
**North star: monthly repeat visits recorded through Loop.** It only grows if businesses join, customers keep their cards, and messages bring people back.

The targets below are hypotheses we'll test in the pilot.

| Area | Metric | Initial target |
|---|---|---|
| Business activation | Time from sign-up to first card issued | ≤ 15 min |
| Business activation | Cards issued per business in first 30 days | ≥ 100 |
| Business retention | Businesses still active after 3 months | ≥ 85% |
| Customer conversion | Share of join taps that end with a card in the wallet | ≥ 70% |
| Customer retention | Cards still in the wallet after 30 days | ≥ 85% |
| Counter speed | Time from tap to confirmation on the customer's screen | ≤ 3 s |
| Messaging health | Cards removed within 48 h of a marketing message | < 1% per message |
| Messaging impact | Visit lift for message recipients vs. a holdout group that got nothing | Positive and statistically significant |
| Loop | Card holders who open "Get the app" | ≥ 5% |
| Loop | Average cards held by app users vs. non-app users | ≥ 2× |

---

## 6. Product surfaces

| Surface | Used by | Purpose | Install needed? |
|---|---|---|---|
| **Wallet card** | Customer | The loyalty card itself: progress, rewards, offers, messages | No (Apple/Google Wallet) |
| **Tap screen** | Customer | A short confirmation screen that opens after a tap (join, stamp, redeem) | No |
| **Tap key** | Staff | A physical NFC tag kept behind the counter. Tapping it to a customer's phone stamps their card. | n/a |
| **Staff mode** | Staff | Counter fallback: scan a card's QR code, look a customer up by phone number, redeem, adjust | Browser on any counter device |
| **Business dashboard** | Owner, manager | Program setup, card design, customers, analytics, automations, AI | Web |
| **Consumer app** | Customer (optional) | Find nearby programs, manage all cards, track savings, get nearby alerts | iOS and Android app |
| **Admin console** | Our team | Verification, support, moderation, network-wide controls | Internal |

---

## 7. Key user journeys

### 7.1 First visit: getting the card
1. The customer orders. Staff taps the **tap key** to the customer's phone. If that fails, the customer scans the QR code on the counter display instead.
2. The phone opens the business's **join screen**. It shows the logo, the program in one line ("Buy 9, get your 10th coffee free"), and a single **Add to Apple Wallet** or **Add to Google Wallet** button, chosen automatically for the device.
3. Extra details are optional and never required. A first name and birthday are encouraged with a bonus ("+1 stamp for your birthday treat"). A phone number or email lets the customer back up the card.
4. The card is added with the **welcome stamp already on it** (1/10), and a lock-screen message confirms it.

**Target:** ≤ 15 seconds and ≤ 3 taps by the customer, from the tap to a card in the wallet.

### 7.2 Repeat visit: tap to stamp
1. Staff taps the tap key to the customer's phone.
2. The phone shows a system banner (on iPhone, the customer taps it once). The tap screen then opens with a large, animated **"+1 stamp · 7 of 10"**.
3. Within seconds the wallet card updates, and the lock screen reads: *"7/10, 3 more for a free coffee."*

Staff never touch a screen. If a tap doesn't register, staff switch to staff mode and scan the card's QR code.

### 7.3 Earning and redeeming a reward
1. When a stamp completes the card, the card switches to its **"Reward ready"** look and the message reads *"Your free coffee is ready."*
2. On the next visit, the tap screen asks: **Use your free coffee now** or **Save it for later**.
3. If the customer chooses "use now", the screen shows a **live redemption confirmation**. It's animated and shows the current time, so an old screenshot won't pass. Staff glance at it and hand over the item.
4. The card resets, and any extra stamps carry over. Rewards that haven't been used get reminder messages before they expire.

### 7.4 Receiving a marketing message
*Example: a regular who usually visits every 4 days hasn't come in for 16 days.*
1. The **Win-back** automation marks them as *at risk*.
2. On Tuesday at 11:30, the message goes out. That time is outside quiet hours and the customer is still under the weekly message cap. Their card's offer area updates to *"We miss you, double stamps through Friday,"* and the lock screen shows it.
3. They come in on Thursday, and the tap applies double stamps automatically.
4. The dashboard counts the visit as a conversion for the campaign. It compares the result with a **holdout group** of customers who didn't get the message.

### 7.5 The discovery loop
1. The back of every card and every tap screen shows **"Find more rewards near you"** with a link to the app.
2. The customer installs the app and signs in with their phone number. Cards they already have are linked automatically.
3. The home feed shows nearby participating businesses, live offers, and prompts like *"You're 1 visit from a free cookie at the Library Café."*
4. They add two more cards with one tap each and turn on **nearby alerts**.
5. The next week they walk past one of those cafés and get: *"You're 2 minutes from the Library Café. Your free cookie is waiting."* They go in: another visit, and maybe a new regular.
6. The café's dashboard shows **"New customers from the Loop app: 37 this month."**

### 7.6 Business onboarding
1. The owner signs up and enters the business name, category, address, and hours.
2. They pick a program template (for example "Coffee: buy 9, 10th free") and set the reward's value and the average order value.
3. They design the card by uploading a logo. Colors and layout are generated from it, and they can adjust everything in a live preview.
4. They print the **counter QR poster** right away, so they can go live the same day. Tap keys arrive in the starter kit.
5. They invite staff.
6. They turn on the recommended automations (Welcome, Reward ready, Win-back, Reward expiring) with one click.
7. Once verified, the business appears in the consumer app.

**Target:** live in ≤ 15 minutes, not counting tap-key delivery.

---

## 8. Functional requirements

**Priority:** **P0** = required for the campus pilot (MVP) · **P1** = next release · **P2** = later. The demo scope is listed separately in §12.

### 8.1 Wallet card (customer-facing)

- **PASS-01 · P0**: Issue loyalty cards to **both Apple Wallet and Google Wallet** from the same program, with the same content and behavior.
- **PASS-02 · P0**: The front of the card shows the business logo and name, stamp progress (a grid of filled and empty stamps plus "7/10"), the reward description, and an **offer area** for the current offer or message.
- **PASS-03 · P0**: Each card has its own scannable QR code, used as the staff-mode fallback.
- **PASS-04 · P0**: The card updates automatically after every stamp, redemption, adjustment, offer, or design change, usually within seconds.
- **PASS-05 · P0**: An update can trigger a lock-screen message. Each update type has its own setting for this: stamps notify, design refreshes don't.
- **PASS-06 · P0**: The card has distinct looks for *in progress*, *reward ready*, and *reward expiring*.
- **PASS-07 · P0**: The back of the card shows program terms, hours, address, contact details, how to manage messages, and **"Find more rewards near you: get the app."**
- **PASS-08 · P1**: The card can list store locations so the phone may show it on the lock screen near the store. The phone decides when; see §10.
- **PASS-09 · P1**: Tier styling, such as a VIP color or badge, changes the card's look when the customer reaches that tier.
- **PASS-10 · P1**: **Card recovery.** A customer who switches phones or deletes the card can get their progress back by verifying the phone number or email they gave.
- **PASS-11 · P2**: Member name and personalized fields ("Hi Sam").

### 8.2 Tap to stamp (counter experience)

**Tap keys**
- **TAP-01 · P0**: Each location gets one or more tap keys (NFC tags shaped as a card, fob, or counter puck). Tapping one to a customer's phone opens the tap screen for that business.
- **TAP-02 · P0**: The tap screen works out what to do on its own. A new customer gets the join screen. An existing customer gets a stamp. If a reward is available, the screen offers to redeem it. If an offer is active, it's applied.
- **TAP-03 · P0**: Only **in-person** taps count. Copying the tag's link, photographing the tag, or replaying an old tap must not earn stamps (see §9.1).
- **TAP-04 · P0**: Owners manage tap keys in the dashboard. They can name a key, assign it to a location (and optionally a staff member), deactivate it instantly if it's lost, and see when it was last used.
- **TAP-05 · P0**: A counter QR code (printed or shown on a screen) lets customers whose phones can't read NFC **join**. Stamping without NFC goes through staff mode.

**Tap screen**
- **TAP-06 · P0**: The result appears in large text with motion ("+1 stamp", progress, what comes next) and is readable by staff from across the counter.
- **TAP-07 · P0**: Errors are clear and point staff to the fallback, for example "Already stamped in the last 30 minutes" or "This tap key is inactive."
- **TAP-08 · P0**: The **live redemption confirmation** can't be faked with a screenshot. It shows the current time and an animation, and each reward can be redeemed only once.
- **TAP-09 · P1**: The screen shows at most **one** secondary prompt, such as add your birthday, back up your card, or get the app.

**Staff mode**
- **TAP-10 · P0**: Staff mode runs in the browser of any counter phone or tablet. Staff sign in with a PIN.
- **TAP-11 · P0**: Staff can scan a card's QR code or search by phone number or name, then add stamps (with a quantity for group orders, up to a limit), redeem rewards, or apply offers.
- **TAP-12 · P0**: A list of the shift's recent activity, with undo for the last action within a short window (default 10 minutes).
- **TAP-13 · P1**: Staff can optionally enter the order amount when stamping, for more accurate revenue numbers.
- **TAP-14 · P1**: Staff mode keeps working through a short internet outage and syncs when the connection comes back.

### 8.3 Loyalty program engine

- **PROG-01 · P0**: **Stamp card program** with settings for stamps per visit, stamps needed for a reward, the reward description, and the reward's value (used for ROI).
- **PROG-02 · P0**: A welcome stamp on joining, on by default.
- **PROG-03 · P0**: A cooldown between stamps for each customer (default 30 minutes), which the business can change.
- **PROG-04 · P0**: Optional reward expiry (default 90 days), with reminder messages before it hits.
- **PROG-05 · P0**: Extra stamps carry over after a reward is earned.
- **PROG-06 · P0**: **Offers.** Time-limited bonuses applied automatically at the next tap: bonus stamps, double stamps, a free add-on, a % discount, or buy-one-get-one. Each offer has a validity window, an audience, and a redemption limit.
- **PROG-07 · P0**: Changing the rules never erases progress. Existing customers keep their stamps, and the dashboard shows who is affected before the change is saved.
- **PROG-08 · P1**: **Points program** (points per dollar or per item) with a reward catalog. Needs order amounts entered at the counter or a POS integration.
- **PROG-09 · P1**: **Visit tiers** (for example Regular and VIP) with perks and their own card styling.
- **PROG-10 · P2**: Optional stamp expiry, off by default.
- **PROG-11 · P2**: More than one program per business (for example a coffee card and a lunch card).
- **PROG-12 · P2**: **Network programs** that span several businesses, for example "Campus Café Crawl: visit 4 cafés this month and get a free drink" (see APP-12).

### 8.4 Business dashboard

#### Home
- **DASH-01 · P0**: Key numbers for today, this week, and this month: visits, new members, active members, member revenue, rewards redeemed, and **revenue Loop brought in** (defined below).
- **DASH-02 · P0**: A live feed of taps, joins, and redemptions.
- **DASH-03 · P1**: **Recommended actions** from the AI agent, launchable with one click. Example: *"23 customers are one stamp from a reward. Nudge them?"*

#### Customers
- **DASH-04 · P0**: A customer list with search, sorting, and filters for segment, last visit, number of visits, and progress.
- **DASH-05 · P0**: **Built-in segments** that update automatically:
  - *New*: joined in the last 14 days
  - *Regular*: 2 or more visits in the last 30 days
  - *VIP*: top 10% by visits over the last 90 days
  - *At risk*: no visit in twice their usual gap between visits, and at least 14 days
  - *Lapsed*: no visit in 30+ days
  - *Close to reward*: 1–2 stamps away
  - *Reward waiting*: has a reward they haven't used yet
  - *Card removed*: deleted the card from their wallet
- **DASH-06 · P0**: A **customer profile** showing progress, visit history, estimated total spend, rewards earned and redeemed, messages received, segments, and notes.
- **DASH-07 · P0**: **Manual adjustments**: add or remove stamps, or grant or void a reward. Each needs a reason and is logged with who made it and when. The customer can optionally be notified.
- **DASH-08 · P1**: **Custom segments** built from filters: visits, spend, last visit, day and time patterns, tier, joined through the app, has a birthday on file, and so on.
- **DASH-09 · P1**: Tags and notes on customers (for example "staff" or "local influencer").
- **DASH-10 · P1**: Block a customer for fraud, which stops their card from earning.

#### Sales and visit history
- **DASH-11 · P0**: A full log of every event (stamp, join, redemption, adjustment, offer applied), with the time, location, tap key or staff member, and amount if one was entered.
- **DASH-12 · P0**: **A monthly summary** of visits, members, member revenue, and reward cost, with the change from the previous month.
- **DASH-13 · P1**: CSV export, for owners and managers only.

#### Analytics and ROI
- **DASH-14 · P0**: **Membership**: cards issued, active cards, removed cards and the removal rate, and how each customer joined (tap key, QR, app, or referral).
- **DASH-15 · P0**: **Engagement**: visits per member, repeat rate, average days between visits, and the busiest and slowest hours (a day-by-hour heatmap).
- **DASH-16 · P0**: **Rewards**: rewards earned, rewards redeemed, the redemption rate, rewards earned but not yet used and their total value, and reward cost.
- **DASH-17 · P0**: **Revenue**: member revenue by day, week, and month, and revenue per member. It uses recorded amounts where they exist; otherwise it estimates average order value × visits and labels the figure as an estimate.
- **DASH-18 · P1**: Cohort retention, grouped by the month customers joined.
- **DASH-19 · P1**: Campaign performance (see §8.5).
- **DASH-20 · P1**: **Network acquisition**: new customers who found the business through the consumer app, and what they're worth.
- **DASH-21 · P2**: Benchmarks against similar businesses on the network, anonymized and in aggregate.

> **Revenue definitions**
> - **Member revenue**: revenue from visits recorded through Loop.
> - **Campaign revenue**: revenue from visits by message recipients during the conversion window (default 7 days after the message).
> - **Incremental revenue ("revenue Loop brought you")**: campaign revenue minus what would have happened anyway, judged by how often the holdout group visited. This is the honest number, so it's the headline on the dashboard.
> - **Reward cost**: rewards redeemed × the reward cost the business sets.
> - **Net return**: incremental revenue − reward cost − subscription fee.

#### Card designer
- **DES-01 · P0**: Upload a logo and get suggested brand colors from it. Pick the background, text, and accent colors.
- **DES-02 · P0**: Choose a stamp icon (cup, star, or a custom upload) and a banner image.
- **DES-03 · P0**: Edit the card's text: program name, reward line, and back-of-card details.
- **DES-04 · P0**: A **live preview** of the Apple Wallet card, the Google Wallet card, and a lock-screen message, side by side.
- **DES-05 · P0**: Publishing a new design updates every existing card quietly, without a notification.
- **DES-06 · P0**: Warnings for low contrast, unreadable images, or text that will be cut off.
- **DES-07 · P1**: Templates for each business category, plus seasonal designs that can be scheduled ahead of time (for example a winter design from Dec 1 to Jan 5).
- **DES-08 · P1**: Design version history with rollback.
- **DES-09 · P2**: AI-generated card designs (see AI-06).

#### Team, locations, settings
- **DASH-22 · P0**: **Roles.** *Owner*: full access, including billing. *Manager*: customers, campaigns, adjustments, and analytics. *Staff*: staff mode only, with no exports and no messaging.
- **DASH-23 · P0**: A business profile (name, category, address, hours, photos, description). It feeds the consumer app listing and the back of the card.
- **DASH-24 · P0**: An audit log of manual adjustments, campaign launches, and settings changes.
- **DASH-25 · P1**: **Multiple locations**: one shared program or one per location, tap keys per location, and an analytics filter by location.
- **DASH-26 · P1**: Billing and plan management.
- **DASH-27 · P2**: A weekly email or mobile summary for owners.

### 8.5 Marketing automation

This is the main thing businesses pay for. Every automation is made of the same four parts:

**Trigger → Audience → Action → Guardrails**

#### Triggers
- **AUTO-01 · P0**: **Time since last visit**: a set number of days, or longer than this customer's usual gap.
- **AUTO-02 · P0**: **Loyalty progress**: N stamps away from a reward, reward earned, reward expiring in N days, or a visit milestone (for example the 10th visit).
- **AUTO-03 · P0**: **Lifecycle**: joined (welcome) and first repeat visit.
- **AUTO-04 · P1**: **Calendar and time**: a day of the week plus a time window (for example slow Tuesday afternoons), specific dates, birthdays, and campus moments like semester start, exam week, and reading break.
- **AUTO-05 · P1**: **Location**: the customer is near the store. This requires the consumer app with location permission (see §10). For customers who only have the card, its lock-screen appearance near the store is the closest substitute.
- **AUTO-06 · P2**: **Context**: weather (for example a hot-drink offer on rainy days) and local events.
- **AUTO-07 · P2**: **Business events**: things the business announces, like a new menu item or a special event.

#### Audiences
- **AUTO-08 · P0**: Target all members or a built-in segment, plus custom segments in P1. The estimated audience size is shown before launch.

#### Actions
- **AUTO-09 · P0**: **Send a message.** This updates the card's offer area and shows a lock-screen message. App users also get an app push (P1).
- **AUTO-10 · P0**: **Attach an offer** (from PROG-06) that applies automatically at the next tap.
- **AUTO-11 · P1**: Give bonus stamps directly.
- **AUTO-12 · P1**: Change the card's styling (for example on a tier upgrade).
- **AUTO-13 · P2**: **Multi-step sequences**, for example: send a message, wait 5 days, and if there's no visit, send a bigger offer.

#### Templates (ready to switch on)

| Template | Priority | Trigger | Example message |
|---|---|---|---|
| Welcome | P0 | Joins | "Welcome to the Library Café rewards! 1/10. Your 10th coffee is on us." |
| One more for free | P0 | 1 stamp from reward | "Just 1 more visit and your next coffee is free." |
| Reward ready | P0 | Reward earned | "Your free coffee is ready. Grab it anytime." |
| Reward expiring | P0 | 7 days before expiry | "Your free coffee expires Sunday. Don't let it go to waste." |
| Win-back | P0 | At risk | "We miss you! Double stamps through Friday." |
| Lapsed | P0 | 30 days with no visit | "It's been a while. Here's a free cookie with any drink this week." |
| Birthday | P1 | Birthday | "Happy birthday! A free treat is waiting on your card." |
| Slow-hours boost | P1 | Day + time window | "Today 2–4pm only: double stamps." |
| Exam-week fuel | P1 | Campus calendar | "Exam week? Free extra shot on any drink until Friday." |
| Nearby | P1 | Location (app) | "You're 2 minutes away and your free cookie is waiting." |
| VIP thank-you | P1 | Enters VIP | "You're one of our top regulars. Thank you! Next drink's on us." |

#### Broadcasts
- **AUTO-14 · P0**: A one-off message to an audience, sent now or scheduled (for example "The new pumpkin latte is here").
- **AUTO-15 · P0**: A lock-screen **preview** before sending, with a length limit and a warning when text will be cut off.

#### A/B testing
- **AUTO-16 · P1**: Test up to 4 versions of the message text and/or the offer within a single automation or broadcast.
- **AUTO-17 · P1**: Every campaign keeps a **holdout group** (default 10%) that gets nothing, so lift is always measured against doing nothing.
- **AUTO-18 · P1**: Results show conversions and incremental revenue for each version, with an indicator of how reliable the result is. The winner can be rolled out automatically once enough customers have been reached.

#### Guardrails (on by default)
- **AUTO-19 · P0**: **Frequency cap** per customer per business. The default is at most 2 marketing messages a week. Businesses can lower it but can't go above a platform limit.
- **AUTO-20 · P0**: **Quiet hours** (default 9pm–9am local time). Messages scheduled inside that window wait until it ends.
- **AUTO-21 · P0**: **One message at a time.** If a customer qualifies for several automations at once, only the highest-priority one sends.
- **AUTO-22 · P0**: Transactional updates (stamp confirmations, reward ready) don't count toward the marketing cap and don't depend on marketing consent.
- **AUTO-23 · P0**: Customers who opt out of promotions still get transactional updates, but nothing else.
- **AUTO-24 · P1**: **Health monitor.** If a campaign's card-removal rate goes above a threshold (for example 2% within 48 h), the campaign pauses automatically and the owner is alerted.
- **AUTO-25 · P1**: An **offer budget** that caps total reward cost per campaign per week.
- **AUTO-26 · P1**: A network-wide cap on app pushes per customer, across all businesses, set by our admins.

#### Measuring results
- **AUTO-27 · P0**: For each automation and broadcast, show recipients, deliveries, visits within the conversion window, and offers redeemed.
- **AUTO-28 · P1**: Incremental lift vs. the holdout group, incremental revenue, reward cost, net return, and how many card removals the campaign caused.

> Wallet cards don't report whether a message was opened, so **we measure success in visits, not opens.**

### 8.6 AI agents

The AI agents act as a marketing assistant for owners who don't have time to do marketing themselves. Owners can see every action an agent takes, with an explanation, and can undo it. Every action is logged, and agents can never go past the business's guardrails or budget.

- **AI-01 · P1**: **Insights summary.** A weekly summary in plain language. Example: *"Visits are up 12% on last week. Thursday 2–4pm is your slowest window. 18 regulars are at risk."*
- **AI-02 · P1**: **Campaign recommendations.** Proposes specific campaigns (audience, offer, timing, message) with the expected impact and cost. The owner launches one with a click.
- **AI-03 · P1**: **Copywriter.** Writes message versions in the business's voice, within length limits, and creates A/B versions automatically.
- **AI-04 · P1**: **Agent safety.** Agents can't message customers who opted out, can't break caps, and can't send content that breaks platform rules. Their messages go through the same checks as messages a person writes.
- **AI-05 · P2**: **Ask your data.** Owners ask questions in plain language ("Who were my top 10 customers this semester?", "Did the win-back campaign work?") and get answers with charts.
- **AI-06 · P2**: **Design assistant.** Creates a card design from a logo, website, or Instagram profile.
- **AI-07 · P2**: **Churn prediction.** Flags customers who are likely to stop coming before they actually do, and feeds them into the *At risk* segment.
- **AI-08 · P2**: **Autopilot.** The owner sets a goal and a budget, for example *"Keep at-risk regulars coming back, max $50/week in rewards."* The agent runs and adjusts campaigns within those limits. By default it asks for approval before starting each new campaign, and the owner can switch it to fully automatic.

### 8.7 Consumer app (optional)

Browsing for local loyalty programs, in the style of Uber Eats. Customers never need the app to earn or redeem.

**Entry to the loop**
- **APP-01 · P0**: A "Get the app" link on every card back and every tap screen, there from day one.

**Discovery**
- **APP-02 · P0**: A **home feed** of nearby businesses, featured offers, "New on Loop", and what's popular on your campus.
- **APP-03 · P0**: **List and map views** with categories (coffee, bubble tea, bakery, food, barber, and so on).
- **APP-04 · P0**: A **business page** with photos, hours, location, a program summary, current offers, the customer's progress, and a one-tap **Add to Wallet** button.
- **APP-05 · P1**: Search by name or category. Filters for open now, distance, has an offer, and on campus.
- **APP-06 · P1**: Follow favorite businesses to see their offers in the app.

**Account and cards**
- **APP-07 · P1**: Sign in with a phone number. Cards already backed up with that number link automatically, and others can be claimed by scanning them.
- **APP-08 · P1**: **My cards**: every loyalty card with its progress, rewards ready, rewards expiring, and active offers, sorted by which is closest to a reward.

**Savings**
- **APP-09 · P1**: A **savings tracker** showing the total value of rewards redeemed so far, this month, and per business.
- **APP-10 · P2**: **"What you could save"**: an estimate based on where the customer already goes. Example: *"Joining these 2 cafés' programs would save you about $12/month."*

**Notifications**
- **APP-11 · P1**: **Nearby alerts.** These are opt-in, need location permission, and are explained before permission is asked. They fire when the customer is near a business where they have a reward waiting, are close to earning one, or there's a live offer. Caps and quiet hours apply.
- **APP-12 · P2**: **Network challenges** (for example the "Campus Café Crawl", PROG-12) with progress tracked in the app.
- **APP-13 · P2**: **Refer a friend**: both people get a bonus stamp at a business they choose.
- **APP-14 · P1**: Notification settings per business and per category.

### 8.8 Admin console (internal)

- **ADM-01 · P0**: A business has to be verified (real address, real owner) before it appears in the consumer app.
- **ADM-02 · P0**: Support tools to look up a business or a card, fix problems, and view audit logs.
- **ADM-03 · P1**: Message moderation: automatic checks for prohibited content, and a review queue for messages that get flagged.
- **ADM-04 · P1**: Network-wide controls: global caps, quiet hours, and an emergency pause on all messaging from a business.
- **ADM-05 · P1**: Fraud and abuse signals across the whole network.

---

## 9. Trust, safety, and privacy

### 9.1 Fraud and abuse
A paper card is easy to fake. The digital card needs to be harder to fake, not just different.

- **SEC-01 · P0**: **Only in-person taps count.** Every tap on a tap key produces a new one-time code, so copying the link, photographing the tag, or replaying a recorded tap from home doesn't work.
- **SEC-02 · P0**: A cooldown per customer (PROG-03) and a daily maximum on stamps per customer per business.
- **SEC-03 · P0**: A lost or stolen tap key can be deactivated instantly from the dashboard or from staff mode.
- **SEC-04 · P0**: The redemption screen can't be screenshotted and reused (TAP-08), and each reward can be redeemed only once.
- **SEC-05 · P0**: Every manual adjustment needs a reason and is logged with the staff member who made it.
- **SEC-06 · P1**: **Anomaly alerts** for unusual tap volume on a key, by a staff member, or for a customer (for example staff stamping friends' cards).
- **SEC-07 · P1**: Tap keys can be assigned to individual staff members, so each tap is linked to a person.

### 9.2 Consent and privacy
- **SEC-08 · P0**: The join screen states clearly what the customer will get: progress updates, plus promotional messages they can turn off at any time without losing the card.
- **SEC-09 · P0**: **Minimal data collection.** A card works with no personal information at all. Name, birthday, phone, and email are optional, and the screen says what each one is used for.
- **SEC-10 · P0**: Each business sees only its own customers. Data across the network is shared only anonymized and in aggregate. Customer data is never sold.
- **SEC-11 · P0**: Legal review before the pilot, covering privacy law and anti-spam law for promotional messages in the launch market (for example PIPEDA and CASL in Canada). This includes whether wallet card messages count as commercial electronic messages, and what consent the join flow has to collect.
- **SEC-12 · P1**: Location is collected only through the consumer app, only with explicit opt-in, and only for nearby alerts. A customer's individual location is never shared with businesses.
- **SEC-13 · P1**: Customers can view, export, and delete their data. Deleting removes them from every business's customer list.

---

## 10. Platform constraints that shape the product

These limits come from Apple and Google, not from our choices, and several requirements above are designed around them. Each one should be checked against current Apple and Google documentation in the first week of building.

1. **Wallet messages are card updates.** We can't send arbitrary notifications to a wallet card. A message appears when something on the card changes and that change is set to notify. So every campaign has to change something visible on the card, which is why the card has an **offer area** (PASS-02). The upside is that the offer stays on the card after the notification is gone.
2. **Customers control notifications.** On both platforms, customers can turn off notifications or automatic updates for one card, or delete it. We also can't tell whether a message was read. That's why caps, quiet hours, and removal monitoring exist (§8.5), and why we measure success in visits.
3. **Wallet cards don't know where the customer is.** A card can list store locations, and the phone *may* show it on the lock screen nearby. But the phone decides when, the behavior varies by OS version, and we get no signal back. **Location-triggered messages that we control need the consumer app with location permission.** That gives customers a real reason to install the app, which strengthens the loop.
4. **Google Wallet has its own limits.** Google caps how many notifying updates a card can receive per day, and it uses its own card layouts. We design to the stricter of the two platforms so a campaign behaves the same on both.
5. **The tap goes the other way.** Reading a wallet card over NFC, the way a payment terminal reads Apple Pay, needs special approval from Apple or Google plus certified readers, which isn't realistic for launch. So we reverse it: **the customer's phone reads the staff member's tap key**, which modern iPhones and Android phones can do without an app. On iPhone, the customer taps a banner once per visit.
   - **The biggest open product risk is knowing reliably *which customer's* card to stamp after a tap, when there's no app and no login.** Prototype this before anything else. Staff mode's QR scan is the fallback that always works.
6. **Platform guidelines.** Apple and Google both have rules about what wallet cards contain and how they're used. Review those rules before launch, especially for promotional messages.

---

## 11. Beyond loyalty cards

The same base (a tap, a wallet card, and messaging) can replace other paper tools. This is P2 and later, not part of the pilot.

- **Coupons and promo cards** to replace paper flyers.
- **Event tickets with live updates** ("Doors open in 30 min", "Moved to room B204") for campus clubs, venues, and pop-ups.
- **Memberships and class packs** for gyms and studios, showing how many visits are left.
- **Gift cards** with a live balance.
- **Appointment cards** for barbers and salons, with reminders.
- **Club and student-society membership cards.**

Each of these reuses the card designer, the dashboard, the automation engine, and the app listing.

---

## 12. Release plan

### Phase 0: Demo build
**Goal:** show the whole loop working end to end, with one business, in a live demo.

- One business on a stamp card program (PROG-01 to PROG-05)
- Join, stamp, and redeem with a tap key, with QR scan as the fallback (TAP-01, 02, 06, 08, 11)
- An Apple Wallet card that updates live and shows lock-screen messages (PASS-01 to PASS-07), plus Google Wallet if there's time
- Dashboard: home numbers, customer list and profile, manual adjustment, visit history, and a basic card designer
- Automations: Welcome, One more for free, and Win-back, plus one-off broadcasts
- Consumer app: nearby list and map, and a business page with Add to Wallet, filled with demo businesses

**Demo script (about 3 minutes)**
1. The owner designs a card from their logo (30 s).
2. A judge's phone is tapped on the tap key, and a card with the first stamp lands in their Wallet.
3. A second tap, and the stamp shows up on their lock screen within seconds.
4. The owner sends a "one more for free" message, and it appears on the judge's lock screen.
5. The judge taps "Get the app" on the back of the card, sees nearby cafés, and adds a second card.
6. The dashboard shows the visits, the campaign conversion, and the revenue.

### Phase 1: Campus pilot (3–5 businesses on one campus)
All P0 requirements, including Google Wallet parity, staff mode, roles, fraud controls, segments, templates, guardrails, the ROI dashboard, self-serve onboarding, and admin verification.
**Exit criteria:** at least 3 businesses hit the §5 targets for 4 or more weeks.

### Phase 2: v1
P1 requirements: consumer app accounts, my cards, savings, and nearby alerts; A/B tests with holdout groups; custom segments; the AI insights summary, campaign recommendations, and copywriter; points and tiers; multiple locations; billing.

### Phase 3: Scale
P2 requirements: autopilot, network challenges and referrals, benchmarks, POS integrations, the new card types in §11, and expansion to more campuses and cities.

---

## 13. Open questions and working assumptions

These are the questions we'd normally settle before writing a PRD. Each one has an assumption so work can start, and any of them can be changed.

| # | Question | Working assumption |
|---|---|---|
| 1 | **How does a tap identify the customer without an app or login?** | Treat it as the first thing to prototype (see §10.5). QR scan in staff mode is the guaranteed fallback. |
| 2 | Pricing: who pays, and how much? | Businesses pay monthly per location, with a free trial. Customers never pay. |
| 3 | Where does revenue data come from? | At launch, average order value × visits. Optional amount entry at the counter. POS integrations later. |
| 4 | Do we supply the tap keys? | Yes. Branded, tamper-resistant tags come in a starter kit, and the QR poster lets businesses start the same day. |
| 5 | Are customers anonymous, or do they have accounts? | The card is anonymous by default, with optional phone or email for backup. App accounts use a phone number. |
| 6 | Can a business message someone who found it in the app but hasn't visited? | No, not until that customer adds the business's card. |
| 7 | Who pays for network promotions like café crawls? | Businesses that opt in pay for their own reward. We may subsidize early promotions. |
| 8 | What should the default message cap be? | 2 marketing messages per business per week, checked against card-removal rates in the pilot. |
| 9 | Does "Powered by Loop" appear on cards? | Yes, small, on the back of the card. A higher plan can remove it (P2). |
| 10 | Which campus and which businesses do we launch with? | One campus, 3–5 independent cafés. |
| 11 | Do wallet card messages legally count as commercial electronic messages? | Assume they do: collect consent at join and get a legal review before the pilot. |
| 12 | What's the product name? | "Loop" is a placeholder. |

---

## 14. Glossary

- **Card / pass**: a loyalty card stored in Apple Wallet or Google Wallet.
- **Tap key**: an NFC tag kept by staff. Tapping it to a customer's phone joins them, stamps their card, or redeems a reward.
- **Tap screen**: the confirmation screen that opens on the customer's phone after a tap.
- **Staff mode**: the counter fallback for scanning, customer lookup, redemptions, and adjustments.
- **Stamp**: one unit of progress, usually one visit.
- **Reward**: what a completed card earns (for example a free coffee).
- **Offer**: a time-limited bonus applied at the next tap (for example double stamps or a free add-on).
- **Automation**: a message or offer that sends automatically when its trigger fires.
- **Broadcast**: a one-off message sent to an audience.
- **Segment**: a group of customers defined by their behavior.
- **Holdout group**: customers deliberately left out of a campaign so its real impact can be measured.
- **Conversion window**: how long after a message a visit still counts toward that campaign (default 7 days).
- **Incremental revenue**: the revenue a campaign produced beyond what would have happened anyway, measured against the holdout group.
- **Outstanding rewards**: rewards customers have earned but not yet used, and their total value.
