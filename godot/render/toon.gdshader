// Свет как в браузерной версии (src/render/arenaView.ts и toon.ts):
// небо-земля (HemisphereLight 0xdceeff / 0x779354, сила 1,48) плюс солнце.
// cel = true — мультяшная ступень света и тени с мягкой кромкой, светлый ободок по краю
// силуэта и чуть сочнее цвет (модели). cel = false — обычный мягкий свет (земля, мосты).
// flash — короткая белая вспышка при попадании.
shader_type spatial;
render_mode diffuse_lambert, specular_disabled;

uniform vec4 albedo : source_color = vec4(1.0);
uniform sampler2D albedo_texture : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform bool use_texture = false;
uniform bool use_vertex_color = false;
uniform bool cel = true;
uniform float rim_strength = 0.55;
// Цвета неба и земли — уже в линейном виде (0xdceeff и 0x779354).
uniform vec3 sky = vec3(0.716, 0.855, 1.0);
uniform vec3 ground = vec3(0.184, 0.292, 0.089);
uniform float hemi_power = 0.471;
instance uniform float flash = 0.0;

varying vec3 world_normal;

void vertex() {
	world_normal = (MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz;
}

void fragment() {
	vec4 c = albedo;
	if (use_texture) c *= texture(albedo_texture, UV);
	if (use_vertex_color) c *= COLOR;
	vec3 base = c.rgb;
	if (cel) {
		// Насыщенность ×1,16, как в addRim браузера.
		float luma = dot(base, vec3(0.213, 0.715, 0.072));
		base = max(vec3(0.0), mix(vec3(luma), base, 1.16));
	}
	ALBEDO = base;
	vec3 n = normalize(world_normal);
	vec3 hemi = mix(ground, sky, 0.5 + 0.5 * n.y) * hemi_power;
	vec3 light = base * hemi;
	if (cel) {
		// Ободок: край силуэта (камера ортографическая, взгляд вдоль оси z вида).
		float edge = 1.0 - clamp(dot(NORMAL, vec3(0.0, 0.0, 1.0)), 0.0, 1.0);
		float rim = smoothstep(0.55, 0.85, edge) * (0.45 + 0.55 * clamp(n.y + 0.4, 0.0, 1.0));
		light += vec3(1.0, 0.95, 0.85) * rim * rim_strength;
	}
	EMISSION = light + vec3(1.0, 0.95, 0.9) * flash;
}

void light() {
	float ndl = dot(NORMAL, LIGHT);
	float k;
	if (cel) {
		// Ступень около 70° к солнцу шириной в пару тонов: тень 0,5, свет 1,0.
		float t = clamp((ndl * 0.5 + 0.5 - 0.56) / 0.06, 0.0, 1.0);
		k = 0.5 + 0.5 * t * t * (3.0 - 2.0 * t);
	} else {
		k = max(ndl, 0.0);
	}
	DIFFUSE_LIGHT += k * ATTENUATION * LIGHT_COLOR / PI;
}
