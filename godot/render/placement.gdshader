// Подсветка клеток, куда можно поставить выбранную карту.
// mask: 18×32, по пикселю на клетку. R — можно ставить, G — клетка под пальцем или площадь здания.
shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, depth_draw_never;

uniform sampler2D mask : filter_nearest;
uniform vec4 allowed : source_color = vec4(0.85, 0.93, 1.0, 0.3);
uniform vec4 hover : source_color = vec4(1.0, 0.95, 0.55, 0.55);

varying vec3 world;

void vertex() {
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec2 cell = vec2(world.x + 9.0, -world.z + 16.0);
	if (cell.x < 0.0 || cell.x >= 18.0 || cell.y < 0.0 || cell.y >= 32.0) discard;
	vec4 m = texture(mask, vec2(cell.x / 18.0, 1.0 - cell.y / 32.0));
	vec2 f = fract(cell);
	float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
	float line = 1.0 - smoothstep(0.03, 0.07, edge);
	vec4 c = vec4(0.0);
	if (m.r > 0.5) c = vec4(allowed.rgb, allowed.a * (0.55 + 0.45 * line));
	if (m.g > 0.5) c = vec4(hover.rgb, hover.a + 0.3 * line);
	if (c.a <= 0.0) discard;
	ALBEDO = c.rgb;
	ALPHA = c.a;
}
