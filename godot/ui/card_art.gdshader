// Обложка карты: скруглённые углы, серость и тёмная шторка, пока не хватает маны,
// блик, пробегающий по карте, когда она становится доступной.
shader_type canvas_item;

uniform vec2 size = vec2(100.0, 120.0);
uniform float radius = 9.0;
// Доля карты сверху под шторкой (сколько маны ещё ждать), 0 — готова.
uniform float need = 0.0;
uniform float gray = 0.0;
// Положение полосы блика: меньше -0.5 — блика нет.
uniform float shine = -1.0;

float rounded(vec2 p, vec2 half_size, float r) {
	vec2 q = abs(p) - half_size + r;
	return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void fragment() {
	vec4 c = texture(TEXTURE, UV);
	float l = dot(c.rgb, vec3(0.3, 0.59, 0.11));
	c.rgb = mix(c.rgb, vec3(l) * 0.8, gray);
	// Шторка: тёмная, с ровным краем и светлой кромкой.
	if (UV.y < need) {
		c.rgb = mix(c.rgb, vec3(0.07, 0.05, 0.13), 0.62);
	}
	c.rgb += vec3(0.9, 0.8, 1.0) * 0.35 * smoothstep(0.012, 0.0, abs(UV.y - need)) * step(0.001, need);
	// Низ карты темнее — на нём название.
	c.rgb *= mix(1.0, 0.55, smoothstep(0.7, 1.0, UV.y));
	float band = UV.x * 0.8 + UV.y * 0.5 - shine;
	c.rgb += vec3(1.0, 0.97, 0.85) * smoothstep(0.14, 0.0, abs(band)) * 0.6;
	vec2 p = (UV - 0.5) * size;
	float d = rounded(p, size * 0.5, radius);
	c.a *= clamp(0.5 - d, 0.0, 1.0);
	COLOR = c * COLOR;
}
