extends CharacterBody3D

const WALK_SPEED := 6.4
const CROUCH_SPEED := 3.2
const SLIDE_SPEED := 12.8
const ADS_MULT := 0.45
const ACCELERATION := 10.0
const DECELERATION := 12.0
const AIR_CONTROL := 0.35
const JUMP_VELOCITY := 7.0
const GRAVITY := 20.0
const MAX_HP := 150.0

var hp: float = MAX_HP
var team: String = "BLUE"
var is_crouching: bool = false
var is_scoped: bool = false
var is_firing: bool = false

var kills: int = 0
var deaths: int = 0
var damage_dealt: float = 0.0
var throw_type: String = "FRAG"
var throwables := {"FRAG": 2, "SMOKE": 1, "FLASH": 1}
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

# Whimfoome & dragon1freak movement state fields
var coyote_timer: float = 0.0
var jump_buffer_timer: float = 0.0
var was_on_floor: bool = true
var slide_timer: float = 0.0
var slide_cooldown: float = 0.0
var slide_dir: Vector3 = Vector3.ZERO
var cam_land_dip: float = 0.0

var weapon_configs: Array[WeaponConfig] = []
var weapon_states: Array[Dictionary] = []
var active_slot: int = 0
var fire_cooldown: float = 0.0
var reload_timer: float = 0.0
var burst_remaining: int = 0
var burst_timer: float = 0.0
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

	weapon_configs = [
		WeaponConfig.create_weapon("M416", 24.0, 0.095, 30, 120, true, 1, 0.015, 42.0, "res://assets/models/weapons/blaster-d.glb", "res://assets/sfx/rifle.wav"),
		WeaponConfig.create_weapon("AKM", 34.0, 0.115, 30, 120, true, 1, 0.022, 44.0, "res://assets/models/weapons/blaster-f.glb", "res://assets/sfx/rifle.wav"),
		WeaponConfig.create_weapon("FAMAS", 25.0, 0.28, 25, 100, false, 3, 0.013, 40.0, "res://assets/models/weapons/blaster-e.glb", "res://assets/sfx/rifle.wav"),
		WeaponConfig.create_weapon("UMP45", 22.0, 0.085, 35, 140, true, 1, 0.011, 46.0, "res://assets/models/weapons/blaster-a.glb", "res://assets/sfx/pistol.wav"),
		WeaponConfig.create_weapon("KAR98", 88.0, 1.15, 5, 30, false, 1, 0.045, 22.0, "res://assets/models/weapons/blaster-r.glb", "res://assets/sfx/shotgun.wav")
	]

	weapon_holder = Node3D.new()
	weapon_holder.position = Vector3(0.26, -0.22, -0.45)
	cam.add_child(weapon_holder)
	reset_for_match()

func reset_for_match() -> void:
	position = Vector3(0, 1.0, 27)
	velocity = Vector3.ZERO
	hp = MAX_HP
	kills = 0
	deaths = 0
	damage_dealt = 0.0
	throwables = {"FRAG": 2, "SMOKE": 1, "FLASH": 1}
	throw_type = "FRAG"
	medkits = 2
	spawn_shield_timer = 3.5
	is_crouching = false
	is_scoped = false
	is_firing = false
	slide_timer = 0.0
	slide_cooldown = 0.0
	reload_timer = 0.0
	burst_remaining = 0
	peek_dir = 0
	free_look_active = false
	free_look_yaw = 0.0
	yaw = 0.0
	pitch = 0.0
	rotation.y = 0.0
	head.rotation.x = 0.0

	weapon_states.clear()
	for cfg in weapon_configs:
		weapon_states.append({
			"mag": cfg.mag_size,
			"reserve": cfg.reserve_max,
			"auto": cfg.can_auto,
			"burst": cfg.burst_count > 1
		})
	active_slot = 0
	_equip_weapon_model()
	_sync_hud_weapon()
	hud.update_hp(hp, MAX_HP)
	hud.update_throwable(throw_type, throwables[throw_type])
	hud.update_heal(medkits)
	hud.update_kd(kills, deaths)
	hud.set_scope_overlay(false)
	hud.set_loadout_btn_visible(true)

func _sync_hud_weapon() -> void:
	var cfg := weapon_configs[active_slot]
	var st := weapon_states[active_slot]
	var mode_str := "BURST" if (cfg.burst_count > 1 and st["burst"]) else ("AUTO" if st["auto"] else "SINGLE")
	hud.update_weapon_ui(cfg.weapon_name, st["mag"], st["reserve"], mode_str)

