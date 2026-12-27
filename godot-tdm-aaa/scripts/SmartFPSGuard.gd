extends Node
class_name SmartFPSGuard

signal quality_adjusted(tier_name: String, render_scale: float)

var target_fps: int = 60
var fps_history: Array[float] = []
var running_sum: float = 0.0
var eval_timer: float = 0.0
var current_scale: float = 1.0
var thermal_guarded: bool = false

func _process(delta: float) -> void:
	var fps := float(Engine.get_frames_per_second())
	running_sum += fps
	fps_history.append(fps)
	if fps_history.size() > 60:
		running_sum -= fps_history.pop_front()

	eval_timer += delta
	if eval_timer >= 2.5 and fps_history.size() >= 30:
		eval_timer = 0.0
		var avg := running_sum / float(fps_history.size())
		var vp := get_viewport()
		if avg < float(target_fps) * 0.72 and current_scale > 0.65:
			current_scale = maxf(0.65, current_scale - 0.15)
			thermal_guarded = true
			if vp:
				vp.scaling_3d_scale = current_scale
			emit_signal("quality_adjusted", "THERMAL GUARD", current_scale)

func set_quality_preset(preset: String) -> void:
	var vp := get_viewport()
	if not vp:
		return
	match preset:
		"balanced":
			current_scale = 0.75
			vp.msaa_3d = Viewport.MSAA_DISABLED
		"high":
			current_scale = 0.9
			vp.msaa_3d = Viewport.MSAA_2X
		_:
			current_scale = 1.0
			vp.msaa_3d = Viewport.MSAA_2X
	vp.scaling_3d_scale = current_scale
	thermal_guarded = false
