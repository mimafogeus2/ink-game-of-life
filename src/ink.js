// Renders living cells as ink blots and dead cells as stains soaking into the paper.
//
// How the blot look works: every frame the cells are drawn as plain squares into a
// small "field" (FIELD_PX pixels per cell), blurred, and then cut back to a sharp
// edge at a threshold. Blur + threshold merges neighbors into one blot with rounded
// corners and filled inner corners (like metaballs). The threshold is nudged by
// paper noise, so edges wobble the same way in the same spot every time.
// The blur is done here (not with ctx.filter) so it can wrap around the edges like
// the game does, and so it works the same in every browser.
// Stains are soft anyway, so they get their own field at a lower resolution.

import { resizeGrid, wrapIndex } from "./life.js";
import { createFieldNoise } from "./paper.js";

// Field pixels per cell. Large windows get a slightly coarser field to stay smooth.
const FIELD_PX = 10;
const LARGE_FIELD_PX = 8;
const LARGE_BOARD_CELLS = 12000;
const STAIN_PX = 4;
const BIRTH_SECONDS = 0.3; // shortened at high speeds, see update()
const FRESH_STAIN_SECONDS = 0.35; // how fast a dead blot sinks into the paper
const STAIN_SECONDS = 25; // how long the faint stain stays
const STAIN_LEVEL = 0.2; // stain strength left behind by the darkest ink
const NEWBORN_TONE = 0.35;
const FULL_TONE_AGE = 5;
const DEATH_SECONDS = 0.45; // dying ink shrinks away or is reabsorbed
const DYING_REACH = 0.8; // how far, in cells, dying ink runs toward the living neighbors
const STROKE_STEPS = 4; // squares along a flowing stroke

const MODES = {
  // Clearly squares, but alive.
  normal: {
    coverBlur: 2,
    stainBlur: 1,
    threshold: 0.5,
    wobble: 0.16,
    feather: 0.25,
    featherAmount: 0.5,
    jitter: 0,
  },
  // Looser, more organic blots.
  art: {
    coverBlur: 3,
    stainBlur: 2,
    threshold: 0.4,
    wobble: 0.24,
    feather: 0.32,
    featherAmount: 0.6,
    jitter: 2.6,
  },
};

// Thin dark ink has a cool blue-grey tint: this much is added where it thins out.
const THIN_TINT = [58, 66, 78];
const DEFAULT_INK = 0x0e0e12;

export class InkLayer {
  constructor(cols, rows) {
    this.cols = 0;
    this.rows = 0;
    this.artMode = false;
    this.dark = false; // light ink on dark paper
    this.clearSecondsLeft = 0;
    this.inkField = new Field();
    this.stainField = new Field();
    this.resize(cols, rows);
  }

  resize(cols, rows) {
    const keep = (values, Type) =>
      values ? resizeGrid(values, this.cols, this.rows, cols, rows) : new Type(cols * rows);
    this.grow = keep(this.grow, Float32Array); // birth animation, 0..1
    this.tone = keep(this.tone, Float32Array); // displayed darkness, 0..1
    this.wasAlive = keep(this.wasAlive, Uint8Array);
    this.stainFresh = keep(this.stainFresh, Float32Array); // just died, fades in ~1s
    this.stainBase = keep(this.stainBase, Float32Array); // faint stain, fades in ~25s
    this.fade = keep(this.fade, Float32Array); // dying ink still flowing away, 1..0
    this.flowX = keep(this.flowX, Float32Array); // where the flow goes, in cells
    this.flowY = keep(this.flowY, Float32Array);
    this.colors = new Uint32Array(cols * rows).fill(DEFAULT_INK); // replaced in update()
    // Each cell's color, premultiplied by how much ink it has: red, green, blue, weight.
    this.inkPaint = new Float32Array(cols * rows * 4);
    this.stainPaint = new Float32Array(cols * rows * 4);
    this.jitter = Float32Array.from({ length: cols * rows * 3 }, () => Math.random() * 2 - 1);
    this.cols = cols;
    this.rows = rows;
    this.inkField.resize(cols, rows, cols * rows > LARGE_BOARD_CELLS ? LARGE_FIELD_PX : FIELD_PX);
    this.stainField.resize(cols, rows, STAIN_PX);
    this.toneSum = new Float32Array(this.inkField.values.length);
    this.noise = createFieldNoise(this.inkField.width, this.inkField.height);
    this.stainNoise = createFieldNoise(this.stainField.width, this.stainField.height).wobble;
    this.inkSampler = new ColorSampler(cols, rows, this.inkField.pixelsPerCell);
    this.stainSampler = new ColorSampler(cols, rows, STAIN_PX);
  }

