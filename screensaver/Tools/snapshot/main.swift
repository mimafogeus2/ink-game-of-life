// Development tool: runs the screen saver in a window for a few seconds, prints
// timings, and saves a composited picture.
// Run with: ./build.sh snapshot [seconds] [paper name] [points per cell]
import AppKit
import ImageIO
import UniformTypeIdentifiers

let output = CommandLine.arguments[1]
let seconds = Double(CommandLine.arguments[2]) ?? 4

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let frame = NSRect(x: 0, y: 0, width: 1280, height: 800)
let window = NSWindow(
  contentRect: frame, styleMask: [.borderless], backing: .buffered, defer: false)
let view = InkLifeSaverView(frame: frame, isPreview: false)!
window.contentView = view
window.orderFrontRegardless()

let setupStart = CACurrentMediaTime()
view.startAnimation()
// The paper and zoom are random; restart until they are the ones asked for.
// An empty paper name means any paper.
let wantedPaper =
  CommandLine.arguments.count > 3 && !CommandLine.arguments[3].isEmpty
  ? CommandLine.arguments[3] : nil
let wantedCell = CommandLine.arguments.count > 4 ? Double(CommandLine.arguments[4]) : nil
while (wantedPaper.map { $0 != view.paperSet.name } ?? false)
  || (wantedCell.map { $0 != Double(view.cellSize) } ?? false)
{
  view.stopAnimation()
  view.startAnimation()
}
print(String(format: "setup: %.0f ms", (CACurrentMediaTime() - setupStart) * 1000))

RunLoop.main.run(until: Date(timeIntervalSinceNow: seconds))

let frames = 60
let frameStart = CACurrentMediaTime()
for _ in 0..<frames { view.animateOneFrame() }
print(String(format: "frame: %.1f ms", (CACurrentMediaTime() - frameStart) * 1000 / Double(frames)))

// Composite the layers the way Core Animation does: paper, then stains and ink
// multiplied on top (screened on dark paper).
let scale = view.pixelScale
let width = Int(frame.width * scale)
let height = Int(frame.height * scale)
let context = CGContext(
  data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
  space: Paper.sRGB, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
context.draw(view.paperImage!, in: CGRect(x: 0, y: 0, width: width, height: height))
context.setBlendMode(view.paperSet.dark ? .screen : .multiply)
context.interpolationQuality = .high
let board = view.boardRect.applying(CGAffineTransform(scaleX: scale, y: scale))
context.draw(view.stainImage!, in: board)
context.draw(view.inkImage!, in: board)
let destination = CGImageDestinationCreateWithURL(
  URL(fileURLWithPath: output) as CFURL, UTType.png.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(destination, context.makeImage()!, nil)
CGImageDestinationFinalize(destination)
print("saved \(output)")
view.stopAnimation()
