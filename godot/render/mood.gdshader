// Настроение кадра одним проходом поверх 3D: тёплый солнечный свет из левого верхнего
// угла складывается с картинкой, края экрана мягко темнеют (premul: src + dst·(1−a)).
shader_type canvas_item;
render_mode blend_premul_alpha;

uniform vec4 sun : source_color = vec4(1.0, 0.82, 0.5, 1.0);
uniform float sun_strength = 0.16;
uniform float vignette = 0.36;

void fragment() {
	float d = length((UV - vec2(-0.05, -0.05)) * vec2(1.0, 0.7));
	float rays = 0.85 + 0.15 * sin(atan(UV.y + 0.05, UV.x + 0.05) * 22.0 + TIME * 0.15);
	vec3 light = sun.rgb * sun_strength * rays * (1.0 - smoothstep(0.0, 0.85, d));
	vec2 p = UV - 0.5;
	p.x *= 0.75;
	float a = smoothstep(0.32, 0.78, length(p)) * vignette;
	COLOR = vec4(light + vec3(0.06, 0.03, 0.1) * a, a);
}
