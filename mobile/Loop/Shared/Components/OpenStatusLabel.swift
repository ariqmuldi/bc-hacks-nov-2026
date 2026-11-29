import SwiftUI

/// "Open · 7:00 AM – 6:00 PM" or "Closed", when the business has shared its hours.
struct OpenStatusLabel: View {
    let isOpenNow: Bool?
    let todayHours: String?
    var showsHours = true

    var body: some View {
        if let isOpenNow {
            HStack(spacing: 5) {
                Circle()
                    .fill(isOpenNow ? Color.green : Color.secondary)
                    .frame(width: 7, height: 7)
                    .accessibilityHidden(true)
                Text(isOpenNow ? "Open" : "Closed")
                    .foregroundStyle(isOpenNow ? Color.green : Color.secondary)
                    .fontWeight(.medium)
                if showsHours, let todayHours, todayHours != "Closed" {
                    Text("· \(todayHours)")
                        .foregroundStyle(.secondary)
                }
            }
            .accessibilityElement(children: .combine)
        }
    }
}

#Preview("Open status") {
    VStack(alignment: .leading, spacing: 12) {
        OpenStatusLabel(isOpenNow: true, todayHours: "7:00 AM – 6:00 PM")
        OpenStatusLabel(isOpenNow: false, todayHours: "7:00 AM – 6:00 PM")
        OpenStatusLabel(isOpenNow: false, todayHours: "Closed")
    }
    .font(.subheadline)
    .padding()
}
