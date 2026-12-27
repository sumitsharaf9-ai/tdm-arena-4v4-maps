extends CharacterBody3D

@export var team: String = "RED"
var hp: float = 150.0
var speed: float = 4.2
var strafe_dir: float = 1.0
var strafe_timer: float = 1.5
var shoot_timer: float = 0.9
var anim_t: float = 0.0
var visual_root: Node3D

func _ready() -> void:
	visual_root = Node3D.new()
	add_child(visual_root)

	var models := [
		"res://assets/models/characters/Models/character-medium.glb",
		"res://assets/models/characters/Models/character-large.glb",
		"res://assets/models/characters/Models/character-small.glb",
		"res://assets/models/characters/Models/character-feminine.glb"
	]
	var pick: String = models[randi() % models.size()]
	var scn := load(pick) as PackedScene
	if scn:
		var m := scn.instantiate()
		m.scale = Vector3(0.62, 0.62, 0.62)
		m.rotation.y = PI
		visual_root.add_child(m)

	var ring := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = 0.55
	cyl.bottom_radius = 0.55
	cyl.height = 0.04
	ring.mesh = cyl
	var rmat := StandardMaterial3D.new()
	rmat.albedo_color = Color(0.15, 0.55, 0.95) if team == "BLUE" else Color(0.92, 0.22, 0.22)
	rmat.emission_enabled = true
	rmat.emission = rmat.albedo_color
	rmat.emission_energy_multiplier = 1.2
	ring.material_override = rmat
	ring.position.y = 0.04
	add_child(ring)

	var col := CollisionShape3D.new()
	var shape := CapsuleShape3D.new()
	shape.radius = 0.4
	shape.height = 1.75
	col.shape = shape
	col.position.y = 0.9
	add_child(col)

func _physics_process(delta: float) -> void:
	var gm := get_parent().get_parent()
	if not gm or not gm.get("match_active"):
		return
	if not is_on_floor():
		velocity.y -= 18.0 * delta

	strafe_timer -= delta
	if strafe_timer <= 0.0:
		strafe_dir *= -1.0
		strafe_timer = randf_range(1.1, 2.2)

	var target := _find_nearest_enemy()
	if target:
		var to_t := target.global_position - global_position
		to_t.y = 0.0
		var dist := to_t.length()
		if dist > 0.2:
			var fwd := to_t.normalized()
			var right := Vector3(-fwd.z, 0, fwd.x)
			var move_fwd := 1.0 if dist > 14.0 else (-0.4 if dist < 6.0 else 0.0)
			var move_vec := (fwd * move_fwd + right * strafe_dir * 0.7).normalized()
			velocity.x = move_vec.x * speed
			velocity.z = move_vec.z * speed
			look_at(global_position + fwd, Vector3.UP)

		shoot_timer -= delta
		if shoot_timer <= 0.0 and dist < 26.0:
			shoot_timer = randf_range(0.65, 1.15)
			if randf() < 0.28 and target.has_method("take_damage"):
				target.take_damage(12.0, team)
	move_and_slide()

	if Vector2(velocity.x, velocity.z).length() > 0.4:
		anim_t += delta * 10.0
		visual_root.position.y = absf(sin(anim_t)) * 0.08
	else:
		visual_root.position.y = lerpf(visual_root.position.y, 0.0, delta * 10.0)

func _find_nearest_enemy() -> Node3D:
	var best: Node3D = null
	var best_d := 9999.0
	var candidates: Array = []
	var gm := get_parent().get_parent()
	if gm:
		var p := gm.get_node_or_null("Player")
		if p:
			candidates.append(p)
		for child in get_parent().get_children():
			candidates.append(child)
	for child in candidates:
		if child == self or not child.has_method("take_damage"):
			continue
		if child.get("team") != team:
			var d := global_position.distance_to(child.global_position)
			if d < best_d:
				best_d = d
				best = child
	return best

func take_damage(amount: float, attacker_team: String) -> bool:
	if attacker_team == team:
		return false
	hp -= amount
	if hp <= 0.0:
		hp = 150.0
		var spawn_z := 26.0 if team == "BLUE" else -26.0
		global_position = Vector3(randf_range(-10.0, 10.0), 1.0, spawn_z)
		var gm := get_parent().get_parent()
		if gm:
			gm.register_kill(attacker_team)
		return true
	return false