func _equip_weapon_model() -> void:
	if weapon_model:
		weapon_model.queue_free()
		weapon_model = null
	var scn := load(weapon_configs[active_slot].glb_path) as PackedScene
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

	if spawn_shield_timer > 0.0:
		spawn_shield_timer = maxf(0.0, spawn_shield_timer - delta)
		if spawn_shield_timer <= 0.0:
			hud.set_loadout_btn_visible(false)

	if slide_cooldown > 0.0:
		slide_cooldown = maxf(0.0, slide_cooldown - delta)

	if reload_timer > 0.0:
		reload_timer -= delta
		if reload_timer <= 0.0:
			_finish_reload()

	if burst_remaining > 0:
		burst_timer -= delta
		if burst_timer <= 0.0:
			burst_remaining -= 1
			burst_timer = 0.065
			_fire_single_round()

	# Coyote time & jump buffer (dragon1freak)
	if is_on_floor():
		coyote_timer = 0.12
		if not was_on_floor:
			cam_land_dip = -0.10
			_play_sfx(sfx_step, "res://assets/sfx/footstep_concrete_001.ogg", -10.0)
	else:
		coyote_timer = maxf(0.0, coyote_timer - delta)
		velocity.y -= GRAVITY * delta
	was_on_floor = is_on_floor()

	if jump_buffer_timer > 0.0:
		jump_buffer_timer -= delta
		if coyote_timer > 0.0:
			velocity.y = JUMP_VELOCITY
			coyote_timer = 0.0
			jump_buffer_timer = 0.0
			slide_timer = 0.0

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

	# Smooth acceleration / deceleration / air control (Whimfoome) + Slide
	var temp_vel := Vector3(velocity.x, 0.0, velocity.z)
	if slide_timer > 0.0:
		slide_timer = maxf(0.0, slide_timer - delta)
		var spd_s := SLIDE_SPEED * (0.45 + 0.55 * (slide_timer / 0.55))
		velocity.x = slide_dir.x * spd_s
		velocity.z = slide_dir.z * spd_s
	else:
		var spd := CROUCH_SPEED if is_crouching else WALK_SPEED
		if is_scoped:
			spd *= ADS_MULT
		var target := dir * spd
		var accel := ACCELERATION if dir.dot(temp_vel) > 0.0 else DECELERATION
		if not is_on_floor():
			accel *= AIR_CONTROL
		temp_vel = temp_vel.lerp(target, clampf(accel * delta, 0.0, 1.0))
		velocity.x = temp_vel.x
		velocity.z = temp_vel.z

	move_and_slide()

	peek_smooth = lerpf(peek_smooth, float(peek_dir), delta * 12.0)
	cam_land_dip = lerpf(cam_land_dip, 0.0, delta * 10.0)
	head.position.x = peek_smooth * 0.42
	head.rotation.z = -peek_smooth * 0.14
	var target_head_y := (0.85 if slide_timer > 0.0 else (0.95 if is_crouching else 1.62)) + cam_land_dip
	head.position.y = lerpf(head.position.y, target_head_y, delta * 14.0)

	if not free_look_active:
		free_look_yaw = lerpf(free_look_yaw, 0.0, delta * 14.0)
	head.rotation.y = free_look_yaw

	var cfg := weapon_configs[active_slot]
	var target_fov := cfg.ads_fov if is_scoped else (73.0 if slide_timer > 0.0 else 68.0)
	cam.fov = lerpf(cam.fov, target_fov, delta * 14.0)
	cam.position = Vector3.ZERO

	var move_mag := Vector2(velocity.x, velocity.z).length()
	if move_mag > 0.4 and is_on_floor() and slide_timer <= 0.0:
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
	weapon_holder.visible = not (is_scoped and cfg.weapon_name == "KAR98")

	if is_firing and fire_cooldown <= 0.0 and reload_timer <= 0.0:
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
	if is_crouching:
		slide_timer = 0.0
		is_crouching = false
		return
	if not is_scoped and is_on_floor() and move_input.y < -0.60 and slide_cooldown <= 0.0:
		slide_dir = (-transform.basis.z).normalized()
		slide_timer = 0.55
		slide_cooldown = 1.4
		is_crouching = true
		_play_sfx(sfx_step, "res://assets/sfx/footstep_wood_000.ogg", -6.0)
		return
	is_crouching = true