  // Makes every stain sink away within `seconds` (used by Clear).
  fadeAll(seconds) {
    this.clearSecondsLeft = seconds;
  }

  // Current stain strengths as bytes, for saving.
  stainBytes() {
    return Uint8Array.from(this.stainBase, (base, i) =>
      Math.round(Math.min(1, base + this.stainFresh[i]) * 255),
    );
  }

  // Replaces all ink with the given stains; living cells will be born fresh.
  restore(stainBytes) {
    this.stainBase = Float32Array.from(stainBytes, (value) => value / 255);
    this.stainFresh.fill(0);
    this.grow.fill(0);
    this.fade.fill(0);
    this.wasAlive.fill(0);
  }

  // Advances the animations by dt seconds and reacts to births and deaths in `ages`.
  // `colors` holds each cell's ink color (see life.js).
  // generationSeconds is the time between generations; births must finish within it.
  update(ages, colors, dt, generationSeconds) {
    this.colors = colors;
    const clearing = this.clearSecondsLeft > 0;
    this.clearSecondsLeft = Math.max(0, this.clearSecondsLeft - dt);
    const birthSeconds = Math.min(BIRTH_SECONDS, generationSeconds * 0.6);
    const freshFade = Math.exp(-dt / (clearing ? 0.2 : FRESH_STAIN_SECONDS));
    const baseFade =
      dt * (clearing ? 1 / Math.max(0.1, this.clearSecondsLeft) : STAIN_LEVEL / STAIN_SECONDS);
    const toneEase = 1 - Math.exp(-dt / 0.25);
    this.findFlows(ages);

    for (let i = 0; i < ages.length; i++) {
      const alive = ages[i] > 0;
      if (alive && !this.wasAlive[i]) {
        this.grow[i] = 0;
        this.tone[i] = NEWBORN_TONE;
      } else if (!alive && this.wasAlive[i]) {
        // The blot sinks into the paper and leaves a stain.
        this.stainFresh[i] = Math.max(this.stainFresh[i], this.tone[i] * (1 - STAIN_LEVEL));
        this.stainBase[i] = Math.max(this.stainBase[i], this.tone[i] * STAIN_LEVEL);
        this.grow[i] = 0;
      }
      this.wasAlive[i] = alive ? 1 : 0;

      if (alive) {
        this.grow[i] = Math.min(1, this.grow[i] + dt / birthSeconds);
        const target =
          NEWBORN_TONE +
          ((1 - NEWBORN_TONE) * Math.min(ages[i] - 1, FULL_TONE_AGE - 1)) / (FULL_TONE_AGE - 1);
        this.tone[i] += (target - this.tone[i]) * toneEase;
      }
      if (!alive) this.fade[i] = Math.max(0, this.fade[i] - dt / DEATH_SECONDS);
      this.stainFresh[i] *= freshFade;
      if (this.stainFresh[i] < 0.002) this.stainFresh[i] = 0;
      this.stainBase[i] = Math.max(0, this.stainBase[i] - baseFade);
    }
  }

  // Ink seems to move: a newborn's ink flows in from its three parents, and a dying
  // cell next to living cells (newborn or not) is reabsorbed into them as it fades,
  // and a lone dying cell shrinks into the paper. This records where each
  // change flows, before update() overwrites wasAlive.
  findFlows(ages) {
    for (let i = 0; i < ages.length; i++) {
      const alive = ages[i] > 0;
      if (alive === Boolean(this.wasAlive[i])) continue;
      // Births come from living parents; deaths go to the neighbors that live on.
      // Neighbors all around pull evenly, so the ink shrinks in place into them.
      const flow = alive
        ? this.neighborOffset(i, (j) => this.wasAlive[j])
        : this.neighborOffset(i, (j) => ages[j] > 0);
      const flows = alive ? flow.count === 3 : flow.count > 0; // painted cells just appear
      const reach = alive ? 1 : DYING_REACH;
      this.flowX[i] = flows ? flow.x * reach : 0;
      this.flowY[i] = flows ? flow.y * reach : 0;
      this.fade[i] = alive ? 0 : 1; // with no flow, the ink shrinks into the paper
    }
  }

