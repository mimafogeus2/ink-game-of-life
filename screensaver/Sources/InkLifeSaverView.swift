import CoreImage
import QuartzCore
import ScreenSaver

/// The Ink Life screen saver: the Game of Life painted in ink, always in loose art
/// mode, on a random paper and at a random zoom each time it starts, with a few random patches of the
/// paper's two inks sprinkled on every 150 generations. Newborn cells mix their
/// parents' inks.
@objc(InkLifeSaverView)
final class InkLifeSaverView: ScreenSaverView {
  private static let generationsPerSecond = 5.0
  private static let sprinkleEveryGenerations = 150
  private static let cellsPerPatch = 2500  // one sprinkled patch per this many cells of board

  // Read by the snapshot tool in Tools/snapshot, so not private.
  private(set) var paperImage: CGImage?
  private(set) var stainImage: CGImage?
  private(set) var inkImage: CGImage?
  private(set) var boardRect = CGRect.zero
  private(set) var pixelScale: CGFloat = 1
  private(set) var paperSet = Paper.sets[0]
  private(set) var cellSize: CGFloat = 14

  private var grid: LifeGrid?
  private var ink: InkRenderer?
  private var random = FastRandom()
  private var generation = 0
  private var lastFrameTime: CFTimeInterval = 0
  private var timeSinceGeneration = 0.0
  private let paperLayer = CALayer()
  private let stainLayer = CALayer()
  private let inkLayer = CALayer()

  override init?(frame: NSRect, isPreview: Bool) {
    super.init(frame: frame, isPreview: isPreview)
    animationTimeInterval = 1 / 60
    wantsLayer = true
    for layer in [stainLayer, inkLayer] { layer.magnificationFilter = .linear }
    // Since macOS 14 the screen saver process can outlive the screen saver and keep
    // animating in the background, so stop as soon as macOS says it is ending.
    DistributedNotificationCenter.default().addObserver(
      self, selector: #selector(screenSaverWillStop),
      name: NSNotification.Name("com.apple.screensaver.willstop"), object: nil)
  }

  required init?(coder: NSCoder) {
    super.init(coder: coder)
  }

  deinit {
    DistributedNotificationCenter.default().removeObserver(self)
  }

  override var hasConfigureSheet: Bool { false }
  override var configureSheet: NSWindow? { nil }

  override func startAnimation() {
    super.startAnimation()
    setUpBoard()
  }

  override func stopAnimation() {
    super.stopAnimation()
    tearDown()
  }

  @objc private func screenSaverWillStop() {
    stopAnimation()
  }

  private func tearDown() {
    grid = nil
    ink = nil
    paperImage = nil
    stainImage = nil
    inkImage = nil
    for layer in [paperLayer, stainLayer, inkLayer] { layer.contents = nil }
  }

  private func setUpBoard() {
    guard let rootLayer = layer, bounds.width > 0, bounds.height > 0 else { return }
    pixelScale = window?.backingScaleFactor ?? NSScreen.main?.backingScaleFactor ?? 2
    // A random zoom each time, like the web version's board sizes (24, 14 and 8 points
    // per cell). The small preview in System Settings is scaled down to match.
    let zoom: CGFloat = [24, 14, 8].randomElement()!
    cellSize = isPreview ? zoom * 6 / 14 : zoom
    let cols = max(8, Int(bounds.width / cellSize))
    let rows = max(8, Int(bounds.height / cellSize))
    boardRect = CGRect(
      x: ((bounds.width - CGFloat(cols) * cellSize) / 2).rounded(.down),
      y: ((bounds.height - CGFloat(rows) * cellSize) / 2).rounded(.down),
      width: CGFloat(cols) * cellSize, height: CGFloat(rows) * cellSize)

    paperSet = Paper.sets.randomElement()!
    var board = LifeGrid(cols: cols, rows: rows)
    board.seedRandom(density: 0.18, ink: paperSet.inks[0], using: &random)
    // Start with some of the second ink too, instead of waiting for the first sprinkle.
    board.sprinklePatches(
      count: patchCount(board), size: 10, density: 0.5, inks: [paperSet.inks[1]], using: &random)
    grid = board
    ink = InkRenderer(cols: cols, rows: rows, dark: paperSet.dark, random: &random)
    generation = 0
    timeSinceGeneration = 0
    lastFrameTime = CACurrentMediaTime()
    paperImage = Paper.makeImage(
      width: Int(bounds.width * pixelScale), height: Int(bounds.height * pixelScale),
      set: paperSet, random: &random)

    CATransaction.begin()
    CATransaction.setDisableActions(true)
    for layer in [stainLayer, inkLayer] {
      // Multiply, so the paper texture shows through the ink. Light ink lightens dark paper.
      layer.compositingFilter = CIFilter(
        name: paperSet.dark ? "CIScreenBlendMode" : "CIMultiplyBlendMode")
    }
    paperLayer.frame = bounds
    paperLayer.contents = paperImage
    stainLayer.frame = boardRect
    inkLayer.frame = boardRect
    for layer in [paperLayer, stainLayer, inkLayer] where layer.superlayer == nil {
      rootLayer.addSublayer(layer)
    }
    CATransaction.commit()
  }

  private func patchCount(_ board: LifeGrid) -> Int {
    max(2, board.cols * board.rows / Self.cellsPerPatch)
  }

  override func animateOneFrame() {
    guard var board = grid, let ink else { return }
    let now = CACurrentMediaTime()
    let dt = min(0.1, now - lastFrameTime)
    lastFrameTime = now

    let generationSeconds = 1 / Self.generationsPerSecond
    timeSinceGeneration += dt
    if timeSinceGeneration >= generationSeconds {
      timeSinceGeneration = min(timeSinceGeneration - generationSeconds, generationSeconds)
      board = board.stepped()
      generation += 1
      if generation % Self.sprinkleEveryGenerations == 0 {
        board.sprinklePatches(
          count: patchCount(board), size: 8, density: 0.35, inks: paperSet.inks,
          using: &random)
      }
      grid = board
    }

    ink.update(
      ages: board.ages, colors: board.colors, dt: Float(dt),
      generationSeconds: Float(generationSeconds))
    (stainImage, inkImage) = ink.render()
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    stainLayer.contents = stainImage
    inkLayer.contents = inkImage
    CATransaction.commit()
  }
}
