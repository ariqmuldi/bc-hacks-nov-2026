import Testing

@testable import Loop

struct AreaNameTests {
    @Test func prefersTheNeighbourhood() {
        let name = AreaName.best(subLocality: "Point Grey", locality: "Vancouver", administrativeArea: "BC")
        #expect(name == "Point Grey")
    }

    @Test func fallsBackToTheCityThenTheProvince() {
        #expect(AreaName.best(subLocality: nil, locality: "Vancouver", administrativeArea: "BC") == "Vancouver")
        #expect(AreaName.best(subLocality: nil, locality: nil, administrativeArea: "BC") == "BC")
    }

    @Test func skipsBlankNames() {
        let name = AreaName.best(subLocality: "  ", locality: "Vancouver", administrativeArea: nil)
        #expect(name == "Vancouver")
    }

    @Test func skipsANeighbourhoodThatIsReallyARoad() {
        // What Apple's geocoder returns on the UBC Okanagan campus.
        let name = AreaName.best(subLocality: "Highway 97", locality: "Kelowna", administrativeArea: "BC")
        #expect(name == "Kelowna")
        #expect(AreaName.best(subLocality: "Hwy 1", locality: "Hope", administrativeArea: "BC") == "Hope")
        #expect(AreaName.best(subLocality: "97", locality: "Kelowna", administrativeArea: "BC") == "Kelowna")
    }

    @Test func keepsNeighbourhoodsThatAreNotRoads() {
        for name in ["Mckinley", "Downtown", "University Hill", "Glenmore", "Highlands", "Routeview"] {
            #expect(AreaName.best(subLocality: name, locality: "Kelowna", administrativeArea: "BC") == name)
        }
    }

    @Test func hasNoNameWhenNothingIsKnown() {
        #expect(AreaName.best(subLocality: nil, locality: "", administrativeArea: nil) == nil)
    }

    @Test func looksUpTheFirstTime() {
        let here = Coordinate(latitude: 49.2664, longitude: -123.25)
        #expect(AreaName.needsRefresh(lastLookup: nil, current: here))
    }

    @Test func waitsUntilTheUserHasMovedFarEnough() {
        let start = Coordinate(latitude: 49.2664, longitude: -123.25)
        // About 110 m and 1.1 km north.
        let nearby = Coordinate(latitude: 49.2674, longitude: -123.25)
        let farther = Coordinate(latitude: 49.2764, longitude: -123.25)
        #expect(!AreaName.needsRefresh(lastLookup: start, current: nearby))
        #expect(AreaName.needsRefresh(lastLookup: start, current: farther))
    }
}
