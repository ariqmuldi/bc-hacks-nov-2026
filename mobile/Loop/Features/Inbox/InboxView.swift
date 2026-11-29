import SwiftUI

/// The Inbox tab: every message from the businesses the user has joined, newest first.
struct InboxView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.calendar) private var calendar
    @Environment(\.locale) private var locale
    @State private var filter: InboxComposer.Filter = .all
    /// Messages newer than this are drawn as unread. Captured before the inbox is marked read.
    @State private var unreadCutoff: Date?

    var body: some View {
        @Bindable var router = app.router
        let messages = app.store.messages
        let sections = InboxComposer.sections(for: messages, filter: filter, calendar: calendar)
        let isVisible = router.selectedTab == .inbox

        NavigationStack(path: $router.inboxPath) {
            List {
                if !messages.isEmpty {
                    Picker("Show", selection: $filter) {
                        ForEach(InboxComposer.Filter.allCases) { option in
                            Text(option.title).tag(option)
                        }
                    }
                    .pickerStyle(.segmented)
                    .listRowSeparator(.hidden)
                }
                ForEach(sections) { section in
                    Section(InboxComposer.title(forDay: section.day, now: .now, calendar: calendar, locale: locale)) {
                        ForEach(section.messages) { message in
                            NavigationLink(value: Route.card(id: message.cardID)) {
                                MessageRow(
                                    message: message,
                                    brand: app.store.business(id: message.businessID)?.brand,
                                    isUnread: isUnread(message))
                            }
                        }
                    }
                }
            }
            .listStyle(.plain)
            .tabBarClearance()
            .overlay {
                if !app.store.hasLoaded {
                    ProgressView()
                } else if messages.isEmpty {
                    ContentUnavailableView(
                        "No messages yet",
                        systemImage: "bell.slash",
                        description: Text("Stamp updates and offers from the places you join will arrive here."))
                } else if sections.isEmpty {
                    ContentUnavailableView(
                        "Nothing here",
                        systemImage: "tray",
                        description: Text("No \(filter.title.lowercased()) yet."))
                }
            }
            .refreshable {
                await app.refresh()
            }
            .navigationTitle("Inbox")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Settings", systemImage: "gearshape") {
                        router.isShowingSettings = true
                    }
                }
            }
            .loopRouteDestinations()
            .dataSourceBanner()
            .task(id: InboxVisit(isVisible: isVisible, messageCount: messages.count)) {
                guard isVisible else { return }
                if unreadCutoff == nil {
                    unreadCutoff = app.preferences.lastInboxRead ?? .now.addingTimeInterval(-86_400)
                }
                app.markInboxRead()
            }
            .onChange(of: isVisible) { _, isVisible in
                if !isVisible {
                    // Leaving the tab clears the unread dots for next time.
                    unreadCutoff = nil
                }
            }
        }
    }

    private func isUnread(_ message: LoopMessage) -> Bool {
        guard let unreadCutoff else { return false }
        return message.sentAt > unreadCutoff
    }
}

/// Marks the inbox read when the tab is opened, and again when a message arrives while it's open.
private struct InboxVisit: Equatable {
    let isVisible: Bool
    let messageCount: Int
}

#Preview("Inbox") {
    let app = AppModel.preview()
    app.router.selectedTab = .inbox
    return InboxView()
        .environment(app)
}

#Preview("Inbox, empty") {
    InboxView()
        .environment(AppModel.preview(hasCards: false))
}
