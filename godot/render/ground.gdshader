// Поле арены одним шейдером: трава полосами, тропы к мостам, река с бликами, кромка.
// Координаты мира: x = sim.x, z = -sim.y; поле 18×32 клетки, центр в (0, 0).
shader_type spatial;
render_mode diffuse_lambert, specular_disabled;

uniform vec3 grass_a : source_color = vec3(0.47, 0.76, 0.33);
uniform vec3 grass_b : source_color = vec3(0.43, 0.72, 0.30);
uniform vec3 outside : source_color = vec3(0.30, 0.55, 0.24);
uniform vec3 path : source_color = vec3(0.86, 0.76, 0.55);
uniform vec3 water : source_color = vec3(0.22, 0.60, 0.86);
uniform vec3 water_deep : source_color = vec3(0.14, 0.45, 0.75);

varying vec3 world;

void vertex() {
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

// Расстояние до отрезка тропы (в клетках).
float seg(vec2 p, vec2 a, vec2 b) {
	vec2 pa = p - a, ba = b - a;
	float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
	return length(pa - ba * h);
}

void fragment() {
	vec2 s = vec2(world.x, -world.z);          // точка симуляции
	vec2 cell = s + vec2(9.0, 16.0);           // col, row (дробные)
	bool inside = cell.x >= 0.0 && cell.x <= 18.0 && cell.y >= 0.0 && cell.y <= 32.0;
	float n = noise(s * 1.7) * 0.6 + noise(s * 5.3) * 0.4;
	vec3 c = mod(floor(cell.y / 2.0), 2.0) < 1.0 ? grass_a : grass_b;
	c *= 0.94 + 0.12 * n;
	// Тропы: от моста к боковым башням и от боковых к главной, для обеих сторон.
	float d = 1e3;
	for (int side = 0; side < 2; side++) {
		float m = side == 0 ? 1.0 : -1.0;
		for (int lane = 0; lane < 2; lane++) {
			float x = lane == 0 ? -5.0 : 5.0;
			d = min(d, seg(s, vec2(x, 0.0), vec2(x, -9.0 * m)));
			d = min(d, seg(s, vec2(x, -9.0 * m), vec2(x * 0.4, -12.5 * m)));
		}
	}
	float edge = noise(s * 3.0) * 0.25;
	c = mix(c, path * (0.93 + 0.1 * n), 1.0 - smoothstep(0.75 + edge, 1.05 + edge, d));
	// Река: ряды 15–16, то есть sim.y от -1 до 1.
	float river = 1.0 - smoothstep(0.96, 1.02, abs(s.y));
	float t = TIME * 0.6;
	float wave = noise(vec2(s.x * 1.3 - t, s.y * 4.0)) * 0.6 + noise(vec2(s.x * 3.1 + t * 1.4, s.y * 7.0)) * 0.4;
	vec3 w = mix(water_deep, water, smoothstep(0.0, 1.0, abs(s.y))) + vec3(0.5) * smoothstep(0.78, 0.92, wave);
	vec3 bank = vec3(0.55, 0.44, 0.28);
	c = mix(c, bank, (1.0 - smoothstep(1.0, 1.18, abs(s.y))) * (1.0 - river));
	c = mix(c, w, river);
	if (!inside) {
		c = outside * (0.9 + 0.15 * n);
	}
	ALBEDO = c;
	ROUGHNESS = mix(1.0, 0.25, river);
}
