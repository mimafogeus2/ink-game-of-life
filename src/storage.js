// Saved boards in localStorage. Each board is compressed, because it is mostly empty paper.

const KEY = "ink-game-of-life.saves";
const OLD_BOARD_INK = 0x0e0e12; // boards from before ink colors are black

// Bytes per cell, one section after another: age, stain, then red, green and blue
// ink. Boards saved before ink colors existed stop after the stains.
// `paper` is the name of the paper set the colors were painted for.
export async function encodeBoard({
  cols,
  rows,
  ages,
  colors,
  stains,
  generation,
  artMode,
  paper,
}) {
  const cells = cols * rows;
  const bytes = new Uint8Array(cells * 5);
  for (let i = 0; i < cells; i++) {
    bytes[i] = Math.min(ages[i], 255);
    bytes[cells * 2 + i] = colors[i] >> 16;
    bytes[cells * 3 + i] = (colors[i] >> 8) & 255;
    bytes[cells * 4 + i] = colors[i] & 255;
  }
  bytes.set(stains, cells);
  return { cols, rows, generation, artMode, paper, data: await compress(bytes) };
}

export async function decodeBoard(board) {
  const bytes = await decompress(board.data);
  const cells = board.cols * board.rows;
  const colors = new Uint32Array(cells).fill(OLD_BOARD_INK);
  if (bytes.length >= cells * 5) {
    for (let i = 0; i < cells; i++) {
      colors[i] = (bytes[cells * 2 + i] << 16) | (bytes[cells * 3 + i] << 8) | bytes[cells * 4 + i];
    }
  }
  return {
    cols: board.cols,
    rows: board.rows,
    generation: board.generation,
    artMode: board.artMode,
    paper: board.paper ?? "Rice paper", // older boards are all on rice paper
    ages: Uint16Array.from(bytes.subarray(0, cells)),
    stains: bytes.slice(cells, cells * 2),
    colors,
  };
}

// Throws if the stored list is unreadable, so a later save can't overwrite it.
export function listSaves(storage = localStorage) {
  const raw = storage.getItem(KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error("The saved boards in this browser are damaged and can't be read.");
  }
}

export function addSave({ name, thumbnail, board }, storage = localStorage) {
  const save = {
    id: crypto.randomUUID(),
    name,
    savedAt: new Date().toISOString(),
    thumbnail,
    board,
  };
  writeSaves([save, ...listSaves(storage)], storage);
  return save;
}

export function deleteSave(id, storage = localStorage) {
  writeSaves(
    listSaves(storage).filter((save) => save.id !== id),
    storage,
  );
}

function writeSaves(saves, storage) {
  try {
    storage.setItem(KEY, JSON.stringify(saves));
  } catch {
    throw new Error("Not enough browser storage to save. Delete some saved boards and try again.");
  }
}

async function compress(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"));
  return toBase64(new Uint8Array(await new Response(stream).arrayBuffer()));
}

async function decompress(base64) {
  const stream = new Blob([fromBase64(base64)])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function toBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function fromBase64(base64) {
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}
