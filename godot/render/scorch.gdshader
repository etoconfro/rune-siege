// Подпалина от руны: мягкое коричневое пятно, гаснет к краю.
shader_type spatial;
render_mode unshaded, depth_draw_never, shadows_disabled;

uniform float fade = 1.0;

void fragment() {
	float r = length(UV - 0.5) * 2.0;
	ALBEDO = vec3(0.32, 0.22, 0.12);
	ALPHA = (1.0 - smoothstep(0.3, 1.0, r)) * 0.55 * fade;
}
