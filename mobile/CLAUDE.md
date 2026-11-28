# CLAUDE.md — mobile

The SwiftUI iOS app for Loop, our BC Hacks project (product spec: `../PRD.md`). The sibling web app lives in `../web/`. Repo-wide git conventions are in `../CLAUDE.md`.

## Stack

- **SwiftUI**, **Swift 6** language mode (strict concurrency checking)
- **iOS 18.0+** deployment target
- **XcodeGen**: `project.yml` is the source of truth for the Xcode project
- **Swift Testing** (`import Testing`, `@Test`, `#expect`) for unit tests

## Critical rules

- **Never edit `Loop.xcodeproj` directly.** It is generated and git-ignored. Change targets, build settings, Info.plist keys and package dependencies in `project.yml`.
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
├── App/
│   └── LoopApp.swift             # @main entry point, top-level dependencies
├── Features/
│   └── Home/
│       ├── HomeView.swift
│       └── HomeViewModel.swift   # only when the view has real logic or state
├── Models/                       # plain data types (structs, Codable, Sendable)
├── Services/                     # networking, persistence, platform APIs
├── Shared/
│   ├── Components/               # reusable views
│   └── Extensions/               # Type+Feature.swift
└── Resources/
    └── Assets.xcassets
LoopTests/                        # mirrors Loop/: HomeViewModelTests.swift, ...
```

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

## Git (mobile)

- Use scope `mobile` in commits: `feat(mobile): add event detail screen`.
- Commit `project.yml` changes with the source files they relate to. Never commit `*.xcodeproj`, `xcuserdata/` or `DerivedData/`.
