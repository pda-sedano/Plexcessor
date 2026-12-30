// One stretched square per piece. zoom_core.gd says what the numbers mean. Everything here is in real screen pixels.
uniform vec2 res = vec2(1.0);
uniform float dpr = 1.0;
varying vec2 p;
varying flat vec4 s;
varying flat vec4 d;
varying flat float sd;
varying flat float ink;

float edge(vec4 dd, float thin) {
	return thin > 0.0 ? thin : clamp(dd.x * .2 + .35, .5, 6.0);
}
vec2 corner(vec2 c, vec4 ss, vec4 dd, float line) {
	vec2 a = ss.xy, b = ss.zw, u = b - a;
	float L = max(length(u), 1e-4);
	u /= L;
	float w = (dd.w == 1.0 ? L * .36 : max(dd.x, dd.y) * 1.05) + line + 1.5;
	if (dd.w >= 4.0) return c * res;
	return mix(a - u * w, b + u * w, c.x) + vec2(-u.y, u.x) * w * (c.y * 2.0 - 1.0);
}
