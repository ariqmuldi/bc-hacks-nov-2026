@testable import Loop

/// A fake notification center that remembers every notification instead of showing it.
@MainActor
final class RecordingNotificationPoster: LocalNotificationPosting {
    var authorization: NotificationAuthorization
    private(set) var posted: [LocalNotification] = []

    init(authorization: NotificationAuthorization = .authorized) {
        self.authorization = authorization
    }

    func refreshAuthorization() async {}

    func post(_ notification: LocalNotification) async {
        guard authorization == .authorized else { return }
        posted.append(notification)
    }
}
