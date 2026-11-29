/// Something that knows whether the user allows notifications and can post one.
///
/// `NotificationService` is the real one. Tests use a fake that records what was posted.
@MainActor
protocol LocalNotificationPosting: AnyObject {
    var authorization: NotificationAuthorization { get }
    func refreshAuthorization() async
    func post(_ notification: LocalNotification) async
}

extension NotificationService: LocalNotificationPosting {}
