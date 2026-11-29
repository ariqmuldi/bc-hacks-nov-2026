import Foundation
import Testing

@testable import Loop

struct MapFramingTests {
    private let campusBusinesses = [
        TestData.business(id: "a", latitude: 49.2676, longitude: -123.2529),
        TestData.business(id: "b", latitude: 49.2640, longitude: -123.2475),
    ]

    @Test func centersOnTheUserWhenBusinessesAreAround() {
        let user = Coordinate(latitude: 49.2650, longitude: -123.2490)
        #expect(MapFraming.center(user: user, businesses: campusBusinesses) == user)
    }

    @Test func centersOnTheCampusWhenLocationIsOff() {
        #expect(MapFraming.center(user: nil, businesses: campusBusinesses) == .campusFallback)
        #expect(MapFraming.center(user: nil, businesses: []) == .campusFallback)
    }

    @Test func centersOnTheCampusWhenTheUserIsFarFromEverything() {
        // The simulator's default location is in California.
        let cupertino = Coordinate(latitude: 37.3349, longitude: -122.0090)
        #expect(MapFraming.center(user: cupertino, businesses: campusBusinesses) == .campusFallback)
    }

    @Test func centersOnTheBusinessesWhenNeitherTheUserNorTheCampusIsClose() {
        let toronto = [
            TestData.business(id: "t1", latitude: 43.66, longitude: -79.40),
            TestData.business(id: "t2", latitude: 43.64, longitude: -79.38),
        ]
        let center = MapFraming.center(user: nil, businesses: toronto)
        #expect(abs(center.latitude - 43.65) < 0.0001)
        #expect(abs(center.longitude - -79.39) < 0.0001)
    }

    @Test func staysOnTheUserWhenThereIsNothingToShowYet() {
        let user = Coordinate(latitude: 37.3349, longitude: -122.0090)
        #expect(MapFraming.center(user: user, businesses: []) == user)
    }
}
