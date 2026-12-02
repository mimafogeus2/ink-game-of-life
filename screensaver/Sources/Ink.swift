import CoreGraphics

// Renders living cells as ink blots and dead cells as stains soaking into the paper.
// This is a port of src/ink.js from the web version, in its loose "art mode".
//
// How the blot look works: every frame the cells are drawn as plain squares into a
// small "field" (a few pixels per cell), blurred, and then cut back to a sharp edge
// at a threshold. Blur + threshold merges neighbors into one blot with rounded
// corners and filled inner corners (like metaballs). The threshold is nudged by
// paper noise, so edges wobble the same way in the same spot every time.
// Stains are soft anyway, so they get their own field at a lower resolution.

private enum Look {
  // Field pixels per cell. Large screens get a slightly coarser field to stay smooth.
  static let pixelsPerCell = 10
  static let largeBoardPixelsPerCell = 8
  static let largeBoardCells = 12000
  static let hugeBoardPixelsPerCell = 6
  static let hugeBoardCells = 15000
  static let stainPixelsPerCell = 4

  static let birthSeconds: Float = 0.3  // shortened at high speeds, see update()
  static let freshStainSeconds: Float = 0.35  // how fast a dead blot sinks into the paper
  static let stainSeconds: Float = 25  // how long the faint stain stays
  static let stainLevel: Float = 0.2  // stain strength left behind by the darkest ink
  static let newbornTone: Float = 0.35
  static let fullToneAge = 5
  static let deathSeconds: Float = 0.45  // dying ink shrinks away or is reabsorbed
  static let dyingReach: Float = 0.8  // cells dying ink runs toward living neighbors
  static let strokeSteps = 4  // squares along a flowing stroke

  static let coverBlur = 3
  static let stainBlur = 2
  static let threshold: Float = 0.4
  static let wobble: Float = 0.24
  static let feather: Float = 0.32
  static let featherAmount: Float = 0.6
  static let jitter: Float = 2.6  // how far blots stray from their square, in field pixels

  // Thin dark ink has a cool blue-grey tint: this much is added where it thins out.
  static let thinTint: (Float, Float, Float) = (58, 66, 78)
}

final class InkRenderer {
  let cols: Int
  let rows: Int
  private var grow: [Float]  // birth animation, 0...1
  private var tone: [Float]  // displayed darkness, 0...1
  private var wasAlive: [Bool]
  private var stainFresh: [Float]  // just died, fades in about a second
  private var stainBase: [Float]  // faint stain, fades in about 25 seconds
  private var fade: [Float]  // dying ink still flowing away, 1...0
  private var flowX: [Float]  // where the flow goes, in cells
  private var flowY: [Float]
  private var jitter: [Float]  // three random numbers per cell: x, y and size
  private let inkField: Field
  private let stainField: Field
  private let noise: Paper.FieldNoise
  private let stainNoise: [Float]
  private var colors: [UInt32]  // each cell's ink color, from LifeGrid
  // Each cell's color premultiplied by how much ink it has: red, green, blue, weight.
  private var inkPaint: [Float]
  private var stainPaint: [Float]
  private let inkSampler: ColorSampler
  private let stainSampler: ColorSampler

  /// Light ink on dark paper: no cool tint, and fainter stains, since they glow there.
  private let dark: Bool

  init(cols: Int, rows: Int, dark: Bool = false, random: inout FastRandom) {
    self.dark = dark
    self.cols = cols
    self.rows = rows
    let cells = cols * rows
    grow = [Float](repeating: 0, count: cells)
    tone = [Float](repeating: 0, count: cells)
    wasAlive = [Bool](repeating: false, count: cells)
    stainFresh = [Float](repeating: 0, count: cells)
    stainBase = [Float](repeating: 0, count: cells)
    fade = [Float](repeating: 0, count: cells)
    flowX = [Float](repeating: 0, count: cells)
    flowY = [Float](repeating: 0, count: cells)
    jitter = (0..<cells * 3).map { _ in random.unit() * 2 - 1 }
    let inkPixels =
      cells > Look.hugeBoardCells
      ? Look.hugeBoardPixelsPerCell
      : cells > Look.largeBoardCells ? Look.largeBoardPixelsPerCell : Look.pixelsPerCell
    inkField = Field(cols: cols, rows: rows, pixelsPerCell: inkPixels, withTones: true)
    stainField = Field(
      cols: cols, rows: rows, pixelsPerCell: Look.stainPixelsPerCell, withTones: false)
    noise = Paper.makeFieldNoise(width: inkField.width, height: inkField.height, random: &random)
    stainNoise =
      Paper.makeFieldNoise(width: stainField.width, height: stainField.height, random: &random)
      .wobble
    colors = [UInt32](repeating: Inks.black, count: cells)
    inkPaint = [Float](repeating: 0, count: cells * 4)
    stainPaint = [Float](repeating: 0, count: cells * 4)
    inkSampler = ColorSampler(cols: cols, rows: rows, pixelsPerCell: inkPixels)
    stainSampler = ColorSampler(cols: cols, rows: rows, pixelsPerCell: Look.stainPixelsPerCell)
  }

