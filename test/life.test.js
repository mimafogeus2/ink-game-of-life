import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createGrid,
  step,
  resizeGrid,
  placePattern,
  PATTERNS,
  wrapIndex,
  mixColors,
  INKS,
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

test("newborn cells mix their parents' ink colors", () => {
  const ages = createGrid(5, 5);
  const colors = new Uint32Array(25);
  placePattern(ages, 5, 5, pattern("Blinker"), 2, 2, { colors, color: INKS.black });
  colors[11] = INKS.red; // the left end of the horizontal blinker
  step(ages, 5, 5, colors);
  // Cell 7 is born above the center, from the red end, the black center and the black end.
  assert.equal(colors[7], mixColors([INKS.red, INKS.black, INKS.black]));
  assert.equal(colors[12], INKS.black); // the surviving center keeps its color
});

test("mixColors averages each channel", () => {
  assert.equal(mixColors([0x000000, 0xffffff]), 0x808080);
  assert.equal(mixColors([0xff0000, 0x00ff00, 0x0000ff]), 0x555555);
});

test("resizeGrid keeps the grid centered", () => {
  const grid = Uint16Array.from([1, 2, 3, 4]); // 2x2
  const grown = resizeGrid(grid, 2, 2, 4, 4);
  assert.deepEqual([...grown], [0, 0, 0, 0, 0, 1, 2, 0, 0, 3, 4, 0, 0, 0, 0, 0]);
  assert.deepEqual([...resizeGrid(grown, 4, 4, 2, 2)], [1, 2, 3, 4]);
  // An odd difference: grows on the right and bottom, and crops back the same way.
  const odd = resizeGrid(grid, 2, 2, 3, 3);
  assert.deepEqual([...odd], [1, 2, 0, 3, 4, 0, 0, 0, 0]);
  assert.deepEqual([...resizeGrid(odd, 3, 3, 2, 2)], [1, 2, 3, 4]);
});

test("wrapIndex wraps negative and overflowing coordinates", () => {
  assert.equal(wrapIndex(-1, -1, 4, 3), 11);
  assert.equal(wrapIndex(4, 3, 4, 3), 0);
});
