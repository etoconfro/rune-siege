// Река: глубина к середине, рябь по течению, блики солнца, пена у берегов.
// Тот же рисунок, что waterFragment в src/render/terrain.ts.
shader_type spatial;
render_mode unshaded, shadows_disabled;

uniform float center = 0.0;
uniform float half_width = 1.0;
uniform vec3 deep;
uniform vec3 shallow;
uniform vec3 foam;

varying vec3 world;

void vertex() {
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	float time = TIME;
	vec2 p = world.xz;
	float d = abs(p.y - center) / half_width;
	vec3 col = mix(deep, shallow, smoothstep(0.15, 1.0, d));
	float a = sin(p.x * 1.6 - time * 1.1 + sin(p.y * 3.0 + time * 0.7) * 0.9);
	float b = sin(p.x * 3.1 - time * 1.9 + p.y * 4.3);
	col += 0.05 * a * b;
	float streak = sin(p.x * 2.3 - time * 1.5 + sin(p.y * 4.0 + p.x * 0.6) * 1.6) * 0.5 + 0.5;
	col = mix(col, vec3(0.8, 0.95, 1.0), smoothstep(0.955, 1.0, streak) * 0.3 * (1.0 - d * 0.6));
	float glint = sin(p.x * 9.0 + time * 0.8) * sin(p.y * 13.0 - time * 1.3 + p.x * 2.0);
	col += vec3(0.5) * smoothstep(0.93, 1.0, glint) * (1.0 - d);
	float wave = sin(p.x * 5.0 + time * 2.0) * sin(p.x * 2.1 - time * 1.2 + p.y * 7.0);
	float edge = smoothstep(0.72 + 0.06 * wave, 0.96, d);
	col = mix(col, foam, edge * 0.85);
	ALBEDO = col;
}
