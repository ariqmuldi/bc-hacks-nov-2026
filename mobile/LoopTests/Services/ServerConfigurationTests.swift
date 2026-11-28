import Foundation
import Testing

@testable import Loop

struct ServerConfigurationTests {
    @Test(arguments: [
        ("http://localhost:3000", "http://localhost:3000"),
        ("  http://localhost:3000/  ", "http://localhost:3000"),
        ("localhost:3000", "http://localhost:3000"),
        ("192.168.1.20:3000", "http://192.168.1.20:3000"),
        ("https://loop.example.com/api/v1", "https://loop.example.com"),
        ("https://loop.example.com/api/v1/", "https://loop.example.com"),
        ("https://example.com/loop///", "https://example.com/loop"),
    ])
    func cleansUpTypedAddresses(input: String, expected: String) {
        #expect(ServerConfiguration.normalizedURL(from: input)?.absoluteString == expected)
    }

    @Test(arguments: ["", "   ", "ftp://example.com", "loop://tap", "http://", "not a url at all"])
    func rejectsThingsThatAreNotServerAddresses(input: String) {
        #expect(ServerConfiguration.normalizedURL(from: input) == nil)
    }

    @Test func acceptsAnUppercaseScheme() {
        #expect(ServerConfiguration.normalizedURL(from: "HTTPS://loop.example.com")?.host() == "loop.example.com")
    }

    @Test func aValidOverrideWins() {
        let configuration = ServerConfiguration.resolve(override: "https://demo.loop.example")
        #expect(configuration.baseURL.absoluteString == "https://demo.loop.example")
        #expect(configuration.isOverride)
    }

    @Test func anInvalidOrMissingOverrideFallsBackToTheBuildDefault() {
        let fallback = ServerConfiguration.defaultBaseURL()
        #expect(ServerConfiguration.resolve(override: nil) == ServerConfiguration(baseURL: fallback, isOverride: false))
        #expect(
            ServerConfiguration.resolve(override: "nonsense://")
                == ServerConfiguration(baseURL: fallback, isOverride: false))
    }

    @Test func theBuildDefaultComesFromInfoPlist() {
        // project.yml sets LoopAPIBaseURL to the local dev server.
        #expect(ServerConfiguration.defaultBaseURL().absoluteString == "http://localhost:3000")
    }
}
