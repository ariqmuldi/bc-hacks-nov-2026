// Draws the Loop app icon and writes it into the asset catalog.
//
// Run from mobile/:  swift Scripts/GenerateAppIcon.swift

import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

let size = 1024
let outputURL = URL(fileURLWithPath: "Loop/Resources/Assets.xcassets/AppIcon.appiconset/AppIcon.png")

let colorSpace = CGColorSpaceCreateDeviceRGB()
guard
    let context = CGContext(
        data: nil,
        width: size,
        height: size,
        bitsPerComponent: 8,
        bytesPerRow: 0,
        space: colorSpace,
        // App icons must not have an alpha channel.
        bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
else {
    fatalError("Couldn't create a drawing context.")
}

// Background: a warm diagonal gradient, top-left to bottom-right.
let gradientColors =
    [
        CGColor(red: 0.96, green: 0.42, blue: 0.18, alpha: 1),
        CGColor(red: 0.78, green: 0.23, blue: 0.05, alpha: 1),
    ] as CFArray
guard let gradient = CGGradient(colorsSpace: colorSpace, colors: gradientColors, locations: [0, 1]) else {
    fatalError("Couldn't create the gradient.")
}
context.drawLinearGradient(
    gradient,
    start: CGPoint(x: 0, y: size),
    end: CGPoint(x: size, y: 0),
    options: [])

// The mark: an open loop with a stamp landing in the gap.
let center = CGPoint(x: 512, y: 512)
let radius: CGFloat = 250
let white = CGColor(red: 1, green: 1, blue: 1, alpha: 1)
func radians(_ degrees: CGFloat) -> CGFloat { degrees * .pi / 180 }

context.setStrokeColor(white)
context.setLineWidth(112)
context.setLineCap(.round)
context.addArc(center: center, radius: radius, startAngle: radians(88), endAngle: radians(12), clockwise: false)
context.strokePath()

let stampCenter = CGPoint(x: center.x + radius * cos(radians(50)), y: center.y + radius * sin(radians(50)))
let stampRadius: CGFloat = 62
context.setFillColor(white)
context.fillEllipse(
    in: CGRect(
        x: stampCenter.x - stampRadius,
        y: stampCenter.y - stampRadius,
        width: stampRadius * 2,
        height: stampRadius * 2))

guard
    let image = context.makeImage(),
    let destination = CGImageDestinationCreateWithURL(
        outputURL as CFURL, UTType.png.identifier as CFString, 1, nil)
else {
    fatalError("Couldn't prepare the PNG.")
}
CGImageDestinationAddImage(destination, image, nil)
guard CGImageDestinationFinalize(destination) else {
    fatalError("Couldn't write \(outputURL.path).")
}
print("Wrote \(outputURL.path)")
