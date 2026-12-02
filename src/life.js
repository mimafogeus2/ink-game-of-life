// Pure Game of Life rules on a wrapping (toroidal) grid.
// A grid is a Uint16Array of ages: 0 = dead, n = alive for n generations.
// Ink colors are a Uint32Array of packed 0xRRGGBB values, one per cell. A dead cell
// keeps the color of its last ink, which its stain still shows.

export const MAX_AGE = 65535;

export const INKS = {
  black: 0x0e0e12,
  red: 0xa8261e,
};

export function createGrid(cols, rows) {
  return new Uint16Array(cols * rows);
}

// When `colors` is given, each newborn cell gets the average color of its parents.
// That is safe to do in place: parents are alive, so they are never newborn.
export function step(ages, cols, rows, colors = null) {
  const next = new Uint16Array(ages.length);
  for (let y = 0; y < rows; y++) {
    const up = ((y - 1 + rows) % rows) * cols;
    const mid = y * cols;
    const down = ((y + 1) % rows) * cols;
    for (let x = 0; x < cols; x++) {
      const left = (x - 1 + cols) % cols;
      const right = (x + 1) % cols;
      const neighbors =
        (ages[up + left] > 0) +
        (ages[up + x] > 0) +
        (ages[up + right] > 0) +
        (ages[mid + left] > 0) +
        (ages[mid + right] > 0) +
        (ages[down + left] > 0) +
        (ages[down + x] > 0) +
        (ages[down + right] > 0);
      const age = ages[mid + x];
      if (age > 0 && (neighbors === 2 || neighbors === 3)) {
        next[mid + x] = Math.min(age + 1, MAX_AGE);
      } else if (age === 0 && neighbors === 3) {
        next[mid + x] = 1;
        if (colors) {
          const around = [up + left, up + x, up + right, mid + left];
          around.push(mid + right, down + left, down + x, down + right);
          colors[mid + x] = mixColors(around.filter((j) => ages[j] > 0).map((j) => colors[j]));
        }
      }
    }
  }
  return next;
}

export function mixColors(colors) {
  let red = 0;
  let green = 0;
  let blue = 0;
  for (const color of colors) {
    red += color >> 16;
    green += (color >> 8) & 255;
    blue += color & 255;
  }
  const average = (sum) => Math.round(sum / colors.length);
  return (average(red) << 16) | (average(green) << 8) | average(blue);
}

// Copies a grid of any typed array into a new size, keeping the top-left corner.
// Keeps the grid centered: it grows or is cropped equally on each side.
export function resizeGrid(values, cols, rows, newCols, newRows) {
  const resized = new values.constructor(newCols * newRows);
  const dx = Math.trunc((newCols - cols) / 2);
  const dy = Math.trunc((newRows - rows) / 2);
  for (let y = Math.max(0, -dy); y < Math.min(rows, newRows - dy); y++) {
    for (let x = Math.max(0, -dx); x < Math.min(cols, newCols - dx); x++) {
      resized[(y + dy) * newCols + x + dx] = values[y * cols + x];
    }
  }
  return resized;
}

export function wrapIndex(x, y, cols, rows) {
  return (((y % rows) + rows) % rows) * cols + (((x % cols) + cols) % cols);
}

// Brings dead cells to life with the given probability, in `ink` ({ colors, color })
// when given. Living cells stay as they are.
export function seedRandom(ages, density = 0.2, random = Math.random, ink = null) {
  for (let i = 0; i < ages.length; i++) {
    if (ages[i] === 0 && random() < density) bringToLife(ages, i, ink);
  }
}

// Places a pattern centered on (x, y), wrapping around the edges.
export function placePattern(ages, cols, rows, pattern, x, y, ink = null) {
  for (const [dx, dy] of patternCells(pattern)) {
    const i = wrapIndex(x + dx, y + dy, cols, rows);
    if (ages[i] === 0) bringToLife(ages, i, ink);
  }
}

export function bringToLife(ages, i, ink = null) {
  ages[i] = 1;
  if (ink) ink.colors[i] = ink.color;
}

// Cell offsets of a pattern, relative to its center.
export function patternCells(pattern) {
  const cells = [];
  const height = pattern.rows.length;
  const width = Math.max(...pattern.rows.map((row) => row.length));
  pattern.rows.forEach((row, y) => {
    [...row].forEach((char, x) => {
      if (char === "O") cells.push([x - Math.floor(width / 2), y - Math.floor(height / 2)]);
    });
  });
  return cells;
}

export const PATTERNS = [
  { name: "Glider", rows: [".O.", "..O", "OOO"] },
  { name: "Blinker", rows: ["OOO"] },
  { name: "R-pentomino", rows: [".OO", "OO.", ".O."] },
  { name: "Acorn", rows: [".O.....", "...O...", "OO..OOO"] },
  {
    name: "Pulsar",
    rows: [
      "..OOO...OOO..",
      ".............",
      "O....O.O....O",
      "O....O.O....O",
      "O....O.O....O",
      "..OOO...OOO..",
      ".............",
      "..OOO...OOO..",
      "O....O.O....O",
      "O....O.O....O",
      "O....O.O....O",
      ".............",
      "..OOO...OOO..",
    ],
  },
  {
    name: "Glider gun",
    rows: [
      "........................O...........",
      "......................O.O...........",
      "............OO......OO............OO",
      "...........O...O....OO............OO",
      "OO........O.....O...OO..............",
      "OO........O...O.OO....O.O...........",
      "..........O.....O.......O...........",
      "...........O...O....................",
      "............OO......................",
    ],
  },
];
