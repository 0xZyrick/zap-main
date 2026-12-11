#!/bin/bash
# Usage: scripts/build-player.sh path/to/character   (the unzipped pack: BasePlayerWithSkin.fbx + "without skin" clips)
# Needs FBX2glTF on PATH (https://github.com/facebookincubator/FBX2glTF/releases).
set -e; SRC="${1:-character}"; TMP="$(mktemp -d)"; mkdir -p "$TMP/clips"
FBX2glTF --binary --input "$SRC/BasePlayerWithSkin.fbx" --output "$TMP/base" >/dev/null 2>&1
for f in "$SRC/without skin/"*.fbx; do n=$(basename "$f" .fbx | tr ' ' '_'); FBX2glTF --binary --input "$f" --output "$TMP/clips/$n" >/dev/null 2>&1; done
node scripts/build-player.mjs "$TMP/base.glb" "$TMP/clips" public/models/remy.glb
