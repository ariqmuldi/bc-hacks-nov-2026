import CoreImage.CIFilterBuiltins
import SwiftUI

/// Draws text as a QR code. Always black on white so scanners can read it in Dark Mode too.
struct QRCodeView: View {
    let text: String

    @State private var image: CGImage?

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .fill(.white)
            if let image {
                Image(decorative: image, scale: 1)
                    .interpolation(.none)
                    .resizable()
                    .scaledToFit()
                    .padding(14)
            } else {
                Image(systemName: "qrcode")
                    .font(.largeTitle)
                    .foregroundStyle(.gray)
            }
        }
        .aspectRatio(1, contentMode: .fit)
        .task(id: text) {
            image = QRCodeGenerator.image(for: text)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("QR code")
    }
}

/// Renders QR codes with Core Image.
@MainActor
enum QRCodeGenerator {
    private static let context = CIContext()

    static func image(for text: String) -> CGImage? {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(text.utf8)
        filter.correctionLevel = "M"
        guard let output = filter.outputImage else { return nil }
        // One pixel per module is tiny, so scale up before rasterizing to keep the edges sharp.
        let scaled = output.transformed(by: CGAffineTransform(scaleX: 12, y: 12))
        return context.createCGImage(scaled, from: scaled.extent)
    }
}

#Preview("QR code") {
    QRCodeView(text: "LP-7K2M-9QXD")
        .frame(width: 220)
        .padding()
        .background(.gray.opacity(0.2))
}
