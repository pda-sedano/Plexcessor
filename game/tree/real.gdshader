shader_type canvas_item;
render_mode unshaded, blend_premul_alpha, skip_vertex_transform;
#include "piece.gdshaderinc"
// Lights each branch like a rough cylinder. In the bark picture red and green are slopes, blue is height, alpha slow colour changes.
uniform sampler2D bark_map : filter_linear_mipmap, repeat_enable;
const vec3 SUN = vec3(-.52, -.62, .59);
const vec3 DYE[5] = {vec3(.3, .42, .12), vec3(.1, .3, .86), vec3(.76, .07, .06), vec3(.45, .16, .72), vec3(.86, .89, .93)};
const vec3 BARK[4] = {vec3(.47, .35, .25), vec3(.55, .43, .32), vec3(.6, .57, .5), vec3(.52, .33, .24)};

vec3 bark(float k) {
	float x = k / 6.0;
	int i = int(x);
	return mix(BARK[i % 4], BARK[(i + 1) % 4], smoothstep(0.0, 1.0, fract(x)));
}
vec4 grain(vec2 uv, float k, float w) {
	return textureLod(bark_map, uv * k, log2(max(51.2 * k / w, .01)));
}
vec3 leaf(float t, float side, float q, float h, vec2 nrm, int hue, float L, float seed) {
	float x = abs(side), e = x / max(h, .001), rib = smoothstep(.013 * (1.15 - q), .004 * (1.15 - q), x), slant = fract(q * 8.5 - x * 9.0), vein = smoothstep(.16, .02, abs(slant - .5)) * smoothstep(1.0, .5, e) * .55;
	float plain = smoothstep(6e4, 8e5, L);
	rib *= 1.0 - plain;
	vein *= 1.0 - plain;
	vec4 n = textureLod(bark_map, vec2(t, side) * 1.6 + seed, log2(max(820.0 / L, .01)));
	float up = side * (nrm.x * SUN.x + nrm.y * SUN.y) > 0.0 ? 1.0 : 0.0;
	vec3 c = hue == 0 ? mix(vec3(.2, .4, .09), vec3(.42, .58, .16), fract(seed * 3.7) * .7 + .3 * n.a) : DYE[hue] * (.75 + .5 * fract(seed * 3.7));
	c *= .62 + .3 * up + .28 * q + .25 * (n.a - .5);
	c += vec3(.1, .13, .02) * (1.0 - e) * up;
	c = mix(c, c * 1.35 + vec3(.09, .1, .04), max(rib, vein * .6));
	c *= 1.0 - .3 * smoothstep(.8, 1.0, e);
	float gl = max(0.0, 1.0 - abs(e - .45) * 3.0) * up;
	c += gl * gl * vec3(.12, .13, .11);
	return L < 9.0 ? mix(c, DYE[hue], .2) : c;
}
float leaf_half(float q) {
	return .33 * pow(sin(3.1416 * pow(q, .62)), .85) * (1.0 - .25 * q);
}
vec3 wood(float t, float x, float w, vec2 dir, vec2 nrm, float k, int hue) {
	float nz = sqrt(max(1.0 - x * x, 0.0));
	vec3 c = bark(k), N = vec3(nrm * x, nz);
	if (w > 1.6) {
		vec2 uv = vec2(t, asin(x) * .3183 + .5);
		float lv = max(0.0, log2(w / 60.0)), i = floor(lv), r = lv - i, K = exp2(i);
		if (K > 4096.0) { K = 4096.0; r = 0.0; }
		vec4 g = mix(grain(uv, K, w), grain(uv, K * 2.0, w), r);
		float big = 1.0;
		if (K > 1.5) {
			vec4 g0 = grain(uv, 1.0, w);
			big = .85 + .4 * g0.b;
			g.a = mix(g.a, g0.a, .5);
		}
		g = mix(g, vec4(.5, .5, .72, g.a), smoothstep(1e5, 2.6e5, w));      // so far in that one groove would fill the screen
		float am = smoothstep(1.6, 7.0, w);
		N = normalize(N + am * 1.5 * (-(g.r - .5) * vec3(nrm * nz, -x) - (g.g - .5) * vec3(dir, 0.0)));
		float moss = hue == 0 ? smoothstep(.5, .68, g.a) * smoothstep(.1, -.7, dot(nrm * x, vec2(.6, .7))) * .7 : 0.0;
		c = c * (.42 + .8 * g.b) * big * (.82 + .36 * g.a);
		c = mix(c, vec3(.3, .38, .1) * (.5 + .8 * g.b), moss * am);
	}
	if (hue > 0) c = mix(c, DYE[hue] * (.35 + 1.5 * dot(c, vec3(.33))), .82);
	float sun = max(dot(N, SUN), 0.0), sky = .5 - .5 * N.y;
	return c * (.3 + .24 * sky + 1.05 * sun) + c * .12 * smoothstep(.75, 1.0, x * sign(dot(nrm, vec2(.7, .5)))) * vec3(.7, .9, 1.2);
}

