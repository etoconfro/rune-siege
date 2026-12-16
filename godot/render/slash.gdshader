// Взмах оружия: дуга-след на земле вокруг бойца. Голова дуги бежит от края к краю,
// хвост за ней тает. crescent = 1 — ровный полумесяц (воздушное лезвие грифона).
shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, depth_draw_never, depth_test_disabled;

instance uniform float progress = 0.0;
instance uniform vec4 tint : source_color = vec4(1.0);
instance uniform float span = 2.6;
instance uniform float crescent = 0.0;

varying vec2 lp;

void vertex() {
	lp = VERTEX.xz;
}

void fragment() {
	float r = length(lp);
	float ang = atan(lp.x, -lp.y);
	float k;
	float fade;
	if (crescent > 0.5) {
		float u = (ang + span * 0.5) / span;
		k = (u > 0.0 && u < 1.0) ? sin(PI * u) : 0.0;
		fade = 1.0;
	} else {
		float head = -span * 0.5 + span * clamp(progress, 0.0, 1.0);
		float behind = head - ang;
		k = 1.0 - behind / (span * 0.8);
		k *= step(0.0, behind) * step(-span * 0.5, ang);
		fade = 1.0 - clamp((progress - 1.0) / 0.45, 0.0, 1.0);
	}
	k = clamp(k, 0.0, 1.0);
	float thick = mix(0.03, 0.34, k);
	float aa = max(fwidth(r), 0.004);
	float band = smoothstep(0.97 - thick - aa, 0.97 - thick + aa, r) * (1.0 - smoothstep(0.97 - aa, 0.97 + aa, r));
	float edge = smoothstep(0.97 - thick * 0.45, 0.97, r);
	ALBEDO = mix(tint.rgb, vec3(1.0), clamp(edge * 0.9 + k * 0.25, 0.0, 1.0));
	ALPHA = band * smoothstep(0.0, 0.25, k) * fade * tint.a;
}
