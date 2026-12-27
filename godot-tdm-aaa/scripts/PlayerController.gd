extends CharacterBody3D

const WALK_SPEED := 6.4
const CROUCH_SPEED := 3.2
const ADS_MULT := 0.45
const JUMP_VELOCITY := 6.8
const GRAVITY := 18.0
const MAX_HP := 150.0

var hp: float = MAX_HP
var team: String = "BLUE"
var is_crouching: bool = false
var is_scoped: bool = false
var is_firing: bool = false

var kills: int = 0
var deaths: int = 0
var damage_dealt: float = 0.0
var frags: int = 2
var smokes: int = 1
var medkits: int = 2
var spawn_shield_timer: float = 3.5

var hip_sens: float = 1.0
var ads_sens: float = 1.0
var gyro_enabled: bool = false
var peek_dir: int = 0
var peek_smooth: float = 0.0
var free_look_active: bool = false
var free_look_yaw: float = 0.0

var move_input: Vector2 = Vector2.ZERO
var yaw: float = 0.0
var pitch: float = 0.0

var weapons := [
	{"name": "M416", "mag": 30, "max_mag": 30, "reserve": 120, "dmg": 24.0, "rate": 0.095, "auto": true, "can_auto": true, "glb": "res://assets/models/weapons/blaster-d.glb", "sfx": "res://assets/sfx/rifle.wav"},
	{"name": "AKM", "mag": 30, "max_mag": 30, "reserve": 120, "dmg": 34.0, "rate": 0.115, "auto": true, "can_auto": true, "glb": "res://assets/models/weapons/blaster-f.glb", "sfx": "res://assets/sfx/rifle.wav"},
	{"name": "KAR98", "mag": 5, "max_mag": 5, "reserve": 30, "dmg": 88.0, "rate": 1.15, "auto": false, "can_auto": false, "glb": "res://assets/models/weapons/blaster-r.glb", "sfx": "res://assets/sfx/shotgun.wav"}
]
var active_slot: int = 0
var fire_cooldown: float = 0.0
var bob_time: float = 0.0
var recoil_z: float = 0.0
var step_timer: float = 0.0
var last_dmg_time: float = -10.0

var weapon_holder: Node3D
var weapon_model: Node3D
var sfx_gun: AudioStreamPlayer
var sfx_ui: AudioStreamPlayer
var sfx_step: AudioStreamPlayer

@onready var head: Node3D = $Head
@onready var cam: Camera3D = $Head/Camera3D
@onready var ray: RayCast3D = $Head/Camera3D/RayCast3D
@onready var muzzle_light: OmniLight3D = $Head/Camera3D/MuzzleLight
@onready var hud = get_parent().get_node("HUD")

func _ready() -> void:
	sfx_gun = AudioStreamPlayer.new()
	sfx_ui = AudioStreamPlayer.new()
	sfx_step = AudioStreamPlayer.new()
	add_child(sfx_gun)
	add_child(sfx_ui)
	add_child(sfx_step)

	weapon_holder = Node3D.new()
	weapon_holder.position = Vector3(0.26, -0.22, -0.45)
	cam.add_child(weapon_holder)
	reset_for_match()

func reset_for_match() -> void:
	position = Vector3(0, 1.0, 27)
	hp = MAX_HP
	kills = 0
	deaths = 0
	damage_dealt = 0.0
	frags = 2
	smokes = 1
	medkits = 2
	spawn_shield_timer = 3.5
	is_crouching = false
	is_scoped = false
	is_firing = false
	peek_dir = 0
	free_look_active = false
	free_look_yaw = 0.0
	yaw = 0.0
	pitch = 0.0
	rotation.y = 0.0
	head.rotation.x = 0.0
	for w in weapons:
		w["mag"] = w["max_mag"]
		w["reserve"] = 120 if w["name"] != "KAR98" else 30
		w["auto"] = w["can_auto"]
	active_slot = 0
	_equip_weapon_model()
	hud.update_hp(hp, MAX_HP)
	hud.update_weapon(weapons[active_slot])
	hud.update_frag(frags)
	hud.update_heal(medkits)
	hud.update_kd(kills, deaths)
	hud.set_scope_overlay(false)
	hud.set_loadout_btn_visible(true)

