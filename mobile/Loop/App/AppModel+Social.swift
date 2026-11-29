extension AppModel {
    /// Friends appear only with sample data: the API has no social graph yet, and made-up friends
    /// next to the user's real cards would present sample data as theirs.
    var showsSampleFriends: Bool {
        store.source == .sample
    }

    /// Friends who've been to a business, most recent first.
    func friends(visiting business: BusinessSummary) -> [Friend] {
        showsSampleFriends ? SampleSocial.friends(visiting: business.id) : []
    }
}
