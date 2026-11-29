import SwiftUI

/// The Friends tab: inviting people, and where your friends are getting free stuff.
struct FriendsView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        @Bindable var router = app.router
        let activity = app.showsSampleFriends ? SampleSocial.activity : []
        let invitableCards = app.invitableCards

        NavigationStack(path: $router.friendsPath) {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text("Where your friends are going")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                        Text("Friends")
                            .font(.title.weight(.medium))
                            .accessibilityAddTraits(.isHeader)
                    }

                    if !invitableCards.isEmpty {
                        InviteRow(cards: invitableCards, friends: app.inviteRowFriends)
                            .padding(.top, 16)
                    }

                    if activity.isEmpty {
                        ContentUnavailableView {
                            Label("Bring your friends", systemImage: "person.2")
                        } description: {
                            Text(
                                "When your friends join Loop, you'll see where they collect and can gift them rewards.")
                        }
                        .padding(.top, 40)
                    } else {
                        Text("Recently")
                            .font(.title3.weight(.medium))
                            .accessibilityAddTraits(.isHeader)
                            .padding(.top, 26)
                            .padding(.horizontal, 2)
                        VStack(spacing: 0) {
                            ForEach(activity) { item in
                                NavigationLink(value: Route.business(id: item.businessID)) {
                                    FriendActivityRow(item: item)
                                }
                                .buttonStyle(.plain)
                                if item.id != activity.last?.id {
                                    Divider()
                                        .padding(.leading, 56)
                                }
                            }
                        }
                        .padding(.horizontal, 12)
                        .padding(.vertical, 2)
                        .glassSurface(in: .rect(cornerRadius: 24, style: .continuous))
                        .padding(.top, 10)
                    }
                }
                .padding(.horizontal, 20)
                .padding(.top, 8)
                .padding(.bottom, 24)
            }
            .scrollIndicators(.hidden)
            .background {
                AmbientBackground(business: activity.first.flatMap { app.business(id: $0.businessID) })
            }
            .toolbarVisibility(.hidden, for: .navigationBar)
            .loopRouteDestinations()
            .dataSourceBanner()
        }
    }
}

/// "Noah got a free ramen bowl · Noodle Theory · Today".
private struct FriendActivityRow: View {
    let item: FriendActivity

    var body: some View {
        HStack(spacing: 12) {
            FriendAvatar(friend: item.friend, size: 40)
            VStack(alignment: .leading, spacing: 1) {
                (Text(item.friend.name).fontWeight(.medium) + Text(" \(item.action)"))
                    .font(.subheadline)
                    .lineLimit(2)
                Text("\(item.businessName) · \(FriendsSummary.daysAgoText(item.daysAgo))")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
            Spacer(minLength: 0)
        }
        .padding(.vertical, 10)
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
    }
}

#Preview("Friends") {
    FriendsView()
        .environment(AppModel.preview(source: .sample))
}

#Preview("Friends, live") {
    FriendsView()
        .environment(AppModel.preview())
}