void vertex() {
	s = vec4(MODEL_MATRIX[0].xy, MODEL_MATRIX[1].xy);
	d = vec4(MODEL_MATRIX[3].xy, INSTANCE_CUSTOM.xy);
	sd = INSTANCE_CUSTOM.z;
	ink = edge(d, dpr);
	p = corner(VERTEX, s, d, ink);
	VERTEX = p / dpr;
}

void fragment() {
	int hue = int(floor(d.z / 32.0));
	float k = d.z - float(hue) * 32.0;
	vec3 f;
	if (d.w >= 4.0) {
		vec2 dir = s.zw, nrm = vec2(-dir.y, dir.x);
		float q = clamp((s.x - .1) / .9, 0.0, 1.0);
		f = d.w == 5.0 ? leaf(s.x, s.y, q, leaf_half(q), nrm, hue, 1e7, sd) : wood(s.x, clamp(s.y, -1.0, 1.0), 1e7, dir, nrm, k, hue);
		COLOR = vec4(pow(clamp(f, 0.0, 1.0), vec3(.92)), 1.0);
	} else {
		vec2 a = s.xy, b = s.zw, ba = b - a, pa = p - a;
		float L = max(length(ba), 1e-4), t0 = dot(pa, ba) / (L * L), t = clamp(t0, 0.0, 1.0), side = (ba.x * pa.y - ba.y * pa.x) / L, dd;
		vec2 dir = ba / L, nrm = vec2(-dir.y, dir.x);
		if (d.w == 1.0) {                 // a leaf: stalk, midrib, side veins, a fold and a little light through it
			float q = clamp((t - .1) / .9, 0.0, 1.0), x = abs(side) / L, h = leaf_half(q);
			h = max(h - .012 * abs(fract(q * 17.0) - .5) * step(.04, q), .012 * step(t, .3));
			dd = max((x - h) * L, max(-t0, t0 - 1.0) * L);
			f = q <= 0.0 ? vec3(.35, .38, .14) : leaf(t, side / L, q, h, nrm, hue, L, sd);
		} else if (d.w == 2.0) {
			dd = length(pa - ba * t) - d.x;
			f = hue == 0 ? mix(vec3(.3, .45, .13), bark(k) * .8, .35) * (.8 + .4 * fract(sd * 5.3)) : DYE[hue] * (.7 + .4 * fract(sd * 5.3));
		} else {
			float w = mix(d.x, d.y, t) * (1.0 + .045 * sin(t * 6.2832 + sd) * t * (1.0 - t) * 4.0);
			dd = length(pa - ba * t) - w;
			f = wood(t, clamp(side / w, -1.0, 1.0), w, dir, nrm, k, hue);
		}
		float A = 1.0 - smoothstep(-.7, .7, dd), O = 1.0 - smoothstep(-.7, .7, dd - ink);
		if ((t0 < 0.0 && d.w == 0.0) || d.w == 2.0) O = A;
		float al = max(A, O * .38);
		if (al <= .004) discard;
		f = pow(clamp(f, 0.0, 1.0), vec3(.92));
		COLOR = vec4(mix(vec3(.07, .06, .04) * al, f * al, A / max(al, .001) * A), al);
	}
}
