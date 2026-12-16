// Один след вдоль касательной к дуге. Шум уносит языки огня от ядра к дыму.
shader_type spatial;
render_mode unshaded, depth_draw_never, shadows_disabled, cull_disabled;

instance uniform float progress = 0.0;

float hash(vec2 p) {
	vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	vec2 i = floor(p);
	return mix(mix(hash(i), hash(i+vec2(1,0)), f.x),
			   mix(hash(i+vec2(0,1)), hash(i+vec2(1)), f.x), f.y);
}

void fragment() {
	vec2 p = vec2(UV.x * 5.5 - 4.25, (0.5 - UV.y) * 3.0);
	float tail = max(0.0, -p.x);
	p.y += tail * tail * 0.065;
	vec2 flow = vec2(p.x + progress * 7.0, p.y);
	float n = noise(flow * vec2(2.6, 4.0)) * 0.7 + noise(flow * vec2(6.0, 11.0)) * 0.3;
	float smoke = 1.0 - smoothstep(0.25, 0.75, abs(p.y) + n * 0.7 - 0.36);
	smoke *= smoothstep(0.7, 1.9, tail) * (1.0 - smoothstep(2.2, 4.0, tail));
	float radius = length(vec2(max(p.x, 0.0), p.y));
	float heat = 0.62 - radius - 0.21 * tail + (n - 0.5) * (0.18 + 0.45 * tail);
	float core = 0.5 - length(p * vec2(0.78, 1.0));
	heat = max(heat, core + 0.08);
	vec3 flame = mix(vec3(0.65,0.024,0.003), vec3(1,0.19,0.008), smoothstep(-0.06,0.08,heat));
	flame = mix(flame, vec3(1,0.68,0.025), smoothstep(0.08,0.16,heat));
	flame = mix(flame, vec3(1,0.995,0.63), smoothstep(0.22,0.33,heat));
	float fire = smoothstep(-0.09,0.0,heat) * (1.0-smoothstep(2.6,3.4,tail));
	float glow = 0.5 * (1.0-smoothstep(0.46,1.18,length(p)));
	ALBEDO = mix(mix(vec3(0.06,0.035,0.04),vec3(0.25,0.165,0.11),n), flame, max(fire,glow*2.0));
	ALPHA = max(smoke*0.72, max(fire,glow)) * smoothstep(0.0,0.5,4.2-tail);
}
