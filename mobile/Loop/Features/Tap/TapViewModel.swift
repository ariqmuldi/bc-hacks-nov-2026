import Foundation
import Observation

/// Sends one tap link to the server and holds what came back.
@MainActor
@Observable
final class TapViewModel {
    enum Phase: Equatable {
        case submitting
        case finished(TapResult)
        case failed(String)
    }

    let url: URL
    private(set) var phase: Phase = .submitting
    /// The card's stamp count before this tap, so the new stamps can be animated in.
    private(set) var stampsBeforeTap = 0

    private let store: LoopStore
    @ObservationIgnored private var isSubmitting = false

    init(url: URL, store: LoopStore) {
        self.url = url
        self.store = store
    }

    func submit() async {
        await run { try await self.store.submitTap(url: self.url) }
    }

    /// Answers "use my reward now, or save it and stamp?" for a tap that found a reward waiting.
    func complete(_ action: TapResult.Completion) async {
        guard case .finished(let result) = phase, result.outcome == .rewardAvailable,
            let session = result.tapSession
        else { return }
        await run { try await self.store.completeTap(session: session, action: action) }
    }

    private func run(_ request: @MainActor () async throws -> TapResult) async {
        guard !isSubmitting else { return }
        isSubmitting = true
        defer { isSubmitting = false }
        phase = .submitting
        do {
            let result = try await request()
            stampsBeforeTap = max((result.card?.stamps ?? 0) - result.stampsEarned, 0)
            phase = .finished(result)
        } catch {
            if error is CancellationError { return }
            phase = .failed(error.localizedDescription)
        }
    }
}
