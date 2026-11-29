import Foundation
import Testing

@testable import Loop

struct TapOutcomePresentationTests {
    private func result(
        _ outcome: TapResult.Outcome, stampsEarned: Int = 0, rewardEarned: Bool = false, retryAfter: Double? = nil
    ) -> TapResult {
        TapResult(
            outcome: outcome, message: "Server message.", card: nil, stampsEarned: stampsEarned,
            rewardEarned: rewardEarned, retryAfterSeconds: retryAfter)
    }

    @Test func aStampIsGoodNews() {
        let single = TapOutcomePresentation(result: result(.stamped, stampsEarned: 1))
        #expect(single.title == "+1 stamp")
        #expect(single.tone == .success)

        let double = TapOutcomePresentation(result: result(.stamped, stampsEarned: 2))
        #expect(double.title == "+2 stamps")
    }

    @Test func aRewardGetsTopBilling() {
        let presentation = TapOutcomePresentation(result: result(.stamped, stampsEarned: 1, rewardEarned: true))
        #expect(presentation.title == "Reward earned!")
        #expect(presentation.symbolName == "gift.fill")
        #expect(presentation.tone == .success)
    }

    @Test func joiningPointsToTheNewCard() {
        let presentation = TapOutcomePresentation(result: result(.joined, stampsEarned: 1))
        #expect(presentation.title == "Welcome!")
        #expect(presentation.tone == .success)
        #expect(presentation.detail == "Your new card is in the Cards tab.")
    }

    @Test func aWaitingRewardOffersAChoiceAndARedemptionAsksForProof() {
        let waiting = TapOutcomePresentation(result: result(.rewardAvailable))
        #expect(waiting.title == "Your reward is ready")
        #expect(waiting.tone == .success)
        #expect(waiting.detail?.contains("save it") == true)

        let redeemed = TapOutcomePresentation(result: result(.redeemed))
        #expect(redeemed.title == "Reward used")
        #expect(redeemed.tone == .success)
        #expect(redeemed.detail == "Show this screen to the staff at the counter.")
    }

    @Test func aCooldownSaysWhenToComeBack() {
        let presentation = TapOutcomePresentation(result: result(.cooldown, retryAfter: 1740))
        #expect(presentation.title == "Already stamped")
        #expect(presentation.tone == .warning)
        #expect(presentation.detail == "You can collect another stamp in 29 minutes.")

        #expect(TapOutcomePresentation(result: result(.cooldown)).detail == nil)
    }

    @Test func failuresSuggestWhatToDoNext() {
        let invalid = TapOutcomePresentation(result: result(.invalid))
        #expect(invalid.tone == .failure)
        #expect(invalid.detail?.contains("code on your card") == true)

        let blocked = TapOutcomePresentation(result: result(.blocked))
        #expect(blocked.tone == .failure)
        #expect(blocked.title == "This card can't collect stamps")
    }

    @Test(arguments: [
        (0.0, "in under a minute"),
        (45.0, "in under a minute"),
        (61.0, "in 2 minutes"),
        (1800.0, "in 30 minutes"),
        (5340.0, "in 89 minutes"),
        (7200.0, "in about 2 hours"),
        (-30.0, "in under a minute"),
    ])
    func describesTheWait(seconds: Double, expected: String) {
        #expect(TapOutcomePresentation.waitText(seconds: seconds) == expected)
    }
}