func _equip_weapon_model() -> void:
	if weapon_model:
		weapon_model.queue_free()
		weapon_model = null
	var path: String = weapons[active_slot]["glb"]
	var scn := load(path) as PackedScene
	if scn:
		weapon_model = scn.instantiate()
		weapon_model.scale = Vector3(0.45, 0.45, 0.45)
		weapon_model.rotation.y = PI
		weapon_holder.add_child(weapon_model)

func _play_sfx(player_node: AudioStreamPlayer, path: String, vol_db: float = -4.0) -> void:
	var stream := load(path) as AudioStream
	if stream:
		player_node.stream = stream
		player_node.volume_db = vol_db
		player_node.play()

func _physics_process(delta: float) -> void:
	if not get_parent().match_active:
		cam.position = Vector3(0, 0, 3.6)
		head.position.y = 1.35
		return
	cam.position = Vector3.ZERO

	if spawn_shield_timer > 0.0:
		spawn_shield_timer = maxf(0.0, spawn_shield_timer - delta)
		if spawn_shield_timer <= 0.0:
			hud.set_loadout_btn_visible(false)

	if not is_on_floor():
		velocity.y -= GRAVITY * delta

	if fire_cooldown > 0.0:
		fire_cooldown -= delta

	if muzzle_light.light_energy > 0.0:
		muzzle_light.light_energy = maxf(0.0, muzzle_light.light_energy - delta * 24.0)

	if gyro_enabled:
		var g := Input.get_gyroscope()
		var g_sens := (0.015 if is_scoped else 0.025) * ads_sens
		yaw += g.y * g_sens
		pitch = clampf(pitch + g.x * g_sens, -1.2, 1.2)
		rotation.y = yaw
		head.rotation.x = pitch

	var kb_dir := Vector2(
		Input.get_action_strength("ui_right") - Input.get_action_strength("ui_left"),
		Input.get_action_strength("ui_down") - Input.get_action_strength("ui_up")
	)
	var inp := move_input if move_input.length() > 0.05 else kb_dir
	var forward := -transform.basis.z
	var right := transform.basis.x
	var dir := (right * inp.x + forward * (-inp.y)).normalized()

	var spd := CROUCH_SPEED if is_crouching else WALK_SPEED
	if is_scoped:
		spd *= ADS_MULT

	velocity.x = dir.x * spd
	velocity.z = dir.z * spd
	move_and_slide()

	peek_smooth = lerpf(peek_smooth, float(peek_dir), delta * 12.0)
	head.position.x = peek_smooth * 0.42
	head.rotation.z = -peek_smooth * 0.14
	var target_head_y := 0.95 if is_crouching else 1.62
	head.position.y = lerpf(head.position.y, target_head_y, delta * 14.0)

	if not free_look_active:
		free_look_yaw = lerpf(free_look_yaw, 0.0, delta * 14.0)
	head.rotation.y = free_look_yaw

	var target_fov := (24.0 if weapons[active_slot]["name"] == "KAR98" else 42.0) if is_scoped else 68.0
	cam.fov = lerpf(cam.fov, target_fov, delta * 14.0)

	var move_mag := Vector2(velocity.x, velocity.z).length()
	if move_mag > 0.4 and is_on_floor():
		bob_time += delta * (9.5 if not is_crouching else 6.0)
		step_timer -= delta
		if step_timer <= 0.0:
			step_timer = 0.46 if is_crouching else 0.34
			_play_sfx(sfx_step, "res://assets/sfx/footstep_concrete_000.ogg", -14.0)
	else:
		bob_time += delta * 1.8
	recoil_z = lerpf(recoil_z, 0.0, delta * 16.0)
	var bob_x := sin(bob_time) * (0.012 if move_mag > 0.4 else 0.002)
	var bob_y := absf(cos(bob_time)) * (0.014 if move_mag > 0.4 else 0.002)
	var base_pos := Vector3(0.0, -0.16, -0.38) if is_scoped else Vector3(0.26, -0.22, -0.45)
	weapon_holder.position = weapon_holder.position.lerp(base_pos + Vector3(bob_x, -bob_y, recoil_z), delta * 16.0)
	weapon_holder.visible = not (is_scoped and weapons[active_slot]["name"] == "KAR98")

	if is_firing and fire_cooldown <= 0.0:
		_shoot()

	if hp > 0.0 and hp < MAX_HP and (Time.get_ticks_msec() / 1000.0 - last_dmg_time) > 4.0:
		hp = minf(MAX_HP, hp + 12.0 * delta)
		hud.update_hp(hp, MAX_HP)

	if multiplayer.has_multiplayer_peer() and multiplayer.get_peers().size() > 0:
		get_parent().sync_remote_state.rpc(global_position, rotation.y)

