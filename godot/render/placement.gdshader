// Маска от BattleGrid. Обводим только переходы между зонами.
shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, depth_draw_never;

uniform sampler2D mask : filter_nearest, repeat_disable;

void fragment() {
	vec2 size = vec2(textureSize(mask,0));
	vec2 cell = UV * size;
	vec2 f = fract(cell);
	vec2 dir = sign(f - 0.5) / size;
	vec2 m = texture(mask,UV).rg;
	vec2 dx = abs(texture(mask, UV + vec2(dir.x,0.0)).rg - m);
	vec2 dy = abs(texture(mask, UV + vec2(0.0,dir.y)).rg - m);
	vec2 d = min(f,1.0-f);
	vec2 edges = max(dx*(1.0-smoothstep(0.02,0.085,d.x)),dy*(1.0-smoothstep(0.02,0.085,d.y)));
	float stripe = smoothstep(0.58,0.8, sin((cell.x+cell.y)*10.0));
	vec3 color = mix(vec3(0.72,0.042,0.045),vec3(0.08,0.6,0.93),m.r);
	float alpha = mix(0.18+stripe*0.15,0.105,m.r);
	color = mix(color, mix(vec3(1.0,0.21,0.12),vec3(0.45,0.97,1.0),m.r),edges.r);
	alpha = mix(alpha,0.82,edges.r);
	ALBEDO = mix(color, vec3(1.0,0.81,0.23),m.g);
	ALPHA = mix(alpha,0.29+0.62*edges.g,m.g);
}
