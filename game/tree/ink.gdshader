shader_type canvas_item;
render_mode unshaded, blend_premul_alpha, skip_vertex_transform;
#include "piece.gdshaderinc"
uniform float boil = 0.0;
const vec3 DYE[5] = {vec3(.61, .8, .33), vec3(.2, .46, .98), vec3(.88, .16, .17), vec3(.6, .33, .88), vec3(.97, .97, 1.0)};
const vec3 BAND[6] = {vec3(.62, .38, .27), vec3(.86, .55, .25), vec3(1.0, .83, .37), vec3(.98, .95, .85), vec3(.66, .66, .36), vec3(.42, .4, .24)};
const vec3 INK = vec3(.114, .102, .11);

vec3 band(float k) {
	float x = mod(k, 24.0) / 4.0;
	int i = int(x);
	return mix(BAND[i], BAND[(i + 1) % 6], smoothstep(0.0, 1.0, fract(x)));
}

void vertex() {
	s = vec4(MODEL_MATRIX[0].xy, MODEL_MATRIX[1].xy);
	d = vec4(MODEL_MATRIX[3].xy, INSTANCE_CUSTOM.xy);
	sd = INSTANCE_CUSTOM.z;
	ink = edge(d, 0.0);
	p = corner(VERTEX, s, d, ink);
	VERTEX = p / dpr;
}

void fragment() {
	int hue = int(floor(d.z / 32.0));
	float k = d.z - float(hue) * 32.0;
	if (d.w >= 4.0) {                  // far inside one branch or leaf, which then fills the screen
		vec3 f = d.w == 5.0 ? DYE[hue] * mix(1.0, .8, step(0.0, s.y)) : hue > 0 ? DYE[hue] : band(k);
		if (d.w == 4.0 && dot(vec2(-s.w, s.z) * s.y, vec2(.75, .5)) > .35) f *= .8;
		COLOR = vec4(f, 1.0);
	} else {
		vec2 a = s.xy, b = s.zw, ba = b - a, pa = p - a;
		float L = max(length(ba), 1e-4), t0 = dot(pa, ba) / (L * L), t = clamp(t0, 0.0, 1.0), side = (ba.x * pa.y - ba.y * pa.x) / L, dd;
		vec3 f;
		if (d.w == 1.0) {
			float h = .3 * L * pow(max(sin(3.1416 * pow(t, .75)), 0.0), .8) * (1.0 + .06 * sin(t * 9.0 + sd + boil));
			dd = max(abs(side) - h, max(-t0, t0 - 1.0) * L);
			f = DYE[hue] * mix(1.0, .8, step(0.0, side));
			if (abs(side) < L * .018 && t < .8) f = INK;
		} else {
			float r = mix(d.x, d.y, t) * (1.0 + .07 * sin(t * 7.0 + sd + boil));
			dd = length(pa - ba * t) - r;
			f = hue > 0 ? DYE[hue] : band(k);
			if (dot((pa - ba * t) / max(r, 1e-3), vec2(.75, .5)) > .35) f *= .8;
		}
		float A = 1.0 - smoothstep(-.7, .7, dd), O = 1.0 - smoothstep(-.7, .7, dd - ink);
		if (d.w == 2.0 || (t0 < 0.0 && d.w == 0.0)) O = A;      // no outline on dots, or across the joint with the parent
		if (O <= .003) discard;
		COLOR = vec4(mix(INK, f, A / max(O, .001)) * O, O);
	}
}
