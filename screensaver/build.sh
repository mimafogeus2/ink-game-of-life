#!/bin/bash
# Builds the Ink Life screen saver without an Xcode project.
#
#   ./build.sh            build "build/Ink Life.saver" (Apple Silicon + Intel)
#   ./build.sh test       run the game-rule tests
#   ./build.sh snapshot [seconds] [paper] [points per cell]   render build/snapshot.png, print timings
#   ./build.sh install    build and copy into ~/Library/Screen Savers
#   ./build.sh format     format the Swift code with swift-format
set -euo pipefail
cd "$(dirname "$0")"

BUILD=build
SAVER="$BUILD/Ink Life.saver"
FRAMEWORKS=(-framework AppKit -framework ScreenSaver -framework QuartzCore -framework CoreImage)

build() {
  rm -rf "$SAVER"
  mkdir -p "$SAVER/Contents/MacOS"
  cp Info.plist "$SAVER/Contents/"
  for arch in arm64 x86_64; do
    swiftc -O -module-name InkLife -target "$arch-apple-macos13" \
      -emit-library -Xlinker -bundle "${FRAMEWORKS[@]}" \
      Sources/*.swift -o "$BUILD/InkLife-$arch"
  done
  lipo -create "$BUILD/InkLife-arm64" "$BUILD/InkLife-x86_64" -output "$SAVER/Contents/MacOS/InkLife"
  rm "$BUILD/InkLife-arm64" "$BUILD/InkLife-x86_64"
  # Signed locally ("ad hoc"): built on this Mac, so Gatekeeper doesn't block it.
  codesign --force --sign - "$SAVER"
  echo "Built $SAVER"
}

case "${1:-build}" in
  build) build ;;
  test)
    mkdir -p "$BUILD"
    swiftc -O Sources/Life.swift Tests/main.swift -o "$BUILD/tests"
    "$BUILD/tests"
    ;;
  snapshot)
    mkdir -p "$BUILD"
    swiftc -O -module-name InkLife "${FRAMEWORKS[@]}" Sources/*.swift Tools/snapshot/main.swift -o "$BUILD/snapshot"
    "$BUILD/snapshot" "$BUILD/snapshot.png" "${2:-4}" "${@:3}"
    ;;
  install)
    build
    mkdir -p ~/Library/Screen\ Savers
    rm -rf ~/Library/Screen\ Savers/"Ink Life.saver"
    cp -R "$SAVER" ~/Library/Screen\ Savers/
    echo "Installed. Pick \"Ink Life\" in System Settings > Screen Saver (under Other)."
    ;;
  format) swift format --in-place --recursive Sources Tests Tools ;;
  *)
    echo "Unknown command: $1" >&2
    exit 1
    ;;
esac