func add_look_delta(dx: float, dy: float) -> void:
	if free_look_active:
		free_look_yaw = clampf(free_look_yaw - dx * 0.0045 * hip_sens, -2.2, 2.2)
		return
	var sens := (0.0020 * ads_sens) if is_scoped else (0.0042 * hip_sens)
	yaw -= dx * sens
	pitch = clampf(pitch - dy * sens, -1.2, 1.2)
	rotation.y = yaw
	head.rotation.x = pitch

func toggle_crouch() -> void:
	is_crouching = not is_crouching

func trigger_jump() -> void:
	if is_on_floor():
		velocity.y = JUMP_VELOCITY

func toggle_scope() -> void:
	is_scoped = not is_scoped
	hud.set_scope_overlay(is_scoped)

func toggle_peek(dir_val: int) -> void:
	peek_dir = 0 if peek_dir == dir_val else dir_val

func use_medkit() -> void:
	if medkits <= 0 or hp >= MAX_HP:
		return
	medkits -= 1
	hp = MAX_HP
	hud.update_hp(hp, MAX_HP)
	hud.update_heal(medkits)
	_play_sfx(sfx_ui, "res://assets/sfx/confirmation_001.ogg", -4.0)

func cycle_weapon() -> void:
	active_slot = (active_slot + 1) % weapons.size()
	_equip_weapon_model()
	_play_sfx(sfx_ui, "res://assets/sfx/select_001.ogg", -8.0)
	hud.update_weapon(weapons[active_slot])

func toggle_fire_mode() -> void:
	var w: Dictionary = weapons[active_slot]
	if w["can_auto"]:
		w["auto"] = not w["auto"]
	_play_sfx(sfx_ui, "res://assets/sfx/click_001.ogg", -6.0)
	hud.update_weapon(w)

func reload_weapon() -> void:
	var w: Dictionary = weapons[active_slot]
	var needed: int = w["max_mag"] - w["mag"]
	if needed > 0 and w["reserve"] > 0:
		var take: int = mini(needed, w["reserve"])
		w["mag"] += take
		w["reserve"] -= take
		_play_sfx(sfx_ui, "res://assets/sfx/click_001.ogg", -4.0)
		hud.update_weapon(w)

func throw_frag() -> void:
	if frags <= 0:
		return
	frags -= 1
	hud.update_frag(frags)
	_play_sfx(sfx_ui, "res://assets/sfx/explosionCrunch_000.ogg", -4.0)
	var exp_pos := global_position + (-transform.basis.z) * 10.0
	_spawn_impact_spark(exp_pos, true)
	var bots_node := get_parent().get_node_or_null("Bots")
	if bots_node:
		for b in bots_node.get_children():
			if b.get("team") != team and b.global_position.distance_to(exp_pos) < 6.5:
				var died: bool = b.take_damage(95.0, team)
				damage_dealt += 95.0
				if died:
					kills += 1
					hud.update_kd(kills, deaths)
				hud.flash_hitmarker(false)

