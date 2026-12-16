"""Сборка звуков RUNE SIEGE из наборов CC0 (см. public/sounds/CREDITS.md).

Запуск: python3 tools/make-sounds.py <папка с распакованными наборами> public/sounds
Нужен ffmpeg с libmp3lame. Файлы wings, crank и golem-roar остаются из прошлой сборки
(tools/make-sounds.sh в истории git): их исходников в этих наборах нет. Звуки: моно MP3 128 кбит/с, тишина в начале срезана, громкость
выровнена по LUFS. Без жёсткого lowpass: старые звуки звучали глухо именно из-за него.
"""

import glob
import os
import subprocess
import sys

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)


def find(name):
    hits = [h for h in glob.glob(f"{SRC}/**/{name}*", recursive=True) if os.path.isfile(h) and not h.endswith(".zip")]
    if not hits:
        raise SystemExit("нет исходника " + name)
    return sorted(hits, key=len)[0]


def tail(dur):
    return f"afade=t=out:st={dur * 0.7:.3f}:d={dur * 0.3:.3f}"


def one(out, src, dur, lufs):
    af = f"silenceremove=start_periods=1:start_threshold=-50dB,atrim=0:{dur},{tail(dur)},loudnorm=I={lufs}:TP=-1:LRA=11"
    run(["-i", find(src), "-af", af, "-ac", "1"], out)


def mix(out, a, b, dur, lufs, gain_b=1.0):
    fc = (
        f"[0:a]aformat=channel_layouts=mono[a];[1:a]aformat=channel_layouts=mono,volume={gain_b}[b];"
        f"[a][b]amix=inputs=2:normalize=0,atrim=0:{dur},{tail(dur)},loudnorm=I={lufs}:TP=-1:LRA=11"
    )
    run(["-i", find(a), "-i", find(b), "-filter_complex", fc, "-ac", "1"], out)


def run(args, out):
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args, "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "128k", f"{OUT}/{out}.mp3"], check=True)


R = "80-CC0-RPG-SFX_0/x/"
# Карты и меню
one("card-pick", "card-slide-1", 0.4, -20)
one("card-place", "card-place-2", 0.5, -18)
one("no-mana", "error_004", 0.5, -20)
one("button", "click_002", 0.3, -20)
# Появление бойцов
one("spawn-guard", "drawKnife1", 0.5, -17)
one("spawn-crossbow", "metalLatch", 0.5, -17)
one("spawn-golem", "stomp_01", 0.7, -15)
one("spawn-rats", "bug_05", 0.4, -18)
one("spawn-obelisk", "Earth Spell Impact 2", 1.3, -16)
one("spawn-mage", "Fire Spell Impact 1", 1.0, -17)
# Атаки и попадания
for i in (1, 2, 3):
    one(f"sword-{i}", f"{R}blade_0{i}", 0.5, -19)
one("crossbow", f"{R}wood_02", 0.3, -20)
one("golem-hit-1", "impact_punch_heavy_002", 0.6, -16)
one("golem-hit-2", "impact_punch_heavy_003", 0.6, -16)
one("bite", "attack_01", 0.3, -20)
one("gust", "Wind Spell Impact 2", 0.7, -19)
one("orb", "Lightning Spell Impact 1", 0.7, -20)
one("mage-cast", f"{R}spell_fire_03", 0.8, -19)
one("mage-hit", "Fire Spell Impact 3", 0.9, -17)
for i, n in enumerate(("000", "002", "004"), 1):
    one(f"hit-{i}", f"impact_punch_medium_{n}", 0.4, -21)
one("death", "dropLeather", 0.45, -19)
# Заклинания и разрушения
one("whistle", f"{R}spell_fire_02", 1.0, -18)
mix("explosion", "Fire Spell Impact 5", "explosion_crunch_002", 1.3, -14, 0.8)
mix("tower-fall", "explosion_crunch_004", "low_frequency_explosion_000", 2.0, -13)
mix("building-fall", "explosion_crunch_001", f"{R}stones_04", 1.2, -15)
# Мелодии
one("crown", "jingles_HIT11", 1.0, -15)
one("victory", "jingles_STEEL02", 1.5, -14)
one("defeat", "jingles_STEEL06", 1.5, -16)
one("last-minute", "jingles_HIT09", 0.8, -16)
# Музыка боя: стерео, тише эффектов, по кругу (петлю задаёт Godot).
subprocess.run(
    ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", find("battleThemeA"), "-af", "loudnorm=I=-23:TP=-2", "-ar", "44100", "-ac", "2", "-c:a", "libmp3lame", "-b:a", "128k", f"{OUT}/music-battle.mp3"],
    check=True,
)
print("звуки готовы:", len(glob.glob(f"{OUT}/*.mp3")))