  /// Advances the animations by `dt` seconds and reacts to births and deaths in `ages`.
  /// `colors` holds each cell's ink color.
  /// `generationSeconds` is the time between generations; births must finish within it.
  func update(ages: [UInt16], colors: [UInt32], dt: Float, generationSeconds: Float) {
    self.colors = colors
    let birthSeconds = min(Look.birthSeconds, generationSeconds * 0.6)
    let freshFade = exp(-dt / Look.freshStainSeconds)
    let baseFade = dt * Look.stainLevel / Look.stainSeconds
    let toneEase = 1 - exp(-dt / 0.25)
    findFlows(ages: ages)

    for i in ages.indices {
      let alive = ages[i] > 0
      if alive && !wasAlive[i] {
        grow[i] = 0
        tone[i] = Look.newbornTone
      } else if !alive && wasAlive[i] {
        // The blot sinks into the paper and leaves a stain.
        stainFresh[i] = max(stainFresh[i], tone[i] * (1 - Look.stainLevel))
        stainBase[i] = max(stainBase[i], tone[i] * Look.stainLevel)
        grow[i] = 0
      }
      wasAlive[i] = alive

      if alive {
        grow[i] = min(1, grow[i] + dt / birthSeconds)
        let age = Float(min(Int(ages[i]) - 1, Look.fullToneAge - 1))
        let target = Look.newbornTone + (1 - Look.newbornTone) * age / Float(Look.fullToneAge - 1)
        tone[i] += (target - tone[i]) * toneEase
      }
      if !alive { fade[i] = max(0, fade[i] - dt / Look.deathSeconds) }
      stainFresh[i] *= freshFade
      if stainFresh[i] < 0.002 { stainFresh[i] = 0 }
      stainBase[i] = max(0, stainBase[i] - baseFade)
    }
  }

  /// Ink seems to move: a newborn's ink flows in from its three parents, a dying cell
  /// next to living cells (newborn or not) is reabsorbed into them as it fades, and a
  /// lone dying cell shrinks into the paper. This records where each change flows,
  /// before update() overwrites wasAlive.
  private func findFlows(ages: [UInt16]) {
    for i in ages.indices {
      let alive = ages[i] > 0
      if alive == wasAlive[i] { continue }
      // Births come from living parents; deaths go to the neighbors that live on.
      // Neighbors all around pull evenly, so the ink shrinks in place into them.
      let flow =
        alive
        ? neighborOffset(i) { wasAlive[$0] }
        : neighborOffset(i) { ages[$0] > 0 }
      let flows = alive ? flow.count == 3 : flow.count > 0  // painted cells just appear
      let reach = alive ? 1 : Look.dyingReach
      flowX[i] = flows ? flow.x * reach : 0
      flowY[i] = flows ? flow.y * reach : 0
      fade[i] = alive ? 0 : 1  // with no flow, the ink shrinks into the paper
    }
  }

  /// Average offset, in cells, from cell `i` to its neighbors that pass `test`.
  private func neighborOffset(_ i: Int, where test: (Int) -> Bool) -> (
    x: Float, y: Float, count: Int
  ) {
    let cx = i % cols
    let cy = i / cols
    var x = 0
    var y = 0
    var count = 0
    for dy in -1...1 {
      for dx in -1...1 where dx != 0 || dy != 0 {
        let j = ((cy + dy + rows) % rows) * cols + (cx + dx + cols) % cols
        if test(j) {
          x += dx
          y += dy
          count += 1
        }
      }
    }
    guard count > 0 else { return (0, 0, 0) }
    return (Float(x) / Float(count), Float(y) / Float(count), count)
  }