func trigger_jump() -> void:
	jump_buffer_timer = 0.12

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
	reload_timer = 0.0
	burst_remaining = 0
	active_slot = (active_slot + 1) % weapon_configs.size()
	_equip_weapon_model()
	_play_sfx(sfx_ui, "res://assets/sfx/select_001.ogg", -8.0)
	_sync_hud_weapon()

func toggle_fire_mode() -> void:
	var cfg := weapon_configs[active_slot]
	var st := weapon_states[active_slot]
	if cfg.burst_count > 1:
		st["burst"] = not st["burst"]
	elif cfg.can_auto:
		st["auto"] = not st["auto"]
	_play_sfx(sfx_ui, "res://assets/sfx/click_001.ogg", -6.0)
	_sync_hud_weapon()

func reload_weapon() -> void:
	if reload_timer > 0.0:
		return
	var cfg := weapon_configs[active_slot]
	var st := weapon_states[active_slot]
	if st["mag"] >= cfg.mag_size or st["reserve"] <= 0:
		return
	reload_timer = cfg.reload_time
	_play_sfx(sfx_ui, "res://assets/sfx/click_001.ogg", -4.0)

func _finish_reload() -> void:
	var cfg := weapon_configs[active_slot]
	var st := weapon_states[active_slot]
	var needed: int = cfg.mag_size - st["mag"]
	var take: int = mini(needed, st["reserve"])
	st["mag"] += take
	st["reserve"] -= take
	_play_sfx(sfx_ui, "res://assets/sfx/confirmation_001.ogg", -6.0)
	_sync_hud_weapon()

func cycle_throwable() -> void:
	var order := ["FRAG", "SMOKE", "FLASH"]
	var idx := order.find(throw_type)
	throw_type = order[(idx + 1) % order.size()]
	hud.update_throwable(throw_type, throwables[throw_type])

func throw_current() -> void:
	if throwables[throw_type] <= 0:
		return
	throwables[throw_type] -= 1
	hud.update_throwable(throw_type, throwables[throw_type])
	var exp_pos := global_position + (-transform.basis.z) * 10.0
	if throw_type == "FRAG":
		_play_sfx(sfx_ui, "res://assets/sfx/explosionCrunch_000.ogg", -4.0)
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
	elif throw_type == "SMOKE":
		_play_sfx(sfx_ui, "res://assets/sfx/forceField_000.ogg", -6.0)
		_spawn_smoke_cloud(exp_pos)
	else:
		_play_sfx(sfx_ui, "res://assets/sfx/laserLarge_000.ogg", -4.0)
		_spawn_impact_spark(exp_pos, false)

func _spawn_smoke_cloud(pos: Vector3) -> void:
	var m := MeshInstance3D.new()
	var sph := SphereMesh.new()
	sph.radius = 3.2
	sph.height = 3.6
	m.mesh = sph
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.75, 0.80, 0.86, 0.72)
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.material_override = mat
	get_parent().add_child(m)
	m.global_position = pos + Vector3(0, 1.4, 0)
	get_tree().create_timer(7.0).timeout.connect(m.queue_free)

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
	var cfg := weapon_configs[active_slot]
	var st := weapon_states[active_slot]
	if st["mag"] <= 0:
		reload_weapon()
		return
	if spawn_shield_timer > 0.0:
		spawn_shield_timer = 0.0
		hud.set_loadout_btn_visible(false)
	fire_cooldown = cfg.fire_rate
	if not st["auto"]:
		is_firing = false
	_fire_single_round()
	if cfg.burst_count > 1 and st["burst"] and st["mag"] > 0:
		burst_remaining = mini(cfg.burst_count - 1, st["mag"])
		burst_timer = 0.065

func _fire_single_round() -> void:
	var cfg := weapon_configs[active_slot]
	var st := weapon_states[active_slot]
	if st["mag"] <= 0:
		return
	st["mag"] -= 1
	muzzle_light.light_energy = 3.2
	recoil_z = 0.08
	var crouch_mult := 0.62 if is_crouching else 1.0
	pitch = clampf(pitch + cfg.recoil_pitch * crouch_mult, -1.2, 1.2)
	yaw += randf_range(-cfg.recoil_yaw, cfg.recoil_yaw) * crouch_mult
	rotation.y = yaw
	head.rotation.x = pitch
	_play_sfx(sfx_gun, cfg.sfx_path, -4.0)
	_sync_hud_weapon()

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
			var dmg: float = cfg.damage * (cfg.headshot_mult if is_head else 1.0)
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
