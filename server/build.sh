#!/bin/bash
# Makes the downloadable server zip. Usage: bash server/build.sh <output.zip>
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$here/.."
out="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
dir="$tmp/SlideStudio"
mkdir -p "$dir/app" "$dir/server"
(cd "$root" && cp -r index.html style.css manifest.json sw.js js icons LICENSE "$dir/app/")
rm -rf "$dir/app/icons/Old" "$dir"/app/icons/*.af
cp "$here/serve.pl" "$here/serve.ps1" "$dir/server/"
cp "$here/Start SlideStudio (Mac).command" "$dir/"
chmod +x "$dir/Start SlideStudio (Mac).command"
# Windows tools expect CRLF line ends.
for name in 'Start SlideStudio (Windows).bat' READ_ME_FIRST.txt; do
    sed 's/$/\r/' "$here/$name" > "$dir/$name"
done
rm -f "$out"
(cd "$tmp" && zip -qr -X "$out" SlideStudio)
