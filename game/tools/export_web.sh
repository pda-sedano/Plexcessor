#!/bin/bash
# Exports the web version to build/web. README.md lists what to install first.
#   GODOT=/Applications/Godot.app/Contents/MacOS/Godot ./tools/export_web.sh
set -e
cd "$(dirname "$0")/.."
godot="${GODOT:-godot}"
nightly=nightly-2026-12-29            # tested with this one, and with Emscripten 6.0.12, which Godot 4.8 was built with
command -v emcc >/dev/null || { echo "emcc not found. Activate Emscripten 6.0.12 first (see README.md)."; exit 1; }
(cd rust && cargo "+$nightly" build --release --locked -p plexcore --features web \
	--config 'profile.release.panic="abort"' --config 'profile.release.lto="fat"' --config 'profile.release.codegen-units=1' \
	-Zbuild-std=std,panic_abort --target wasm32-unknown-emscripten --target-dir target/web)
mkdir -p bin build/web && touch build/.gdignore
cp rust/target/web/wasm32-unknown-emscripten/release/plexcore.wasm bin/plexcore.wasm
"$godot" --headless --path . --import
"$godot" --headless --path . --export-release Web build/web/index.html
echo "Exported to build/web. To play it: python3 -m http.server -d build/web, then open http://localhost:8000"
