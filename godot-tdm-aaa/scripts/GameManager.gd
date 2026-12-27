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

func _make_grid_texture(base_col: Color, line_col: Color, size_px: int = 128) -> ImageTexture:
	var img := Image.create(size_px, size_px, false, Image.FORMAT_RGBA8)
	for y in range(size_px):
		for x in range(size_px):
			var is_border := (x < 3 or y < 3 or x >= size_px - 2 or y >= size_px - 2)
			var is_sub := (x % 32 == 0 or y % 32 == 0)
			var n := sin(float(x) * 0.35) * cos(float(y) * 0.35) * 0.03
			var c := line_col if is_border else (base_col.lightened(0.08) if is_sub else base_col.lightened(n))
			img.set_pixel(x, y, c)
	return ImageTexture.create_from_image(img)

func _make_panel_texture(base_col: Color, stripe_col: Color, size_px: int = 128) -> ImageTexture:
	var img := Image.create(size_px, size_px, false, Image.FORMAT_RGBA8)
	for y in range(size_px):
		for x in range(size_px):
			var c := base_col
			if y > size_px - 18 and y < size_px - 6:
				c = stripe_col if ((x / 12) % 2 == 0) else base_col.darkened(0.35)
			elif x < 4 or x > size_px - 5 or y < 4:
				c = base_col.darkened(0.25)
			elif y == 64:
				c = base_col.darkened(0.18)
			img.set_pixel(x, y, c)
	return ImageTexture.create_from_image(img)

func _build_arena() -> void:
	var arena := Node3D.new()
	arena.name = "Arena"
	add_child(arena)

	var floor_tex := _make_grid_texture(Color(0.16, 0.21, 0.29), Color(0.26, 0.34, 0.45))
	var wall_tex := _make_panel_texture(Color(0.22, 0.28, 0.38), Color(0.92, 0.68, 0.12))

	var floor_mat := StandardMaterial3D.new()
	floor_mat.albedo_texture = floor_tex
	floor_mat.uv1_scale = Vector3(22, 32, 1)
	floor_mat.roughness = 0.62
	floor_mat.metallic = 0.22

	var cover_mat := StandardMaterial3D.new()
	cover_mat.albedo_texture = wall_tex
	cover_mat.uv1_scale = Vector3(2, 1, 1)
	cover_mat.roughness = 0.48
	cover_mat.metallic = 0.3

	var accent_blue := StandardMaterial3D.new()
	accent_blue.albedo_color = Color(0.12, 0.45, 0.85)
	accent_blue.emission_enabled = true
	accent_blue.emission = Color(0.15, 0.55, 0.95)
	accent_blue.emission_energy_multiplier = 0.75

	var accent_red := StandardMaterial3D.new()
	accent_red.albedo_color = Color(0.85, 0.18, 0.18)
	accent_red.emission_enabled = true
	accent_red.emission = Color(0.95, 0.22, 0.22)
	accent_red.emission_energy_multiplier = 0.75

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

	# 3D GLB Props around the arena
	_add_glb_prop(arena, "res://assets/models/props/barrels.glb", Vector3(-14, 0, 12), Vector3(2.2, 2.2, 2.2), 0.3)
	_add_glb_prop(arena, "res://assets/models/props/barrels.glb", Vector3(14, 0, -12), Vector3(2.2, 2.2, 2.2), -0.4)
	_add_glb_prop(arena, "res://assets/models/props/machine_generator.glb", Vector3(-15, 0, -6), Vector3(1.8, 1.8, 1.8), 1.57)
	_add_glb_prop(arena, "res://assets/models/props/machine_generator.glb", Vector3(15, 0, 6), Vector3(1.8, 1.8, 1.8), -1.57)
	_add_glb_prop(arena, "res://assets/models/weapons/crate-wide.glb", Vector3(-5, 0, 14), Vector3(2.0, 2.0, 2.0), 0.0)
	_add_glb_prop(arena, "res://assets/models/weapons/crate-wide.glb", Vector3(5, 0, -14), Vector3(2.0, 2.0, 2.0), 0.0)

func _add_glb_prop(parent: Node3D, path: String, pos: Vector3, scl: Vector3, rot_y: float) -> void:
	var scn := load(path) as PackedScene
	if not scn:
		return
	var inst := scn.instantiate()
	inst.position = pos
	inst.scale = scl
	inst.rotation.y = rot_y
	parent.add_child(inst)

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
