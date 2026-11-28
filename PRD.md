# PRD: AI Content Engine for Creators

Nov 28, 2026 · @Najeem

## Summary

This product is A/B testing for short-form video. The creator films. The product handles the ideas, the scripts, the edits, the uploads and the testing, then pushes the winner to the main feed.

Today a daily creator spends most of their time on work that is not creative. They hunt for ideas, write scripts, cut 10 to 15 versions of one reel, upload each as an Instagram trial reel by hand, and check results the next day. Every one of those steps can be automated or assisted.

**Who it's for:** solo creators and small brands who post short-form video on Instagram most days. The first user is the founder, who already runs this exact loop by hand.

**How it works, in one line:** it learns who you are as a creator, gives you a ready-to-film idea every morning, and turns one recording into a tested, winning reel.

**Working name:** TBD.

## Goals and success metrics

The product wins if a creator can go from idea to a live test with only the filming left to do. Targets below are proposals to validate during the founder's own use.

**Goals**

- Every filmed video gets tested in several variants with zero manual uploads.
- The creator never starts a day without a ready-to-film idea and script.
- Each test teaches the system something, so ideas and edits get better over time.

**Non-goals for v1**

- TikTok and YouTube Shorts publishing (Instagram only at launch).
- AI avatars or fully synthetic talking-head video.
- Teams, agencies and client workspaces.
- Paid ads and boosting.

| Metric | Proposed target | How it's measured |
| --- | --- | --- |
| Creator time from idea to live test | Under 2 hours, filming included | Timestamps on project created and first trial reel posted |
| Variants posted per filmed video | 10 or more by default | Trial reels per project |
| Winner vs creator's median views | 2x or better on half of tests | Winner views at 48 hours ÷ median of last 30 reels |
| Ideas turned into projects | 1 in 5 or better | Projects started ÷ ideas shown |
| Weekly retention of active creators | 60% at week 8 | Creators with a test posted that week |

## Workflow: today vs with the product

The product takes over five of the seven daily steps. The creator films, then taps once to push the winner.

&#91;embedded content: creator workflow today vs with the product · 7 steps each\]

Each test result loops back into the profile, so tomorrow's ideas and edits lean toward what just won.

## Landing, auth and creator profile

The creator profile is the core asset. Every idea, script and edit is generated from it, so onboarding exists to build it fast.

**Landing page**

- One headline, one 10-second demo loop (one recording turning into 12 variants and a winner), one CTA.
- No feature grid. Waitlist mode until public launch.

**Auth**

- Sign in with Google or an email magic link.
- Then connect Instagram through Facebook Login. This path is required because competitor data and trending audio are only available there (see Platform constraints).
- The account must be an Instagram Business or Creator account linked to a Facebook Page. Onboarding checks this and walks the user through fixing it.

**Creator profile onboarding**

1. Import the last 50 reels with captions, transcripts and metrics.
2. Ask five short questions: niche, who the audience is, what you want them to feel, formats you like to make, how often you post.
3. Ask for 3 to 10 competitor or inspiration accounts.
4. Generate a profile the creator can read and edit in plain words: voice, recurring topics, formats, hook styles that have worked, words to avoid.

The profile keeps updating after onboarding. Every test result and every dismissed idea is written back to it.

## Ideas dashboard

Every morning the dashboard shows 5 ideas the creator could film today, each rewritten for their voice and backed by a competitor post that is overperforming right now.

**Competitor tracking**

- Pull recent posts from each tracked account with views, likes and comments.
- Score each post as an outlier: its views divided by that account's median views. A post at 5x its own median is a signal even on a small account.
- Keep a rolling 30-day feed of outliers across all tracked accounts.

**Idea generation**

- Cluster outliers into topics and angles, not copies. The output is "why this worked" plus how this creator would do it.
- Filter every idea through the creator profile so it fits their niche and voice.

**Idea card**

- Title and the angle in one sentence.
- Why it should work: the source post, its outlier score, and the pattern behind it.
- Suggested format (talking head, B-roll with text, list, story) and 3 hook options.
- Actions: Start project, Save, Not for me. "Not for me" asks for a one-tap reason and trains the profile.

**Also on the dashboard**

- Yesterday's tests: which variant is winning and whether it's ready to push.
- "Repeat this": past reels worth a sequel or remake (see Performance analytics).