  /// Paints the current ink. Both images cover the whole board and are meant to be
  /// stretched over it and multiplied onto the paper: stains first, then ink.
  func render() -> (stains: CGImage?, ink: CGImage?) {
    rasterize()
    inkField.findRanges(reach: Look.coverBlur * 3)
    inkField.blurValues(radius: Look.coverBlur, passes: 3)
    inkField.blurTones(radius: Look.coverBlur, passes: 1)
    stainField.findRanges(reach: Look.stainBlur * 2)
    stainField.blurValues(radius: Look.stainBlur, passes: 2)
    composeInk()
    composeStains()
    return (stainField.bitmap.makeImage(), inkField.bitmap.makeImage())
  }

  private func rasterize() {
    let cellPx = inkField.pixelsPerCell
    let stray = Look.jitter * Float(cellPx) / Float(Look.pixelsPerCell)
    inkField.clear()
    stainField.clear()
    inkPaint.withUnsafeMutableBufferPointer { $0.update(repeating: 0) }
    stainPaint.withUnsafeMutableBufferPointer { $0.update(repeating: 0) }
    // Most boards use one ink. Then there is nothing to blend, which saves a lot of time.
    var firstColor: UInt32?
    var mixed = false
    func note(_ color: UInt32) {
      if let firstColor { mixed = mixed || color != firstColor } else { firstColor = color }
    }
    for cy in 0..<rows {
      for cx in 0..<cols {
        let i = cy * cols + cx
        let stain = stainBase[i] + stainFresh[i]
        if stain > 0.003 {
          let px = Look.stainPixelsPerCell
          stainField.fillSquare(
            left: Float(cx * px), top: Float(cy * px), size: Float(px), value: stain, tone: 0)
          addPaint(&stainPaint, i, colors[i], weight: stain)
          note(colors[i])
        }
        if grow[i] == 0 && fade[i] == 0 { continue }
        note(colors[i])
        // A newborn's own color spreads in as it grows, so near the parents the
        // flowing ink still shows theirs.
        addPaint(&inkPaint, i, colors[i], weight: grow[i] > 0 ? 0.05 + grow[i] : fade[i])
        let size = Float(cellPx) * (1 + jitter[i * 3 + 2] * stray * 0.05)
        let left = Float(cx * cellPx) + (Float(cellPx) - size) / 2 + jitter[i * 3] * stray
        let top = Float(cy * cellPx) + (Float(cellPx) - size) / 2 + jitter[i * 3 + 1] * stray
        let moveX = flowX[i] * Float(cellPx)
        let moveY = flowY[i] * Float(cellPx)
        if grow[i] > 0 {
          // As the value rises past the threshold, the blot spreads out from the
          // center of the cell, like ink soaking outward from the brush tip. Its
          // head runs in from the parents and the tail catches up.
          let g = grow[i]
          let spread = 1 - (1 - g) * (1 - g)
          let head = 1 - spread
          let tail = 1 - g * g
          inkField.stroke(
            from: (left + moveX * tail, top + moveY * tail),
            to: (left + moveX * head, top + moveY * head),
            size: size, value: 0.55 + 0.45 * spread, tone: tone[i])
        } else {
          // Dying ink is drawn into its living neighbors and thins out on the way.
          let f = fade[i]
          let head = 1 - f * f
          let tail = (1 - f) * (1 - f)
          inkField.stroke(
            from: (left + moveX * tail, top + moveY * tail),
            to: (left + moveX * head, top + moveY * head),
            size: size * (0.5 + 0.5 * f), value: 0.3 + 0.6 * f, tone: tone[i])
        }
      }
    }
    inkSampler.singleColor = mixed ? nil : firstColor
    stainSampler.singleColor = mixed ? nil : firstColor
    if mixed {
      // Soften where inks meet, so colors bleed into each other instead of
      // showing the grid of cells.
      softenPaint(&inkPaint, cols: cols, rows: rows)
      softenPaint(&stainPaint, cols: cols, rows: rows)
    }
  }

