// Тёмная обводка силуэтов по скачкам глубины (весь экран одним проходом).
// Земля ровная, поэтому на ней обводки нет; бойцы, башни, деревья обводятся.
shader_type spatial;
render_mode unshaded, depth_test_disabled, depth_draw_never, cull_disabled, shadows_disabled, fog_disabled;

uniform sampler2D depth_tex : hint_depth_texture, filter_nearest, repeat_disable;
// Тёмно-коричневый 0x1a110c, как обводка в браузере (уже в линейном виде).
uniform vec3 line_color = vec3(0.010, 0.0056, 0.0037);
uniform float threshold = 0.35;
uniform float width_px = 1.35;

void vertex() {
	POSITION = vec4(VERTEX.xy, 1.0, 1.0);
}

float view_z(vec2 uv, mat4 inv_proj) {
	float d = texture(depth_tex, uv).r;
	vec4 v = inv_proj * vec4(uv * 2.0 - 1.0, d, 1.0);
	return -v.z / v.w;
}

void fragment() {
	vec2 px = width_px / VIEWPORT_SIZE;
	float c = view_z(SCREEN_UV, INV_PROJECTION_MATRIX);
	float e = 0.0;
	vec2 dirs[8] = vec2[](vec2(1, 0), vec2(-1, 0), vec2(0, 1), vec2(0, -1), vec2(0.7, 0.7), vec2(-0.7, 0.7), vec2(0.7, -0.7), vec2(-0.7, -0.7));
	for (int i = 0; i < 8; i++) {
		float n = view_z(SCREEN_UV + dirs[i] * px, INV_PROJECTION_MATRIX);
		// Обводка рисуется на ближнем к камере предмете: сосед дальше центра.
		e = max(e, n - c);
	}
	float a = smoothstep(threshold, threshold * 1.6, e);
	ALBEDO = line_color;
	ALPHA = a * 0.82;
}
