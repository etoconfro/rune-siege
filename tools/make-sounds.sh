#!/bin/bash
# Сборка звуков RUNE SIEGE из наборов CC0 (см. public/sounds/CREDITS.md).
# Запуск: tools/make-sounds.sh <папка с распакованными наборами> public/sounds
# Нужен ffmpeg с libmp3lame.
set -e
X=$1; O=$2; mkdir -p "$O"
R=$X/RPGsounds_Kenney/OGG; M=$X/150gameeffectsounds/01_combat_melee; E=$X/150gameeffectsounds/03_explosions_destruction; S=$X/150gameeffectsounds/04_magic_spells; C=$X/80-CC0-creature-sfx-2
f() { awk -v a="$1" -v b="$2" 'BEGIN{printf "%.3f", a*b}'; }
conv() { local out=$1 in=$2 af=$3 dur=$4; ffmpeg -hide_banner -loglevel error -y -i "$in" -t $dur -ac 1 -ar 44100 -af "$af,afade=t=out:st=$(f $dur 0.7):d=$(f $dur 0.3),loudnorm=I=-18:TP=-1.5:LRA=11" -c:a libmp3lame -b:a 80k "$O/$out.mp3"; }
mix() { local out=$1 a=$2 b=$3 dur=$4 af=$5; ffmpeg -hide_banner -loglevel error -y -i "$a" -i "$b" -filter_complex "[0:a]aformat=channel_layouts=mono[a];[1:a]aformat=channel_layouts=mono[b];[a][b]amix=inputs=2:normalize=0,atrim=0:$dur,$af,afade=t=out:st=$(f $dur 0.6):d=$(f $dur 0.4),loudnorm=I=-16:TP=-1.5:LRA=11" -ar 44100 -c:a libmp3lame -b:a 96k "$O/$out.mp3"; }
conv sword-1 $R/knifeSlice.ogg "highpass=f=150,lowpass=f=4200" 0.45
conv sword-2 $R/knifeSlice2.ogg "highpass=f=150,lowpass=f=4200" 0.45
conv hit-1 $M/impact_punch_medium_000*.wav "lowpass=f=5000" 0.36
conv hit-2 $M/impact_punch_medium_001*.wav "lowpass=f=5000" 0.35
conv hit-3 $M/impact_punch_medium_002*.wav "lowpass=f=5000" 0.4
conv golem-hit-1 $M/impact_punch_heavy_000*.wav "lowpass=f=4000" 0.6
conv golem-hit-2 $M/impact_punch_heavy_001*.wav "lowpass=f=4000" 0.54
conv bite $C/attack_01.ogg "lowpass=f=3500" 0.19
conv death $R/dropLeather.ogg "lowpass=f=4000" 0.42
conv spawn-guard $R/drawKnife3.ogg "highpass=f=200,lowpass=f=5000" 0.48
conv spawn-crossbow $R/metalClick.ogg "lowpass=f=4500" 0.45
conv crank $R/creak1.ogg "lowpass=f=4000" 0.6
conv spawn-golem $C/stomp_01.ogg "lowpass=f=3000" 0.44
conv golem-roar $C/roar_04.ogg "lowpass=f=3000" 0.9
conv wings $X/wings_flap_large/wings_flap_large.ogg "lowpass=f=5000" 1.1
conv gust "$S/Wind Spell Impact 1_s07.wav" "lowpass=f=4000" 0.7
conv spawn-obelisk "$S/Earth Spell Impact 2_s07.wav" "lowpass=f=5000" 1.3
mix explosion $E/explosion_crunch_000*.wav $E/low_frequency_explosion_001*.wav 1.0 "lowpass=f=5000"
mix tower-fall $E/explosion_crunch_001*.wav $E/low_frequency_explosion_000*.wav 2.0 "lowpass=f=4500"
conv building-fall $E/explosion_crunch_001*.wav "lowpass=f=2500" 1.2
