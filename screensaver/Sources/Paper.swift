import CoreGraphics

/// A paper with its two inks, as in the web version (src/paper.js). Light ink on dark
/// paper is drawn with a screen blend instead of multiply, so it lightens the paper.
struct PaperSet {
  let name: String
  let paper: UInt32
  let inks: [UInt32]
  var dark = false
}

/// Paper: the visible texture, the paper and ink sets, plus noise maps the ink uses
/// to soak into the fibers.
enum Paper {
  static let sRGB = CGColorSpace(name: CGColorSpace.sRGB)!

  static let sets = [
    PaperSet(name: "Rice paper", paper: 0xeee4cd, inks: [Inks.black, Inks.red]),
    PaperSet(name: "Indigo on white", paper: 0xf3f0e8, inks: [0x183a78, 0xa4521f]),
    PaperSet(name: "Tea-stained paper", paper: 0xd8c197, inks: [0x3a2313, 0x2d5a3a]),
    PaperSet(
      name: "Gold on black lacquer", paper: 0x17120f, inks: [0xd4a849, 0xd0442f], dark: true),
  ]

  /// Draws the paper's texture, `width` x `height` pixels.
  static func makeImage(width: Int, height: Int, set: PaperSet, random: inout FastRandom)
    -> CGImage?
  {
    guard
      let context = CGContext(
        data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
        space: sRGB, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    else { return nil }
    let w = CGFloat(width)
    let h = CGFloat(height)
    // Lacquer is smooth: fewer, fainter fibers.
    let texture: CGFloat = set.dark ? 0.25 : 1
    context.setFillColor(
      color(
        CGFloat(set.paper >> 16), CGFloat((set.paper >> 8) & 255), CGFloat(set.paper & 255)))
    context.fill(CGRect(x: 0, y: 0, width: w, height: h))

    // Soft mottling, as if the sheet absorbed moisture unevenly.
    for _ in 0..<(width * height / 40000) {
      let center = CGPoint(x: CGFloat(random.unit()) * w, y: CGFloat(random.unit()) * h)
      let radius = 60 + CGFloat(random.unit()) * 220
      let light = random.unit() < 0.5
      let tint = light ? color(255, 250, 238, 0.07) : color(196, 178, 140, 0.07)
      let clear = light ? color(255, 250, 238, 0) : color(196, 178, 140, 0)
      let gradient = CGGradient(
        colorsSpace: sRGB, colors: [tint, clear] as CFArray, locations: [0, 1])!
      context.drawRadialGradient(
        gradient, startCenter: center, startRadius: 0, endCenter: center, endRadius: radius,
        options: [])
    }

    // Long, thin fibers.
    context.setLineCap(.round)
    for _ in 0..<Int(CGFloat(width * height / 1800) * texture) {
      let start = CGPoint(x: CGFloat(random.unit()) * w, y: CGFloat(random.unit()) * h)
      let angle = CGFloat(random.unit()) * .pi * 2
      let length = 6 + CGFloat(random.unit()) * 40
      let bend = (CGFloat(random.unit()) - 0.5) * length * 0.6
      let pale = random.unit() < 0.6
      context.setStrokeColor(
        pale
          ? color(255, 252, 244, (0.25 + CGFloat(random.unit()) * 0.35) * texture)
          : color(150, 128, 92, 0.06 + CGFloat(random.unit()) * 0.1))
      context.setLineWidth(0.4 + CGFloat(random.unit()) * 1.1)
      context.move(to: start)
      context.addQuadCurve(
        to: CGPoint(x: start.x + cos(angle) * length, y: start.y + sin(angle) * length),
        control: CGPoint(
          x: start.x + cos(angle) * length / 2 - sin(angle) * bend,
          y: start.y + sin(angle) * length / 2 + cos(angle) * bend))
      context.strokePath()
    }

    // Fine grain.
    let pixels = context.data!.assumingMemoryBound(to: UInt8.self)
    for i in stride(from: 0, to: width * height * 4, by: 4) {
      let grain = Int((random.unit() - 0.5) * 10)
      for channel in 0..<3 {
        pixels[i + channel] = UInt8(clamping: Int(pixels[i + channel]) + grain)
      }
    }

    // Slightly darker edges, like an old sheet.
    let edge = set.dark ? color(0, 0, 0, 0.4) : color(120, 95, 55, 0.14)
    let vignette = CGGradient(
      colorsSpace: sRGB, colors: [edge.copy(alpha: 0)!, edge] as CFArray, locations: [0, 1])!
    let middle = CGPoint(x: w / 2, y: h / 2)
    context.drawRadialGradient(
      vignette, startCenter: middle, startRadius: min(w, h) * 0.35, endCenter: middle,
      endRadius: max(w, h) * 0.75, options: [.drawsAfterEndLocation])
    return context.makeImage()
  }

  /// Noise maps in ink-field pixels. They are fixed to the paper, so a blot's edge
  /// looks the same every time ink lands on the same spot.
  struct FieldNoise {
    /// Smooth, -1...1: moves blot edges in and out.
    var wobble: [Float]
    /// Streaks, 0...1: where ink feathers out.
    var fiber: [Float]
    /// Per pixel, -1...1: uneven density inside a blot.
    var grain: [Float]
  }

  static func makeFieldNoise(width: Int, height: Int, random: inout FastRandom) -> FieldNoise {
    let coarse = valueNoise(width: width, height: height, spacing: 7, random: &random)
    let fine = valueNoise(width: width, height: height, spacing: 2.5, random: &random)
    let wobble = zip(coarse, fine).map { $0 * 0.7 + $1 * 0.3 }
    let grain = (0..<width * height).map { _ in random.unit() * 2 - 1 }

    var fiber = [Float](repeating: 0, count: width * height)
    for _ in 0..<(width * height / 25) {
      var x = random.unit() * Float(width)
      var y = random.unit() * Float(height)
      let angle = random.unit() * .pi * 2
      let length = 5 + random.unit() * 14
      let strength = 0.3 + random.unit() * 0.7
      var t: Float = 0
      while t < length {
        x += cos(angle) * 0.5
        y += sin(angle) * 0.5
        let px = ((Int(x.rounded(.down)) % width) + width) % width
        let py = ((Int(y.rounded(.down)) % height) + height) % height
        fiber[py * width + px] = min(1, fiber[py * width + px] + strength * 0.5)
        t += 0.5
      }
    }
    return FieldNoise(wobble: wobble, fiber: fiber, grain: grain)
  }

  /// Smoothly interpolated random values between -1 and 1, one lattice point every `spacing` pixels.
  private static func valueNoise(width: Int, height: Int, spacing: Float, random: inout FastRandom)
    -> [Float]
  {
    let gridWidth = Int((Float(width) / spacing).rounded(.up)) + 2
    let gridHeight = Int((Float(height) / spacing).rounded(.up)) + 2
    let grid = (0..<gridWidth * gridHeight).map { _ in random.unit() * 2 - 1 }
    var result = [Float](repeating: 0, count: width * height)
    for y in 0..<height {
      let gy = Float(y) / spacing
      let y0 = Int(gy)
      let ty = smooth(gy - Float(y0))
      for x in 0..<width {
        let gx = Float(x) / spacing
        let x0 = Int(gx)
        let tx = smooth(gx - Float(x0))
        let top = lerp(grid[y0 * gridWidth + x0], grid[y0 * gridWidth + x0 + 1], tx)
        let bottom = lerp(grid[(y0 + 1) * gridWidth + x0], grid[(y0 + 1) * gridWidth + x0 + 1], tx)
        result[y * width + x] = lerp(top, bottom, ty)
      }
    }
    return result
  }

  private static func color(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat, _ a: CGFloat = 1) -> CGColor {
    CGColor(srgbRed: r / 255, green: g / 255, blue: b / 255, alpha: a)
  }
}

func lerp(_ a: Float, _ b: Float, _ t: Float) -> Float { a + (b - a) * t }
func smooth(_ t: Float) -> Float { t * t * (3 - 2 * t) }
func smoothstep(_ edge0: Float, _ edge1: Float, _ x: Float) -> Float {
  smooth(min(1, max(0, (x - edge0) / (edge1 - edge0))))
}
