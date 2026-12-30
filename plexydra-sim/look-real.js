// The realistic look: a bark texture made once on the CPU, and a shader that lights each branch like a rough cylinder.
const RealLook = {
  // 512 x 512 and seamless. Red and green: slope across and along the branch. Blue: height. Alpha: slow colour changes.
  // One tile covers one branch from joint to joint, so the bark runs on unbroken into the next one.
  texture(gl) {
    const N = 512, H = new Float32Array(N * N), V = new Float32Array(N * N), rnd = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
    const noise = (u, v, a, b, s) => {      // value noise with a cells along and b across, wrapping round
      const x = u * a, y = v * b, i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f *= f * (3 - 2 * f); g *= g * (3 - 2 * g);
      const p = (i % a + a) % a, q = (j % b + b) % b, p1 = (p + 1) % a, q1 = (q + 1) % b;
      return (rnd(p, q, s) * (1 - f) + rnd(p1, q, s) * f) * (1 - g) + (rnd(p, q1, s) * (1 - f) + rnd(p1, q1, s) * f) * g;
    };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N, warp = (noise(u, v, 6, 6, 1) - .5) * .16 + (noise(u, v, 16, 16, 2) - .5) * .05;
      const ridge = (a, b, s) => 1 - Math.abs(noise(u, v + warp, a, b, s) * 2 - 1);
      const crack = Math.min(1, ridge(5, 13, 3) * 1.15), fine = ridge(14, 34, 4), grain = noise(u, v, 90, 90, 5), cross = ridge(26, 9, 6);
      H[y * N + x] = 1 - (crack ** 5 * .62 + fine ** 4 * .24 + cross ** 8 * .16) - grain * .12;
      V[y * N + x] = noise(u, v, 4, 5, 7) * .6 + noise(u, v, 11, 13, 8) * .3 + noise(u, v, 40, 44, 9) * .1;
    }
    const px = new Uint8Array(N * N * 4), c = v => Math.max(0, Math.min(255, v));
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, a = (j, k) => H[((y + j + N) % N) * N + (x + k + N) % N];
      px[i * 4] = c(128 + (a(1, 0) - a(-1, 0)) * 420); px[i * 4 + 1] = c(128 + (a(0, 1) - a(0, -1)) * 420); px[i * 4 + 2] = c(H[i] * 255); px[i * 4 + 3] = c(V[i] * 255);
    }
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); return t;
  },
  shader: EYE => `#version 300 es
  precision highp float; in vec2 p; flat in vec4 s,d; flat in float ink,sd; uniform sampler2D tex; out vec4 o; ${EYE}
  const vec3 SUN=vec3(-.52,-.62,.59);
  const vec3 DYE[5]=vec3[5](vec3(.3,.42,.12),vec3(.1,.3,.86),vec3(.76,.07,.06),vec3(.45,.16,.72),vec3(.86,.89,.93));
  // four kinds of bark, slowly changing as you climb
  vec3 bark(float k){ vec3 c[4]=vec3[4](vec3(.47,.35,.25),vec3(.55,.43,.32),vec3(.6,.57,.5),vec3(.52,.33,.24)); float x=k/6.; int i=int(x); return mix(c[i%4],c[(i+1)%4],smoothstep(0.,1.,fract(x))); }
  // bark at one level of detail; k repeats per branch is a whole number, so joints still match
  vec4 grain(vec2 uv,float k,float w){ return textureLod(tex,uv*k,log2(max(51.2*k/w,.01))); }
  vec3 leaf(float t,float side,float q,float h,vec2 nrm,int hue,float L){      // side and h as parts of the length
    float x=abs(side),e=x/max(h,.001),rib=smoothstep(.013*(1.15-q),.004*(1.15-q),x),slant=fract(q*8.5-x*9.),vein=smoothstep(.16,.02,abs(slant-.5))*smoothstep(1.,.5,e)*.55;
    float plain=smoothstep(6e4,8e5,L); rib*=1.-plain; vein*=1.-plain;
    vec4 n=textureLod(tex,vec2(t,side)*1.6+sd,log2(max(820./L,.01))); float up=side*(nrm.x*SUN.x+nrm.y*SUN.y)>0.?1.:0.;
    vec3 c=hue==0?mix(vec3(.2,.4,.09),vec3(.42,.58,.16),fract(sd*3.7)*.7+.3*n.a):DYE[hue]*(.75+.5*fract(sd*3.7));
    c*=.62+.3*up+.28*q+.25*(n.a-.5); c+=vec3(.1,.13,.02)*(1.-e)*up; c=mix(c,c*1.35+vec3(.09,.1,.04),max(rib,vein*.6)); c*=1.-.3*smoothstep(.8,1.,e);
    float gl=max(0.,1.-abs(e-.45)*3.)*up; c+=gl*gl*vec3(.12,.13,.11);
    return L<9.?mix(c,DYE[hue],.2):c;
  }
  float leafHalf(float q){ return .33*pow(sin(3.1416*pow(q,.62)),.85)*(1.-.25*q); }
  vec3 wood(float t,float x,float w,vec2 dir,vec2 nrm,float k,int hue){
    float nz=sqrt(max(1.-x*x,0.)); vec3 c=bark(k),N=vec3(nrm*x,nz);
    if(w>1.6){
      vec2 uv=vec2(t,asin(x)*.3183+.5); float lv=max(0.,log2(w/60.)),i=floor(lv),r=lv-i,K=exp2(i); if(K>4096.){K=4096.;r=0.;}
      vec4 g=mix(grain(uv,K,w),grain(uv,K*2.,w),r); float big=1.; if(K>1.5){ vec4 g0=grain(uv,1.,w); big=.85+.4*g0.b; g.a=mix(g.a,g0.a,.5); }
      g=mix(g,vec4(.5,.5,.72,g.a),smoothstep(1e5,2.6e5,w));      // so far in that one groove would fill the screen
      float am=smoothstep(1.6,7.,w); N=normalize(N+am*1.5*(-(g.r-.5)*vec3(nrm*nz,-x)-(g.g-.5)*vec3(dir,0.)));
      float moss=hue==0?smoothstep(.5,.68,g.a)*smoothstep(.1,-.7,dot(nrm*x,vec2(.6,.7)))*.7:0.;
      c=c*(.42+.8*g.b)*big*(.82+.36*g.a); c=mix(c,vec3(.3,.38,.1)*(.5+.8*g.b),moss*am);
    }
    if(hue>0) c=mix(c,DYE[hue]*(.35+1.5*dot(c,vec3(.33))),.82);
    float sun=max(dot(N,SUN),0.),sky=.5-.5*N.y; vec3 f=c*(.3+.24*sky+1.05*sun); return f+c*.12*smoothstep(.75,1.,x*sign(dot(nrm,vec2(.7,.5))))*vec3(.7,.9,1.2);
  }
  void main(){
    vec2 a=s.xy,b=s.zw,ba=b-a,pa=p-a; float L=max(length(ba),1e-4),t0=dot(pa,ba)/(L*L),t=clamp(t0,0.,1.),side=(ba.x*pa.y-ba.y*pa.x)/L,dd; vec2 dir=ba/L,nrm=vec2(-dir.y,dir.x); vec3 f;
    float flag=floor(d.z/256.),z=d.z-flag*256.; int hue=int(floor(z/32.)); float k=z-float(hue)*32.;
    if(d.w==3.){ o=eye(p,(a+b)*.5,L,DYE[hue]*.8,sd,true); if(o.a<.004) discard; return; }
    if(d.w>=4.){ dir=s.zw; nrm=vec2(-dir.y,dir.x); float q=clamp((s.x-.1)/.9,0.,1.); f=d.w==5.?leaf(s.x,s.y,q,leafHalf(q),nrm,hue,1e7):wood(s.x,clamp(s.y,-1.,1.),1e7,dir,nrm,k,hue); o=vec4(pow(clamp(f,0.,1.),vec3(.92)),1.); return; }
    if(d.w==1.){                                   // a leaf: stalk, midrib, side veins, a fold and a little light through it
      float q=clamp((t-.1)/.9,0.,1.),x=abs(side)/L,h=leafHalf(q);
      float teeth=.012*abs(fract(q*17.)-.5)*step(.04,q); h=max(h-teeth,.012*step(t,.3)); dd=max((x-h)*L,max(-t0,t0-1.)*L);
      f=q<=0.?vec3(.35,.38,.14):leaf(t,side/L,q,h,nrm,hue,L);
    } else if(d.w==2.){ dd=length(pa-ba*t)-d.x; f=hue==0?mix(vec3(.3,.45,.13),bark(k)*.8,.35)*(.8+.4*fract(sd*5.3)):DYE[hue]*(.7+.4*fract(sd*5.3)); }
    else {
      float w=mix(d.x,d.y,t)*(1.+.045*sin(t*6.2832+sd)*t*(1.-t)*4.); dd=length(pa-ba*t)-w; f=wood(t,clamp(side/w,-1.,1.),w,dir,nrm,k,hue);
    }
    if(flag==1.) f=mix(f,vec3(1.,.36,.1),.5);
    float A=1.-smoothstep(-.7,.7,dd),O=1.-smoothstep(-.7,.7,dd-ink); vec3 edge=vec3(.07,.06,.04); float ea=.38;
    if(flag==2.){ edge=vec3(1.,.98,.85); ea=1.; } if((t0<0.&&d.w==0.)||d.w==2.) O=A;
    float al=max(A,O*ea); if(al<=.004) discard; f=pow(clamp(f,0.,1.),vec3(.92)); o=vec4(mix(edge*al,f*al,A/max(al,.001)*A+(1.-A)*0.),al);
  }`
};
