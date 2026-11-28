import SwiftUI

/// A business's opening hours for the week, with today highlighted.
struct BusinessHoursSection: View {
    let hours: [DayHours]

    @Environment(\.calendar) private var calendar
    @Environment(\.locale) private var locale

    var body: some View {
        let openingHours = OpeningHours(days: hours)
        let today = calendar.component(.weekday, from: .now) - 1

        SectionCard(title: "Hours") {
            VStack(spacing: 8) {
                ForEach(orderedDays, id: \.self) { day in
                    let isToday = day == today
                    HStack {
                        Text(weekdayName(for: day))
                        Spacer()
                        Text(
                            openingHours.text(for: openingHours.hours(forDay: day), calendar: calendar, locale: locale)
                        )
                        .monospacedDigit()
                    }
                    .font(.subheadline)
                    .fontWeight(isToday ? .semibold : .regular)
                    .foregroundStyle(isToday ? .primary : .secondary)
                    .accessibilityElement(children: .combine)
                    .accessibilityAddTraits(isToday ? .isSelected : [])
                }
            }
        }
    }

    /// Day numbers (0 is Sunday) starting from the first day of the week in the user's calendar.
    private var orderedDays: [Int] {
        let first = calendar.firstWeekday - 1
        return (0..<7).map { (first + $0) % 7 }
    }

    private func weekdayName(for day: Int) -> String {
        let symbols = calendar.weekdaySymbols
        return symbols.indices.contains(day) ? symbols[day] : ""
    }
}

#Preview("Hours") {
    if let detail = SampleData.businessDetails.first {
        BusinessHoursSection(hours: detail.hours)
            .padding()
            .background(Color(.systemGroupedBackground))
    }
}
