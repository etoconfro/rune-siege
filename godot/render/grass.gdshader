// Пучки травы: ветер качает только кончики (как grass() в src/render/terrain.ts).
shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled;

varying float light;

void vertex() {
	VERTEX.x += VERTEX.y * 0.42 * sin(2.7 * TIME + VERTEX.x * 1.6 + VERTEX.z);
	light = min(1.0, VERTEX.y * 3.6);
}

void fragment() {
	ALBEDO = mix(vec3(0.25, 0.51, 0.17), vec3(0.71, 0.88, 0.29), light);
}
