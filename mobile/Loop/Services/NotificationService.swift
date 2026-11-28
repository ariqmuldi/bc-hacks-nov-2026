import OSLog
import Observation
import UserNotifications

/// Whether the user lets the app show notifications.
enum NotificationAuthorization: Equatable, Sendable {
    case notDetermined
    case denied
    case authorized
}

/// Asks for notification permission and posts local notifications.
@MainActor
@Observable
final class NotificationService {
    private(set) var authorization: NotificationAuthorization = .notDetermined

    @ObservationIgnored private let delegate: NotificationDelegate
    @ObservationIgnored private let logger = Logger(subsystem: "com.loop.app", category: "notifications")

    /// - Parameter onOpen: Called when the user taps a notification that carries a link.
    init(onOpen: @escaping @MainActor @Sendable (DeepLink) -> Void) {
        delegate = NotificationDelegate(onOpen: onOpen)
        UNUserNotificationCenter.current().delegate = delegate
    }

    func refreshAuthorization() async {
        authorization = await Self.currentAuthorization()
    }

    /// Shows the system permission prompt. Only call this after explaining why.
    @discardableResult
    func requestAuthorization() async -> Bool {
        do {
            _ = try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound])
        } catch {
            logger.error("Notification permission request failed: \(error.localizedDescription, privacy: .public)")
        }
        await refreshAuthorization()
        return authorization == .authorized
    }

    /// Posts a notification right away. Does nothing unless the user has allowed notifications.
    func post(_ notification: LocalNotification) async {
        guard authorization == .authorized else { return }
        let content = UNMutableNotificationContent()
        content.title = notification.title
        content.body = notification.body
        content.sound = .default
        content.threadIdentifier = notification.threadID
        if let link = notification.link?.url {
            content.userInfo = [NotificationDelegate.linkKey: link.absoluteString]
        }
        let request = UNNotificationRequest(identifier: notification.id, content: content, trigger: nil)
        do {
            try await UNUserNotificationCenter.current().add(request)
        } catch {
            logger.error("Couldn't post notification: \(error.localizedDescription, privacy: .public)")
        }
    }

    private nonisolated static func currentAuthorization() async -> NotificationAuthorization {
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        switch settings.authorizationStatus {
        case .notDetermined: return .notDetermined
        case .denied: return .denied
        case .authorized, .provisional, .ephemeral: return .authorized
        @unknown default: return .denied
        }
    }
}

/// Shows notifications while the app is open and routes taps on them.
private final class NotificationDelegate: NSObject, UNUserNotificationCenterDelegate, Sendable {
    static let linkKey = "link"

    private let onOpen: @MainActor @Sendable (DeepLink) -> Void

    init(onOpen: @escaping @MainActor @Sendable (DeepLink) -> Void) {
        self.onOpen = onOpen
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse
    ) async {
        let text = response.notification.request.content.userInfo[Self.linkKey] as? String
        guard let text, let url = URL(string: text), let link = DeepLink(url: url) else { return }
        await onOpen(link)
    }
}
