## Звуки боя: записи CC0 из assets/sounds (копия public/sounds). Те же записи и громкость,
## что в src/audio.ts. Синтезированные там звуки (выбор карты, корона, музыка) — позже.
class_name Sounds
extends Node

const MAP := {
	"spawn-rune-guard": [["spawn-guard"], 0.9],
	"spawn-crossbowman": [["spawn-crossbow"], 0.8],
	"spawn-stone-golem": [["spawn-golem"], 0.6],
	"spawn-griffin": [["wings"], 0.5],
	"spawn-rune-obelisk": [["spawn-obelisk"], 0.42],
	"spawn-rat-pack": [["bite"], 0.3],
	"spawn-fire-mage": [["spawn-obelisk"], 0.35],
	"attack-fire-mage": [["gust"], 0.2],
	"attack-rune-guard": [["sword-1", "sword-2"], 0.32],
	"attack-rat-pack": [["bite"], 0.3],
	"attack-stone-golem": [["golem-hit-1", "golem-hit-2"], 0.5],
	"attack-griffin": [["gust"], 0.22],
	"attack-crossbowman": [["crank"], 0.25],
	"impact": [["hit-1", "hit-2", "hit-3"], 0.28],
	"death": [["death"], 0.4],
	"explosion": [["explosion"], 0.7],
	"tower": [["tower-fall"], 0.8],
	"building": [["building-fall"], 0.6],
	"place": [["crank"], 0.2],
}
const VOICES := 12

var enabled := true
var _streams := {}
var _players: Array[AudioStreamPlayer] = []
var _next := 0
var _last := {}


func _ready() -> void:
	for i in VOICES:
		var p := AudioStreamPlayer.new()
		add_child(p)
		_players.append(p)


func play(name: String) -> void:
	if not enabled or not MAP.has(name):
		return
	# Один и тот же звук не чаще раза в 60 мс: десять ударов в один тик — один звук.
	var now := Time.get_ticks_msec()
	if now - int(_last.get(name, -1000)) < 60:
		return
	_last[name] = now
	var files: Array = MAP[name][0]
	var file: String = files[randi() % files.size()]
	if not _streams.has(file):
		_streams[file] = load("res://assets/sounds/%s.mp3" % file)
	var p := _players[_next]
	_next = (_next + 1) % VOICES
	p.stream = _streams[file]
	p.volume_db = linear_to_db(float(MAP[name][1]) * 0.9)
	p.pitch_scale = randf_range(0.93, 1.07)
	p.play()
