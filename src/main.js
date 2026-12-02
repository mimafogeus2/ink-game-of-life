import {
  createGrid,
  step,
  resizeGrid,
  seedRandom,
  placePattern,
  patternCells,
  wrapIndex,
  bringToLife,
  PATTERNS,
} from "./life.js";
import { InkLayer } from "./ink.js";
import { createPaperCanvas, PAPERS, recolor } from "./paper.js";
import { createControls } from "./ui.js";
import { encodeBoard, decodeBoard, listSaves, addSave, deleteSave } from "./storage.js";

// Screen pixels per cell. Smaller cells fit more of them: a larger board.
const BOARD_SIZES = [
  { name: "small", cell: 24 },
  { name: "medium", cell: 14 },
  { name: "large", cell: 8 },
];
const SPEEDS = [1, 2, 3, 5, 8, 12, 20]; // generations per second
const CLEAR_SECONDS = 1.5;
const LONG_PRESS_MS = 450;

const canvas = document.getElementById("board");
const ctx = canvas.getContext("2d");

const state = {
  cols: 0,
  rows: 0,
  ages: createGrid(0, 0),
  colors: new Uint32Array(0), // each cell's ink color, see life.js
  paper: 0, // index into PAPERS
  ink: 0, // index into the paper's inks, for painting, scattering and patterns
  size: 1, // index into BOARD_SIZES
  generation: 0,
  running: true,
  speedIndex: 3,
  dirty: false, // board changed since the last save or load
  placing: null, // pattern following the cursor, waiting for a click
  hover: null, // cell under the cursor
};
let ink;
let paper;
let offsetX = 0;
let offsetY = 0;

const isMac = navigator.platform.startsWith("Mac");
const controls = createControls([
  { id: "play", icon: "pause", label: "Pause", key: "Space", run: togglePlay },
  { id: "step", icon: "step", label: "Step one generation", key: "S", run: stepOnce },
  { id: "slower", icon: "slower", label: "Slower", key: "[", run: () => changeSpeed(-1) },
  { id: "faster", icon: "faster", label: "Faster", key: "]", run: () => changeSpeed(1) },
  { id: "random", icon: "random", label: "Scatter random cells", key: "R", run: scatter },
  { id: "clear", icon: "clear", label: "Clear the paper", key: "C", run: clear },
  { id: "patterns", icon: "patterns", label: "Place a pattern", key: "T", run: showPatterns },
  { id: "ink", icon: "ink-0-0", label: "Ink color: black", key: "I", run: nextInk },
  { id: "paper", icon: "paper", label: "Paper: Rice paper", key: "K", run: nextPaper },
  { id: "size", icon: "size", label: "Board size: medium", key: "B", run: nextSize },
  { id: "art", icon: "brush", label: "Loose art mode", key: "A", run: toggleArt },
  { id: "saves", icon: "saves", label: "Saved boards", key: "L", run: showSaves },
  { id: "save", icon: "save", label: "Save board", key: isMac ? "⌘S" : "Ctrl+S", run: save },
  { id: "image", icon: "image", label: "Download as image", key: "P", run: exportImage },
]);
controls.setPressed("art", false);

// --- Layout ---------------------------------------------------------------

function layout() {
  const dpr = window.devicePixelRatio || 1;
  const width = window.innerWidth;
  const height = window.innerHeight;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  paper = createPaperCanvas(canvas.width, canvas.height, PAPERS[state.paper]);

  const cell = BOARD_SIZES[state.size].cell;
  const cols = Math.max(8, Math.floor(width / cell));
  const rows = Math.max(8, Math.floor(height / cell));
  offsetX = Math.floor((width - cols * cell) / 2);
  offsetY = Math.floor((height - rows * cell) / 2);
  if (cols === state.cols && rows === state.rows) return;
  state.ages = resizeGrid(state.ages, state.cols, state.rows, cols, rows);
  state.colors = resizeGrid(state.colors, state.cols, state.rows, cols, rows);
  if (ink) ink.resize(cols, rows);
  else ink = new InkLayer(cols, rows);
  state.cols = cols;
  state.rows = rows;
}

let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(layout, 150);
});

// --- Actions --------------------------------------------------------------

