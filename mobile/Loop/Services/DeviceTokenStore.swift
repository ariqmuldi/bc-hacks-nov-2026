import Foundation
import Security
import Synchronization

/// Remembers the device token each server issued to this app install.
protocol DeviceTokenStore: Sendable {
    func token(forServer server: URL) -> String?
    /// Saves the token, or deletes it when `token` is `nil`. Returns `false` when it couldn't be stored.
    @discardableResult
    func setToken(_ token: String?, forServer server: URL) -> Bool
    /// Deletes the tokens for every server.
    func removeAll()
}

/// Stores device tokens in the Keychain so cards survive app updates and restarts.
struct KeychainDeviceTokenStore: DeviceTokenStore {
    var service = "com.loop.app.device-token"

    func token(forServer server: URL) -> String? {
        var query = baseQuery(forServer: server)
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne

        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess, let data = item as? Data else {
            return nil
        }
        return String(data: data, encoding: .utf8)
    }

    @discardableResult
    func setToken(_ token: String?, forServer server: URL) -> Bool {
        let query = baseQuery(forServer: server)
        SecItemDelete(query as CFDictionary)
        guard let token else { return true }

        var attributes = query
        attributes[kSecValueData as String] = Data(token.utf8)
        // Background refresh needs the token while the phone is locked.
        attributes[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        return SecItemAdd(attributes as CFDictionary, nil) == errSecSuccess
    }

    func removeAll() {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
        ]
        SecItemDelete(query as CFDictionary)
    }

    private func baseQuery(forServer server: URL) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: server.absoluteString,
        ]
    }
}

/// Keeps device tokens in memory. Used by previews and tests.
final class InMemoryDeviceTokenStore: DeviceTokenStore {
    private let tokens: Mutex<[String: String]>

    init(tokens: [String: String] = [:]) {
        self.tokens = Mutex(tokens)
    }

    func token(forServer server: URL) -> String? {
        tokens.withLock { $0[server.absoluteString] }
    }

    @discardableResult
    func setToken(_ token: String?, forServer server: URL) -> Bool {
        tokens.withLock { $0[server.absoluteString] = token }
        return true
    }

    func removeAll() {
        tokens.withLock { $0.removeAll() }
    }
}
