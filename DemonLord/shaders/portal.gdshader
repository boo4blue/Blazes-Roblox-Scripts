shader_type spatial;
render_mode unshaded, cull_disabled, blend_add;

uniform vec4 color_a : source_color = vec4(0.55, 0.12, 1.0, 1.0);
uniform vec4 color_b : source_color = vec4(1.0, 0.35, 0.6, 1.0);

void fragment() {
	vec2 p = UV - vec2(0.5, 0.0);
	float r = length(p);
	float a = atan(p.y, p.x);
	float swirl = sin(a * 5.0 + r * 18.0 - TIME * 3.0) * 0.5 + 0.5;
	float rings = sin(r * 30.0 - TIME * 4.0) * 0.5 + 0.5;
	float core = smoothstep(0.55, 0.0, r);
	vec3 col = mix(color_a.rgb, color_b.rgb, swirl * rings);
	ALBEDO = col * (0.5 + core * 1.5);
	ALPHA = clamp(0.55 + core * 0.45, 0.0, 1.0);
}