function togglePlay() {
  state.running = !state.running;
  controls.setLook(
    "play",
    state.running ? "pause" : "play",
    state.running ? "Pause" : "Play",
    "Space",
  );
}

function stepOnce() {
  if (state.running) togglePlay();
  advance();
}

function advance() {
  state.ages = step(state.ages, state.cols, state.rows, state.colors);
  state.generation++;
  state.dirty = true;
}

function changeSpeed(delta) {
  state.speedIndex = Math.min(SPEEDS.length - 1, Math.max(0, state.speedIndex + delta));
  controls.toast(`${SPEEDS[state.speedIndex]} generations per second`);
}

// The current ink, in the form life.js takes it.
function brush() {
  return { colors: state.colors, color: PAPERS[state.paper].inks[state.ink].color };
}

function nextInk() {
  state.ink = (state.ink + 1) % PAPERS[state.paper].inks.length;
  showInk();
  const name = PAPERS[state.paper].inks[state.ink].name;
  controls.toast(`${name[0].toUpperCase()}${name.slice(1)} ink`);
}

function showInk() {
  const name = PAPERS[state.paper].inks[state.ink].name;
  controls.setLook("ink", `ink-${state.paper}-${state.ink}`, `Ink color: ${name}`, "I");
}

// Switches to the next paper set. Ink already on the board changes to the new
// set's inks, keeping how much of each ink it was mixed from.
function nextPaper() {
  const from = PAPERS[state.paper];
  state.paper = (state.paper + 1) % PAPERS.length;
  recolor(state.colors, from, PAPERS[state.paper]);
  usePaper();
  controls.toast(PAPERS[state.paper].name);
}

function usePaper() {
  const set = PAPERS[state.paper];
  paper = createPaperCanvas(canvas.width, canvas.height, set);
  ink.dark = Boolean(set.dark);
  document.documentElement.style.setProperty("--paper", set.paper);
  document.documentElement.classList.toggle("dark-paper", Boolean(set.dark));
  showInk();
  controls.setLook("paper", "paper", `Paper: ${set.name}`, "K");
}

// Changes the cell size. The board keeps its center; cells beyond the new edges are lost.
function nextSize() {
  state.size = (state.size + 1) % BOARD_SIZES.length;
  layout();
  const { name } = BOARD_SIZES[state.size];
  controls.setLook("size", "size", `Board size: ${name}`, "B");
  controls.toast(`${name[0].toUpperCase()}${name.slice(1)} board`);
}

function scatter() {
  seedRandom(state.ages, 0.18, Math.random, brush());
  state.dirty = true;
}

function clear() {
  state.ages.fill(0);
  ink.fadeAll(CLEAR_SECONDS);
  state.generation = 0;
  state.dirty = true;
}

function toggleArt() {
  ink.artMode = !ink.artMode;
  controls.setPressed("art", ink.artMode);
  controls.toast(ink.artMode ? "Loose art mode" : "Clear squares");
}

function showPatterns() {
  controls.showPatterns(PATTERNS, (pattern) => {
    state.placing = pattern;
    controls.toast(`Click to place the ${pattern.name.toLowerCase()} · Esc to cancel`);
  });
}

function savedBoards() {
  try {
    return listSaves();
  } catch (error) {
    controls.toast(error.message, { error: true });
    return null;
  }
}

function showSaves() {
  const saves = savedBoards();
  if (saves) controls.showSaves(saves, { onLoad: load, onDelete: remove });
}

async function save() {
  const name = window.prompt("Name this board", new Date().toLocaleString());
  if (name === null) return;
  try {
    const board = await encodeBoard({
      cols: state.cols,
      rows: state.rows,
      ages: state.ages,
      colors: state.colors,
      stains: ink.stainBytes(),
      generation: state.generation,
      artMode: ink.artMode,
      paper: PAPERS[state.paper].name,
    });
    addSave({ name: name.trim() || "Untitled", thumbnail: thumbnail(), board });
    state.dirty = false;
    controls.toast("Saved");
  } catch (error) {
    controls.toast(error.message, { error: true });
  }
}

