import SwiftUI

/// App settings: where the data comes from, notifications, nearby alerts, privacy and reset.
struct SettingsView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var isConfirmingReset = false
    @State private var isResetting = false

    var body: some View {
        NavigationStack {
            Form {
                DataSourceSettingsSection()
                NotificationSettingsSection()
                NearbyAlertSettingsSection()

                Section("Privacy") {
                    NavigationLink(value: SettingsRoute.privacy) {
                        Label("How Loop uses your data", systemImage: "lock.shield")
                    }
                }

                Section("About") {
                    LabeledContent("Version", value: AppEnvironment.appVersion)
                    Button("Show the introduction again", systemImage: "sparkles") {
                        app.preferences.hasCompletedOnboarding = false
                        dismiss()
                    }
                }

                Section {
                    Button("Reset app data", systemImage: "trash", role: .destructive) {
                        isConfirmingReset = true
                    }
                    .disabled(isResetting)
                } footer: {
                    Text(
                        "Erases your cards, settings and saved data from this device. "
                            + "Cards can't be recovered afterwards, because they're tied to this install.")
                }
            }
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") {
                        dismiss()
                    }
                }
            }
            .navigationDestination(for: SettingsRoute.self) { route in
                switch route {
                case .server: ServerSettingsView()
                case .mutedCategories: MutedCategoriesView()
                case .offersByBusiness: OffersByBusinessView()
                case .privacy: PrivacyView()
                }
            }
            .confirmationDialog(
                "Reset Loop on this device?", isPresented: $isConfirmingReset, titleVisibility: .visible
            ) {
                Button("Erase everything", role: .destructive) {
                    Task {
                        isResetting = true
                        await app.resetAppData()
                        isResetting = false
                        dismiss()
                    }
                }
            } message: {
                Text("You'll lose your cards, stamps and unused rewards on this device. This can't be undone.")
            }
        }
    }
}

/// Shows whether the data is live, saved or sample, and which server it comes from.
private struct DataSourceSettingsSection: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        Section {
            LabeledContent("Status") {
                HStack(spacing: 6) {
                    Circle()
                        .fill(statusColor)
                        .frame(width: 8, height: 8)
                        .accessibilityHidden(true)
                    Text(statusText)
                }
            }
            NavigationLink(value: SettingsRoute.server) {
                LabeledContent("Server", value: app.server.baseURL.absoluteString)
            }
            if app.store.source != .live {
                Button("Try again now", systemImage: "arrow.clockwise") {
                    Task {
                        await app.refresh()
                    }
                }
                .disabled(app.store.isRefreshing)
            }
        } header: {
            Text("Data")
        } footer: {
            footer
        }
    }

    private var statusText: String {
        switch app.store.source {
        case .connecting: "Connecting"
        case .live: "Live"
        case .offline: "Offline, showing saved data"
        case .sample: "Sample data"
        }
    }

    private var statusColor: Color {
        switch app.store.source {
        case .live: .green
        case .connecting: .gray
        case .offline, .sample: .orange
        }
    }

    @ViewBuilder private var footer: some View {
        switch app.store.source {
        case .sample:
            Text(
                "The server can't be reached, so the places and cards you see are examples. "
                    + "Loop keeps retrying and switches to live data on its own. "
                    + (app.store.unreachableReason.map { "Last error: \($0)" } ?? ""))
        case .offline:
            Text(
                "The server can't be reached. You're seeing what was saved last time, and changes are paused. "
                    + (app.store.unreachableReason.map { "Last error: \($0)" } ?? ""))
        case .live, .connecting:
            if let errorMessage = app.store.errorMessage {
                Text("Last error: \(errorMessage)")
            }
        }
    }
}