  // Average offset, in cells, from cell i to its neighbors that pass `test`.
  neighborOffset(i, test) {
    const cx = i % this.cols;
    const cy = Math.floor(i / this.cols);
    let x = 0;
    let y = 0;
    let count = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((dx || dy) && test(wrapIndex(cx + dx, cy + dy, this.cols, this.rows))) {
          x += dx;
          y += dy;
          count++;
        }
      }
    }
    return { x: count ? x / count : 0, y: count ? y / count : 0, count };
  }

  // Paints the current ink into the field canvases.
  render() {
    const mode = this.artMode ? MODES.art : MODES.normal;
    this.rasterize(mode);
    this.inkField.findRanges(mode.coverBlur * 3);
    this.inkField.blur(this.inkField.values, mode.coverBlur, 3);
    this.inkField.blur(this.toneSum, mode.coverBlur, 1);
    this.stainField.findRanges(mode.stainBlur * 2);
    this.stainField.blur(this.stainField.values, mode.stainBlur, 2);
    this.composeInk(mode);
    this.composeStains();
  }

  draw(ctx, x, y, width, height) {
    ctx.save();
    // Paper texture shows through the ink. Light ink lightens dark paper instead.
    ctx.globalCompositeOperation = this.dark ? "screen" : "multiply";
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(this.stainField.canvas, x, y, width, height);
    ctx.drawImage(this.inkField.canvas, x, y, width, height);
    ctx.restore();
  }

  rasterize(mode) {
    const ink = this.inkField;
    const stains = this.stainField;
    const cellPx = ink.pixelsPerCell;
    const jitter = (mode.jitter * cellPx) / FIELD_PX;
    ink.clear();
    this.toneSum.fill(0);
    stains.clear();
    this.inkPaint.fill(0);
    this.stainPaint.fill(0);
    // Most boards use one ink. Then there is nothing to blend, which saves a lot of time.
    let firstColor = -1;
    let mixed = false;
    const noteColor = (color) => {
      if (firstColor < 0) firstColor = color;
      else if (color !== firstColor) mixed = true;
    };
    for (let cy = 0; cy < this.rows; cy++) {
      for (let cx = 0; cx < this.cols; cx++) {
        const i = cy * this.cols + cx;
        const stain = this.stainBase[i] + this.stainFresh[i];
        if (stain > 0.003) {
          stains.fillSquare(null, cx * STAIN_PX, cy * STAIN_PX, STAIN_PX, stain, 0);
          addPaint(this.stainPaint, i, this.colors[i], stain);
          noteColor(this.colors[i]);
        }
        if (this.grow[i] === 0 && this.fade[i] === 0) continue;
        noteColor(this.colors[i]);
        // A newborn's own color spreads in as it grows, so near the parents the
        // flowing ink still shows theirs.
        addPaint(
          this.inkPaint,
          i,
          this.colors[i],
          this.grow[i] > 0 ? 0.05 + this.grow[i] : this.fade[i],
        );
        const size = cellPx * (1 + this.jitter[i * 3 + 2] * jitter * 0.05);
        const left = cx * cellPx + (cellPx - size) / 2 + this.jitter[i * 3] * jitter;
        const top = cy * cellPx + (cellPx - size) / 2 + this.jitter[i * 3 + 1] * jitter;
        const flowX = this.flowX[i] * cellPx;
        const flowY = this.flowY[i] * cellPx;
        if (this.grow[i] > 0) {
          // As the value rises past the threshold, the blot spreads out from the
          // center of the cell, like ink soaking outward from the brush tip. Its
          // head runs in from the parents and the tail catches up.
          const g = this.grow[i];
          const spread = 1 - (1 - g) ** 2;
          const head = 1 - spread;
          const tail = 1 - g * g;
          ink.stroke(
            this.toneSum,
            left + flowX * tail,
            top + flowY * tail,
            left + flowX * head,
            top + flowY * head,
            size,
            0.55 + 0.45 * spread,
            this.tone[i],
          );
        } else {
          // Dying ink is drawn into its living neighbors and thins out on the way.
          const f = this.fade[i];
          const head = 1 - f * f;
          const tail = (1 - f) ** 2;
          ink.stroke(
            this.toneSum,
            left + flowX * tail,
            top + flowY * tail,
            left + flowX * head,
            top + flowY * head,
            size * (0.5 + 0.5 * f),
            0.3 + 0.6 * f,
            this.tone[i],
          );
        }
      }
    }
    this.inkSampler.useSingleColor(mixed ? -1 : firstColor);
    this.stainSampler.useSingleColor(mixed ? -1 : firstColor);
    if (mixed) {
      // Soften where inks meet, so colors bleed into each other instead of
      // showing the grid of cells.
      softenPaint(this.inkPaint, this.cols, this.rows);
      softenPaint(this.stainPaint, this.cols, this.rows);
    }
  }

  composeInk(mode) {
    const { wobble, fiber, grain } = this.noise;
    const cover = this.inkField.values;
    const data = this.inkField.image.data;
    const sampler = this.inkSampler;
    for (let i = 0, j = 0; i < cover.length; i++, j += 4) {
      const coverage = cover[i];
      if (coverage < 0.01) {
        data[j + 3] = 0;
        continue;
      }
      const threshold = mode.threshold + wobble[i] * mode.wobble;
      const edge = smoothstep(threshold - 0.05, threshold + 0.05, coverage);
      const feather =
        smoothstep(threshold - mode.feather, threshold, coverage) * fiber[i] * mode.featherAmount;
      // Ink pools and dries darker just inside the edge.
      const rim = edge * (1 - smoothstep(threshold + 0.02, threshold + 0.3, coverage));
      const tone = Math.min(1, this.toneSum[i] / coverage);
      let alpha = Math.max(edge, feather) * (0.62 + 0.38 * tone) * (0.94 + 0.06 * grain[i]);
      alpha = Math.min(1, alpha + rim * 0.18 * tone);
      if (alpha >= 0.004) sampler.sample(this.inkPaint, i);
      setInkPixel(data, j, alpha, sampler.color, !this.dark);
    }
    this.inkField.ctx.putImageData(this.inkField.image, 0, 0);
  }

  composeStains() {
    const stain = this.stainField.values;
    const data = this.stainField.image.data;
    const sampler = this.stainSampler;
    for (let i = 0, j = 0; i < stain.length; i++, j += 4) {
      if (stain[i] < 0.004) {
        data[j + 3] = 0;
        continue;
      }
      sampler.sample(this.stainPaint, i);
      // Uneven absorption gives the stain a mottled, watery look.
      // Stains glow on dark paper, so they are kept fainter there.
      const strength = Math.min(1, stain[i]) * (this.dark ? 0.35 : 1);
      setInkPixel(data, j, strength * (0.6 + 0.3 * this.stainNoise[i]), sampler.color, !this.dark);
    }
    this.stainField.ctx.putImageData(this.stainField.image, 0, 0);
  }
}

