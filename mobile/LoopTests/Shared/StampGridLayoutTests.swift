import Testing

@testable import Loop

struct StampGridLayoutTests {
    @Test(arguments: [
        (0, 1), (1, 1), (5, 5), (6, 6), (7, 4), (8, 4), (9, 5), (10, 5), (12, 6), (13, 5), (15, 5), (20, 7),
    ])
    func picksTheNumberOfStampsPerRow(total: Int, columns: Int) {
        #expect(StampGridLayout.columnCount(forTotal: total) == columns)
    }
}
