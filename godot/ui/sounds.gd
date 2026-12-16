## Звуки боя и меню: записи CC0 из assets/sounds (копия public/sounds, собирает
## tools/make-sounds.py). Громкость файлов уже выровнена, здесь — только баланс между ними.
class_name Sounds
extends Node

const MAP := {
	"card-pick": [["card-pick"], 0.8],
	"place": [["card-place"], 0.9],
	"no-mana": [["no-mana"], 0.8],
	"button": [["button"], 0.8],
	"spawn-rune-guard": [["spawn-guard"], 0.9],
	"spawn-crossbowman": [["spawn-crossbow"], 0.85],
	"spawn-stone-golem": [["spawn-golem"], 1.0],
	"spawn-griffin": [["wings"], 0.6],
	"spawn-rune-obelisk": [["spawn-obelisk"], 0.8],
	"spawn-rat-pack": [["spawn-rats"], 0.75],
	"spawn-fire-mage": [["spawn-mage"], 0.9],
	"attack-rune-guard": [["sword-1", "sword-2", "sword-3"], 0.75],
	"attack-crossbowman": [["crossbow"], 0.65],
	"attack-stone-golem": [["golem-hit-1", "golem-hit-2"], 0.9],
	"attack-rat-pack": [["bite"], 0.55],
	"attack-griffin": [["gust"], 0.6],
	"attack-rune-obelisk": [["orb"], 0.55],
	"attack-fire-mage": [["mage-cast"], 0.75],
	"impact-fire-mage": [["mage-hit"], 0.9],
	"impact": [["hit-1", "hit-2", "hit-3"], 0.55],
	"death": [["death"], 0.7],
	"whistle": [["whistle"], 0.8],
	"explosion": [["explosion"], 1.0],
	"tower": [["tower-fall"], 1.0],
	"building": [["building-fall"], 0.85],
	"crown": [["crown"], 0.9],
	"victory": [["victory"], 1.0],
	"defeat": [["defeat"], 1.0],
	"last-minute": [["last-minute"], 0.9],
}
## Музыка боя тише эффектов, чтобы не забивать удары.
const MUSIC_DB := -9.0
const VOICES := 12

var enabled := true
var _streams := {}
var _players: Array[AudioStreamPlayer] = []
var _next := 0
var _last := {}


var _music := AudioStreamPlayer.new()


func _ready() -> void:
	add_child(_music)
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
	# Мелодии не сдвигаем по высоте, удары — чуть-чуть, чтобы не звучали одинаково.
	p.pitch_scale = 1.0 if name in ["crown", "victory", "defeat", "last-minute", "button", "no-mana"] else randf_range(0.93, 1.07)
	p.play()


## Музыка боя по кругу; on = false — плавно затихает.
func music(on: bool) -> void:
	if on and enabled:
		if _music.stream == null:
			var stream: AudioStreamMP3 = load("res://assets/sounds/music-battle.mp3")
			stream.loop = true
			_music.stream = stream
		_music.volume_db = MUSIC_DB
		if not _music.playing:
			_music.play()
	elif _music.playing:
		var t := create_tween()
		t.tween_property(_music, "volume_db", -40.0, 1.2)
		t.tween_callback(_music.stop)

