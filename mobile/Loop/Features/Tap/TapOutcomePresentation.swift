import Foundation

/// How to describe the result of a tap to the user.
struct TapOutcomePresentation: Equatable, Sendable {
    enum Tone: Equatable, Sendable {
        case success
        case warning
        case failure
    }

    let title: String
    let symbolName: String
    let tone: Tone
    /// A second line under the server's message, when there's something to add.
    let detail: String?

    init(result: TapResult) {
        switch result.outcome {
        case .joined:
            title = "Welcome!"
            symbolName = "checkmark.seal.fill"
            tone = .success
            detail = "Your new card is in the Cards tab."
        case .stamped:
            if result.rewardEarned {
                title = "Reward earned!"
                symbolName = "gift.fill"
            } else if result.becameVip {
                title = "You're a VIP now"
                symbolName = "crown.fill"
            } else {
                title = result.stampsEarned == 1 ? "+1 stamp" : "+\(result.stampsEarned) stamps"
                symbolName = "checkmark.seal.fill"
            }
            tone = .success
            detail = result.becameVip ? "Your card just got an upgrade. Thanks for coming back so often." : nil
        case .rewardAvailable:
            title = "Your reward is ready"
            symbolName = "gift.fill"
            tone = .success
            detail = "Use it now, or save it and collect a stamp for this visit."
        case .redeemed:
            title = "Reward used"
            symbolName = "checkmark.seal.fill"
            tone = .success
            detail = "Show this screen to the staff at the counter."
        case .cooldown:
            title = "Already stamped"
            symbolName = "hourglass"
            tone = .warning
            detail = result.retryAfterSeconds.map { "You can collect another stamp \(Self.waitText(seconds: $0))." }
        case .invalid:
            title = "That tap didn't work"
            symbolName = "xmark.octagon.fill"
            tone = .failure
            detail = "Ask staff to tap again, or show the code on your card instead."
        case .blocked:
            title = "This card can't collect stamps"
            symbolName = "hand.raised.fill"
            tone = .failure
            detail = "Ask the staff at the counter for help."
        }
    }

    /// "in under a minute", "in 12 minutes" or "in about 2 hours".
    static func waitText(seconds: Double) -> String {
        let minutes = Int((max(seconds, 0) / 60).rounded(.up))
        if minutes <= 1 {
            return "in under a minute"
        }
        if minutes < 90 {
            return "in \(minutes) minutes"
        }
        return "in about \(Int((Double(minutes) / 60).rounded())) hours"
    }
}
