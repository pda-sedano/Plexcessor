extends Node
## Opens the game, or says what to do when the Rust library hasn't been built yet.

func _ready() -> void:
	if ClassDB.class_exists("FightSession"):
		get_tree().change_scene_to_file.call_deferred("res://main/world.tscn")
		return
	var l := Look.label("The Rust part of the game hasn't been built yet.\n\nIn a terminal, go to the game folder and run:\n./tools/build.sh\n\nThen press Play again. If this message stays, restart Godot.", 24)
	l.theme = Look.theme()
	l.set_anchors_preset(Control.PRESET_FULL_RECT)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	add_child(l)