  private func composeInk() {
    let pixels = inkField.bitmap.data!.assumingMemoryBound(to: UInt8.self)
    let cover = inkField.values
    let tones = inkField.tones
    for i in cover.indices {
      let coverage = cover[i]
      if coverage < 0.01 {
        clearPixel(pixels, i * 4)
        continue
      }
      let threshold = Look.threshold + noise.wobble[i] * Look.wobble
      let edge = smoothstep(threshold - 0.05, threshold + 0.05, coverage)
      let feather =
        smoothstep(threshold - Look.feather, threshold, coverage) * noise.fiber[i]
        * Look.featherAmount
      // Ink pools and dries darker just inside the edge.
      let rim = edge * (1 - smoothstep(threshold + 0.02, threshold + 0.3, coverage))
      let tone = min(1, tones[i] / coverage)
      var alpha = max(edge, feather) * (0.62 + 0.38 * tone) * (0.94 + 0.06 * noise.grain[i])
      alpha = min(1, alpha + rim * 0.18 * tone)
      setInkPixel(pixels, i * 4, alpha: alpha, color: inkSampler.color(at: i, in: inkPaint))
    }
  }

  private func composeStains() {
    let pixels = stainField.bitmap.data!.assumingMemoryBound(to: UInt8.self)
    for (i, stain) in stainField.values.enumerated() {
      if stain < 0.004 {
        clearPixel(pixels, i * 4)
        continue
      }
      // Uneven absorption gives the stain a mottled, watery look.
      let strength = min(1, stain) * (dark ? 0.35 : 1)
      setInkPixel(
        pixels, i * 4, alpha: strength * (0.6 + 0.3 * stainNoise[i]),
        color: stainSampler.color(at: i, in: stainPaint))
    }
  }

  private func clearPixel(_ pixels: UnsafeMutablePointer<UInt8>, _ j: Int) {
    pixels[j] = 0
    pixels[j + 1] = 0
    pixels[j + 2] = 0
    pixels[j + 3] = 0
  }

  /// Writes one premultiplied RGBA pixel of ink in `color`. Thin dark ink gets a cool tint.
  private func setInkPixel(
    _ pixels: UnsafeMutablePointer<UInt8>, _ j: Int, alpha: Float,
    color: @autoclosure () -> (Float, Float, Float)
  ) {
    guard alpha >= 0.004 else { return clearPixel(pixels, j) }
    let (red, green, blue) = color()
    let tint = dark ? 0 : (1 - alpha) * (1 - (0.3 * red + 0.59 * green + 0.11 * blue) / 255)
    let (tintR, tintG, tintB) = Look.thinTint
    pixels[j] = UInt8(min(255, red + tintR * tint) * alpha)
    pixels[j + 1] = UInt8(min(255, green + tintG * tint) * alpha)
    pixels[j + 2] = UInt8(min(255, blue + tintB * tint) * alpha)
    pixels[j + 3] = UInt8(alpha * 255)
  }
}

/// Adds a cell's color with the given weight to a paint array (see ColorSampler).
private func addPaint(_ paint: inout [Float], _ i: Int, _ color: UInt32, weight: Float) {
  paint[i * 4] = Float(color >> 16) * weight
  paint[i * 4 + 1] = Float((color >> 8) & 255) * weight
  paint[i * 4 + 2] = Float(color & 255) * weight
  paint[i * 4 + 3] = weight
}

/// A 1-2-1 blur of a paint array (4 values per cell) across and down, wrapping.
private func softenPaint(_ paint: inout [Float], cols: Int, rows: Int) {
  var source = paint
  for y in 0..<rows {
    for x in 0..<cols {
      let l = (y * cols + (x - 1 + cols) % cols) * 4
      let c = (y * cols + x) * 4
      let r = (y * cols + (x + 1) % cols) * 4
      for k in 0..<4 { paint[c + k] = (source[l + k] + 2 * source[c + k] + source[r + k]) / 4 }
    }
  }
  source = paint
  for y in 0..<rows {
    for x in 0..<cols {
      let u = (((y - 1 + rows) % rows) * cols + x) * 4
      let c = (y * cols + x) * 4
      let d = (((y + 1) % rows) * cols + x) * 4
      for k in 0..<4 { paint[c + k] = (source[u + k] + 2 * source[c + k] + source[d + k]) / 4 }
    }
  }
}