async function load(saved) {
  if (
    state.dirty &&
    !window.confirm("This board has unsaved changes. Load anyway and lose them?")
  ) {
    return;
  }
  try {
    const board = await decodeBoard(saved.board);
    state.ages = resizeGrid(board.ages, board.cols, board.rows, state.cols, state.rows);
    state.colors = resizeGrid(board.colors, board.cols, board.rows, state.cols, state.rows);
    const savedOn = PAPERS.find((set) => set.name === board.paper) ?? PAPERS[0];
    recolor(state.colors, savedOn, PAPERS[state.paper]);
    ink.restore(resizeGrid(board.stains, board.cols, board.rows, state.cols, state.rows));
    ink.artMode = board.artMode;
    controls.setPressed("art", ink.artMode);
    state.generation = board.generation;
    state.dirty = false;
    controls.closeMenu();
    controls.toast(`Loaded “${saved.name}”`);
  } catch {
    controls.toast("This saved board couldn't be read.", { error: true });
  }
}

function remove(saved) {
  if (!window.confirm(`Delete “${saved.name}”? This can't be undone.`)) return;
  try {
    deleteSave(saved.id);
    showSaves();
  } catch (error) {
    controls.toast(error.message, { error: true });
  }
}

function thumbnail() {
  const small = document.createElement("canvas");
  small.width = 192;
  small.height = Math.round((192 * canvas.height) / canvas.width);
  small.getContext("2d").drawImage(canvas, 0, 0, small.width, small.height);
  return small.toDataURL("image/jpeg", 0.7);
}

function exportImage() {
  const copy = document.createElement("canvas");
  copy.width = canvas.width;
  copy.height = canvas.height;
  const copyCtx = copy.getContext("2d");
  copyCtx.drawImage(canvas, 0, 0);
  drawSignatureSeal(copyCtx, copy.width, copy.height, window.devicePixelRatio || 1);
  copy.toBlob((blob) => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `ink-life-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.png`;
    link.click();
    URL.revokeObjectURL(link.href);
  }, "image/png");
}

// A small red artist's seal with a glider in it, in the bottom-right corner.
function drawSignatureSeal(target, width, height, scale) {
  const size = 34 * scale;
  const x = width - size - 22 * scale;
  const y = height - size - 22 * scale;
  target.save();
  target.globalCompositeOperation = PAPERS[state.paper].dark ? "source-over" : "multiply";
  target.globalAlpha = 0.9;
  target.fillStyle = "#b03a2e";
  target.beginPath();
  target.roundRect(x, y, size, size, 4 * scale);
  target.fill();
  target.globalCompositeOperation = "source-over";
  target.fillStyle = "#f3eadb";
  const dot = size / 6;
  for (const [cx, cy] of [
    [1, 0],
    [2, 1],
    [0, 2],
    [1, 2],
    [2, 2],
  ]) {
    target.beginPath();
    target.roundRect(
      x + dot * (1.6 + cx * 1.05),
      y + dot * (1.6 + cy * 1.05),
      dot * 0.85,
      dot * 0.85,
      dot * 0.25,
    );
    target.fill();
  }
  target.restore();
}

// --- Drawing with the pointer ---------------------------------------------

function cellAt(event) {
  return {
    x: Math.floor((event.clientX - offsetX) / BOARD_SIZES[state.size].cell),
    y: Math.floor((event.clientY - offsetY) / BOARD_SIZES[state.size].cell),
  };
}

function setCell(x, y, alive) {
  const i = wrapIndex(x, y, state.cols, state.rows);
  if (alive && state.ages[i] === 0) bringToLife(state.ages, i, brush());
  if (!alive) state.ages[i] = 0;
  state.dirty = true;
}

// Fills every cell on the line between two cells, so fast strokes have no gaps.
function strokeLine(from, to, alive) {
  const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y), 1);
  for (let s = 0; s <= steps; s++) {
    setCell(
      Math.round(from.x + ((to.x - from.x) * s) / steps),
      Math.round(from.y + ((to.y - from.y) * s) / steps),
      alive,
    );
  }
}

let stroke = null; // { mode: "paint" | "erase" | "pending", last, timer }

canvas.addEventListener("contextmenu", (event) => event.preventDefault());

