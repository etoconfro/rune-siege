// След укуса: три быстрых белых росчерка поверх цели, лицом к камере.
shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, depth_draw_never, depth_test_disabled;

instance uniform float progress = 0.0;
instance uniform vec4 tint : source_color = vec4(1.0, 0.85, 0.6, 1.0);

void vertex() {
	MODELVIEW_MATRIX = VIEW_MATRIX * mat4(INV_VIEW_MATRIX[0], INV_VIEW_MATRIX[1], INV_VIEW_MATRIX[2], MODEL_MATRIX[3]);
	MODELVIEW_MATRIX = MODELVIEW_MATRIX * mat4(vec4(length(MODEL_MATRIX[0].xyz), 0, 0, 0), vec4(0, length(MODEL_MATRIX[1].xyz), 0, 0), vec4(0, 0, length(MODEL_MATRIX[2].xyz), 0), vec4(0, 0, 0, 1));
}

void fragment() {
	vec2 p = (UV - 0.5) * 2.0;
	vec2 dir = normalize(vec2(0.62, 1.0));
	vec2 nrm = vec2(-dir.y, dir.x);
	float draw = clamp(progress * 2.2, 0.0, 1.0);
	float fade = 1.0 - clamp((progress - 0.55) / 0.45, 0.0, 1.0);
	float a = 0.0;
	float edge = 0.0;
	for (int i = 0; i < 3; i++) {
		float off = (float(i) - 1.0) * 0.36;
		float t = dot(p, dir) * 0.6 + 0.5 + abs(off) * 0.15;
		float curve = 0.12 * sin(t * PI);
		float d = abs(dot(p, nrm) - off - curve);
		float w = 0.11 * sin(PI * clamp(t, 0.0, 1.0));
		float on = step(0.0, t) * step(t, draw);
		a = max(a, (1.0 - smoothstep(w * 0.55, w, d)) * on);
		edge = max(edge, (1.0 - smoothstep(w * 0.25, w * 0.6, d)) * on);
	}
	ALBEDO = mix(tint.rgb, vec3(1.0), edge);
	ALPHA = a * fade;
}
