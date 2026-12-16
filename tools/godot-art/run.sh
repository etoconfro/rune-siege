#!/bin/sh
# Выгрузка рисунков браузерной версии в godot/art/ (поле, башни, лес, текстуры эффектов).
# 1) этот скрипт поднимает приёмник на 127.0.0.1:8765;
# 2) в браузере открыть игру (pnpm dev) и в консоли выполнить:
#      (await import('/tools/godot-art/export.ts')).run()
# 3) Ctrl+C — остановить приёмник. Потом: pnpm godot:test.
cd "$(dirname "$0")" || exit 1
echo "Приёмник ждёт файлы. Откройте http://localhost:5173 и выполните в консоли:"
echo "  (await import('/tools/godot-art/export.ts')).run()"
exec python3 receiver.py 8765
