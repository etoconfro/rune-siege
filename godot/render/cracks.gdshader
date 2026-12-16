// Трещины от удара голема: тёмные ломаные лучи из центра, тают через пару секунд.
shader_type spatial;
render_mode unshaded, depth_draw_never, shadows_disabled;

uniform float fade = 1.0;
uniform float seed = 0.0;

float hash(float n) {
	return fract(sin(n * 127.1 + seed * 311.7) * 43758.5453);
}

void fragment() {
	vec2 p = (UV - 0.5) * 2.0;
	float r = length(p);
	float ang = atan(p.y, p.x);
	float a = 0.0;
	for (int i = 0; i < 7; i++) {
		float fi = float(i);
		float base = TAU * fi / 7.0 + hash(fi) * 0.6;
		float len = 0.55 + 0.45 * hash(fi + 9.0);
		// Излом: угол луча чуть гуляет с расстоянием.
		float bend = (hash(fi + 3.0) - 0.5) * 0.9 * r + sin(r * 11.0 + fi) * 0.05;
		float d = abs(mod(ang - base - bend + PI, TAU) - PI) * r;
		float w = 0.045 * (1.0 - r / len);
		a = max(a, (1.0 - smoothstep(w * 0.5, w, d)) * step(r, len));
	}
	float pit = 1.0 - smoothstep(0.08, 0.3, r);
	ALBEDO = vec3(0.16, 0.12, 0.09);
	ALPHA = max(a, pit * 0.6) * 0.8 * fade;
}
