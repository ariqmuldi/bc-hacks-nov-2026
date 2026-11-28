import Foundation
import Observation

/// The user's settings, saved in `UserDefaults`.
@MainActor
@Observable
final class AppPreferences {
    private enum Key: String, CaseIterable {
        case hasCompletedOnboarding = "loop.hasCompletedOnboarding"
        case serverAddressOverride = "loop.serverAddressOverride"
        case mutesUpdateNotifications = "loop.mutesUpdateNotifications"
        case mutesOfferNotifications = "loop.mutesOfferNotifications"
        case mutedCategories = "loop.mutedCategories"
        case isNearbyAlertsEnabled = "loop.isNearbyAlertsEnabled"
        case favoriteBusinessIDs = "loop.favoriteBusinessIDs"
        case lastInboxRead = "loop.lastInboxRead"
        case hasAskedForNotifications = "loop.hasAskedForNotifications"
    }

    @ObservationIgnored private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
    }

    var hasCompletedOnboarding: Bool {
        get { bool(for: \.hasCompletedOnboarding, key: .hasCompletedOnboarding) }
        set { set(newValue, for: \.hasCompletedOnboarding, key: .hasCompletedOnboarding) }
    }

    /// A server address typed into Settings, or `nil` to use the address the app was built with.
    var serverAddressOverride: String? {
        get {
            access(keyPath: \.serverAddressOverride)
            return defaults.string(forKey: Key.serverAddressOverride.rawValue)
        }
        set {
            withMutation(keyPath: \.serverAddressOverride) {
                defaults.set(newValue, forKey: Key.serverAddressOverride.rawValue)
            }
        }
    }

    /// Whether stamp and reward updates turn into notifications.
    var notifiesAboutUpdates: Bool {
        get { !bool(for: \.notifiesAboutUpdates, key: .mutesUpdateNotifications) }
        set { set(!newValue, for: \.notifiesAboutUpdates, key: .mutesUpdateNotifications) }
    }

    /// Whether offers and promotions turn into notifications.
    var notifiesAboutOffers: Bool {
        get { !bool(for: \.notifiesAboutOffers, key: .mutesOfferNotifications) }
        set { set(!newValue, for: \.notifiesAboutOffers, key: .mutesOfferNotifications) }
    }

    /// Business categories whose offers and nearby alerts are silenced.
    var mutedCategories: Set<BusinessCategory> {
        get {
            access(keyPath: \.mutedCategories)
            let rawValues = defaults.stringArray(forKey: Key.mutedCategories.rawValue) ?? []
            return Set(rawValues.compactMap(BusinessCategory.init(rawValue:)))
        }
        set {
            withMutation(keyPath: \.mutedCategories) {
                defaults.set(newValue.map(\.rawValue).sorted(), forKey: Key.mutedCategories.rawValue)
            }
        }
    }

    var isNearbyAlertsEnabled: Bool {
        get { bool(for: \.isNearbyAlertsEnabled, key: .isNearbyAlertsEnabled) }
        set { set(newValue, for: \.isNearbyAlertsEnabled, key: .isNearbyAlertsEnabled) }
    }

    /// Favorites are kept on this device only.
    var favoriteBusinessIDs: Set<String> {
        get {
            access(keyPath: \.favoriteBusinessIDs)
            return Set(defaults.stringArray(forKey: Key.favoriteBusinessIDs.rawValue) ?? [])
        }
        set {
            withMutation(keyPath: \.favoriteBusinessIDs) {
                defaults.set(newValue.sorted(), forKey: Key.favoriteBusinessIDs.rawValue)
            }
        }
    }

    /// When the inbox was last opened. Messages newer than this count as unread.
    var lastInboxRead: Date? {
        get {
            access(keyPath: \.lastInboxRead)
            return defaults.object(forKey: Key.lastInboxRead.rawValue) as? Date
        }
        set {
            withMutation(keyPath: \.lastInboxRead) {
                defaults.set(newValue, forKey: Key.lastInboxRead.rawValue)
            }
        }
    }

    /// Whether the notification explainer has been shown, so it isn't shown twice.
    var hasAskedForNotifications: Bool {
        get { bool(for: \.hasAskedForNotifications, key: .hasAskedForNotifications) }
        set { set(newValue, for: \.hasAskedForNotifications, key: .hasAskedForNotifications) }
    }

    /// Forgets every setting.
    func reset() {
        for key in Key.allCases {
            defaults.removeObject(forKey: key.rawValue)
        }
        // Every property reads through to `defaults`, so one mutation refreshes all observers.
        withMutation(keyPath: \.hasCompletedOnboarding) {}
        withMutation(keyPath: \.serverAddressOverride) {}
        withMutation(keyPath: \.notifiesAboutUpdates) {}
        withMutation(keyPath: \.notifiesAboutOffers) {}
        withMutation(keyPath: \.mutedCategories) {}
        withMutation(keyPath: \.isNearbyAlertsEnabled) {}
        withMutation(keyPath: \.favoriteBusinessIDs) {}
        withMutation(keyPath: \.lastInboxRead) {}
        withMutation(keyPath: \.hasAskedForNotifications) {}
    }

    private func bool(for keyPath: KeyPath<AppPreferences, Bool>, key: Key) -> Bool {
        access(keyPath: keyPath)
        return defaults.bool(forKey: key.rawValue)
    }

    private func set(_ value: Bool, for keyPath: KeyPath<AppPreferences, Bool>, key: Key) {
        withMutation(keyPath: keyPath) {
            defaults.set(value, forKey: key.rawValue)
        }
    }
}
