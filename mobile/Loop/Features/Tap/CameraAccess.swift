import AVFoundation
import VisionKit

/// Whether the app can scan codes with the camera right now.
enum CameraAccess: Equatable, Sendable {
    /// There is no camera the scanner can use, as in the simulator.
    case unsupported
    case notDetermined
    case denied
    case authorized

    @MainActor
    static var current: CameraAccess {
        guard DataScannerViewController.isSupported else { return .unsupported }
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized: return .authorized
        case .notDetermined: return .notDetermined
        case .denied, .restricted: return .denied
        @unknown default: return .denied
        }
    }

    /// Shows the system camera prompt and returns where things stand afterwards.
    @MainActor
    static func request() async -> CameraAccess {
        _ = await AVCaptureDevice.requestAccess(for: .video)
        return current
    }
}
