#!/bin/sh
# Копирует общие данные и модели из браузерной версии в проект Godot.
# Править JSON и модели — только в src/data и public/, копии в godot/ не трогать.
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
rm -rf "$ROOT/godot/data" "$ROOT/godot/assets"
mkdir -p "$ROOT/godot/data" "$ROOT/godot/assets"
cp "$ROOT"/src/data/*.json "$ROOT/godot/data/"
cp -R "$ROOT/public/models" "$ROOT/public/sounds" "$ROOT/public/cards" "$ROOT/public/ui" "$ROOT/godot/assets/"
echo "godot/: данные и модели обновлены"