/// Finds the ink color at a field pixel by blending the colors of the four nearest
/// cells, each by how much ink it has. Neighboring inks mix smoothly this way, without
/// blurring three more color channels at full resolution.
private final class ColorSampler {
  /// With one color on the whole board, color(at:in:) just returns it.
  var singleColor: UInt32?
  private let width: Int
  private let cols: Int
  // Per field column and row: the two nearest cells and how far it is between them.
  private let nearX: [Int]
  private let blendX: [Float]
  private let nearY: [Int]
  private let blendY: [Float]

  init(cols: Int, rows: Int, pixelsPerCell: Int) {
    width = cols * pixelsPerCell
    self.cols = cols
    func axis(_ cells: Int) -> ([Int], [Float]) {
      var near = [Int](repeating: 0, count: cells * pixelsPerCell * 2)
      var blend = [Float](repeating: 0, count: cells * pixelsPerCell)
      for p in blend.indices {
        let position = (Float(p) + 0.5) / Float(pixelsPerCell) - 0.5
        let first = Int(position.rounded(.down))
        near[p * 2] = (first + cells) % cells
        near[p * 2 + 1] = (first + 1) % cells
        blend[p] = position - Float(first)
      }
      return (near, blend)
    }
    (nearX, blendX) = axis(cols)
    (nearY, blendY) = axis(rows)
  }

  func color(at i: Int, in paint: [Float]) -> (Float, Float, Float) {
    if let singleColor { return unpack(singleColor) }
    let px = i % width
    let py = i / width
    let fx = blendX[px]
    let fy = blendY[py]
    let top = nearY[py * 2] * cols
    let bottom = nearY[py * 2 + 1] * cols
    let left = nearX[px * 2]
    let right = nearX[px * 2 + 1]
    // Bilinear blend of the four corners, written out to avoid allocating per pixel.
    let (a, b, c, d) = (
      (top + left) * 4, (top + right) * 4, (bottom + left) * 4, (bottom + right) * 4
    )
    let (wa, wb, wc, wd) = ((1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy)
    func blend(_ k: Int) -> Float {
      paint[a + k] * wa + paint[b + k] * wb + paint[c + k] * wc + paint[d + k] * wd
    }
    let (red, green, blue, weight) = (blend(0), blend(1), blend(2), blend(3))
    guard weight > 1e-4 else { return unpack(Inks.black) }
    return (red / weight, green / weight, blue / weight)
  }

  private func unpack(_ color: UInt32) -> (Float, Float, Float) {
    (Float(color >> 16), Float((color >> 8) & 255), Float(color & 255))
  }
}

/// A grid of float values at `pixelsPerCell`, with a bitmap to show it.
/// It remembers which rows of cells have ink, so blurring can skip empty paper.
private final class Field {
  let pixelsPerCell: Int
  let rows: Int
  let width: Int
  let height: Int
  var values: [Float]
  var tones: [Float]  // ink darkness, only for the ink field
  private var scratch: [Float]
  private var inkedRows: [Bool]
  private var ranges: [Range<Int>] = []
  let bitmap: CGContext

