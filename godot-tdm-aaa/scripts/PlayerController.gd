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
	{"name": "M416", "mag": 30, "max_mag": 30, "reserve": 120, "dmg": 24.0, "rate": 0.095, "auto": true},
	{"name": "AKM", "mag": 30, "max_mag": 30, "reserve": 120, "dmg": 34.0, "rate": 0.115, "auto": true},
	{"name": "KAR98", "mag": 5, "max_mag": 5, "reserve": 30, "dmg": 88.0, "rate": 1.15, "auto": false}
]
var active_slot: int = 0
var fire_cooldown: float = 0.0

@onready var head: Node3D = $Head
@onready var cam: Camera3D = $Head/Camera3D
@onready var ray: RayCast3D = $Head/Camera3D/RayCast3D
@onready var muzzle_light: OmniLight3D = $Head/Camera3D/MuzzleLight
@onready var hud = get_parent().get_node("HUD")

func _ready() -> void:
	position = Vector3(0, 1.0, 27)
	hud.update_hp(hp, MAX_HP)
	hud.update_weapon(weapons[active_slot])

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
