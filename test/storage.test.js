import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeBoard, decodeBoard, listSaves, addSave, deleteSave } from "../src/storage.js";

function memoryStorage({ quota = Infinity } = {}) {
  const items = new Map();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      if (value.length > quota) throw new Error("QuotaExceededError");
      items.set(key, value);
    },
  };
}

test("a board survives encoding and decoding", async () => {
  const ages = Uint16Array.from([0, 1, 300, 4, 0, 0]);
  const stains = Uint8Array.from([0, 10, 0, 255, 77, 0]);
  const colors = Uint32Array.from([0, 0xa8261e, 0xfffcf4, 0x123456, 0, 0]);
  const encoded = await encodeBoard({
    cols: 3,
    rows: 2,
    ages,
    colors,
    stains,
    generation: 42,
    artMode: true,
  });
  const decoded = await decodeBoard(JSON.parse(JSON.stringify(encoded)));
  assert.deepEqual([...decoded.ages], [0, 1, 255, 4, 0, 0]); // ages are capped at 255
  assert.deepEqual([...decoded.stains], [...stains]);
  assert.deepEqual([...decoded.colors], [...colors]);
  assert.equal(decoded.generation, 42);
  assert.equal(decoded.artMode, true);
  assert.deepEqual([decoded.cols, decoded.rows], [3, 2]);
});

test("boards saved before ink colors load in black", async () => {
  // The old format: one age byte and one stain byte per cell, deflated, in base64.
  const old = Uint8Array.from([1, 0, 0, 0, 0, 200]);
  const stream = new Blob([old]).stream().pipeThrough(new CompressionStream("deflate"));
  const data = Buffer.from(await new Response(stream).arrayBuffer()).toString("base64");
  const decoded = await decodeBoard({ cols: 3, rows: 1, generation: 0, artMode: false, data });
  assert.deepEqual([...decoded.ages], [1, 0, 0]);
  assert.deepEqual([...decoded.stains], [0, 0, 200]);
  assert.deepEqual([...decoded.colors], [0x0e0e12, 0x0e0e12, 0x0e0e12]);
});

test("saves are listed newest first and can be deleted", () => {
  const storage = memoryStorage();
  const first = addSave({ name: "first", thumbnail: "", board: {} }, storage);
  const second = addSave({ name: "second", thumbnail: "", board: {} }, storage);
  assert.deepEqual(
    listSaves(storage).map((s) => s.name),
    ["second", "first"],
  );
  deleteSave(first.id, storage);
  assert.deepEqual(
    listSaves(storage).map((s) => s.id),
    [second.id],
  );
});

test("a full storage gives a clear error and keeps existing saves", () => {
  const storage = memoryStorage({ quota: 200 });
  addSave({ name: "kept", thumbnail: "", board: {} }, storage);
  assert.throws(
    () => addSave({ name: "big", thumbnail: "x".repeat(500), board: {} }, storage),
    /Not enough browser storage/,
  );
  assert.deepEqual(
    listSaves(storage).map((s) => s.name),
    ["kept"],
  );
});

test("damaged saved data is reported, not overwritten", () => {
  const storage = memoryStorage();
  storage.setItem("ink-game-of-life.saves", "{not json");
  assert.throws(() => addSave({ name: "new", thumbnail: "", board: {} }, storage), /damaged/);
  assert.equal(storage.getItem("ink-game-of-life.saves"), "{not json");
});
