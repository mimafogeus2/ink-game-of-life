# Ink Game of Life

Conway's Game of Life painted as East Asian ink on rice paper. Living cells merge into ink blots; dead cells sink into the paper and leave fading stains.

## Run

```sh
npm start   # serves on http://localhost:8000
```

No build step and no runtime dependencies. Any static file server works.

## Controls

| Action               | Mouse / touch                         | Key         |
| -------------------- | ------------------------------------- | ----------- |
| Paint cells          | Left-drag / one-finger drag           |             |
| Erase cells          | Right-drag or Shift-drag / long-press |             |
| Play / pause         | Seal                                  | Space       |
| Step one generation  | Seal                                  | S           |
| Slower / faster      | Seals                                 | [ / ]       |
| Scatter random cells | Seal                                  | R           |
| Clear the paper      | Seal                                  | C           |
| Place a pattern      | Seal, then click on the paper         | Esc cancels |
| Loose art mode       | Seal                                  | A           |
| Save board           | Seal                                  | Ctrl/⌘+S    |
| Saved boards         | Seal                                  |             |
| Download as PNG      | Seal                                  | P           |

Controls fade out after 3 seconds without mouse movement. Saved boards live in this browser's localStorage.

## Screen saver

Add `?saver` to the address (for example `index.html?saver`) for a hands-off version: loose art mode, no controls or input, and every 150 generations a few random patches of cells are sprinkled on the paper.

On macOS it can run as a screen saver with [WebViewScreenSaver](https://github.com/liquidx/webviewscreensaver):

1. `brew install --cask webviewscreensaver`
2. System Settings → Screen Saver → WebViewScreenSaver (under "Other") → Options, and set the address to the hosted page with `?saver` at the end.
3. To show it while locked: System Settings → Lock Screen → "Require password after screen saver begins or display is turned off" → Immediately.

## Code

- `src/life.js`: game rules on a wrapping grid, patterns
- `src/ink.js`: ink rendering (blur + threshold blots, stains)
- `src/paper.js`: paper texture and noise maps
- `src/ui.js`: seal controls, menus, messages
- `src/storage.js`: saved boards
- `src/main.js`: state, input and the frame loop

```sh
npm test       # game rules and save format
npm run lint   # ESLint + Prettier check
npm run format # Prettier
```
