extends CharacterBody3D

@export var team: String = "RED"
var hp: float = 150.0
var speed: float = 4.2
var strafe_dir: float = 1.0
var strafe_timer: float = 1.5
var shoot_timer: float = 0.9

func _ready() -> void:
	var mesh_inst := MeshInstance3D.new()
	var cap := CapsuleMesh.new()
	cap.radius = 0.38
	cap.height = 1.75
	mesh_inst.mesh = cap

	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.15, 0.55, 0.95) if team == "BLUE" else Color(0.92, 0.22, 0.22)
	mat.roughness = 0.45
	mesh_inst.material_override = mat
	mesh_inst.position.y = 0.9
	add_child(mesh_inst)

	var col := CollisionShape3D.new()
	var shape := CapsuleShape3D.new()
	shape.radius = 0.4
	shape.height = 1.75
	col.shape = shape
	col.position.y = 0.9
	add_child(col)

func _physics_process(delta: float) -> void:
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

func _find_nearest_enemy() -> Node3D:
	var best: Node3D = null
	var best_d := 9999.0
	for child in get_parent().get_children():
		if child == self or not child.has_method("take_damage"):
			continue
		if child.get("team") != team:
			var d := global_position.distance_to(child.global_position)
			if d < best_d:
				best_d = d
				best = child
	return best

func take_damage(amount: float, attacker_team: String) -> void:
	if attacker_team == team:
		return
	hp -= amount
	if hp <= 0.0:
		hp = 150.0
		var spawn_z := 26.0 if team == "BLUE" else -26.0
		global_position = Vector3(randf_range(-10.0, 10.0), 1.0, spawn_z)
		get_parent().register_kill(attacker_team)
