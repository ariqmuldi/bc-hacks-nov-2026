# Mobile app (iOS)

The iOS app for Loop, our BC Hacks project, built with SwiftUI.

## Stack

- SwiftUI and Swift 6
- iOS 18+ deployment target
- [XcodeGen](https://github.com/yonaskolb/XcodeGen): the Xcode project is generated from `project.yml`
- Swift Testing for unit tests

## Why XcodeGen?

`.xcodeproj` files cause painful merge conflicts when several people add files at once. We commit `project.yml` instead and generate `Loop.xcodeproj` locally. The generated project is git-ignored.

## Getting started

Requires macOS and **Xcode**, which you can install from the Mac App Store.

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

Files you add inside `Loop/` are picked up automatically on the next generate. You don't need to drag them into Xcode.

### Running on a real iPhone

In Xcode, open the **Loop** target, go to **Signing & Capabilities**, and pick your Team. Don't commit a team ID to `project.yml`. Everyone signs with their own account.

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

To see which simulators you have, run `xcrun simctl list devices available`.

## Project structure

```
mobile/
├── project.yml            # XcodeGen spec (source of truth for the Xcode project)
├── .swift-format          # formatter config (4-space indent)
├── Loop/                  # app source, organized by feature
│   ├── App/               # LoopApp.swift (@main entry point)
│   ├── Features/Home/     # HomeView.swift (first screen)
│   └── Resources/         # Assets.xcassets (app icon, accent color, images)
├── LoopTests/             # unit tests (Swift Testing)
└── CLAUDE.md              # coding conventions (also read by Claude Code)
```

## Name and bundle ID

"Loop" is a working name (see `../PRD.md`), and the bundle ID `com.loop.app` is a placeholder until we register a real one. To rename the app, edit `project.yml` and the folder names, then run `xcodegen generate` again.