func _spawn_tracer(from_pos: Vector3, to_pos: Vector3) -> void:
	var mesh_inst := MeshInstance3D.new()
	var box := BoxMesh.new()
	var dist := from_pos.distance_to(to_pos)
	box.size = Vector3(0.03, 0.03, maxf(0.5, dist))
	mesh_inst.mesh = box
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(1.0, 0.92, 0.45)
	mat.emission_enabled = true
	mat.emission = Color(1.0, 0.85, 0.25)
	mat.emission_energy_multiplier = 2.0
	mesh_inst.material_override = mat
	get_parent().add_child(mesh_inst)
	mesh_inst.global_position = (from_pos + to_pos) * 0.5
	mesh_inst.look_at(to_pos, Vector3.UP)
	get_tree().create_timer(0.06).timeout.connect(mesh_inst.queue_free)

func _shoot() -> void:
	var w: Dictionary = weapons[active_slot]
	if w["mag"] <= 0:
		reload_weapon()
		return
	if spawn_shield_timer > 0.0:
		spawn_shield_timer = 0.0
		hud.set_loadout_btn_visible(false)
	w["mag"] -= 1
	fire_cooldown = w["rate"]
	muzzle_light.light_energy = 3.2
	recoil_z = 0.08
	pitch = clampf(pitch + 0.015, -1.2, 1.2)
	head.rotation.x = pitch
	_play_sfx(sfx_gun, w["sfx"], -4.0)
	hud.update_weapon(w)

	if not w["auto"]:
		is_firing = false

	ray.force_raycast_update()
	var start_p := muzzle_light.global_position
	var end_p := start_p + (-cam.global_transform.basis.z) * 70.0
	if ray.is_colliding():
		end_p = ray.get_collision_point()
		var collider := ray.get_collider()
		var hit_enemy := false
		if collider and collider.has_method("take_damage"):
			hit_enemy = true
			var is_head := end_p.y > collider.global_position.y + 1.38
			var dmg: float = w["dmg"] * (1.6 if is_head else 1.0)
			var died: bool = collider.take_damage(dmg, team)
			damage_dealt += dmg
			if died:
				kills += 1
				hud.update_kd(kills, deaths)
			_play_sfx(sfx_ui, "res://assets/sfx/tick_001.ogg", -2.0)
			hud.flash_hitmarker(is_head)
		_spawn_impact_spark(end_p, hit_enemy)
	_spawn_tracer(start_p, end_p)
	if multiplayer.has_multiplayer_peer() and multiplayer.get_peers().size() > 0:
		get_parent().sync_remote_shot.rpc(start_p, end_p)

func _spawn_impact_spark(pos: Vector3, is_enemy: bool) -> void:
	var m := MeshInstance3D.new()
	var sph := SphereMesh.new()
	sph.radius = 0.14 if is_enemy else 0.09
	sph.height = sph.radius * 2.0
	m.mesh = sph
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(1.0, 0.25, 0.25) if is_enemy else Color(1.0, 0.85, 0.35)
	mat.emission_enabled = true
	mat.emission = mat.albedo_color
	mat.emission_energy_multiplier = 2.5
	m.material_override = mat
	get_parent().add_child(m)
	m.global_position = pos
	get_tree().create_timer(0.08).timeout.connect(m.queue_free)

func take_damage(amount: float, attacker_team: String) -> bool:
	if attacker_team == team or spawn_shield_timer > 0.0:
		return false
	last_dmg_time = Time.get_ticks_msec() / 1000.0
	hp -= amount
	hud.update_hp(hp, MAX_HP)
	if hp <= 0.0:
		deaths += 1
		hud.update_kd(kills, deaths)
		hp = MAX_HP
		spawn_shield_timer = 3.5
		hud.set_loadout_btn_visible(true)
		position = Vector3(randf_range(-8.0, 8.0), 1.0, 27.0)
		hud.update_hp(hp, MAX_HP)
		get_parent().register_kill(attacker_team, "%s ELIMINATED YOU" % attacker_team)
		return true
	return false
