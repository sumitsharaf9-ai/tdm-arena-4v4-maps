extends Resource
class_name WeaponConfig

@export var weapon_name: String = "M416"
@export var damage: float = 24.0
@export var headshot_mult: float = 1.6
@export var fire_rate: float = 0.095
@export var mag_size: int = 30
@export var reserve_max: int = 120
@export var reload_time: float = 1.5
@export var can_auto: bool = true
@export var burst_count: int = 1
@export var recoil_pitch: float = 0.016
@export var recoil_yaw: float = 0.008
@export var ads_fov: float = 42.0
@export var glb_path: String = "res://assets/models/weapons/blaster-d.glb"
@export var sfx_path: String = "res://assets/sfx/rifle.wav"

static func create_weapon(w_name: String, dmg: float, rate: float, mag: int, res: int, auto: bool, burst: int, rec_p: float, fov: float, glb: String, sfx: String) -> WeaponConfig:
	var cfg := WeaponConfig.new()
	cfg.weapon_name = w_name
	cfg.damage = dmg
	cfg.fire_rate = rate
	cfg.mag_size = mag
	cfg.reserve_max = res
	cfg.can_auto = auto
	cfg.burst_count = burst
	cfg.recoil_pitch = rec_p
	cfg.recoil_yaw = rec_p * 0.45
	cfg.ads_fov = fov
	cfg.glb_path = glb
	cfg.sfx_path = sfx
	return cfg
