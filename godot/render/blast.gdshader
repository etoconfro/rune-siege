// Вспышка раскрывается от центра, затем огонь расходится по кромке.
shader_type spatial;
render_mode unshaded, depth_test_disabled, depth_draw_never, shadows_disabled, cull_disabled;
instance uniform float age = 0.0;

void fragment() {
	vec2 p = (UV-0.5)*2.0;
	float a = atan(p.y,p.x);
	float d = length(p);
	float spiral = 7.0*a+sin(5.0*a+age*4.0)+d*2.0;
	float tongues = 0.07*sin(spiral) + 0.09*sin(13.0*a+2.0*age) + 0.045*cos(23.0*a-d*6.0);
	float outer = (0.78+tongues) * (1.0-pow(1.0-age,5.0));
	float inner = max(0.0,age-0.43)*1.95;
	float heat = outer-d + 0.05*sin(spiral*2.0+age*6.0);
	vec3 color = mix(vec3(0.76,0.033,0.004),vec3(1.0,0.32,0.006),smoothstep(0.015,0.11,heat));
	color = mix(color,vec3(1.0,0.86,0.09),smoothstep(0.13,0.21,heat));
	color = mix(color,vec3(1.0,1.0,0.78),smoothstep(0.23,0.44,heat));
	ALBEDO = color;
	ALPHA = smoothstep(-0.045,0.025,heat) * smoothstep(inner-0.2,inner,d) * (1.0-smoothstep(0.3,0.95,age));
}
