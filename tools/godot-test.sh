#!/bin/sh
# Тесты Godot без окна. Падает и на проваленной проверке, и на ошибке в скрипте.
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GODOT="${GODOT:-/Applications/Godot.app/Contents/MacOS/Godot}"
sh "$ROOT/tools/sync-godot-data.sh"
"$GODOT" --headless --path "$ROOT/godot" --import >/dev/null 2>&1 || true
OUT="$("$GODOT" --headless --path "$ROOT/godot" -s tests/run.gd 2>&1)" && CODE=0 || CODE=$?
echo "$OUT" | grep -v "^$"
if echo "$OUT" | grep -q "SCRIPT ERROR"; then echo "Ошибка в скрипте Godot"; exit 1; fi
exit $CODE