## Projects: scripts and shot lists

Picking an idea creates a project with a script ready to read and a shot list ready to tick off. The creator should be able to start recording within a minute.

**Script**

- Written in the creator's voice from their profile and past transcripts.
- 3 to 5 hook options at the top. These become the hook variants in testing.
- Body split into beats, each beat a short spoken block. One CTA at the end.
- Edit inline, or ask for a rewrite of one beat ("shorter", "punchier", "more personal").
- Teleprompter view on mobile so the creator can record straight from the phone.

**Shot list**

- A-roll: each spoken beat, with framing (close, medium) and where to look.
- B-roll: 1 to 3 shots per beat with a plain description and target length, for example "hands typing on laptop, 2 seconds".
- Every shot is a checkbox. The list shows what's still missing before upload.

**Upload**

- Drop in all clips at once from phone or desktop.
- The system transcribes A-roll and matches clips to the shot list automatically. Unmatched clips go to a tray the creator can drag into place.
- Uploaded B-roll is also saved to the creator's B-roll library for reuse in faceless content.

## Variant engine

One set of footage becomes 10 to 15 finished reels, each changing a known set of things so the test result says why the winner won.

| Axis | What changes | Example options |
| --- | --- | --- |
| Hook | The first 1 to 3 seconds | Each scripted hook line, a cold open on the best B-roll shot, a text-only opener |
| Edit style | Pacing and visual treatment | Fast jump cuts, slow and clean, zoom punch-ins |
| Captions | On-screen word captions | Word-by-word, line-by-line, none |
| Length | How much of the body is kept | Full cut, tight cut under 20 seconds |
| Text overlay | The headline on screen | 2 to 3 wordings of the core claim |
| Audio | What plays under the voice | Original audio only, a trending track at low volume |
| Post copy | Caption and cover frame | Short vs long caption, 2 cover frames |

**Rules**

- Each variant is tagged with the axis values it uses. The default test varies the hook most, since hooks move results the most.
- The creator sets the variant count per project (3 to 15, default 12) and can lock any axis.

**Pipeline**

1. Transcribe A-roll with word-level timestamps.
2. An LLM writes a cut plan per variant as structured data: which clips, in and out points, captions, overlays, audio.
3. A render worker turns each cut plan into a 9:16 MP4.
4. Automatic QA checks length, aspect ratio, caption sync and audio levels. Failures re-render once, then flag.
5. The creator reviews a grid of variants, removes any, and approves the batch.

This replaces the founder's current step of asking Claude to edit variants by hand. The cut plan format should be designed so that workflow can be ported over directly.

## Auto testing with trial reels

Approved variants post automatically as Instagram trial reels, which are shown to non-followers first. The product scores them and tells the creator which one to push. Meta's API can post trial reels but cannot graduate one to the main feed, so the final push is one tap by the creator in v1.

**Test flow**

1. Post all variants as trial reels within a short window, so time of day doesn't skew results. Uses `trial_params` with `graduation_strategy: MANUAL` ([Meta reference](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media.md)).
2. Pull insights at 1, 6, 24 and 48 hours: views, reach, skip rate, watch time, likes, comments, shares, saves.
3. Score each variant. Default score weights views and shares up and skip rate down. The creator can switch the primary metric (views, shares, saves).
4. Call a winner at 24 hours, or earlier if one variant leads by a wide margin on enough views.
5. Notify the creator: "Variant 7 won. Tap to share to your followers." The link opens that reel in Instagram.
6. Write the result back to the profile: which hook type, style, length and audio won.

**Getting the winner onto the main feed**

| Option | How it works | Trade-off |
| --- | --- | --- |
| One-tap manual (v1 default) | Post as MANUAL, product picks the winner, creator taps share in the app | One tap per day, but the creator stays in control |
| Instagram auto-graduate | Post as `SS_PERFORMANCE`, Instagram graduates any trial that performs well | Fully hands-off, but several variants could reach followers, or not the best one |
| Repost as a normal reel | Publish the winning cut again as a regular reel via API | Fully automatic, but starts from zero views and duplicates the content |

If Meta adds graduation to the API, swap option 1 to fully automatic with no product changes beyond the final step.

## Faceless B-roll content

