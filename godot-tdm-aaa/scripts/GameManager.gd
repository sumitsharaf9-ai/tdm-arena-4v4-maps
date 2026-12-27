extends Node3D

const TARGET_KILLS := 40
const MATCH_DURATION := 180.0
const NET_PORT := 7777

var blue_kills: int = 0
var red_kills: int = 0
var match_time: float = MATCH_DURATION
var match_active: bool = false
var selected_map: String = "warehouse"
var team_size: int = 4
var bots_enabled: bool = true
var match_rule: String = "tdm"

var arena_root: Node3D = null
var bots_root: Node3D = null
var lobby_podium: Node3D = null
var lobby_char: Node3D = null
var jump_pads: Array[Dictionary] = []
var conveyors: Array[Dictionary] = []
var steam_vents: Array[Dictionary] = []
var remote_players: Dictionary = {}

var fps_guard: SmartFPSGuard = null

@onready var hud = $HUD
@onready var player = $Player

func _ready() -> void:
	Engine.max_fps = 60
	fps_guard = SmartFPSGuard.new()
	add_child(fps_guard)
	fps_guard.quality_adjusted.connect(func(tier_name, _scale): hud.add_kill_feed("🌡️ %s ACTIVE" % tier_name))
	multiplayer.peer_connected.connect(_on_peer_connected)
	multiplayer.peer_disconnected.connect(_on_peer_disconnected)
	_build_lobby_showcase()
	_build_map(selected_map)
	hud.show_lobby()

func _build_lobby_showcase() -> void:
	if lobby_podium:
		return
	lobby_podium = Node3D.new()
	lobby_podium.name = "LobbyShowcase"
	lobby_podium.position = Vector3(0, 0, 27)
	add_child(lobby_podium)

	var cyl := MeshInstance3D.new()
	var cmesh := CylinderMesh.new()
	cmesh.top_radius = 1.6
	cmesh.bottom_radius = 1.8
	cmesh.height = 0.16
	cyl.mesh = cmesh
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.1, 0.16, 0.28)
	mat.emission_enabled = true
	mat.emission = Color(0.15, 0.55, 0.95)
	mat.emission_energy_multiplier = 0.6
	cyl.material_override = mat
	lobby_podium.add_child(cyl)

	var scn := load("res://assets/models/characters/Models/character-medium.glb") as PackedScene
	if scn:
		lobby_char = scn.instantiate()
		lobby_char.scale = Vector3(0.75, 0.75, 0.75)
		lobby_char.position = Vector3(0, 0.08, 0)
		lobby_podium.add_child(lobby_char)

func _on_peer_connected(id: int) -> void:
	hud.set_net_status("Player %d connected!" % id)
	if match_active:
		_spawn_remote_player(id)

func _on_peer_disconnected(id: int) -> void:
	if remote_players.has(id):
		remote_players[id].queue_free()
		remote_players.erase(id)

func _spawn_remote_player(id: int) -> void:
	if remote_players.has(id):
		return
	var rp := Node3D.new()
	rp.name = "Remote_%d" % id
	var scn := load("res://assets/models/characters/Models/character-medium.glb") as PackedScene
	if scn:
		var m := scn.instantiate()
		m.scale = Vector3(0.62, 0.62, 0.62)
		m.rotation.y = PI
		rp.add_child(m)
	add_child(rp)
	remote_players[id] = rp

@rpc("any_peer", "unreliable")
func sync_remote_state(pos: Vector3, rot_y: float) -> void:
	var sender_id := multiplayer.get_remote_sender_id()
	if not remote_players.has(sender_id):
		_spawn_remote_player(sender_id)
	var rp: Node3D = remote_players[sender_id]
	rp.global_position = pos
	rp.rotation.y = rot_y

@rpc("any_peer", "reliable")
func sync_remote_shot(from_pos: Vector3, to_pos: Vector3) -> void:
	player._spawn_tracer(from_pos, to_pos)

