// Self-checking tests for the game rules. Run with: ./build.sh test
import Foundation

var failures = 0

func check(_ condition: Bool, _ name: String) {
  print(condition ? "ok   \(name)" : "FAIL \(name)")
  if !condition { failures += 1 }
}

func grid(_ cols: Int, _ rows: Int, alive cells: [(Int, Int)]) -> LifeGrid {
  var grid = LifeGrid(cols: cols, rows: rows)
  for (x, y) in cells { grid.ages[grid.index(x, y)] = 1 }
  return grid
}

func living(_ grid: LifeGrid) -> [Int] {
  grid.ages.indices.filter { grid.ages[$0] > 0 }
}

func run(_ grid: LifeGrid, _ generations: Int) -> LifeGrid {
  (0..<generations).reduce(grid) { board, _ in board.stepped() }
}

let blinker = grid(5, 5, alive: [(1, 2), (2, 2), (3, 2)])
check(living(blinker.stepped()) == [7, 12, 17], "blinker turns vertical")
check(living(run(blinker, 2)) == living(blinker), "blinker has period 2")

let glider = grid(10, 10, alive: [(1, 0), (2, 1), (0, 2), (1, 2), (2, 2)])
check(living(run(glider, 40)) == living(glider), "glider wraps around the edges back to the start")
check(living(run(glider, 20)) != living(glider), "glider moves")

let block = grid(4, 4, alive: [(1, 1), (2, 1), (1, 2), (2, 2)])
check(run(block, 3).ages.filter { $0 > 0 } == [4, 4, 4, 4], "surviving cells age")
check(
  blinker.stepped().ages[12] == 2 && blinker.stepped().ages[7] == 1, "newborn cells start at age 1")

check(grid(4, 3, alive: []).index(-1, -1) == 11, "index wraps negative coordinates")
check(grid(4, 3, alive: []).index(4, 3) == 0, "index wraps overflowing coordinates")

var sprinkled = LifeGrid(cols: 10, rows: 10)
sprinkled.ages[sprinkled.index(5, 5)] = 7
var random = FastRandom(seed: 1)
sprinkled.sprinklePatches(count: 1, size: 3, density: 1, inks: [Inks.red], using: &random)
let newCells = sprinkled.ages.filter { $0 == 1 }.count
check(newCells == 9 || newCells == 8, "a full patch brings a 3x3 square to life")
check(sprinkled.ages[sprinkled.index(5, 5)] == 7, "sprinkling keeps living cells as they are")
check(
  sprinkled.ages.indices.allSatisfy { sprinkled.ages[$0] != 1 || sprinkled.colors[$0] == Inks.red },
  "sprinkled cells get the patch's ink")

var mixing = grid(5, 5, alive: [(1, 2), (2, 2), (3, 2)])
mixing.colors[mixing.index(1, 2)] = Inks.red
let mixed = mixing.stepped()
check(
  mixed.colors[mixed.index(2, 1)] == mixColors([Inks.red, Inks.black, Inks.black]),
  "newborn cells mix their parents' inks")
check(mixed.colors[mixed.index(2, 2)] == Inks.black, "surviving cells keep their ink")
check(mixColors([0x000000, 0xffffff]) == 0x808080, "mixColors averages each channel")

var seeded = LifeGrid(cols: 100, rows: 100)
seeded.seedRandom(density: 0.2, ink: Inks.black, using: &random)
let share = Double(living(seeded).count) / 10000
check(share > 0.17 && share < 0.23, "seedRandom fills about the requested share")

if failures > 0 {
  print("\(failures) failed")
  exit(1)
}
print("All passed")
