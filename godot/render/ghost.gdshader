shader_type spatial;
render_mode unshaded, depth_draw_never, shadows_disabled;

void fragment() {
	float rim = 1.0-smoothstep(0.05,0.5,NORMAL.z);
	float lit = smoothstep(0.2,0.45,dot(NORMAL, normalize(vec3(-0.5,0.7,0.5))));
	ALBEDO = mix(mix(vec3(0.025,0.13,0.52), vec3(0.1,0.65,0.99),lit),vec3(0.75,1.0,1.0),rim);
	ALPHA = 0.59 + 0.29*rim;
}