// Writes one pixel of ink in `color` ([r, g, b]). Thin dark ink gets a cool tint.
function setInkPixel(data, j, alpha, color, tinted) {
  if (alpha < 0.004) {
    data[j + 3] = 0;
    return;
  }
  const [red, green, blue] = color;
  const tint = tinted ? (1 - alpha) * (1 - (0.3 * red + 0.59 * green + 0.11 * blue) / 255) : 0;
  data[j] = red + THIN_TINT[0] * tint; // the canvas clamps to 0..255
  data[j + 1] = green + THIN_TINT[1] * tint;
  data[j + 2] = blue + THIN_TINT[2] * tint;
  data[j + 3] = alpha * 255;
}

// Adds a cell's color with the given weight to a paint array (see ColorSampler).
function addPaint(paint, i, color, weight) {
  paint[i * 4] = (color >> 16) * weight;
  paint[i * 4 + 1] = ((color >> 8) & 255) * weight;
  paint[i * 4 + 2] = (color & 255) * weight;
  paint[i * 4 + 3] = weight;
}

function setColor(rgb, color) {
  rgb[0] = color >> 16;
  rgb[1] = (color >> 8) & 255;
  rgb[2] = color & 255;
}

// A 1-2-1 blur of a paint array (4 values per cell) across and down, wrapping.
function softenPaint(paint, cols, rows) {
  const source = paint.slice();
  const across = (x, y) => (y * cols + ((x + cols) % cols)) * 4;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const [l, c, r] = [across(x - 1, y), across(x, y), across(x + 1, y)];
      for (let k = 0; k < 4; k++)
        paint[c + k] = (source[l + k] + 2 * source[c + k] + source[r + k]) / 4;
    }
  }
  source.set(paint);
  const down = (x, y) => (((y + rows) % rows) * cols + x) * 4;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const [u, c, d] = [down(x, y - 1), down(x, y), down(x, y + 1)];
      for (let k = 0; k < 4; k++)
        paint[c + k] = (source[u + k] + 2 * source[c + k] + source[d + k]) / 4;
    }
  }
}

