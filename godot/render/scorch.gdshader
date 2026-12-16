// Подпалина от руны: мягкое коричневое пятно, гаснет к краю.
shader_type spatial;
render_mode unshaded, depth_draw_never, shadows_disabled;

uniform float fade = 1.0;

void fragment() {
	vec2 p = UV - 0.5;
	float r = length(p) * 2.0 + 0.08 * sin(atan(p.y,p.x) * 12.0 + sin(p.x * 33.0));
	ALBEDO = vec3(0.095, 0.038, 0.016);
	ALPHA = (1.0 - smoothstep(0.3, 1.0, r)) * 0.75 * fade;
}
