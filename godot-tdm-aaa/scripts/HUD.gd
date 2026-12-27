extends CanvasLayer

@onready var score_label: Label = $TopBar/ScoreLabel
@onready var kd_label: Label = $TopBar/KDLabel
@onready var kill_feed_label: Label = $KillFeedLabel
@onready var hp_bar: ProgressBar = $BottomHUD/HPBar
@onready var weapon_label: Label = $BottomHUD/WeaponLabel
@onready var fire_mode_btn: Button = $TouchButtons/FireModeBtn
@onready var frag_btn: Button = $TouchButtons/FragBtn
@onready var heal_btn: Button = $TouchButtons/HealBtn
@onready var loadout_btn: Button = $TouchButtons/LoadoutBtn
@onready var hitmarker: Label = $Crosshair/Hitmarker
@onready var scope_overlay: ColorRect = $ScopeOverlay
@onready var lobby_panel: Panel = $LobbyPanel
@onready var settings_panel: Panel = $SettingsPanel
@onready var net_status_label: Label = $LobbyPanel/NetStatusLabel
@onready var ip_input: LineEdit = $LobbyPanel/IPInput
@onready var end_panel: Panel = $EndPanel
@onready var end_label: Label = $EndPanel/EndLabel
@onready var radar_panel: Panel = $RadarPanel
@onready var radar_player_dot: ColorRect = $RadarPanel/PlayerDot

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
	if not gm.match_active or settings_panel.visible:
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
	settings_panel.visible = false
	end_panel.visible = false
	$TouchButtons.visible = false
	$TopBar.visible = false
	$BottomHUD.visible = false
	$Crosshair.visible = false
	radar_panel.visible = false
	scope_overlay.visible = false

func hide_lobby() -> void:
	lobby_panel.visible = false
	settings_panel.visible = false
	end_panel.visible = false
	$TouchButtons.visible = true
	$TopBar.visible = true
	$BottomHUD.visible = true
	$Crosshair.visible = true
	radar_panel.visible = true

func set_net_status(msg: String) -> void:
	net_status_label.text = msg

func set_scope_overlay(active: bool) -> void:
	scope_overlay.visible = active

func set_loadout_btn_visible(vis: bool) -> void:
	loadout_btn.visible = vis

func update_scores(blue: int, red: int, time_sec: float) -> void:
	var mins := int(time_sec) / 60
	var secs := int(time_sec) % 60
	score_label.text = "BLUE %d  |  %02d:%02d  |  %d RED" % [blue, mins, secs, red]

func update_kd(k: int, d: int) -> void:
	kd_label.text = "K %d / D %d" % [k, d]

func add_kill_feed(txt: String) -> void:
	kill_feed_label.text = txt

func update_hp(hp: float, max_hp: float) -> void:
	hp_bar.max_value = max_hp
	hp_bar.value = maxf(0.0, hp)

func update_weapon_ui(w_name: String, mag: int, reserve: int, mode_str: String) -> void:
	weapon_label.text = "%s  %d / %d" % [w_name, mag, reserve]
	fire_mode_btn.text = mode_str

func update_throwable(t_name: String, count: int) -> void:
	frag_btn.text = "%s (%d)" % [t_name, count]

func update_heal(count: int) -> void:
	heal_btn.text = "HEAL (%d)" % count

func update_radar(p_pos: Vector3, _p_yaw: float, _bots_node: Node3D) -> void:
	var rx := clampf((p_pos.x + 24.0) / 48.0, 0.05, 0.95) * 86.0
	var rz := clampf((p_pos.z + 34.0) / 68.0, 0.05, 0.95) * 86.0
	radar_player_dot.position = Vector2(rx, rz)

func flash_hitmarker(is_head: bool = false) -> void:
	hitmarker.modulate = Color(1.0, 0.85, 0.15) if is_head else Color(1.0, 1.0, 1.0)
	hitmarker.visible = true
	hit_timer = 0.14

func show_match_end(title: String, blue: int, red: int, kills: int, deaths: int, dmg: float) -> void:
	end_panel.visible = true
	$TouchButtons.visible = false
	radar_panel.visible = false
	end_label.text = "%s\nBLUE %d - %d RED\nK: %d  |  D: %d  |  DMG: %d" % [title, blue, red, kills, deaths, int(dmg)]

func _on_map_warehouse() -> void: chosen_map = "warehouse"
func _on_map_cyberlab() -> void: chosen_map = "cyberlab"
func _on_map_dockyard() -> void: chosen_map = "dockyard"
func _on_map_canyon() -> void: chosen_map = "canyon"
func _on_start_match() -> void: gm.start_match(chosen_map)
func _on_host_pressed() -> void: gm.host_hotspot_game()
func _on_join_pressed() -> void: gm.join_hotspot_game(ip_input.text.strip_edges())
func _on_back_lobby_pressed() -> void: gm.return_to_lobby()

func _on_settings_pressed() -> void:
	settings_panel.visible = not settings_panel.visible

func _on_close_settings() -> void:
	settings_panel.visible = false

func _on_hip_sens_changed(val: float) -> void:
	player.hip_sens = val

func _on_ads_sens_changed(val: float) -> void:
	player.ads_sens = val

func _on_gyro_toggled(on: bool) -> void:
	player.gyro_enabled = on

func _on_fps_30() -> void:
	Engine.max_fps = 30
	if gm.fps_guard: gm.fps_guard.target_fps = 30
func _on_fps_60() -> void:
	Engine.max_fps = 60
	if gm.fps_guard: gm.fps_guard.target_fps = 60

func _on_end_match_early() -> void:
	settings_panel.visible = false
	gm.end_match_early()

func _on_fire_down() -> void: player.is_firing = true
func _on_fire_up() -> void: player.is_firing = false
func _on_scope_pressed() -> void: player.toggle_scope()
func _on_crouch_pressed() -> void: player.toggle_crouch()
func _on_jump_pressed() -> void: player.trigger_jump()
func _on_reload_pressed() -> void: player.reload_weapon()
func _on_switch_gun_pressed() -> void: player.cycle_weapon()
func _on_fire_mode_pressed() -> void: player.toggle_fire_mode()
func _on_frag_pressed() -> void: player.throw_current()
func _on_swap_throw_pressed() -> void: player.cycle_throwable()
func _on_heal_pressed() -> void: player.use_medkit()
func _on_peek_l_pressed() -> void: player.toggle_peek(-1)
func _on_peek_r_pressed() -> void: player.toggle_peek(1)
func _on_eye_down() -> void: player.free_look_active = true
func _on_eye_up() -> void: player.free_look_active = false
