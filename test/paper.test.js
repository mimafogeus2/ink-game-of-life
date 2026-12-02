import { test } from "node:test";
import assert from "node:assert/strict";
import { PAPERS, recolor } from "../src/paper.js";
import { mixColors } from "../src/life.js";

test("recolor keeps each mix of the two inks", () => {
  const [rice, , , lacquer] = PAPERS;
  const [black, red] = rice.inks.map((ink) => ink.color);
  const [gold, vermilion] = lacquer.inks.map((ink) => ink.color);
  const colors = Uint32Array.of(black, red, mixColors([black, black, red]));
  recolor(colors, rice, lacquer);
  assert.equal(colors[0], gold);
  assert.equal(colors[1], vermilion);
  const third = mixColors([gold, gold, vermilion]);
  for (const shift of [16, 8, 0]) {
    assert.ok(Math.abs(((colors[2] >> shift) & 255) - ((third >> shift) & 255)) <= 1);
  }
});
