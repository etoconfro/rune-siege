// Полоска здоровья: всегда лицом к камере, поверх всего. fill — доля здоровья.
shader_type spatial;
render_mode unshaded, depth_test_disabled, cull_disabled, shadows_disabled;

instance uniform float fill = 1.0;
instance uniform vec4 tint : source_color = vec4(0.3, 0.6, 1.0, 1.0);

void vertex() {
	MODELVIEW_MATRIX = VIEW_MATRIX * mat4(
		INV_VIEW_MATRIX[0] * length(MODEL_MATRIX[0].xyz),
		INV_VIEW_MATRIX[1] * length(MODEL_MATRIX[1].xyz),
		INV_VIEW_MATRIX[2],
		MODEL_MATRIX[3]);
}

void fragment() {
	vec2 px = vec2(0.06 / 1.0, 0.25);
	bool border = UV.x < 0.025 || UV.x > 0.975 || UV.y < 0.2 || UV.y > 0.8;
	vec3 c = UV.x < fill ? tint.rgb : vec3(0.12, 0.1, 0.1);
	ALBEDO = border ? vec3(0.06, 0.05, 0.05) : c;
}
