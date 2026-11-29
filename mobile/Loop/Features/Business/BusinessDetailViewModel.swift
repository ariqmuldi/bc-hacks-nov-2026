import Foundation
import Observation

/// Loads one business's details and handles joining its program.
@MainActor
@Observable
final class BusinessDetailViewModel {
    enum Phase: Equatable {
        case loading
        case loaded
        case failed(String)
    }

    let businessID: String
    private(set) var detail: BusinessDetail?
    private(set) var phase: Phase = .loading
    private(set) var isJoining = false
    /// Whether the person agrees to promotional messages. They can change this before joining.
    var wantsOffers = true
    /// Why the last attempt to join failed. Drives an alert.
    var joinErrorMessage: String?
    /// The card created by joining. Drives the confirmation sheet.
    var joinedCard: LoyaltyCard?

    private let store: LoopStore

    init(businessID: String, store: LoopStore) {
        self.businessID = businessID
        self.store = store
    }

    func load() async {
        do {
            detail = try await store.businessDetail(id: businessID)
            phase = .loaded
        } catch {
            if error is CancellationError { return }
            // Keep showing details that already loaded; only a first load can fail visibly.
            phase = detail == nil ? .failed(error.localizedDescription) : .loaded
        }
    }

    func join() async {
        guard !isJoining else { return }
        isJoining = true
        defer { isJoining = false }
        do {
            joinedCard = try await store.join(businessID: businessID, marketingOptIn: wantsOffers)
        } catch {
            joinErrorMessage = error.localizedDescription
        }
    }
}