// Finds the ink color at a field pixel by blending the colors of the four nearest
// cells, each by how much ink it has. Neighboring inks mix smoothly this way, without
// blurring three more color channels at full resolution.
class ColorSampler {
  constructor(cols, rows, pixelsPerCell) {
    this.width = cols * pixelsPerCell;
    this.color = [0, 0, 0];
    this.single = false;
    // Per field column and row: the two nearest cells and how far it is between them.
    const axis = (cells) => {
      const near = new Int32Array(cells * pixelsPerCell * 2);
      const blend = new Float32Array(cells * pixelsPerCell);
      for (let p = 0; p < blend.length; p++) {
        const position = (p + 0.5) / pixelsPerCell - 0.5;
        const first = Math.floor(position);
        near[p * 2] = (first + cells) % cells;
        near[p * 2 + 1] = (first + 1) % cells;
        blend[p] = position - first;
      }
      return { near, blend };
    };
    this.cols = cols;
    this.x = axis(cols);
    this.y = axis(rows);
  }

  // With one color on the whole board, sample() just keeps it. -1 turns blending on.
  useSingleColor(color) {
    this.single = color >= 0;
    if (this.single) setColor(this.color, color);
  }

  // Sets this.color for pixel i from `paint`.
  sample(paint, i) {
    if (this.single) return;
    const px = i % this.width;
    const py = (i - px) / this.width;
    const fx = this.x.blend[px];
    const fy = this.y.blend[py];
    const top = this.y.near[py * 2] * this.cols;
    const left = this.x.near[px * 2];
    const bottom = this.y.near[py * 2 + 1] * this.cols;
    const right = this.x.near[px * 2 + 1];
    // Bilinear blend of the four corners, written out to avoid allocating per pixel.
    const a = (top + left) * 4;
    const b = (top + right) * 4;
    const c = (bottom + left) * 4;
    const d = (bottom + right) * 4;
    const wa = (1 - fx) * (1 - fy);
    const wb = fx * (1 - fy);
    const wc = (1 - fx) * fy;
    const wd = fx * fy;
    const red = paint[a] * wa + paint[b] * wb + paint[c] * wc + paint[d] * wd;
    const green = paint[a + 1] * wa + paint[b + 1] * wb + paint[c + 1] * wc + paint[d + 1] * wd;
    const blue = paint[a + 2] * wa + paint[b + 2] * wb + paint[c + 2] * wc + paint[d + 2] * wd;
    const weight = paint[a + 3] * wa + paint[b + 3] * wb + paint[c + 3] * wc + paint[d + 3] * wd;
    if (weight < 1e-4) {
      setColor(this.color, DEFAULT_INK);
      return;
    }
    this.color[0] = red / weight;
    this.color[1] = green / weight;
    this.color[2] = blue / weight;
  }
}

// A grid of float values at `pixelsPerCell`, with a canvas to show it.
// It remembers which rows of cells have ink, so blurring can skip empty paper.
class Field {
  constructor() {
    this.canvas = document.createElement("canvas");
    this.ctx = this.canvas.getContext("2d");
  }

  resize(cols, rows, pixelsPerCell) {
    this.pixelsPerCell = pixelsPerCell;
    this.rows = rows;
    this.width = cols * pixelsPerCell;
    this.height = rows * pixelsPerCell;
    this.values = new Float32Array(this.width * this.height);
    this.scratch = new Float32Array(this.width * this.height);
    this.inkedRows = new Uint8Array(rows);
    this.ranges = [];
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.image = this.ctx.createImageData(this.width, this.height);
  }

  clear() {
    this.values.fill(0);
    this.inkedRows.fill(0);
  }

