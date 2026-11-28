import Foundation
import Testing

@testable import Loop

@MainActor
struct AppPreferencesTests {
    /// A throwaway defaults suite, so tests never read or write the app's real settings.
    private func makeDefaults() throws -> (defaults: UserDefaults, suiteName: String) {
        let suiteName = "loop.tests.\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suiteName))
        return (defaults, suiteName)
    }

    @Test func startsWithSensibleDefaults() throws {
        let (defaults, suiteName) = try makeDefaults()
        defer { defaults.removePersistentDomain(forName: suiteName) }
        let preferences = AppPreferences(defaults: defaults)

        #expect(!preferences.hasCompletedOnboarding)
        #expect(preferences.serverAddressOverride == nil)
        #expect(preferences.notifiesAboutUpdates)
        #expect(preferences.notifiesAboutOffers)
        #expect(preferences.mutedCategories.isEmpty)
        #expect(!preferences.isNearbyAlertsEnabled)
        #expect(preferences.favoriteBusinessIDs.isEmpty)
        #expect(preferences.lastInboxRead == nil)
        #expect(!preferences.hasAskedForNotifications)
    }

    @Test func remembersChangesAcrossInstances() throws {
        let (defaults, suiteName) = try makeDefaults()
        defer { defaults.removePersistentDomain(forName: suiteName) }

        let first = AppPreferences(defaults: defaults)
        first.hasCompletedOnboarding = true
        first.serverAddressOverride = "https://demo.loop.example"
        first.notifiesAboutOffers = false
        first.mutedCategories = [.barber, .fitness]
        first.isNearbyAlertsEnabled = true
        first.favoriteBusinessIDs = ["biz_1", "biz_2"]
        first.lastInboxRead = TestData.now

        let second = AppPreferences(defaults: defaults)
        #expect(second.hasCompletedOnboarding)
        #expect(second.serverAddressOverride == "https://demo.loop.example")
        #expect(second.notifiesAboutUpdates)
        #expect(!second.notifiesAboutOffers)
        #expect(second.mutedCategories == [.barber, .fitness])
        #expect(second.isNearbyAlertsEnabled)
        #expect(second.favoriteBusinessIDs == ["biz_1", "biz_2"])
        #expect(second.lastInboxRead == TestData.now)
    }

    @Test func resetForgetsEverything() throws {
        let (defaults, suiteName) = try makeDefaults()
        defer { defaults.removePersistentDomain(forName: suiteName) }
        let preferences = AppPreferences(defaults: defaults)
        preferences.hasCompletedOnboarding = true
        preferences.notifiesAboutUpdates = false
        preferences.favoriteBusinessIDs = ["biz_1"]
        preferences.serverAddressOverride = "https://demo.loop.example"

        preferences.reset()

        #expect(!preferences.hasCompletedOnboarding)
        #expect(preferences.notifiesAboutUpdates)
        #expect(preferences.favoriteBusinessIDs.isEmpty)
        #expect(preferences.serverAddressOverride == nil)
    }

    @Test func clearingTheServerOverrideRemovesIt() throws {
        let (defaults, suiteName) = try makeDefaults()
        defer { defaults.removePersistentDomain(forName: suiteName) }
        let preferences = AppPreferences(defaults: defaults)
        preferences.serverAddressOverride = "https://demo.loop.example"
        preferences.serverAddressOverride = nil
        #expect(AppPreferences(defaults: defaults).serverAddressOverride == nil)
    }
}
