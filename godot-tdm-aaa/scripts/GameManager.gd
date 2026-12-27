extends Node3D

const TARGET_KILLS := 40
const MATCH_DURATION := 180.0

var blue_kills: int = 0
var red_kills: int = 0
var match_time: float = MATCH_DURATION
var match_active: bool = true

@onready var hud = $HUD
@onready var player = $Player

func _ready() -> void:
	Engine.max_fps = 60
	_build_arena()
	_spawn_bots()
	hud.update_scores(blue_kills, red_kills, match_time)

func _process(delta: float) -> void:
	if not match_active:
		return
	match_time = maxf(0.0, match_time - delta)
	hud.update_scores(blue_kills, red_kills, match_time)
	if match_time <= 0.0 or blue_kills >= TARGET_KILLS or red_kills >= TARGET_KILLS:
		match_active = false
		var winner := "DRAW"
		if blue_kills > red_kills:
			winner = "BLUE VICTORY!"
		elif red_kills > blue_kills:
			winner = "RED VICTORY!"
		hud.show_match_end(winner, blue_kills, red_kills)

func register_kill(killer_team: String) -> void:
	if not match_active:
		return
	if killer_team == "BLUE":
		blue_kills += 1
	else:
		red_kills += 1
	hud.update_scores(blue_kills, red_kills, match_time)

func _build_arena() -> void:
	var arena := Node3D.new()
	arena.name = "Arena"
	add_child(arena)

	var floor_mat := StandardMaterial3D.new()
	floor_mat.albedo_color = Color(0.14, 0.18, 0.25)
	floor_mat.roughness = 0.72
	floor_mat.metallic = 0.15

	var cover_mat := StandardMaterial3D.new()
	cover_mat.albedo_color = Color(0.24, 0.30, 0.40)
	cover_mat.roughness = 0.55
	cover_mat.metallic = 0.25

	var accent_blue := StandardMaterial3D.new()
	accent_blue.albedo_color = Color(0.12, 0.45, 0.85)
	accent_blue.emission_enabled = true
	accent_blue.emission = Color(0.15, 0.55, 0.95)
	accent_blue.emission_energy_multiplier = 0.6

	var accent_red := StandardMaterial3D.new()
	accent_red.albedo_color = Color(0.85, 0.18, 0.18)
	accent_red.emission_enabled = true
	accent_red.emission = Color(0.95, 0.22, 0.22)
	accent_red.emission_energy_multiplier = 0.6

	# Main Floor (44 x 64)
	_add_box(arena, Vector3(0, -0.5, 0), Vector3(44, 1, 64), floor_mat)
	# Perimeter Walls
	_add_box(arena, Vector3(0, 3, -32.5), Vector3(46, 7, 1), cover_mat)
	_add_box(arena, Vector3(0, 3, 32.5), Vector3(46, 7, 1), cover_mat)
	_add_box(arena, Vector3(-22.5, 3, 0), Vector3(1, 7, 64), cover_mat)
	_add_box(arena, Vector3(22.5, 3, 0), Vector3(1, 7, 64), cover_mat)

	# Blue & Red Spawn Cover
	_add_box(arena, Vector3(0, 1.1, 22), Vector3(8, 2.2, 1.5), accent_blue)
	_add_box(arena, Vector3(-9, 1.1, 18), Vector3(4, 2.2, 2), cover_mat)
	_add_box(arena, Vector3(9, 1.1, 18), Vector3(4, 2.2, 2), cover_mat)

	_add_box(arena, Vector3(0, 1.1, -22), Vector3(8, 2.2, 1.5), accent_red)
	_add_box(arena, Vector3(-9, 1.1, -18), Vector3(4, 2.2, 2), cover_mat)
	_add_box(arena, Vector3(9, 1.1, -18), Vector3(4, 2.2, 2), cover_mat)

	# Mid-lane Tactical Cover
	_add_box(arena, Vector3(0, 1.25, 0), Vector3(5, 2.5, 5), cover_mat)
	_add_box(arena, Vector3(-11, 1.0, 4), Vector3(3.5, 2.0, 6), cover_mat)
	_add_box(arena, Vector3(11, 1.0, -4), Vector3(3.5, 2.0, 6), cover_mat)
	_add_box(arena, Vector3(-6, 0.9, -9), Vector3(4, 1.8, 2.5), cover_mat)
	_add_box(arena, Vector3(6, 0.9, 9), Vector3(4, 1.8, 2.5), cover_mat)

func _add_box(parent: Node3D, pos: Vector3, size: Vector3, mat: Material) -> void:
	var body := StaticBody3D.new()
	body.position = pos
	var mesh_inst := MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = size
	mesh_inst.mesh = box
	mesh_inst.material_override = mat
	body.add_child(mesh_inst)

	var col := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = size
	col.shape = shape
	body.add_child(col)
	parent.add_child(body)

func _spawn_bots() -> void:
	var bot_script := load("res://scripts/BotAI.gd")
	for i in range(3):
		var b_blue := CharacterBody3D.new()
		b_blue.set_script(bot_script)
		b_blue.set("team", "BLUE")
		b_blue.position = Vector3(-6 + i * 6, 1.0, 26)
		add_child(b_blue)

	for i in range(4):
		var b_red := CharacterBody3D.new()
		b_red.set_script(bot_script)
		b_red.set("team", "RED")
		b_red.position = Vector3(-9 + i * 6, 1.0, -26)
		add_child(b_red)