  init(cols: Int, rows: Int, pixelsPerCell: Int, withTones: Bool) {
    self.pixelsPerCell = pixelsPerCell
    self.rows = rows
    width = cols * pixelsPerCell
    height = rows * pixelsPerCell
    values = [Float](repeating: 0, count: width * height)
    tones = [Float](repeating: 0, count: withTones ? width * height : 0)
    scratch = [Float](repeating: 0, count: width * height)
    inkedRows = [Bool](repeating: false, count: rows)
    bitmap = CGContext(
      data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
      space: Paper.sRGB, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  }

  func clear() {
    values.withUnsafeMutableBufferPointer { $0.update(repeating: 0) }
    tones.withUnsafeMutableBufferPointer { $0.update(repeating: 0) }
    inkedRows.withUnsafeMutableBufferPointer { $0.update(repeating: false) }
  }

  /// Sets a square to `value` (keeping anything stronger), wrapping at the edges.
  /// On the ink field the square's tone is written too.
  func fillSquare(left: Float, top: Float, size: Float, value: Float, tone: Float) {
    let x0 = Int(left.rounded())
    let y0 = Int(top.rounded())
    let x1 = Int((left + size).rounded())
    let y1 = Int((top + size).rounded())
    let hasTones = !tones.isEmpty
    for y in y0..<max(y0, y1) {
      let wrappedY = ((y % height) + height) % height
      inkedRows[wrappedY / pixelsPerCell] = true
      let row = wrappedY * width
      for x in x0..<max(x0, x1) {
        let i = row + ((x % width) + width) % width
        if value > values[i] { values[i] = value }
        if hasTones && tone * value > tones[i] { tones[i] = tone * value }
      }
    }
  }

  /// A tapering line of squares from the tail (thin) to the head (full size).
  func stroke(
    from tail: (x: Float, y: Float), to head: (x: Float, y: Float), size: Float, value: Float,
    tone: Float
  ) {
    let steps = abs(head.x - tail.x) + abs(head.y - tail.y) < 1 ? 0 : Look.strokeSteps
    for k in 0...steps {
      let t = steps == 0 ? 1 : Float(k) / Float(steps)
      let s = size * (0.55 + 0.45 * t)
      fillSquare(
        left: tail.x + (head.x - tail.x) * t + (size - s) / 2,
        top: tail.y + (head.y - tail.y) * t + (size - s) / 2,
        size: s, value: value * (0.8 + 0.2 * t), tone: tone)
    }
  }

  /// Finds the bands of pixel rows that ink can reach after blurring by `reach` pixels.
  /// Everything outside them stays empty paper and is skipped.
  func findRanges(reach: Int) {
    let margin = (reach + pixelsPerCell - 1) / pixelsPerCell + 1
    var near = [Bool](repeating: false, count: rows)
    for row in 0..<rows where inkedRows[row] {
      for k in -margin...margin { near[((row + k) % rows + rows) % rows] = true }
    }
    ranges = []
    var row = 0
    while row < rows {
      guard near[row] else {
        row += 1
        continue
      }
      let start = row
      while row < rows && near[row] { row += 1 }
      ranges.append(start * pixelsPerCell..<row * pixelsPerCell)
    }
  }

  func blurValues(radius: Int, passes: Int) {
    boxBlur(&values, radius: radius, passes: passes)
  }

  func blurTones(radius: Int, passes: Int) {
    boxBlur(&tones, radius: radius, passes: passes)
  }

  /// Repeated box blurs approximate a Gaussian blur. Wraps around the edges.
  private func boxBlur(_ data: inout [Float], radius: Int, passes: Int) {
    let (width, height, ranges) = (width, height, ranges)
    data.withUnsafeMutableBufferPointer { data in
      scratch.withUnsafeMutableBufferPointer { scratch in
        scratch.update(repeating: 0)
        for _ in 0..<passes {
          for range in ranges {
            blurRows(data, into: scratch, width: width, rows: range, radius: radius)
          }
          for range in ranges {
            blurColumns(
              scratch, into: data, width: width, height: height, rows: range, radius: radius)
          }
        }
      }
    }
  }
}

private func blurRows(
  _ source: UnsafeMutableBufferPointer<Float>, into target: UnsafeMutableBufferPointer<Float>,
  width: Int, rows: Range<Int>, radius: Int
) {
  let scale = 1 / Float(radius * 2 + 1)
  for y in rows {
    let row = y * width
    var sum: Float = 0
    for k in -radius...radius { sum += source[row + (k + width) % width] }
    for x in 0..<width {
      target[row + x] = sum * scale
      var add = x + radius + 1
      if add >= width { add -= width }
      var remove = x - radius
      if remove < 0 { remove += width }
      sum += source[row + add] - source[row + remove]
    }
  }
}

/// Walks the rows in order, keeping one running sum per column. This is the same
/// blur as blurRows turned sideways, but reads memory in order, which is several
/// times faster than walking down each column.
private func blurColumns(
  _ source: UnsafeMutableBufferPointer<Float>, into target: UnsafeMutableBufferPointer<Float>,
  width: Int, height: Int, rows: Range<Int>, radius: Int
) {
  let scale = 1 / Float(radius * 2 + 1)
  var sums = [Float](repeating: 0, count: width)
  for k in -radius...radius {
    let row = (((rows.lowerBound + k) % height) + height) % height * width
    for x in 0..<width { sums[x] += source[row + x] }
  }
  for y in rows {
    let row = y * width
    var add = y + radius + 1
    if add >= height { add -= height }
    var remove = y - radius
    if remove < 0 { remove += height }
    let addRow = add * width
    let removeRow = remove * width
    for x in 0..<width {
      target[row + x] = sums[x] * scale
      sums[x] += source[addRow + x] - source[removeRow + x]
    }
  }
}
