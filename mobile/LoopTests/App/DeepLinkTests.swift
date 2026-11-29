import Foundation
import Testing

@testable import Loop

struct DeepLinkTests {
    private func link(_ text: String) throws -> DeepLink? {
        DeepLink(url: try #require(URL(string: text)))
    }

    @Test func opensATapLinkWrappedInTheAppScheme() throws {
        let wrapped = "loop://tap?url=https%3A%2F%2Floop.example%2Ft%2Fk_8dj2%3Fk%3DZx81"
        let expected = try #require(URL(string: "https://loop.example/t/k_8dj2?k=Zx81"))
        #expect(try link(wrapped) == .tap(expected))
    }

    @Test func opensATapLinkDirectly() throws {
        let direct = try #require(URL(string: "https://loop.example/t/k_8dj2?e=AB12&c=CD34"))
        #expect(DeepLink(url: direct) == .tap(direct))

        let local = try #require(URL(string: "http://localhost:3000/t/k_demo"))
        #expect(DeepLink(url: local) == .tap(local))
    }

    @Test func opensBusinessesAndCardsByID() throws {
        #expect(try link("loop://business/biz_library_cafe") == .business(id: "biz_library_cafe"))
        #expect(try link("loop://card/crd_library_cafe") == .card(id: "crd_library_cafe"))
        #expect(try link("LOOP://Business/biz_1") == .business(id: "biz_1"))
    }

    @Test(arguments: [
        ("loop://discover", AppTab.discover),
        ("loop://map", AppTab.map),
        ("loop://friends", AppTab.friends),
    ])
    func switchesTabs(text: String, tab: AppTab) throws {
        #expect(try link(text) == .tab(tab))
    }

    @Test(arguments: [
        ("loop://cards", AppPage.cards),
        ("loop://savings", AppPage.savings),
        ("loop://inbox", AppPage.inbox),
    ])
    func opensPages(text: String, page: AppPage) throws {
        #expect(try link(text) == .page(page))
    }

    @Test(arguments: [
        "loop://tap",
        "loop://tap?url=",
        "loop://tap?url=not%20a%20link",
        "loop://tap?url=https%3A%2F%2Floop.example%2Fpricing",
        "loop://tap?url=javascript%3Aalert(1)",
        "loop://business",
        "loop://card/",
        "loop://unknown/thing",
        "https://loop.example/",
        "https://loop.example/t",
        "https://loop.example/j/the-library-cafe",
        "mailto:hello@loop.example",
    ])
    func ignoresLinksItDoesNotUnderstand(text: String) throws {
        #expect(try link(text) == nil)
    }

    @Test func recognisesTapLinksByTheirPath() throws {
        #expect(DeepLink.isTapLink(try #require(URL(string: "https://loop.example/t/k_1"))))
        #expect(DeepLink.isTapLink(try #require(URL(string: "https://loop.example/t/k_1/extra?k=1"))))
        #expect(!DeepLink.isTapLink(try #require(URL(string: "https://loop.example/tap/k_1"))))
        #expect(!DeepLink.isTapLink(try #require(URL(string: "loop://t/k_1"))))
    }

    @Test func readsTapLinksOutOfScannedText() throws {
        let tapURL = try #require(URL(string: "https://loop.example/t/k_8dj2?k=Zx81"))
        #expect(DeepLink.tapURL(fromScannedText: "https://loop.example/t/k_8dj2?k=Zx81") == tapURL)
        #expect(DeepLink.tapURL(fromScannedText: "  https://loop.example/t/k_8dj2?k=Zx81\n") == tapURL)
        #expect(
            DeepLink.tapURL(fromScannedText: "loop://tap?url=https%3A%2F%2Floop.example%2Ft%2Fk_8dj2%3Fk%3DZx81")
                == tapURL)
    }

    @Test(arguments: ["", "LP-7K2M-9QXD", "https://example.com/menu", "loop://card/crd_1", "WIFI:S:Cafe;T:WPA;P:pw;;"])
    func rejectsScannedTextThatIsNotATapLink(text: String) {
        #expect(DeepLink.tapURL(fromScannedText: text) == nil)
    }

    @Test func roundTripsThroughItsURL() throws {
        let tapURL = try #require(URL(string: "https://loop.example/t/k_8dj2?k=Zx81&x=a%20b"))
        let links: [DeepLink] = [
            .tap(tapURL), .business(id: "biz_1"), .card(id: "crd_1"), .tab(.map), .page(.inbox), .page(.cards),
        ]
        for link in links {
            let url = try #require(link.url)
            #expect(DeepLink(url: url) == link)
        }
    }
}
