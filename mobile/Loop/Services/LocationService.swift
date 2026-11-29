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

/// Tracks the user's location while the app is open. The location never leaves the device.
@MainActor
@Observable
final class LocationService: NSObject, @preconcurrency CLLocationManagerDelegate {
    private(set) var authorization: LocationAuthorization = .notDetermined
    private(set) var coordinate: Coordinate?

    @ObservationIgnored private let manager = CLLocationManager()
    @ObservationIgnored private var isActivated = false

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
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let latest = locations.last else { return }
        coordinate = Coordinate(latitude: latest.coordinate.latitude, longitude: latest.coordinate.longitude)
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: any Error) {
        // Core Location keeps trying after transient failures, so the last known position stays.
        // A denial arrives through `locationManagerDidChangeAuthorization` instead.
    }
}