  // Sets a square to `value` (keeping anything stronger), wrapping at the edges.
  // When `tones` is given, the square's tone is written there too.
  fillSquare(tones, left, top, size, value, tone) {
    const x0 = Math.round(left);
    const y0 = Math.round(top);
    const x1 = Math.round(left + size);
    const y1 = Math.round(top + size);
    for (let y = y0; y < y1; y++) {
      const wrappedY = ((y % this.height) + this.height) % this.height;
      this.inkedRows[Math.floor(wrappedY / this.pixelsPerCell)] = 1;
      const row = wrappedY * this.width;
      for (let x = x0; x < x1; x++) {
        const i = row + (((x % this.width) + this.width) % this.width);
        if (value > this.values[i]) this.values[i] = value;
        if (tones && tone * value > tones[i]) tones[i] = tone * value;
      }
    }
  }

  // A tapering line of squares from the tail (thin) to the head (full size).
  stroke(tones, tailX, tailY, headX, headY, size, value, tone) {
    const steps = Math.abs(headX - tailX) + Math.abs(headY - tailY) < 1 ? 0 : STROKE_STEPS;
    for (let k = 0; k <= steps; k++) {
      const t = steps ? k / steps : 1;
      const s = size * (0.55 + 0.45 * t);
      const x = tailX + (headX - tailX) * t + (size - s) / 2;
      const y = tailY + (headY - tailY) * t + (size - s) / 2;
      this.fillSquare(tones, x, y, s, value * (0.8 + 0.2 * t), tone);
    }
  }

  // Finds the bands of pixel rows that ink can reach after blurring by `reach` pixels.
  // Everything outside them stays empty paper and is skipped.
  findRanges(reach) {
    const margin = Math.ceil(reach / this.pixelsPerCell) + 1;
    const near = new Uint8Array(this.rows);
    for (let row = 0; row < this.rows; row++) {
      if (!this.inkedRows[row]) continue;
      for (let k = -margin; k <= margin; k++) near[(row + k + this.rows) % this.rows] = 1;
    }
    this.ranges = [];
    for (let row = 0; row < this.rows; row++) {
      if (!near[row]) continue;
      const start = row;
      while (row < this.rows && near[row]) row++;
      this.ranges.push([start * this.pixelsPerCell, row * this.pixelsPerCell]);
    }
  }

  // Repeated box blurs approximate a Gaussian blur. Wraps around the edges.
  blur(values, radius, passes) {
    this.scratch.fill(0);
    for (let pass = 0; pass < passes; pass++) {
      for (const [y0, y1] of this.ranges) {
        blurRows(values, this.scratch, this.width, y0, y1, radius);
      }
      for (const [y0, y1] of this.ranges) {
        blurColumns(this.scratch, values, this.width, this.height, y0, y1, radius);
      }
    }
  }
}

function blurRows(source, target, width, y0, y1, radius) {
  const scale = 1 / (radius * 2 + 1);
  for (let y = y0; y < y1; y++) {
    const row = y * width;
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += source[row + ((k + width) % width)];
    for (let x = 0; x < width; x++) {
      target[row + x] = sum * scale;
      let add = x + radius + 1;
      if (add >= width) add -= width;
      let remove = x - radius;
      if (remove < 0) remove += width;
      sum += source[row + add] - source[row + remove];
    }
  }
}

// Walks the rows y0..y1 in order, keeping one running sum per column. This is the
// same blur as blurRows turned sideways, but reads memory in order, which is
// several times faster than walking down each column.
function blurColumns(source, target, width, height, y0, y1, radius) {
  const scale = 1 / (radius * 2 + 1);
  const sums = new Float32Array(width);
  for (let k = -radius; k <= radius; k++) {
    const row = ((((y0 + k) % height) + height) % height) * width;
    for (let x = 0; x < width; x++) sums[x] += source[row + x];
  }
  for (let y = y0; y < y1; y++) {
    const row = y * width;
    let add = y + radius + 1;
    if (add >= height) add -= height;
    let remove = y - radius;
    if (remove < 0) remove += height;
    const addRow = add * width;
    const removeRow = remove * width;
    for (let x = 0; x < width; x++) {
      target[row + x] = sums[x] * scale;
      sums[x] += source[addRow + x] - source[removeRow + x];
    }
  }
}

function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
