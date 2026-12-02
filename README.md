# Ink Game of Life

Conway's Game of Life painted as East Asian ink on rice paper. Living cells merge into ink blots; dead cells sink into the paper and leave fading stains.

## Run

```sh
npm start   # serves on http://localhost:8000
```

No build step and no runtime dependencies. Any static file server works.

## Controls

| Action               | Mouse / touch                         | Key            |
| -------------------- | ------------------------------------- | -------------- |
| Paint cells          | Left-drag / one-finger drag           |                |
| Erase cells          | Right-drag or Shift-drag / long-press |                |
| Play / pause         | Seal                                  | Space          |
| Step one generation  | Seal                                  | S              |
| Slower / faster      | Seals                                 | [ / ]          |
| Scatter random cells | Seal                                  | R              |
| Clear the paper      | Seal                                  | C              |
| Place a pattern      | Seal, then click on the paper         | T, Esc cancels |
| Ink color            | Seal (two inks per paper)             | I              |
| Paper and inks       | Seal                                  | K              |
| Board size           | Seal (small / medium / large)         | B              |
| Loose art mode       | Seal                                  | A              |
| Save board           | Seal                                  | Ctrl/⌘+S       |
| Saved boards         | Seal                                  | L              |
| Download as PNG      | Seal                                  | P              |

New cells take the average color of their three parents, so inks mix as the board runs. There are four papers, each with its own two inks: rice paper (black, red), indigo on white (indigo, rust), tea-stained paper (sepia, pine) and gold on black lacquer (gold, vermilion). Switching paper repaints the board in the new inks. Each seal shows its key in the lower right corner. Controls fade out after 3 seconds without mouse movement. Saved boards live in this browser's localStorage.

## Screen saver (macOS)

`screensaver/` has a native macOS screen saver with the same look (loose art mode), no controls, a random paper and zoom each time it starts, and a few random patches of that paper's two inks sprinkled on every 150 generations. It needs Xcode's command line tools.

```sh
screensaver/build.sh install   # build and copy to ~/Library/Screen Savers
screensaver/build.sh test      # game-rule tests
```

Then pick "Ink Life" in System Settings → Screen Saver (under "Other"). To show it while locked: System Settings → Lock Screen → "Require password after screen saver begins or display is turned off" → Immediately.

## Code

- `src/life.js`: game rules on a wrapping grid, patterns
- `src/ink.js`: ink rendering (blur + threshold blots, stains)
- `src/paper.js`: paper texture and noise maps
- `src/ui.js`: seal controls, menus, messages
- `src/storage.js`: saved boards
- `src/main.js`: state, input and the frame loop
- `screensaver/`: the macOS screen saver, a Swift port of the rules and ink rendering

```sh
npm test       # game rules and save format
npm run lint   # ESLint + Prettier check
npm run format # Prettier
```
