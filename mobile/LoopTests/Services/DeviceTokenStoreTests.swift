import Foundation
import Testing

@testable import Loop

struct DeviceTokenStoreTests {
    private let firstServer = URL(string: "http://localhost:3000") ?? URL(filePath: "/")
    private let secondServer = URL(string: "https://loop.example") ?? URL(filePath: "/")

    @Test func keepsOneTokenPerServer() {
        let store = InMemoryDeviceTokenStore()
        #expect(store.token(forServer: firstServer) == nil)

        store.setToken("ldt_local", forServer: firstServer)
        store.setToken("ldt_hosted", forServer: secondServer)
        #expect(store.token(forServer: firstServer) == "ldt_local")
        #expect(store.token(forServer: secondServer) == "ldt_hosted")

        store.setToken(nil, forServer: firstServer)
        #expect(store.token(forServer: firstServer) == nil)
        #expect(store.token(forServer: secondServer) == "ldt_hosted")
    }

    @Test func removeAllForgetsEveryServer() {
        let store = InMemoryDeviceTokenStore(tokens: [firstServer.absoluteString: "ldt_local"])
        store.setToken("ldt_hosted", forServer: secondServer)
        store.removeAll()
        #expect(store.token(forServer: firstServer) == nil)
        #expect(store.token(forServer: secondServer) == nil)
    }

    @Test func theKeychainStoreRoundTripsATokenPerServer() {
        // A unique service keeps this test away from the app's real token.
        let store = KeychainDeviceTokenStore(service: "com.loop.app.tests.\(UUID().uuidString)")
        defer { store.removeAll() }

        #expect(store.token(forServer: firstServer) == nil)
        #expect(store.setToken("ldt_keychain", forServer: firstServer))
        #expect(store.token(forServer: firstServer) == "ldt_keychain")
        #expect(store.token(forServer: secondServer) == nil)

        #expect(store.setToken("ldt_replaced", forServer: firstServer))
        #expect(store.token(forServer: firstServer) == "ldt_replaced")

        store.removeAll()
        #expect(store.token(forServer: firstServer) == nil)
    }
}
