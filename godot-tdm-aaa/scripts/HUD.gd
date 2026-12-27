extends CanvasLayer

@onready var score_label: Label = $TopBar/ScoreLabel
@onready var hp_bar: ProgressBar = $BottomHUD/HPBar
@onready var weapon_label: Label = $BottomHUD/WeaponLabel
@onready var hitmarker: Label = $Crosshair/Hitmarker
@onready var end_panel: Panel = $EndPanel
@onready var end_label: Label = $EndPanel/EndLabel

var hit_timer: float = 0.0
var joy_touch_idx: int = -1
var joy_origin: Vector2 = Vector2.ZERO
var look_touch_idx: int = -1
var look_last: Vector2 = Vector2.ZERO

@onready var player = get_parent().get_node("Player")

func _process(delta: float) -> void:
	if hit_timer > 0.0:
		hit_timer -= delta
		if hit_timer <= 0.0:
			hitmarker.visible = false

func _input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		var t := event as InputEventScreenTouch
		var half_w := get_viewport().get_visible_rect().size.x * 0.45
		if t.pressed:
			if t.position.x < half_w and joy_touch_idx == -1:
				joy_touch_idx = t.index
				joy_origin = t.position
			elif t.position.x >= half_w and look_touch_idx == -1:
				look_touch_idx = t.index
				look_last = t.position
		else:
			if t.index == joy_touch_idx:
				joy_touch_idx = -1
				player.move_input = Vector2.ZERO
			elif t.index == look_touch_idx:
				look_touch_idx = -1
	elif event is InputEventScreenDrag:
		var d := event as InputEventScreenDrag
		if d.index == joy_touch_idx:
			var delta_v := (d.position - joy_origin) / 60.0
			if delta_v.length() > 1.0:
				delta_v = delta_v.normalized()
			player.move_input = delta_v
		elif d.index == look_touch_idx:
			var diff := d.position - look_last
			look_last = d.position
			player.add_look_delta(diff.x, diff.y)

func update_scores(blue: int, red: int, time_sec: float) -> void:
	var mins := int(time_sec) / 60
	var secs := int(time_sec) % 60
	score_label.text = "BLUE %d  |  %02d:%02d  |  %d RED" % [blue, mins, secs, red]

func update_hp(hp: float, max_hp: float) -> void:
	hp_bar.max_value = max_hp
	hp_bar.value = maxf(0.0, hp)

func update_weapon(w: Dictionary) -> void:
	weapon_label.text = "%s  %d / %d" % [w["name"], w["mag"], w["reserve"]]

func flash_hitmarker() -> void:
	hitmarker.visible = true
	hit_timer = 0.12

func show_match_end(title: String, blue: int, red: int) -> void:
	end_panel.visible = true
	end_label.text = "%s\nBLUE %d - %d RED" % [title, blue, red]

func _on_fire_down() -> void:
	player.is_firing = true

func _on_fire_up() -> void:
	player.is_firing = false

func _on_scope_pressed() -> void:
	player.toggle_scope()

func _on_crouch_pressed() -> void:
	player.toggle_crouch()

func _on_jump_pressed() -> void:
	player.trigger_jump()

func _on_reload_pressed() -> void:
	player.reload_weapon()
