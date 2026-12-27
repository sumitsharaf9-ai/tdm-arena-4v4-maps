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

var move_input: Vector2 = Vector2.ZERO
var yaw: float = 0.0
var pitch: float = 0.0

var weapons := [
	{"name": "M416", "mag": 30, "max_mag": 30, "reserve": 120, "dmg": 24.0, "rate": 0.095, "auto": true, "glb": "res://assets/models/weapons/blaster-d.glb"},
	{"name": "AKM", "mag": 30, "max_mag": 30, "reserve": 120, "dmg": 34.0, "rate": 0.115, "auto": true, "glb": "res://assets/models/weapons/blaster-f.glb"},
	{"name": "KAR98", "mag": 5, "max_mag": 5, "reserve": 30, "dmg": 88.0, "rate": 1.15, "auto": false, "glb": "res://assets/models/weapons/blaster-r.glb"}
]
var active_slot: int = 0
var fire_cooldown: float = 0.0
var bob_time: float = 0.0
var recoil_z: float = 0.0

var weapon_holder: Node3D
var weapon_model: Node3D

@onready var head: Node3D = $Head
@onready var cam: Camera3D = $Head/Camera3D
@onready var ray: RayCast3D = $Head/Camera3D/RayCast3D
@onready var muzzle_light: OmniLight3D = $Head/Camera3D/MuzzleLight
@onready var hud = get_parent().get_node("HUD")

func _ready() -> void:
	position = Vector3(0, 1.0, 27)
	weapon_holder = Node3D.new()
	weapon_holder.position = Vector3(0.26, -0.22, -0.45)
	cam.add_child(weapon_holder)
	_equip_weapon_model()
	hud.update_hp(hp, MAX_HP)
	hud.update_weapon(weapons[active_slot])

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

func _physics_process(delta: float) -> void:
	if not is_on_floor():
		velocity.y -= GRAVITY * delta

	if fire_cooldown > 0.0:
		fire_cooldown -= delta

	if muzzle_light.light_energy > 0.0:
		muzzle_light.light_energy = maxf(0.0, muzzle_light.light_energy - delta * 24.0)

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

	var target_head_y := 0.95 if is_crouching else 1.62
	head.position.y = lerpf(head.position.y, target_head_y, delta * 14.0)

	var target_fov := 42.0 if is_scoped else 68.0
	cam.fov = lerpf(cam.fov, target_fov, delta * 14.0)

	# Weapon sway, walk bobbing & recoil recovery
	var move_mag := Vector2(velocity.x, velocity.z).length()
	if move_mag > 0.4 and is_on_floor():
		bob_time += delta * (9.5 if not is_crouching else 6.0)
	else:
		bob_time += delta * 1.8
	recoil_z = lerpf(recoil_z, 0.0, delta * 16.0)
	var bob_x := sin(bob_time) * (0.012 if move_mag > 0.4 else 0.002)
	var bob_y := absf(cos(bob_time)) * (0.014 if move_mag > 0.4 else 0.002)
	var base_pos := Vector3(0.0, -0.16, -0.38) if is_scoped else Vector3(0.26, -0.22, -0.45)
	weapon_holder.position = weapon_holder.position.lerp(base_pos + Vector3(bob_x, -bob_y, recoil_z), delta * 16.0)

	if is_firing and fire_cooldown <= 0.0:
		_shoot()

func add_look_delta(dx: float, dy: float) -> void:
	var sens := 0.0022 if is_scoped else 0.0042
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

func switch_weapon(slot_idx: int) -> void:
	if slot_idx >= 0 and slot_idx < weapons.size():
		active_slot = slot_idx
		_equip_weapon_model()
		hud.update_weapon(weapons[active_slot])

func reload_weapon() -> void:
	var w: Dictionary = weapons[active_slot]
	var needed: int = w["max_mag"] - w["mag"]
	if needed > 0 and w["reserve"] > 0:
		var take: int = mini(needed, w["reserve"])
		w["mag"] += take
		w["reserve"] -= take
		hud.update_weapon(w)

func _shoot() -> void:
	var w: Dictionary = weapons[active_slot]
	if w["mag"] <= 0:
		reload_weapon()
		return
	w["mag"] -= 1
	fire_cooldown = w["rate"]
	muzzle_light.light_energy = 3.2
	recoil_z = 0.08
	pitch = clampf(pitch + 0.015, -1.2, 1.2)
	head.rotation.x = pitch
	hud.update_weapon(w)

	if not w["auto"]:
		is_firing = false

	ray.force_raycast_update()
	if ray.is_colliding():
		var collider := ray.get_collider()
		if collider and collider.has_method("take_damage"):
			collider.take_damage(w["dmg"], team)
			hud.flash_hitmarker()

func take_damage(amount: float, attacker_team: String) -> void:
	if attacker_team == team:
		return
	hp -= amount
	hud.update_hp(hp, MAX_HP)
	if hp <= 0.0:
		hp = MAX_HP
		position = Vector3(randf_range(-8.0, 8.0), 1.0, 27.0)
		hud.update_hp(hp, MAX_HP)
		get_parent().register_kill(attacker_team)
