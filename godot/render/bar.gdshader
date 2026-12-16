// Полоска здоровья: всегда лицом к камере, поверх всего. fill — доля здоровья.
shader_type spatial;
render_mode unshaded, depth_test_disabled, depth_draw_never, cull_disabled, shadows_disabled;

instance uniform bool plaque = false;
instance uniform float aspect = 6.0;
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
	// Скругление в единицах высоты — одинаковое у коротких и длинных полос.
	vec2 p = abs(UV - 0.5) * vec2(aspect,1.0);
	float roundness = plaque ? 0.34 : 0.47;
	vec2 q = p - vec2(0.5 * aspect,0.5) + roundness;
	float d = length(max(q,vec2(0.0))) + min(max(q.x,q.y),0.0) - roundness;
	float aa = min(0.16,max(fwidth(d),0.015));
	vec3 frame = vec3(0.026,0.016,0.034);
	vec3 c;
	if (plaque) {
		vec3 enamel = mix(frame,tint.rgb,0.21+0.15*(1.0-UV.y));
		vec3 gold = mix(vec3(0.43,0.18,0.034),vec3(1.0,0.79,0.3),1.0-UV.y);
		c = mix(enamel,gold,smoothstep(-0.112,-0.112+aa,d));
		c = mix(c,frame,smoothstep(-0.053,-0.053+aa,d));
	} else {
		float x = clamp((UV.x*aspect-0.17)/(aspect-0.34),0.0,1.0);
		vec3 color = tint.rgb * (0.63+0.43*(1.0-UV.y));
		color += vec3(0.27)*(1.0-smoothstep(0.23,0.45,UV.y));
		vec3 empty = vec3(0.092,0.058,0.076);
		c = mix(empty,color,1.0-step(fill,x));
		c = mix(c,frame,smoothstep(-0.19-aa*0.4,-0.19+aa*0.6,d));
	}
	ALBEDO = c;
	ALPHA = 1.0-smoothstep(-aa,0.0,d);
}
