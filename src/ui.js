// Seal-stamp controls, menus and messages. Controls fade out when the mouse rests.

import { patternCells } from "./life.js";
import { PAPERS } from "./paper.js";

const IDLE_MS = 3000;

const ICONS = {
  play: '<path d="M8.5 5.2c3.7 2 7.1 4.3 10.2 6.8-3.1 2.3-6.5 4.5-10.2 6.6-.5-4.4-.5-9 0-13.4z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8.5 5.5c.2 4.4.1 8.7 0 13M15.5 5.5c-.1 4.3 0 8.7.1 13" stroke-width="3.2"/>',
  step: '<path d="M5.5 6c2.8 1.8 5.3 3.8 7.6 6-2.3 2.1-4.8 4.1-7.6 6z" fill="currentColor" stroke="none"/><path d="M17.5 5.5c.2 4.3.1 8.7 0 13" stroke-width="2.6"/>',
  slower: '<path d="M12 6.5 6.5 12l5.5 5.5M18 6.5 12.5 12l5.5 5.5"/>',
  faster: '<path d="M6 6.5l5.5 5.5L6 17.5M12 6.5l5.5 5.5-5.5 5.5"/>',
  random:
    '<path d="M5.5 4.8c4.4-.3 8.8-.3 13.4 0 .4 4.8.3 9.5 0 14.4-4.6.4-9 .3-13.4 0-.4-4.8-.4-9.6 0-14.4z"/><circle cx="9" cy="9" r="1.3" fill="currentColor"/><circle cx="15" cy="9" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="9" cy="15" r="1.3" fill="currentColor"/><circle cx="15" cy="15" r="1.3" fill="currentColor"/>',
  clear:
    '<path d="M14.5 4.5l5 5-8.8 8.8H6l-2-2a1.4 1.4 0 0 1 0-2z"/><path d="M8.8 10.2l5 5"/><path d="M12 19.6h8"/>',
  patterns:
    '<circle cx="12" cy="6" r="2.1" fill="currentColor"/><circle cx="18" cy="12" r="2.1" fill="currentColor"/><circle cx="6" cy="18" r="2.1" fill="currentColor"/><circle cx="12" cy="18" r="2.1" fill="currentColor"/><circle cx="18" cy="18" r="2.1" fill="currentColor"/>',
  saves: '<path d="M5 6.5c4.7-.3 9.3-.2 14 0M5 12c4.6.2 9.3.2 14 0M5 17.5c3.4-.2 6.7-.2 10 0"/>',
  save: '<path d="M12 4c-.2 3.7-.1 7.3 0 11M7.5 10.8 12 15.2l4.5-4.4M5 19.6c4.6-.3 9.3-.3 14 0"/>',
  image:
    '<path d="M4.3 5.2c5.2-.4 10.3-.4 15.4 0 .3 4.5.3 9 0 13.6-5.1.4-10.2.4-15.4 0-.4-4.6-.4-9.1 0-13.6z"/><path d="M4.5 16.2l4.8-4.7 3.8 3.6 2-2 4.4 4.4"/><circle cx="15.5" cy="9.3" r="1.5" fill="currentColor"/>',
  paper:
    '<path d="M6 3.8c3.4-.2 6.6-.2 9.6 0l3.4 3.6c.2 4.3.2 8.5 0 12.8-4.3.3-8.6.3-13 0-.3-5.5-.3-10.9 0-16.4z"/><path d="M15.4 4v3.6h3.4"/>',
  size: '<path d="M4.5 4.6c5-.3 10-.3 15 0 .3 4.9.3 9.9 0 14.8-5 .3-10 .3-15 0-.3-4.9-.3-9.9 0-14.8z"/><path d="M9.5 4.8c-.2 4.8-.2 9.6 0 14.4M14.5 4.8c.2 4.8.2 9.6 0 14.4M4.7 9.6c4.9-.2 9.8-.2 14.6 0M4.7 14.4c4.9.2 9.8.2 14.6 0"/>',
  brush:
    '<path d="M19.6 4.4c-2.8 3.2-5.6 6-8.4 8.6"/><path d="M11.2 13c-2.9-.6-5 1.3-5 3.9 0 1.5-.8 2.4-2.2 2.7 3.6 1.6 8.3.6 8.3-3.6"/>',
};

// A drop of each ink, outlined so red still shows on the red seal.
const DROP = "M12 3.6c2.9 4 5.6 7.4 5.6 10.6a5.6 5.6 0 0 1-11.2 0c0-3.2 2.7-6.6 5.6-10.6z";
PAPERS.forEach((set, p) =>
  set.inks.forEach(({ color }, i) => {
    const fill = `#${color.toString(16).padStart(6, "0")}`;
    ICONS[`ink-${p}-${i}`] = `<path d="${DROP}" fill="${fill}" stroke-width="1.8"/>`;
  }),
);