@rpc("authority", "reliable")
func sync_match_start(map_id: String) -> void:
	if not match_active:
		start_match(map_id)

func start_match(map_id: String) -> void:
	selected_map = map_id
	blue_kills = 0
	red_kills = 0
	match_time = MATCH_DURATION
	match_active = true
	if lobby_podium:
		lobby_podium.visible = false
	if multiplayer.has_multiplayer_peer() and multiplayer.is_server():
		sync_match_start.rpc(map_id)
	_build_map(selected_map)
	if bots_enabled:
		_spawn_bots()
	else:
		_clear_bots()
	for id in multiplayer.get_peers():
		_spawn_remote_player(id)
	player.reset_for_match()
	hud.hide_lobby()
	hud.update_scores(blue_kills, red_kills, match_time)

func return_to_lobby() -> void:
	match_active = false
	_clear_bots()
	if lobby_podium:
		lobby_podium.visible = true
	hud.show_lobby()

func end_match_early() -> void:
	if not match_active:
		return
	match_active = false
	var winner := "DRAW"
	if blue_kills > red_kills:
		winner = "BLUE VICTORY!"
	elif red_kills > blue_kills:
		winner = "RED VICTORY!"
	hud.show_match_end(winner, blue_kills, red_kills, player.kills, player.deaths, player.damage_dealt)

func host_hotspot_game() -> void:
	var peer := ENetMultiplayerPeer.new()
	var err := peer.create_server(NET_PORT, 8)
	if err == OK:
		multiplayer.multiplayer_peer = peer
		hud.set_net_status("Hosting on port %d" % NET_PORT)
	else:
		hud.set_net_status("Host failed (%d)" % err)

func join_hotspot_game(ip: String) -> void:
	var peer := ENetMultiplayerPeer.new()
	var err := peer.create_client(ip, NET_PORT)
	if err == OK:
		multiplayer.multiplayer_peer = peer
		hud.set_net_status("Joining %s:%d..." % [ip, NET_PORT])
	else:
		hud.set_net_status("Join failed (%d)" % err)

func _process(delta: float) -> void:
	if not match_active:
		if lobby_char:
			lobby_char.rotation.y += delta * 0.65
		return
	match_time = maxf(0.0, match_time - delta)
	hud.update_scores(blue_kills, red_kills, match_time)
	hud.update_radar(player.global_position, player.rotation.y, bots_root)

	for jp in jump_pads:
		if player.global_position.distance_to(jp["pos"]) < 1.8:
			player.velocity.y = jp["vel_y"]

	for cb in conveyors:
		if absf(player.global_position.x - cb["pos"].x) < 2.5 and absf(player.global_position.z - cb["pos"].z) < 8.0 and player.is_on_floor():
			player.global_position.z += cb["dir_z"] * 3.8 * delta

	for sv in steam_vents:
		sv["timer"] += delta
		if fmod(sv["timer"], 8.0) > 5.8 and player.global_position.distance_to(sv["pos"]) < 2.4:
			player.velocity.y = 7.5
			player.take_damage(8.0 * delta, "ENV")

	if match_time <= 0.0 or blue_kills >= TARGET_KILLS or red_kills >= TARGET_KILLS:
		end_match_early()

func register_kill(killer_team: String, feed_text: String = "") -> void:
	if not match_active:
		return
	if killer_team == "BLUE":
		blue_kills += 1
	else:
		red_kills += 1
	if feed_text != "":
		hud.add_kill_feed(feed_text)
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