canvas.addEventListener("pointerdown", (event) => {
  if (controls.isMenuOpen()) controls.closeMenu();
  const cell = cellAt(event);
  if (state.placing) {
    placePattern(state.ages, state.cols, state.rows, state.placing, cell.x, cell.y, brush());
    state.placing = null;
    state.dirty = true;
    return;
  }
  canvas.setPointerCapture(event.pointerId);
  if (event.pointerType === "touch") {
    // Wait to see whether this is a drag (paint) or a long press (erase).
    stroke = { mode: "pending", last: cell };
    stroke.timer = setTimeout(() => {
      if (stroke?.mode !== "pending") return;
      stroke.mode = "erase";
      setCell(cell.x, cell.y, false);
      navigator.vibrate?.(20);
    }, LONG_PRESS_MS);
    return;
  }
  stroke = { mode: event.button === 2 || event.shiftKey ? "erase" : "paint", last: cell };
  setCell(cell.x, cell.y, stroke.mode === "paint");
});

canvas.addEventListener("pointermove", (event) => {
  const cell = cellAt(event);
  state.hover = cell;
  if (!stroke) return;
  if (cell.x === stroke.last.x && cell.y === stroke.last.y) return;
  if (stroke.mode === "pending") {
    clearTimeout(stroke.timer);
    stroke.mode = "paint";
  }
  strokeLine(stroke.last, cell, stroke.mode === "paint");
  stroke.last = cell;
});

function endStroke() {
  if (stroke?.mode === "pending") {
    clearTimeout(stroke.timer);
    setCell(stroke.last.x, stroke.last.y, true); // a tap paints one cell
  }
  stroke = null;
}
canvas.addEventListener("pointerup", endStroke);
canvas.addEventListener("pointercancel", () => {
  clearTimeout(stroke?.timer);
  stroke = null;
});
canvas.addEventListener("pointerleave", () => (state.hover = null));

// --- Keyboard -------------------------------------------------------------

window.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    save();
    return;
  }
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  // Space and Enter on a focused button already click it.
  if (event.target.closest?.("button") && (event.key === " " || event.key === "Enter")) return;

  const keyActions = {
    " ": togglePlay,
    s: stepOnce,
    c: clear,
    r: scatter,
    "[": () => changeSpeed(-1),
    "]": () => changeSpeed(1),
    p: exportImage,
    a: toggleArt,
    i: nextInk,
    k: nextPaper,
    b: nextSize,
    t: showPatterns,
    l: showSaves,
    Escape: () => {
      state.placing = null;
      controls.closeMenu();
    },
  };
  const action = keyActions[event.key.length === 1 ? event.key.toLowerCase() : event.key];
  if (!action) return;
  event.preventDefault();
  action();
});

// --- Frame loop -----------------------------------------------------------

let lastTime = performance.now();
let elapsed = 0;

function frame(now) {
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;

  if (state.running) {
    const interval = 1 / SPEEDS[state.speedIndex];
    elapsed += dt;
    for (let steps = 0; elapsed >= interval && steps < 3; steps++) {
      advance();
      elapsed -= interval;
    }
    elapsed = Math.min(elapsed, interval);
  }

  ink.update(state.ages, state.colors, dt, 1 / SPEEDS[state.speedIndex]);
  ink.render();
  const width = window.innerWidth;
  const height = window.innerHeight;
  ctx.drawImage(paper, 0, 0, width, height);
  const cell = BOARD_SIZES[state.size].cell;
  ink.draw(ctx, offsetX, offsetY, state.cols * cell, state.rows * cell);
  if (state.placing && state.hover) drawPatternGhost();

  controls.setStatus(`Generation ${state.generation} · ${SPEEDS[state.speedIndex]}/s`);
  requestAnimationFrame(frame);
}

function drawPatternGhost() {
  const cell = BOARD_SIZES[state.size].cell;
  ctx.fillStyle = PAPERS[state.paper].dark ? "rgba(240, 225, 190, 0.25)" : "rgba(30, 34, 44, 0.22)";
  for (const [dx, dy] of patternCells(state.placing)) {
    const x = (((state.hover.x + dx) % state.cols) + state.cols) % state.cols;
    const y = (((state.hover.y + dy) % state.rows) + state.rows) % state.rows;
    ctx.beginPath();
    ctx.roundRect(offsetX + x * cell + 1, offsetY + y * cell + 1, cell - 2, cell - 2, 3);
    ctx.fill();
  }
}

layout();
seedRandom(state.ages, 0.18, Math.random, brush());
requestAnimationFrame(frame);
