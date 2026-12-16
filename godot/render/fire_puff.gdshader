// Объёмный клуб взрыва: бугристый шар, раскрашенный полосами, как в мультфильме.
// age 0→1: белое ядро → жёлтый → оранжевый → тёмно-красный → дым, затем растворяется.
shader_type spatial;
render_mode unshaded, cull_back, shadows_disabled;

instance uniform float age = 0.0;
instance uniform float seed = 0.0;
varying vec3 obj;

float hash(vec3 p) {
	p = fract(p * 0.3183099 + 0.1);
	p *= 17.0;
	return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise(vec3 x) {
	vec3 i = floor(x);
	vec3 f = fract(x);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
				   mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
			   mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
				   mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}

void vertex() {
	obj = VERTEX;
	float n = noise(VERTEX * 3.1 + seed * 7.0) * 0.65 + noise(VERTEX * 7.0 + seed) * 0.35;
	VERTEX += NORMAL * (n - 0.5) * 0.32;
}

void fragment() {
	float n = noise(obj * 4.5 + vec3(seed * 3.0, -age * 2.5, 0.0));
	// К краю шара (и к низу) — холоднее: ядро светится, кромка темнеет.
	float facing = clamp(dot(NORMAL, VIEW), 0.0, 1.0);
	float heat = facing * 0.75 + n * 0.3 + obj.y * 0.25 + 0.3 - age * 1.35;
	vec3 smoke = mix(vec3(0.05, 0.042, 0.045), vec3(0.16, 0.14, 0.135), facing);
	vec3 c = smoke;
	c = mix(c, vec3(0.42, 0.028, 0.004), step(0.0, heat));
	c = mix(c, vec3(0.95, 0.2, 0.008), step(0.16, heat));
	c = mix(c, vec3(1.0, 0.42, 0.015), step(0.36, heat));
	c = mix(c, vec3(1.0, 0.78, 0.18), step(0.6, heat));
	// Дым растворяется рваными дырами.
	if (n < smoothstep(0.5, 1.0, age) * 1.05) {
		discard;
	}
	ALBEDO = c;
}