/// Notification permission and what to be notified about.
private struct NotificationSettingsSection: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL

    var body: some View {
        @Bindable var preferences = app.preferences

        Section {
            switch app.notifications.authorization {
            case .notDetermined:
                Button("Turn on notifications", systemImage: "bell.badge") {
                    Task {
                        await app.requestNotificationAccess()
                    }
                }
            case .denied:
                Button("Notifications are off. Open Settings", systemImage: "bell.slash") {
                    if let url = URL(string: UIApplication.openNotificationSettingsURLString) {
                        openURL(url)
                    }
                }
            case .authorized:
                Toggle("Stamp and reward updates", isOn: $preferences.notifiesAboutUpdates)
                Toggle("Offers and promotions", isOn: $preferences.notifiesAboutOffers)
            }
            NavigationLink(value: SettingsRoute.mutedCategories) {
                LabeledContent("Muted categories", value: mutedSummary)
            }
            NavigationLink(value: SettingsRoute.offersByBusiness) {
                Text("Offers by business")
            }
        } header: {
            Text("Notifications")
        } footer: {
            Text(footerText)
        }
        // Promotion spots are only watched while offer notifications are on.
        .task(id: app.preferences.notifiesAboutOffers) {
            await app.updateNearbyAlertRegions()
        }
    }

    private var mutedSummary: String {
        let count = app.preferences.mutedCategories.count
        return count == 0 ? "None" : "\(count)"
    }

    private var footerText: String {
        var text =
            "Loop notifies you when a stamp lands, a reward is ready, or a place you've joined sends an offer."
        if case .unavailable = app.pushRegistration {
            text +=
                " This build doesn't have instant push, so notifications arrive while Loop is open "
                + "or when iOS refreshes it in the background."
        }
        return text
    }
}

/// The nearby alerts switch, with the permission state it depends on.
private struct NearbyAlertSettingsSection: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    @State private var isShowingExplainer = false

    var body: some View {
        Section {
            Toggle(
                "Nearby alerts",
                isOn: Binding(
                    get: { app.preferences.isNearbyAlertsEnabled },
                    set: { isOn in
                        if isOn {
                            // Explain first; the explainer turns the feature on.
                            isShowingExplainer = true
                        } else {
                            Task {
                                await app.setNearbyAlertsEnabled(false)
                            }
                        }
                    })
            )
            // Attached to this one row: a sheet on the whole section would be presented once per row.
            .sheet(isPresented: $isShowingExplainer) {
                NearbyAlertsExplainer {
                    Task {
                        await app.setNearbyAlertsEnabled(true)
                    }
                }
            }

            if app.preferences.isNearbyAlertsEnabled {
                LabeledContent("Places being watched", value: "\(app.nearbyAlerts.monitoredRegionIDs.count)")
                if let problem = app.nearbyAlerts.monitoringProblem {
                    Label(
                        "iOS isn't watching them right now: \(problem).", systemImage: "exclamationmark.triangle.fill"
                    )
                    .font(.footnote)
                    .foregroundStyle(.orange)
                }
                switch app.location.authorization {
                case .whenInUse:
                    Button("Allow alerts when Loop is closed", systemImage: "location.fill") {
                        app.location.requestAlwaysAuthorization()
                    }
                case .denied:
                    Button("Location is off. Open Settings", systemImage: "location.slash") {
                        if let url = URL(string: UIApplication.openSettingsURLString) {
                            openURL(url)
                        }
                    }
                case .notDetermined:
                    Button("Allow location", systemImage: "location.fill") {
                        app.requestLocationAccess()
                    }
                case .always:
                    EmptyView()
                }
            }
        } header: {
            Text("Nearby alerts")
        } footer: {
            Text(footerText)
        }
    }

    private var footerText: String {
        let rules =
            "A reminder when you walk past a place where a reward is waiting, you're a stamp or two away, "
            + "or there's an offer, or into a spot a business you've joined picked for a promotion, like "
            + "a library or bus stop. At most one per business per day, never between 9pm and 9am. "
            + "Your location stays on your phone: for a promotion, Loop only tells the server which one fired."
        guard app.preferences.isNearbyAlertsEnabled else { return rules }
        switch app.location.authorization {
        case .always:
            return rules
        case .whenInUse:
            return rules + " Right now alerts only arrive while Loop is open, because location is set to While Using."
        case .denied:
            return rules + " Alerts can't work until location is turned on for Loop."
        case .notDetermined:
            return rules + " Loop still needs your permission to use location."
        }
    }
}

#Preview("Settings") {
    SettingsView()
        .environment(AppModel.preview())
}

#Preview("Settings, sample data") {
    SettingsView()
        .environment(AppModel.preview(source: .sample))
}
