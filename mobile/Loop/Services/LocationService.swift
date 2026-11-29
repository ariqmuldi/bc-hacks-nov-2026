import CoreLocation
import Observation

/// How much location access the user has given the app.
enum LocationAuthorization: Equatable, Sendable {
    case notDetermined
    case denied
    case whenInUse
    case always

    init(_ status: CLAuthorizationStatus) {
        switch status {
        case .notDetermined: self = .notDetermined
        case .authorizedWhenInUse: self = .whenInUse
        case .authorizedAlways: self = .always
        case .denied, .restricted: self = .denied
        @unknown default: self = .denied
        }
    }

    var isAuthorized: Bool { self == .whenInUse || self == .always }
}

/// Tracks the user's location while the app is open. The location never reaches Loop's server; only
/// Apple's geocoder sees it, to name the area the user is in.
@MainActor
@Observable
final class LocationService: NSObject, @preconcurrency CLLocationManagerDelegate {
    private(set) var authorization: LocationAuthorization = .notDetermined
    private(set) var coordinate: Coordinate?
    /// The neighbourhood or city the user is in, once Apple's geocoder has named it.
    private(set) var areaName: String?

    @ObservationIgnored private let manager = CLLocationManager()
    @ObservationIgnored private var isActivated = false
    @ObservationIgnored private var lastAreaLookup: Coordinate?
    @ObservationIgnored private var areaLookup: Task<Void, Never>?

    /// Connects to Core Location. Call once at launch; it never shows a permission prompt.
    func activate() {
        guard !isActivated else { return }
        isActivated = true
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyHundredMeters
        manager.distanceFilter = 40
        authorization = LocationAuthorization(manager.authorizationStatus)
    }

    /// Shows the system prompt for location while the app is in use.
    func requestWhenInUseAuthorization() {
        activate()
        manager.requestWhenInUseAuthorization()
    }

    /// Shows the system prompt to upgrade to "Always", which nearby alerts need in the background.
    func requestAlwaysAuthorization() {
        activate()
        manager.requestAlwaysAuthorization()
    }

    func startUpdating() {
        activate()
        guard authorization.isAuthorized else { return }
        manager.startUpdatingLocation()
    }

    func stopUpdating() {
        manager.stopUpdatingLocation()
    }

    // MARK: - CLLocationManagerDelegate

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        authorization = LocationAuthorization(manager.authorizationStatus)
        if authorization.isAuthorized {
            manager.startUpdatingLocation()
        } else {
            coordinate = nil
            areaName = nil
            lastAreaLookup = nil
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let latest = locations.last else { return }
        let current = Coordinate(latitude: latest.coordinate.latitude, longitude: latest.coordinate.longitude)
        coordinate = current
        lookUpAreaName(at: current, location: latest)
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: any Error) {
        // Core Location keeps trying after transient failures, so the last known position stays.
        // A denial arrives through `locationManagerDidChangeAuthorization` instead.
    }

    // MARK: - Area name

    /// Names the area the user is in, again only once they've moved a fair way.
    private func lookUpAreaName(at current: Coordinate, location: CLLocation) {
        guard AreaName.needsRefresh(lastLookup: lastAreaLookup, current: current) else { return }
        lastAreaLookup = current
        areaLookup?.cancel()
        areaLookup = Task { [weak self] in
            do {
                let name = try await Self.areaName(for: location)
                guard !Task.isCancelled else { return }
                self?.areaName = name
            } catch {
                // Offline or rate limited: keep the last name and try again on the next update.
                self?.lastAreaLookup = nil
            }
        }
    }

    private nonisolated static func areaName(for location: CLLocation) async throws -> String? {
        let placemark = try await CLGeocoder().reverseGeocodeLocation(location).first
        return AreaName.best(
            subLocality: placemark?.subLocality,
            locality: placemark?.locality,
            administrativeArea: placemark?.administrativeArea)
    }
}