// Short forms that fit in the corner of a seal.
const KEY_BADGES = { Space: "␣", "Ctrl+S": "^S" };

const icon = (name) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;

// actions: [{ id, icon, label, key, run }]
export function createControls(actions) {
  const controls = document.getElementById("controls");
  const seals = controls.querySelector(".seals");
  const status = controls.querySelector(".status");
  const menu = document.getElementById("menu");
  const toastElement = document.getElementById("toast");
  const buttons = {};

  for (const action of actions) {
    const button = document.createElement("button");
    button.className = "seal";
    button.type = "button";
    // Each seal is pressed into the paper at a slightly different angle.
    button.style.setProperty("--tilt", `${(Math.random() * 6 - 3).toFixed(1)}deg`);
    button.addEventListener("click", () => action.run());
    seals.append(button);
    buttons[action.id] = button;
    setLook(action.id, action.icon, action.label, action.key);
  }

  function setLook(id, iconName, label, key) {
    const button = buttons[id];
    button.innerHTML = icon(iconName);
    const badge = document.createElement("span");
    badge.className = "key";
    badge.setAttribute("aria-hidden", "true");
    badge.textContent = KEY_BADGES[key] ?? key;
    button.append(badge);
    button.setAttribute("aria-label", label);
    button.setAttribute(
      "aria-keyshortcuts",
      key.replace("⌘", "Meta+").replace("Ctrl+", "Control+"),
    );
    button.title = `${label} (${key})`;
  }

  let idleTimer;
  function wake() {
    document.body.classList.remove("idle");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function sleepIfUnused() {
      if (!menu.hidden || controls.matches(":hover, :focus-within")) {
        idleTimer = setTimeout(sleepIfUnused, IDLE_MS);
      } else {
        document.body.classList.add("idle");
      }
    }, IDLE_MS);
  }
  for (const type of ["pointermove", "pointerdown", "keydown"]) {
    window.addEventListener(type, wake, { passive: true });
  }
  wake();

  let toastTimer;
  function toast(message, { error = false } = {}) {
    toastElement.textContent = message;
    toastElement.classList.toggle("error", error);
    toastElement.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastElement.classList.remove("visible"), error ? 6000 : 2200);
  }

  function openMenu(title, items) {
    menu.innerHTML = "";
    const heading = document.createElement("h2");
    heading.textContent = title;
    menu.append(heading, ...items);
    menu.hidden = false;
    menu.querySelector("button")?.focus();
  }

  function closeMenu() {
    menu.hidden = true;
  }

  return {
    wake,
    toast,
    closeMenu,
    isMenuOpen: () => !menu.hidden,
    setStatus: (text) => {
      if (status.textContent !== text) status.textContent = text;
    },
    setPressed: (id, pressed) => buttons[id].setAttribute("aria-pressed", String(pressed)),
    setLook,

    showPatterns(patterns, onPick) {
      const items = patterns.map((pattern) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "menu-item";
        button.innerHTML = patternPreview(pattern);
        button.append(pattern.name);
        button.addEventListener("click", () => {
          closeMenu();
          onPick(pattern);
        });
        return button;
      });
      openMenu("Patterns", items);
    },

    showSaves(saves, { onLoad, onDelete }) {
      if (saves.length === 0) {
        const empty = document.createElement("p");
        empty.className = "empty";
        empty.textContent = "No saved boards yet. Press Ctrl+S or ⌘S to save one.";
        openMenu("Saved boards", [empty]);
        return;
      }
      const items = saves.map((save) => {
        const row = document.createElement("div");
        row.className = "save-row";
        const load = document.createElement("button");
        load.type = "button";
        load.className = "menu-item";
        const thumbnail = document.createElement("img");
        thumbnail.src = save.thumbnail;
        thumbnail.alt = "";
        const text = document.createElement("span");
        text.className = "save-text";
        const name = document.createElement("span");
        name.textContent = save.name;
        const date = document.createElement("small");
        date.textContent = new Date(save.savedAt).toLocaleString();
        text.append(name, date);
        load.append(thumbnail, text);
        load.addEventListener("click", () => onLoad(save));
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "delete";
        remove.textContent = "×";
        remove.setAttribute("aria-label", `Delete ${save.name}`);
        remove.title = "Delete";
        remove.addEventListener("click", () => onDelete(save));
        row.append(load, remove);
        return row;
      });
      openMenu("Saved boards", items);
    },
  };
}

function patternPreview(pattern) {
  const cells = patternCells(pattern);
  const xs = cells.map(([x]) => x);
  const ys = cells.map(([, y]) => y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const size = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY) + 1;
  const squares = cells
    .map(([x, y]) => `<rect x="${x - minX}" y="${y - minY}" width="1" height="1" rx="0.3"/>`)
    .join("");
  return `<svg class="preview" viewBox="-0.5 -0.5 ${size + 1} ${size + 1}" aria-hidden="true">${squares}</svg>`;
}