func _build_map(map_id: String) -> void:
	if arena_root:
		arena_root.queue_free()
	jump_pads.clear()
	conveyors.clear()
	steam_vents.clear()
	arena_root = Node3D.new()
	arena_root.name = "Arena"
	add_child(arena_root)

	var floor_col := Color(0.16, 0.21, 0.29)
	var wall_col := Color(0.22, 0.28, 0.38)
	var stripe_col := Color(0.92, 0.68, 0.12)
	if map_id == "cyberlab":
		floor_col = Color(0.08, 0.12, 0.20)
		wall_col = Color(0.12, 0.18, 0.30)
		stripe_col = Color(0.13, 0.82, 0.93)
	elif map_id == "dockyard":
		floor_col = Color(0.15, 0.20, 0.24)
		wall_col = Color(0.24, 0.32, 0.36)
		stripe_col = Color(0.96, 0.52, 0.14)
	elif map_id == "canyon":
		floor_col = Color(0.54, 0.36, 0.20)
		wall_col = Color(0.62, 0.38, 0.22)
		stripe_col = Color(0.85, 0.58, 0.24)

	var floor_mat := StandardMaterial3D.new()
	floor_mat.albedo_texture = _make_grid_texture(floor_col, floor_col.lightened(0.18))
	floor_mat.uv1_scale = Vector3(22, 32, 1)
	floor_mat.roughness = 0.65
	floor_mat.metallic = 0.18

	var cover_mat := StandardMaterial3D.new()
	cover_mat.albedo_texture = _make_panel_texture(wall_col, stripe_col)
	cover_mat.uv1_scale = Vector3(2, 1, 1)
	cover_mat.roughness = 0.5
	cover_mat.metallic = 0.25

	var accent_blue := StandardMaterial3D.new()
	accent_blue.albedo_color = Color(0.12, 0.45, 0.85)
	accent_blue.emission_enabled = true
	accent_blue.emission = Color(0.15, 0.55, 0.95)
	accent_blue.emission_energy_multiplier = 0.8

	var accent_red := StandardMaterial3D.new()
	accent_red.albedo_color = Color(0.85, 0.18, 0.18)
	accent_red.emission_enabled = true
	accent_red.emission = Color(0.95, 0.22, 0.22)
	accent_red.emission_energy_multiplier = 0.8

	_add_box(arena_root, Vector3(0, -0.5, 0), Vector3(48, 1, 68), floor_mat)
	_add_box(arena_root, Vector3(0, 3, -34.5), Vector3(50, 7, 1), cover_mat)
	_add_box(arena_root, Vector3(0, 3, 34.5), Vector3(50, 7, 1), cover_mat)
	_add_box(arena_root, Vector3(-24.5, 3, 0), Vector3(1, 7, 68), cover_mat)
	_add_box(arena_root, Vector3(24.5, 3, 0), Vector3(1, 7, 68), cover_mat)

	_add_box(arena_root, Vector3(0, 1.1, 22), Vector3(8, 2.2, 1.5), accent_blue)
	_add_box(arena_root, Vector3(0, 1.1, -22), Vector3(8, 2.2, 1.5), accent_red)

	if map_id == "warehouse":
		_add_box(arena_root, Vector3(-16, 1.4, 0), Vector3(6, 2.8, 24), cover_mat)
		_add_box(arena_root, Vector3(0, 1.25, 0), Vector3(5, 2.5, 5), cover_mat)
		_add_box(arena_root, Vector3(12, 1.0, 6), Vector3(4, 2.0, 6), cover_mat)
		_add_box(arena_root, Vector3(12, 1.0, -6), Vector3(4, 2.0, 6), cover_mat)
		conveyors.append({"pos": Vector3(-8, 0, 0), "dir_z": -1.0})
		conveyors.append({"pos": Vector3(8, 0, 0), "dir_z": 1.0})
		_add_glb_prop(arena_root, "res://assets/models/props/barrels.glb", Vector3(-11, 0, 14), Vector3(2.2, 2.2, 2.2), 0.3)
		_add_glb_prop(arena_root, "res://assets/models/weapons/crate-wide.glb", Vector3(6, 0, -14), Vector3(2.0, 2.0, 2.0), 0.0)
	elif map_id == "cyberlab":
		_add_box(arena_root, Vector3(0, 1.5, 0), Vector3(9, 3.0, 9), accent_blue)
		_add_box(arena_root, Vector3(-13, 1.2, 0), Vector3(4, 2.4, 14), cover_mat)
		_add_box(arena_root, Vector3(13, 1.2, 0), Vector3(4, 2.4, 14), cover_mat)
		_add_jump_pad(Vector3(-13, 0.1, 12), 11.5)
		_add_jump_pad(Vector3(13, 0.1, -12), 11.5)
		_add_glb_prop(arena_root, "res://assets/models/props/machine_generator.glb", Vector3(0, 3.0, 0), Vector3(1.8, 1.8, 1.8), 0.0)
	elif map_id == "dockyard":
		_add_box(arena_root, Vector3(-13, 1.4, 8), Vector3(6, 2.8, 10), cover_mat)
		_add_box(arena_root, Vector3(-13, 1.4, -8), Vector3(6, 2.8, 10), cover_mat)
		_add_box(arena_root, Vector3(13, 1.1, 0), Vector3(5, 2.2, 20), cover_mat)
		_add_jump_pad(Vector3(13, 0.1, 14), 10.5)
		_add_glb_prop(arena_root, "res://assets/models/props/barrels.glb", Vector3(5, 0, 10), Vector3(2.2, 2.2, 2.2), 0.5)
		_add_glb_prop(arena_root, "res://assets/models/props/barrels.glb", Vector3(-5, 0, -10), Vector3(2.2, 2.2, 2.2), -0.5)
	else:
		_add_box(arena_root, Vector3(-10, 1.5, 6), Vector3(8, 3.0, 4), cover_mat)
		_add_box(arena_root, Vector3(10, 1.5, -6), Vector3(8, 3.0, 4), cover_mat)
		_add_box(arena_root, Vector3(0, 1.2, 0), Vector3(6, 2.4, 3), cover_mat)
		steam_vents.append({"pos": Vector3(-5, 0, 0), "timer": 0.0})
		steam_vents.append({"pos": Vector3(5, 0, 0), "timer": 3.0})
		_add_glb_prop(arena_root, "res://assets/models/props/cactus_tall.glb", Vector3(-16, 0, -14), Vector3(2.5, 2.5, 2.5), 0.0)
		_add_glb_prop(arena_root, "res://assets/models/props/rock_largeA.glb", Vector3(16, 0, 14), Vector3(2.5, 2.5, 2.5), 0.4)

