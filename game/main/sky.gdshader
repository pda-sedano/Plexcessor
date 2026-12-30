shader_type canvas_item;
render_mode unshaded;
// A slow Julia set, drawn small and stretched.
uniform float t = 0.0;
uniform float aspect = 1.6;
uniform float pan = 0.0;
const vec3 PAL[4] = {vec3(.20, .42, .44), vec3(.86, .45, .34), vec3(.96, .70, .50), vec3(.99, .92, .76)};
void fragment() {
	vec2 v = vec2(UV.x, 1.0 - UV.y) * 2.0 - 1.0, z = vec2(v.x * aspect, v.y) * .82 + vec2(pan, -.12);
	float a = sin(t * .05) * .35;
	z = mat2(vec2(cos(a), -sin(a)), vec2(sin(a), cos(a))) * z;
	vec2 c = vec2(-.79, .156) + .022 * vec2(cos(t * .13), sin(t * .17));
	float n = 0.0, m = 0.0;
	for (int i = 0; i < 90; i++) {
		z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
		m = dot(z, z);
		if (m > 64.0) break;
		n += 1.0;
	}
	float k = m > 64.0 ? (n - log2(log2(m) * .5) + 2.0) / 90.0 : 1.0;
	k = pow(clamp(k * 1.5, 0.0, 1.0), .62);
	k = 1.0 - abs(1.0 - fract(k * .95 + .06) * 2.0);
	vec3 col = k < .33 ? mix(PAL[0], PAL[1], k / .33) : k < .66 ? mix(PAL[1], PAL[2], (k - .33) / .33) : mix(PAL[2], PAL[3], (k - .66) / .34);
	COLOR = vec4(mix(col, vec3(.96, .76, .58), .3 + .35 * smoothstep(-.1, .9, v.y)), 1.0);
}
