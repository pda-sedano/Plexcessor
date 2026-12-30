#!/bin/bash
# Builds the Rust part of the game for this computer. Run it after every change in rust/. Needs only Rust, not Godot.
#   ./tools/build.sh
set -e
cd "$(dirname "$0")/../rust"
cargo build --release --locked -p plexcore
mkdir -p ../bin
case "$(uname -s)" in
	Darwin) lib=libplexcore.dylib ;;
	Linux) lib=libplexcore.so ;;
	*) lib=plexcore.dll ;;
esac
# Copy beside the old one and swap, because macOS can stop a running program whose library is overwritten in place.
cp "target/release/$lib" "../bin/$lib.new"
mv -f "../bin/$lib.new" "../bin/$lib"
echo "Built bin/$lib"
