# Mobile app (iOS)

The iOS app for our BC Hacks project, built with SwiftUI.

## Stack

- SwiftUI and Swift 6
- iOS 18+ deployment target
- [XcodeGen](https://github.com/yonaskolb/XcodeGen): the Xcode project is generated from `project.yml`
- Swift Testing for unit tests

## Why XcodeGen?

`.xcodeproj` files cause painful merge conflicts when several people add files at once. We commit `project.yml` instead and generate `BCHacks.xcodeproj` locally. The generated project is git-ignored.

## Getting started

Requires macOS and **Xcode**, which you can install from the Mac App Store.

```bash
brew install xcodegen
cd mobile
xcodegen generate
open BCHacks.xcodeproj
```

In Xcode, choose an iPhone simulator and press **⌘R**.

**Run `xcodegen generate` again whenever you:**
- pull changes that touch `project.yml` or add or remove files
- add, delete, or move a file yourself

Files you add inside `BCHacks/` are picked up automatically on the next generate. You don't need to drag them into Xcode.

### Running on a real iPhone

In Xcode, open the **BCHacks** target, go to **Signing & Capabilities**, and pick your Team. Don't commit a team ID to `project.yml`. Everyone signs with their own account.

## Command line

```bash
# format / lint
swift format --in-place --recursive BCHacks BCHacksTests
swift format lint --recursive BCHacks BCHacksTests
# build
xcodebuild -scheme BCHacks -destination 'platform=iOS Simulator,name=iPhone 17' build
# test
xcodebuild -scheme BCHacks -destination 'platform=iOS Simulator,name=iPhone 17' test
```

To see which simulators you have, run `xcrun simctl list devices available`.

## Project structure

```
mobile/
├── project.yml            # XcodeGen spec (source of truth for the Xcode project)
├── .swift-format          # formatter config (4-space indent)
├── BCHacks/               # app source, organized by feature
│   ├── App/               # BCHacksApp.swift (@main entry point)
│   ├── Features/Home/     # HomeView.swift (first screen)
│   └── Resources/         # Assets.xcassets (app icon, accent color, images)
├── BCHacksTests/          # unit tests (Swift Testing)
└── CLAUDE.md              # coding conventions (also read by Claude Code)
```

## Placeholders to change

The app name `BCHacks` and bundle ID `com.bchacks.app` are placeholders until we pick a project name. To rename, edit `project.yml` and the folder names, then run `xcodegen generate` again.
