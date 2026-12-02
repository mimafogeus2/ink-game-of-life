import Foundation

/// Conway's Game of Life on a grid that wraps around at the edges.
/// Each cell stores its age: 0 is dead, n means alive for n generations.
struct LifeGrid {
  let cols: Int
  let rows: Int
  var ages: [UInt16]

  init(cols: Int, rows: Int) {
    self.cols = cols
    self.rows = rows
    ages = [UInt16](repeating: 0, count: cols * rows)
  }

  /// The array index of cell (x, y), wrapping coordinates that fall off the edges.
  func index(_ x: Int, _ y: Int) -> Int {
    let wrappedX = ((x % cols) + cols) % cols
    let wrappedY = ((y % rows) + rows) % rows
    return wrappedY * cols + wrappedX
  }

  func stepped() -> LifeGrid {
    var next = LifeGrid(cols: cols, rows: rows)
    for y in 0..<rows {
      let up = ((y - 1 + rows) % rows) * cols
      let mid = y * cols
      let down = ((y + 1) % rows) * cols
      for x in 0..<cols {
        let left = (x - 1 + cols) % cols
        let right = (x + 1) % cols
        let neighbors =
          isAlive(up + left) + isAlive(up + x) + isAlive(up + right)
          + isAlive(mid + left) + isAlive(mid + right)
          + isAlive(down + left) + isAlive(down + x) + isAlive(down + right)
        let age = ages[mid + x]
        if age > 0 && (neighbors == 2 || neighbors == 3) {
          next.ages[mid + x] = age == UInt16.max ? age : age + 1
        } else if age == 0 && neighbors == 3 {
          next.ages[mid + x] = 1
        }
      }
    }
    return next
  }

  private func isAlive(_ i: Int) -> Int {
    ages[i] > 0 ? 1 : 0
  }

  /// Brings dead cells to life with the given probability. Living cells stay as they are.
  mutating func seedRandom(density: Float, using random: inout FastRandom) {
    for i in ages.indices where ages[i] == 0 && random.unit() < density {
      ages[i] = 1
    }
  }

  /// Brings cells to life in a few random square patches, leaving the rest of the board alone.
  mutating func sprinklePatches(
    count: Int, size: Int, density: Float, using random: inout FastRandom
  ) {
    for _ in 0..<count {
      let left = Int(random.unit() * Float(cols))
      let top = Int(random.unit() * Float(rows))
      for y in 0..<size {
        for x in 0..<size {
          let i = index(left + x, top + y)
          if ages[i] == 0 && random.unit() < density { ages[i] = 1 }
        }
      }
    }
  }
}

/// A small, fast random number generator (SplitMix64). The system generator is
/// cryptographically strong, which makes it too slow for per-pixel paper noise.
struct FastRandom: RandomNumberGenerator {
  private var state: UInt64

  init(seed: UInt64 = UInt64.random(in: 0...UInt64.max)) {
    state = seed
  }

  mutating func next() -> UInt64 {
    state &+= 0x9E37_79B9_7F4A_7C15
    var z = state
    z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
    z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
    return z ^ (z >> 31)
  }

  /// A random Float in 0..<1.
  mutating func unit() -> Float {
    Float(next() >> 40) / Float(1 << 24)
  }
}
