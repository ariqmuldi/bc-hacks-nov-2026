import Foundation
import Observation

/// Loads a card's history and handles the changes the user can make to it.
@MainActor
@Observable
final class CardDetailViewModel {
    enum Phase: Equatable {
        case loading
        case loaded
        /// The history couldn't be loaded. The card itself still shows from the store.
        case unavailable(String)
    }

    let cardID: String
    private(set) var activity: [ActivityItem] = []
    private(set) var messages: [LoopMessage] = []
    private(set) var phase: Phase = .loading
    private(set) var isUpdatingOffers = false
    private(set) var isLeaving = false
    /// Set once the user has left the program, so the screen can close.
    private(set) var hasLeft = false
    /// Why the last change failed. Drives an alert.
    var actionErrorMessage: String?

    private let store: LoopStore

    init(cardID: String, store: LoopStore) {
        self.cardID = cardID
        self.store = store
    }

    func load() async {
        do {
            let detail = try await store.cardDetail(id: cardID)
            activity = detail.activity
            messages = detail.messages
            phase = .loaded
        } catch {
            if error is CancellationError { return }
            phase = .unavailable(error.localizedDescription)
        }
    }

    /// Turns promotional messages from this business on or off.
    func setOffers(isOn: Bool) async {
        guard !isUpdatingOffers else { return }
        isUpdatingOffers = true
        defer { isUpdatingOffers = false }
        do {
            try await store.setMarketingOptIn(cardID: cardID, isOptedIn: isOn)
        } catch {
            actionErrorMessage = error.localizedDescription
        }
    }

    func leave() async {
        guard !isLeaving else { return }
        isLeaving = true
        defer { isLeaving = false }
        do {
            try await store.leave(cardID: cardID)
            hasLeft = true
        } catch {
            actionErrorMessage = error.localizedDescription
        }
    }
}
