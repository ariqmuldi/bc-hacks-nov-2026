# CLAUDE.md — mobile

The SwiftUI iOS app for Loop, our BC Hacks project (product spec: `../PRD.md`). The sibling web app lives in `../web/`. Repo-wide git conventions are in `../CLAUDE.md`.

## Stack

- **SwiftUI**, **Swift 6** language mode (strict concurrency checking)
- **iOS 18.0+** deployment target
- **XcodeGen**: `project.yml` is the source of truth for the Xcode project
- **Swift Testing** (`import Testing`, `@Test`, `#expect`) for unit tests

## Critical rules

- **Never edit `Loop.xcodeproj` or `Loop/Info.plist` directly.** Both are generated and git-ignored. Change targets, build settings, Info.plist keys (the `info` section) and package dependencies in `project.yml`.
- **Run `xcodegen generate` after adding, removing, renaming or moving any file**, and after editing `project.yml`.
- Don't put a `DEVELOPMENT_TEAM` in `project.yml`. Each developer picks their own team in Xcode.
- Never commit secrets such as API keys, `GoogleService-Info.plist` or `*.p8`/`*.p12` files.

## Commands (run from `mobile/`)

```bash
xcodegen generate
xcodebuild -scheme Loop -destination 'platform=iOS Simulator,name=iPhone 17' build
xcodebuild -scheme Loop -destination 'platform=iOS Simulator,name=iPhone 17' test
swift format lint --recursive Loop LoopTests      # style check
swift format --in-place --recursive Loop LoopTests
```

If that simulator isn't available, run `xcrun simctl list devices available` and pick one. Before calling a change done, make sure it **builds with no warnings and the tests pass**.

## Project structure

Organize by feature, not by file type:

```
Loop/
├── App/                          # LoopApp (@main), AppModel (composition root), AppRouter, DeepLink
├── Features/
│   └── Discover/
│       ├── DiscoverView.swift
│       ├── FeedComposer.swift    # pure logic the view depends on, with its own tests
│       └── …ViewModel.swift      # only when the view has real logic or state
├── Models/                       # the types in ../docs/api.md (structs, Codable, Sendable)
├── Services/                     # LoopAPI clients, LoopStore, location, notifications, storage
├── Shared/
│   ├── Components/               # reusable views
│   ├── Extensions/               # Type+Feature.swift
│   └── Formatting/               # distance, money, opening hours, color math (no UI)
└── Resources/
    ├── Assets.xcassets
    └── Fixtures/                 # example API responses (generated, see below)
LoopTests/                        # mirrors Loop/: Features/Discover/FeedComposerTests.swift, ...
Scripts/                          # generate-fixtures.mjs, GenerateAppIcon.swift
```

## App architecture

- **The API contract is `../docs/api.md`.** `Models/` mirrors it. When it changes, update the models, `Scripts/generate-fixtures.mjs` and `LoopTests/Models/ContractDecodingTests.swift` together. Enum values the app doesn't know must decode to a fallback (`.other`), never fail.
- **One store.** `LoopStore` holds the businesses, cards, messages and savings, and is the only thing that calls a `LoopAPI`. Views read it through `@Environment(AppModel.self)`; view models take the store in their initializer. Don't call an API from a view or keep a second copy of this data.
- **Say where the data comes from.** `LoopStore.source` is `.live`, `.offline` (saved data) or `.sample` (bundled examples). Every tab and detail screen that shows store data carries `.dataSourceBanner()`. Never present sample data as the user's own, and never save it to the snapshot.
- **Location stays on the device.** Distances are computed locally, and nearby alerts use on-device region monitoring. Don't send coordinates to the server. When the user walks into a nearby promotion's spot, the app sends only the promotion's id (`POST /nearby-promotions/{id}/trigger`), never where the user is or which spot fired.
- **Keep decisions testable.** Rules such as feed composition, notification throttling and formatting live in small types with no UI (`FeedComposer`, `NearbyAlertPolicy`, `OpeningHours`), each with tests.
- **Fixtures are generated.** Edit `Scripts/generate-fixtures.mjs` and run `node Scripts/generate-fixtures.mjs`. Don't hand-edit the JSON in `Resources/Fixtures`. `SampleData` exposes them for previews.
- **Navigation is value-based.** Push `Route` values; `AppRouter` owns each tab's path, and `DeepLink` turns URLs into router changes.

## Swift conventions

Follow the [Swift API Design Guidelines](https://www.swift.org/documentation/api-design-guidelines/).

### Naming
- Types and protocols use `UpperCamelCase`. Everything else (properties, functions, cases, variables) uses `lowerCamelCase`.
- Aim for clarity at the point of use, and don't abbreviate: `fetchEvents(for: user)`, not `getEvts(u)`.
- Booleans read like assertions: `isLoading`, `hasAccount`, `canSubmit`.
- Protocols describe what something *is* (`EventStore`) or a capability (`Cacheable`).
- Put one primary type per file, named after the type. Name extension files `Type+Feature.swift`.

### Language
- Prefer `let` to `var`, `struct` to `class`, and `enum` with associated values to loose flags.
- No force unwraps (`!`), `try!`, or `as!` in app code. Use `guard let`, `if let`, or `??` and handle the failure.
- Make access control explicit where it matters: `private` by default inside types, internal otherwise.
- Use `// MARK: -` to separate sections of longer files.
- Use 4-space indentation and let `swift format` decide formatting.

### SwiftUI
- Keep views small. When a `body` gets long, extract subviews (separate `View` structs rather than computed properties that return `some View`).
- Use the right state tool:
  - `@State private var` for local view state
  - `@Binding` for state a parent owns
  - `@Observable` classes held in `@State` for view models and shared models
  - `@Environment` for dependencies the app injects
- Don't use `ObservableObject`, `@Published`, `@StateObject` or `@EnvironmentObject` in new code.
- Use `NavigationStack` with value-based `navigationDestination(for:)`. `NavigationView` is deprecated.
- Load async data with `.task { }`, not in `onAppear` with `Task { }`.
- Give every view a `#Preview` with realistic sample data.
- Prefer system colors, fonts and SF Symbols. Support Dynamic Type and Dark Mode, and add `accessibilityLabel` to icon-only buttons.

### Concurrency (Swift 6)
- Use `async`/`await` everywhere. Don't use completion handlers or `DispatchQueue` in new code.
- Mark view models and UI-facing types `@MainActor`. Make models crossing actors `Sendable`.
- Use `actor` for shared mutable state outside the UI.

### Networking and errors
- Use `URLSession`'s async APIs with `Codable` models. Keep API calls in `Services/` and never call them from a view directly.
- Define domain errors as `enum: Error`. Don't swallow errors with empty `catch` blocks; surface them in UI state.
- Keep configuration such as base URLs in one place, not scattered as string literals.

### Testing
- Use Swift Testing: `@Test func descriptiveName()`, `#expect(...)`, and `#require(...)` for preconditions.
- Test view models and services, not SwiftUI layout. Inject dependencies through protocols so you can fake them in tests.
- `LoopTests/Support` has the shared helpers: `TestData` builders, `StubURLProtocol` (a fake `URLSession` backend, one host per test) and `SwitchableLoopAPI` (a fake server that can go offline).
- Pin `Locale`, `Calendar` and the clock in tests. Don't depend on the machine's settings or the current time.

## Git (mobile)

- Use scope `mobile` in commits: `feat(mobile): add event detail screen`.
- Commit `project.yml` changes with the source files they relate to. Never commit `*.xcodeproj`, `xcuserdata/` or `DerivedData/`.
