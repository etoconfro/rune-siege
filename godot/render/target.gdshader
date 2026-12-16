// Радиус — по внешней границе кольца. Четыре метки остаются видны на пёстром фоне.
shader_type spatial;
render_mode unshaded, depth_draw_never, shadows_disabled, cull_disabled;
instance uniform vec4 tint : source_color = vec4(1.0,0.36,0.08,1.0);
instance uniform float approach = 0.0;

void fragment() {
	vec2 p = (UV - 0.5) * 2.0;
	float d = length(p);
	float aa = max(fwidth(d),0.003);
	float rim = smoothstep(0.966-aa,0.966,d);
	float ticks = 1.0 - smoothstep(0.012,0.012+aa,abs(p.x*p.y) + abs(d-0.92)*0.19);
	float mark = max(rim, ticks * step(0.8,d));
	float shadow = approach * (1.0 - smoothstep(0.02, 0.16+approach*0.48, d));
	ALBEDO = mix(mix(tint.rgb, vec3(0.052,0.012,0.01), shadow), tint.rgb+vec3(0.32,0.23,0.08), mark);
	ALPHA = (0.12 + 0.18*d*d*d + 0.68*mark + shadow*0.58) * (1.0-smoothstep(1.0-aa,1.0,d)) * tint.a;
}
