// Кольцо стороны под ногами бойца.
shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, depth_draw_never;

instance uniform vec4 tint : source_color = vec4(0.3, 0.6, 1.0, 1.0);

instance uniform bool foot = false;
instance uniform float ready = 1.0;

void fragment() {
	float r = length(UV - 0.5) * 2.0;
	float a = smoothstep(0.66, 0.74, r) * (1.0 - smoothstep(0.92, 1.0, r));
	if (foot) {
		float aa = max(fwidth(r), 0.01);
		a = smoothstep(0.86-aa,0.86,r) * (1.0-smoothstep(0.96-aa,0.96,r));
	}
	float angle = atan(UV.x-0.5,0.5-UV.y) / TAU;
	float filled = step(fract(angle),ready);
	ALBEDO = mix(tint.rgb*0.24, tint.rgb,filled);
	ALPHA = a * 0.85 * tint.a;
}
