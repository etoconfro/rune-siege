// Тени облаков: мягкие тёмные пятна медленно плывут по полю.
shader_type spatial;
render_mode unshaded, depth_draw_never, shadows_disabled, cull_disabled;

uniform sampler2D spots : filter_linear_mipmap, repeat_enable;
uniform vec3 tint = vec3(0.0034, 0.0103, 0.0052);

void fragment() {
	vec2 uv = UV * 3.0 + vec2(TIME * 0.006, -TIME * 0.0025);
	ALBEDO = tint;
	ALPHA = texture(spots, uv).a * 0.5;
}
