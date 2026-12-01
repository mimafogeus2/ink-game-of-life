// Pure Game of Life rules on a wrapping (toroidal) grid.
// A grid is a Uint16Array of ages: 0 = dead, n = alive for n generations.

export const MAX_AGE = 65535;

export function createGrid(cols, rows) {
  return new Uint16Array(cols * rows);
}

export function step(ages, cols, rows) {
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
      }
    }
  }
  return next;
}

// Copies a grid of any typed array into a new size, keeping the top-left corner.
export function resizeGrid(values, cols, rows, newCols, newRows) {
  const resized = new values.constructor(newCols * newRows);
  for (let y = 0; y < Math.min(rows, newRows); y++) {
    for (let x = 0; x < Math.min(cols, newCols); x++) {
      resized[y * newCols + x] = values[y * cols + x];
    }
  }
  return resized;
}

export function wrapIndex(x, y, cols, rows) {
  return (((y % rows) + rows) % rows) * cols + (((x % cols) + cols) % cols);
}

// Brings dead cells to life with the given probability. Living cells stay as they are.
export function seedRandom(ages, density = 0.2, random = Math.random) {
  for (let i = 0; i < ages.length; i++) {
    if (ages[i] === 0 && random() < density) ages[i] = 1;
  }
}

// Brings cells to life in a few random square patches, leaving the rest of the board alone.
export function sprinklePatches(
  ages,
  cols,
  rows,
  { patches, size, density },
  random = Math.random,
) {
  for (let p = 0; p < patches; p++) {
    const left = Math.floor(random() * cols);
    const top = Math.floor(random() * rows);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = wrapIndex(left + x, top + y, cols, rows);
        if (ages[i] === 0 && random() < density) ages[i] = 1;
      }
    }
  }
}

// Places a pattern centered on (x, y), wrapping around the edges.
export function placePattern(ages, cols, rows, pattern, x, y) {
  for (const [dx, dy] of patternCells(pattern)) {
    const i = wrapIndex(x + dx, y + dy, cols, rows);
    if (ages[i] === 0) ages[i] = 1;
  }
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
