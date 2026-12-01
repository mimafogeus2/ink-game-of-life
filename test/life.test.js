import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createGrid,
  step,
  resizeGrid,
  placePattern,
  sprinklePatches,
  PATTERNS,
  wrapIndex,
} from "../src/life.js";

const pattern = (name) => PATTERNS.find((p) => p.name === name);
const living = (ages) => [...ages.keys()].filter((i) => ages[i] > 0);
const run = (ages, cols, rows, generations) => {
  for (let i = 0; i < generations; i++) ages = step(ages, cols, rows);
  return ages;
};

test("blinker oscillates with period 2", () => {
  const ages = createGrid(5, 5);
  placePattern(ages, 5, 5, pattern("Blinker"), 2, 2);
  const once = step(ages, 5, 5);
  assert.deepEqual(living(once), [7, 12, 17]);
  assert.deepEqual(living(step(once, 5, 5)), living(ages));
});

test("pulsar oscillates with period 3", () => {
  const ages = createGrid(17, 17);
  placePattern(ages, 17, 17, pattern("Pulsar"), 8, 8);
  assert.notDeepEqual(living(run(ages, 17, 17, 1)), living(ages));
  assert.deepEqual(living(run(ages, 17, 17, 3)), living(ages));
});

test("glider wraps around the edges back to where it started", () => {
  const ages = createGrid(10, 10);
  placePattern(ages, 10, 10, pattern("Glider"), 1, 1);
  // A glider moves one cell diagonally every 4 generations.
  assert.deepEqual(living(run(ages, 10, 10, 40)), living(ages));
  assert.notDeepEqual(living(run(ages, 10, 10, 20)), living(ages));
});

test("glider gun emits gliders", () => {
  const ages = createGrid(60, 40);
  placePattern(ages, 60, 40, pattern("Glider gun"), 20, 10);
  const start = living(ages).length;
  assert.ok(living(run(ages, 60, 40, 60)).length > start);
});

test("surviving cells age and newborn cells start at 1", () => {
  const ages = createGrid(4, 4);
  for (const i of [5, 6, 9, 10]) ages[i] = 1; // a block, which never changes
  assert.deepEqual([...run(ages, 4, 4, 3)].filter(Boolean), [4, 4, 4, 4]);

  const blinker = createGrid(5, 5);
  placePattern(blinker, 5, 5, pattern("Blinker"), 2, 2);
  const next = step(blinker, 5, 5);
  assert.equal(next[12], 2); // center survives
  assert.equal(next[7], 1); // born
});

test("resizeGrid keeps the top-left corner", () => {
  const grid = Uint16Array.from([1, 2, 3, 4, 5, 6]); // 3x2
  assert.deepEqual([...resizeGrid(grid, 3, 2, 2, 3)], [1, 2, 4, 5, 0, 0]);
});

test("wrapIndex wraps negative and overflowing coordinates", () => {
  assert.equal(wrapIndex(-1, -1, 4, 3), 11);
  assert.equal(wrapIndex(4, 3, 4, 3), 0);
});

test("sprinklePatches fills only the chosen patches and keeps living cells", () => {
  const ages = createGrid(10, 10);
  ages[99] = 7; // an old cell outside the patch
  // random() feeds the patch position first (x = 8, y = 8), then the density checks.
  const values = [0.8, 0.8];
  const random = () => (values.length ? values.shift() : 0);
  sprinklePatches(ages, 10, 10, { patches: 1, size: 3, density: 0.5 }, random);
  const alive = living(ages).sort((a, b) => a - b);
  // A 3x3 patch at (8, 8) wraps around to columns 8, 9, 0 and rows 8, 9, 0.
  assert.deepEqual(alive, [0, 8, 9, 80, 88, 89, 90, 98, 99]);
  assert.equal(ages[99], 7);
});