The product also makes reels that need no filming: B-roll clips, short on-screen text and a trending track. These run through the same trial-reel testing loop, so they cost the creator nothing but approval.

**Formats at launch**

- Text over B-roll: one line or a short list on screen, for example "3 things I'd tell my 18 year old self".
- POV: a single relatable line over a matching clip.
- Quote or claim: a bold statement from the creator's own past scripts.

**Inputs**

- B-roll from the creator's library (everything uploaded through projects is saved there).
- A licensed stock library as a fallback. AI-generated clips are a later option.
- Text written from the day's ideas and the creator's voice.
- Audio from Instagram's trending list through the Audio API. Only tracks Meta has cleared for third-party use are available, and the reel can't be previewed with its track before publishing ([Meta Audio API](https://developers.facebook.com/docs/instagram-platform/content-publishing/audio-api/)).

**Autopilot controls**

- On or off, plus a daily cap (default 2 per day).
- Approval required by default. The creator can switch to fully automatic once they trust the output.
- Faceless reels never graduate to the main feed without a tap, same as filmed content.

## Performance analytics

The analytics view answers one question: what should I make more of? It shows past reels, flags the ones worth repeating, and turns test history into plain rules.

**Reel library**

- Every reel on the account, trial and main feed, with views, reach, skip rate, watch time, shares and saves.
- Each reel's score against the creator's own median, so a 2x reel stands out at a glance.
- Filter by format, topic, hook type and whether it came from a test.

**Repeat this**

- Reels at 2x median or better get a "make a sequel" or "remake with a new hook" button that starts a project.
- Topics that won more than once are pushed higher in tomorrow's ideas.

**What's working**

- Short written findings from test history, for example "Question hooks beat statement hooks in 7 of 10 tests" or "Cuts under 20 seconds won 6 of 8 times".
- Each finding links to the tests behind it, and updates as new tests finish.

## Platform constraints

The core loop is buildable on Instagram's official API today. The one gap is graduating a trial reel to the main feed, which still has to happen in the Instagram app.

| Capability | What Meta's API allows | What it means for the product |
| --- | --- | --- |
| Post trial reels | Yes. `trial_params` on reel creation, with `MANUAL` or `SS_PERFORMANCE` graduation ([reference](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media.md)) | Auto-posting all variants works |
| Graduate a trial to the main feed | Not documented. Manual graduation happens in the native app ([reference](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media.md)) | One-tap push by the creator in v1 |
| Posting volume | 400 media containers per account per rolling 24 hours ([reference](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media.md)) | 15 variants a day is well inside the limit |
| Competitor metrics | Followers, media count, likes, comments and views on other Business or Creator accounts. Age-gated accounts return nothing ([Business Discovery](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login/business-discovery)) | Outlier scoring works for professional accounts only |
| Competitor video files | The video URL is withheld for reels with licensed audio or downloads turned off ([Business Discovery](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login/business-discovery)) | Can't always transcribe a competitor's reel. Fall back to caption and metrics |
| Trending audio | Search trending audio and attach it by `audio_id` at creation. Only tracks cleared for third-party use, no preview ([Audio API](https://developers.facebook.com/docs/instagram-platform/content-publishing/audio-api/)) | Audio variants and faceless reels work, with a smaller catalog than the app |
| Login type | Audio API requires Facebook Login, a Business or Creator account and a linked Facebook Page ([Audio API](https://developers.facebook.com/docs/instagram-platform/content-publishing/audio-api/)) | Use Facebook Login for everything, not Instagram Login |
| TikTok and YouTube | Not researched yet | Phase 3, needs its own review |

Still to confirm by testing: whether insights on trial reels are complete through the API, and how Instagram treats 10 to 15 similar reels posted in one day.

## Tech stack and architecture

A Next.js web app on top of a job queue. Everything slow (transcribing, rendering, posting, pulling metrics) runs as a background job.

| Layer | Choice |
| --- | --- |
| Web app | Next.js 16, React 19, TypeScript, Tailwind CSS v4, shadcn/ui on Vercel |
| Database | Postgres with Drizzle ORM |
| Auth | Google and magic link for the app, Facebook Login to connect Instagram |
| Background jobs | A durable queue with retries and scheduled runs (Inngest or Trigger.dev) |
| Rendering | FFmpeg workers for cuts, Remotion for captions and text templates |
| Storage | S3-compatible bucket such as Cloudflare R2. Meta pulls reel video from a public URL |
| Transcription | Speech-to-text with word-level timestamps |
| AI | Claude for the creator profile, ideas, scripts and cut plans |

&#91;embedded content: system architecture · app, 6 background jobs, 3 external services\]

The web app only creates jobs and shows results, so a 12-variant render never blocks the page.

## Data model

Twelve core tables. A project links an idea to its footage, its variants and the test that judged them.

| Entity | Key fields | Notes |
| --- | --- | --- |
| Creator | id, email, ig\_user\_id, fb\_page\_id, tokens (encrypted) | One Instagram account per creator in v1 |
| CreatorProfile | creator\_id, voice, topics, formats, hook\_styles, avoid\_words, updated\_at | Plain-text fields the creator can edit |
| Competitor | id, creator\_id, ig\_username, median\_views | Median recomputed daily |
| CompetitorPost | id, competitor\_id, caption, views, likes, comments, posted\_at, outlier\_score | Rolling 30 days |
| Idea | id, creator\_id, title, angle, source\_post\_ids, format, hooks, status | status: new, saved, started, dismissed |
| Project | id, creator\_id, idea\_id, script, status | One per filmed video or faceless reel |
| Shot | id, project\_id, type (A-roll, B-roll), beat, description, done | The shot list |
| Asset | id, creator\_id, project\_id, url, kind, transcript, duration | Raw clips. B-roll is reusable across projects |
| Variant | id, project\_id, cut\_plan (JSON), axes (JSON), render\_url, status | axes holds the hook, style, length and audio used |
| Test | id, project\_id, posted\_at, winner\_variant\_id, decided\_at, metric | One test per project |
| TrialPost | id, variant\_id, ig\_media\_id, graduation\_strategy, graduated | Maps a variant to its Instagram post |
| MetricSnapshot | trial\_post\_id, taken\_at, views, reach, skip\_rate, watch\_time, likes, comments, shares, saves | Pulled at 1, 6, 24 and 48 hours |

## MVP scope and phases

Build Phase 0 first, on the founder's own account. It's the loop already run by hand every day, and it's the part no other tool does.

&#91;embedded content: build phases · 4 phases, 3 gates\]

Phase 0 needs no landing page, no idea engine and no outside users. Ship it, use it daily for two weeks, then build Phase 1 on what the tests show.

**Phase 0 build order**

- [ ] Connect one Instagram account through Facebook Login in development mode.
- [ ] Upload clips, transcribe, generate cut plans, render 12 variants.
- [ ] Post approved variants as trial reels through the API.
- [ ] Pull insights on a schedule, pick a winner, send the tap-to-push notification.

## Risks and open questions

The biggest risk is Instagram itself: app review, and how it treats many similar reels from one account. Both get tested on the founder's account before anyone else uses the product.

| Risk | Why it matters | Mitigation |
| --- | --- | --- |
| Meta app review | Publishing and insights permissions need approval before outside users can connect | Build and dogfood in development mode on the founder's account, apply for review in Phase 1 |
| Similar reels flagged as spam or unoriginal | 15 near-identical posts a day could hurt reach | Make variants genuinely different, cap the default count, watch reach on the founder's account for 2 weeks |
| No graduation API | The loop can't be fully hands-off | One-tap push, revisit when Meta's API changes |
| Thin competitor data | Only professional accounts, and video files are often withheld | Score on metrics and captions, let creators paste a reel link manually |
| Render cost | 12 renders per project adds up at scale | Render at 1080p only, cache transcripts and shared segments, cap free-tier variants |
| Limited audio catalog | Some trending songs won't be available through the API | Treat audio as one test axis, default to original audio |

**Open questions**

- [ ] Product name.
- [ ] Pricing and free tier limits.
- [ ] Post all variants at once or spread over a few hours?
- [ ] Default winning metric: views, shares, or a blend?
- [ ] Offer `SS_PERFORMANCE` auto-graduate as an opt-in from day one?
- [ ] Who are the first 10 creators after the founder?

## Sources

- [Meta: IG User Media reference (trial\_params, container limits)](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media.md)
- [Meta: Business Discovery](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login/business-discovery)
- [Meta: Instagram Audio API](https://developers.facebook.com/docs/instagram-platform/content-publishing/audio-api/)
