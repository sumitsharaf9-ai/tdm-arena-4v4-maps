extends CanvasLayer

@onready var score_label: Label = $TopBar/ScoreLabel
@onready var hp_bar: ProgressBar = $BottomHUD/HPBar
@onready var weapon_label: Label = $BottomHUD/WeaponLabel
@onready var fire_mode_btn: Button = $TouchButtons/FireModeBtn
@onready var frag_btn: Button = $TouchButtons/FragBtn
@onready var hitmarker: Label = $Crosshair/Hitmarker
@onready var scope_overlay: ColorRect = $ScopeOverlay
@onready var lobby_panel: Panel = $LobbyPanel
@onready var net_status_label: Label = $LobbyPanel/NetStatusLabel
@onready var ip_input: LineEdit = $LobbyPanel/IPInput
@onready var end_panel: Panel = $EndPanel
@onready var end_label: Label = $EndPanel/EndLabel

var hit_timer: float = 0.0
var joy_touch_idx: int = -1
var joy_origin: Vector2 = Vector2.ZERO
var look_touch_idx: int = -1
var look_last: Vector2 = Vector2.ZERO
var chosen_map: String = "warehouse"

@onready var gm = get_parent()
@onready var player = get_parent().get_node("Player")

func _process(delta: float) -> void:
	if hit_timer > 0.0:
		hit_timer -= delta
		if hit_timer <= 0.0:
			hitmarker.visible = false

func _input(event: InputEvent) -> void:
	if not gm.match_active:
		return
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

func show_lobby() -> void:
	lobby_panel.visible = true
	end_panel.visible = false
	$TouchButtons.visible = false
	$TopBar.visible = false
	$BottomHUD.visible = false
	$Crosshair.visible = false
	scope_overlay.visible = false

func hide_lobby() -> void:
	lobby_panel.visible = false
	end_panel.visible = false
	$TouchButtons.visible = true
	$TopBar.visible = true
	$BottomHUD.visible = true
	$Crosshair.visible = true

func set_net_status(msg: String) -> void:
	net_status_label.text = msg

func set_scope_overlay(active: bool) -> void:
	scope_overlay.visible = active

func update_scores(blue: int, red: int, time_sec: float) -> void:
	var mins := int(time_sec) / 60
	var secs := int(time_sec) % 60
	score_label.text = "BLUE %d  |  %02d:%02d  |  %d RED" % [blue, mins, secs, red]

func update_hp(hp: float, max_hp: float) -> void:
	hp_bar.max_value = max_hp
	hp_bar.value = maxf(0.0, hp)

func update_weapon(w: Dictionary) -> void:
	weapon_label.text = "%s  %d / %d" % [w["name"], w["mag"], w["reserve"]]
	fire_mode_btn.text = "AUTO" if w["auto"] else "SINGLE"

func update_frag(count: int) -> void:
	frag_btn.text = "FRAG (%d)" % count

func flash_hitmarker() -> void:
	hitmarker.visible = true
	hit_timer = 0.12

func show_match_end(title: String, blue: int, red: int, kills: int, deaths: int, dmg: float) -> void:
	end_panel.visible = true
	$TouchButtons.visible = false
	end_label.text = "%s\nBLUE %d - %d RED\nK: %d  |  D: %d  |  DMG: %d" % [title, blue, red, kills, deaths, int(dmg)]

func _on_map_warehouse() -> void: chosen_map = "warehouse"
func _on_map_cyberlab() -> void: chosen_map = "cyberlab"
func _on_map_dockyard() -> void: chosen_map = "dockyard"
func _on_map_canyon() -> void: chosen_map = "canyon"
func _on_start_match() -> void: gm.start_match(chosen_map)
func _on_host_pressed() -> void: gm.host_hotspot_game()
func _on_join_pressed() -> void: gm.join_hotspot_game(ip_input.text.strip_edges())
func _on_back_lobby_pressed() -> void: gm.return_to_lobby()

func _on_fire_down() -> void: player.is_firing = true
func _on_fire_up() -> void: player.is_firing = false
func _on_scope_pressed() -> void: player.toggle_scope()
func _on_crouch_pressed() -> void: player.toggle_crouch()
func _on_jump_pressed() -> void: player.trigger_jump()
func _on_reload_pressed() -> void: player.reload_weapon()
func _on_switch_gun_pressed() -> void: player.cycle_weapon()
func _on_fire_mode_pressed() -> void: player.toggle_fire_mode()
func _on_frag_pressed() -> void: player.throw_frag()