func _add_jump_pad(pos: Vector3, vel_y: float) -> void:
	var m := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = 1.2
	cyl.bottom_radius = 1.3
	cyl.height = 0.2
	m.mesh = cyl
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.1, 0.85, 0.95)
	mat.emission_enabled = true
	mat.emission = Color(0.1, 0.85, 0.95)
	mat.emission_energy_multiplier = 1.5
	m.material_override = mat
	m.position = pos
	arena_root.add_child(m)
	jump_pads.append({"pos": pos, "vel_y": vel_y})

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

func _clear_bots() -> void:
	if bots_root:
		bots_root.queue_free()
		bots_root = null

func _spawn_bots() -> void:
	_clear_bots()
	bots_root = Node3D.new()
	bots_root.name = "Bots"
	add_child(bots_root)
	var bot_script := load("res://scripts/BotAI.gd")
	for i in range(maxi(0, team_size - 1)):
		var b_blue := CharacterBody3D.new()
		b_blue.set_script(bot_script)
		b_blue.set("team", "BLUE")
		b_blue.position = Vector3(-6 + i * 6, 1.0, 26)
		bots_root.add_child(b_blue)

	for i in range(team_size):
		var b_red := CharacterBody3D.new()
		b_red.set_script(bot_script)
		b_red.set("team", "RED")
		b_red.position = Vector3(-9 + i * 6, 1.0, -26)
		bots_root.add_child(b_red)
