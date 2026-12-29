/* Set pieces: things that are neither a planet nor a sun. Each one is a program of its own, compiled the first time a
   destination needs it. Solid ones supply map() (signed distance, radius about 1, y is the object's axis) and mat();
   the rest supply main(). Add one by adding an entry here and a destination in world.js that places it. */
(function () {
  const S = WARP_SHADERS;
  const PRE =
    S.HEAD +
    S.VIEW +
    `
uniform vec3 uC,uL,uSun,uAmbC,uGlow;uniform float uR,uB,uPx,uSeed;uniform mat3 uRot;uniform vec4 uPar;uniform samplerCube uSky;in vec3 vR;out vec4 o;
vec4 N4(vec3 p){return texture(uNoise,p);}
float hs(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float bx(vec3 p,vec3 b){vec3 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.);}
float b2(vec2 p,vec2 b){vec2 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,q.y),0.);}
float cy(vec3 p,float r,float h){return b2(vec2(length(p.xz),p.y),vec2(r,h));}
vec2 pol(vec2 v,float n,out float id){float a=atan(v.y,v.x)/TAU*n;id=floor(a+.5);a=(a-id)*TAU/n;return length(v)*vec2(cos(a),sin(a));}
vec3 sky(vec3 d){vec4 c=texture(uSky,d);return (c.rgb*c.rgb+c.a*c.a)*2.;}
bool ball(vec3 ro,vec3 d,float r,out float a,out float b){float k=dot(ro,d),h=k*k-dot(ro,ro)+r*r;a=b=0.;if(h<0.)return false;h=sqrt(h);a=max(-k-h,0.);b=-k+h;return b>0.;}
`;
  /* sphere tracing with a pixel-wide soft edge, so no multisampling is needed. map() is inlined three times only. */
  const MARCH = (steps, relax, own) => `
vec3 nor(vec3 p,float e){vec3 n=vec3(0.);for(int i=0;i<4;i++){vec3 k=.5773*(2.*vec3(((i+3)>>1)&1,(i>>1)&1,i&1)-1.);n+=k*map(p+k*e);}return normalize(n);}
void main(){vec3 rd=normalize(vR),ro=uRot*(-uC)/uR,d=uRot*rd;o=vec4(0.);float t,te;if(!ball(ro,d,uB/uR,t,te))return;
  float m=1e9,tm=t;for(int i=0;i<${steps};i++){float k=map(ro+d*t),q=k/(uPx*t+1e-6);if(q<m){m=q;tm=t;}if(q<.35)break;t+=k*${relax};if(t>te)break;}
  float cov=smoothstep(1.3,.35,m);if(cov>0.){vec3 p=ro+d*tm;vec3 n=nor(p,max(uPx*tm*.8,.0007)),L=uRot*uL;if(dot(n,d)>0.)n=normalize(n-d*dot(n,d)*1.02);
    float ao=1.,sh=1.,s=.02;for(int i=0;i<${own ? 3 : 15};i++){if(i<3){float h=.02+.05*float(i);ao-=max(h-map(p+n*h),0.)*(3.4-float(i));}else{float h=map(p+n*.006+L*s);sh=min(sh,h*14./s);s+=clamp(h,.012,.16);if(sh<.01)break;}}
    ${own ? 'sh=dot(n,L)>0.?shade(p+n*.0012,L):0.;' : ''}ao=clamp(ao,.12,1.);sh=clamp(sh,0.,1.);vec3 em=vec3(0.);vec4 a=mat(p,n,uPx*tm,em);float nl=max(dot(n,L),0.);
    vec3 c=a.rgb*(uSun*nl*sh*${own ? '2.3' : '1.75'}+uAmbC*(${own ? '1.1+.7' : '2.+1.2'}*n.y)*ao);c+=uSun*a.w*pow(max(dot(n,normalize(L-d)),0.),42.)*nl*sh;c+=a.rgb*uSun*pow(1.-max(dot(n,-d),0.),3.)*.10*ao;o=vec4((c+em)*cov,cov);}
  extra(ro,d,cov>.5?tm:1e9,o);}
`;
  const NOX = `void extra(vec3 ro,vec3 d,float t,inout vec4 o){}`;
  const O = {};
  /* own: the piece brings its own shade(p,L) instead of the short general shadow march */
  const solid = (id, steps, relax, src, x, own) =>
    (O[id] = { fs: PRE + src + (x || NOX) + MARCH(steps, relax, own) });
  const free = (id, src) => (O[id] = { fs: PRE + src });

  /* a world that has come apart. uPar: gap between halves (0 = a bite out of one side), heat, tint, bite size */
  solid(
    'broken',
    72,
    0.78,
    `
const vec3 BD=vec3(.66,.42,.62);
float crust(vec3 p){return length(p)-1.-(N4(p*.30+uSeed).r-.5)*.10-(N4(p*.85+uSeed).g-.5)*.05;}
float map(vec3 p){vec4 c=N4(p*.42+uSeed*1.7);float jag=(c.b-.35)*.30+(c.r-.5)*.22;
  if(uPar.x>0.){float J=(N4(vec3(.2,p.yz*.34)+uSeed).r-.5)*.62+(N4(vec3(.7,p.yz*.9)+uSeed).b-.4)*.16;vec3 a=p-vec3(uPar.x,0.,0.),b=p+vec3(uPar.x,0.,0.);
    float d=min(max(crust(a),J-a.x),max(crust(b),b.x-J));d=min(d,length(p)-.27-(c.g-.5)*.05);
    float fr=max(max((N4(p*.5+uSeed*3.).b-.30)*.22,abs(p.x-J)-uPar.x*.8),length(p)-1.02);return min(d,max(fr,.29-length(p)));}
  float bt=length(p-BD*1.12)-uPar.w-jag;float cr=abs(dot(p,vec3(.55,-.72,.42))+(c.r-.5)*.5)-.030*smoothstep(1.9,.3,length(p-BD));
  float d=max(crust(p),-min(bt,cr));vec3 q=p-BD*.30;float fr=max(max((N4(q*.62+uSeed*2.).b-.33)*.26,length(q-BD*1.02)-uPar.w*.92),length(q)-1.02);return min(d,fr);}
vec4 mat(vec3 p,vec3 n,float px,out vec3 em){vec3 q=uPar.x>0.?p-vec3(sign(p.x)*uPar.x,0.,0.):p;float r=length(q),dp=1.-r;vec4 a=N4(p*.7+uSeed),b=N4(p*2.6+uSeed),c=N4(p*9.);
  float in_=smoothstep(.035,.085,dp-(a.r-.5)*.06);vec3 out_=mix(vec3(.105,.095,.088),vec3(.33,.30,.275),smoothstep(.3,.7,a.r*.6+b.g*.4))*(.62+.76*c.r);out_=mix(out_,out_*uGlow*2.2,uPar.z);
  float st=.5+.5*sin(dp*62.+a.r*7.);vec3 ro=mix(vec3(.12,.075,.055),vec3(.30,.19,.13),st)*(.6+.8*b.r);
  float core=uPar.x>0.?1.-smoothstep(.20,.62,length(p)):0.;float vn=smoothstep(.035,.0,abs(b.r-.5))*smoothstep(.40,.60,a.g);float ht=in_*uPar.y*clamp(smoothstep(.10,.95,dp)*1.1+vn*.9+core*1.6,0.,2.4);
  em=mix(vec3(.75,.06,.012),vec3(1.7,.80,.25),clamp(ht*.62,0.,1.))*ht*(.55+.75*b.g);if(uPar.x<=0.)em+=uGlow*in_*vn*.35*uPar.y;return vec4(mix(out_,ro,in_),.03);}
`,
  );

  /* moon-sized battle station */
  solid(
    'battle',
    56,
    0.92,
    `
const vec3 DD=vec3(.60,.53,.60);
float map(vec3 p){float r=length(p),s=r-1.;s=max(s,-max(abs(p.y)-.013,.972-r));return max(s,-(length(p-DD*1.28)-.46));}
vec4 hull(vec3 p,vec3 n,float px,out vec3 em){float r=length(p);em=vec3(0.);float dk=length(p-DD*1.28)-.46;
  if(dk<.004&&r<.999){vec3 q=normalize(p-DD*1.28);float a=acos(clamp(dot(q,-DD/length(DD)),-1.,1.));float rg=smoothstep(.40,.47,abs(fract(a*7.)-.5));vec3 u=normalize(cross(DD,vec3(0.,1.,0.))),v=cross(DD,u);float sp=abs(fract(atan(dot(q,u),dot(q,v))/TAU*8.)-.5);
    vec3 c=vec3(.23,.235,.245)*(1.-.45*rg)*(.8+.3*smoothstep(.02,.05,sp));em=vec3(.25,1.2,.45)*smoothstep(.10,.03,a)*1.3;return vec4(c,.10);}
  float la=asin(clamp(p.y/r,-1.,1.)),lo=atan(p.z,p.x);float R=floor(la*23.),cw=max(cos((R+.5)/23.),.08);vec2 c1=vec2(floor(lo*cw*13.),R);vec2 f1=vec2(fract(lo*cw*13.),fract(la*23.));
  float R2=floor(la*64.),cw2=max(cos((R2+.5)/64.),.08);vec2 c2=vec2(floor(lo*cw2*40.),R2);float h=hs(c1+7.),h2=hs(c2+31.);
  float ln=smoothstep(.0,.035,min(min(f1.x,1.-f1.x)*.7,min(f1.y,1.-f1.y)));float tone=.86+.15*h+.16*(h2-.5)*step(.35,h);vec3 al=vec3(.25,.255,.27)*tone*mix(.76,1.,ln);al*=.86+.28*N4(p*1.3).r;
  float eq=smoothstep(.075,.03,abs(p.y));al*=mix(1.,.72+.4*step(.5,h2),eq);if(r<.992)al*=.45;
  float R3=floor(la*300.);vec2 c3=vec2(floor(lo*cw*300.),R3);float fd=smoothstep(.0042,.0012,px);float w=step(.975-.05*eq,hs(c3+3.))*step(.42,hs(floor(c3/9.)+5.));em=vec3(1.,.86,.58)*w*1.6*fd+vec3(1.,.86,.58)*.007*(1.-fd)*N4(p*2.).g;if(r<.992)em+=vec3(.9,.8,.6)*.10;return vec4(al,.06);}
/* uPar while the weapon fires: how far the dish is lit, the light where the eight beams meet, the light of the main beam,
   and how far gone an overload is */
vec4 mat(vec3 p,vec3 n,float px,out vec3 em){vec4 a=hull(p,n,px,em);if(uPar.x+uPar.y+uPar.z<.001)return a;
  /* overloading: cracks run out from the dish round to the far side, and what shows through them gets hotter */
  if(uPar.w>0.){float k=smoothstep(0.,.5,uPar.w*2.9-length(p-DD*1.2)),v=abs(N4(p*.62+.17).r-.5),v2=abs(N4(p*1.9+.4).g-.5);float s=smoothstep(.030*k,.0,v)+.6*smoothstep(.030*k,.0,v2)*smoothstep(.16,.0,v);em+=k*uPar.w*(mix(vec3(1.5,.30,.04),vec3(2.6,1.7,.8),uPar.w)*s*1.6+vec3(1.,.28,.05)*exp(-v*22.)*.35*uPar.w);}
  vec3 ax=normalize(DD);if(length(p-DD*1.28)<.464&&dot(p,ax)<.955){vec3 q=normalize(p-DD*1.28);float an=acos(clamp(dot(q,-ax),-1.,1.));em+=vec3(.10,1.,.28)*uPar.x*(smoothstep(.045,.0,abs(an-.62))*.40+smoothstep(.14,.0,an)*.8+.02);}
  vec3 l=ax*1.16-p;float d2=dot(l,l),I=uPar.y*.055*max(dot(n,l),0.)/(d2*sqrt(d2)+.05);
  /* the beam is a line of light: four points on it stand in for the rest */
  float s=1.25;for(int i=0;i<4;i++){l=ax*s-p;d2=dot(l,l);I+=uPar.z*.34*s*max(dot(n,l),0.)/(d2*sqrt(d2)+.25);s*=1.55;}
  em+=(a.rgb*1.5+.03)*vec3(.12,1.,.30)*I;return a;}
`,
  );

  /* its weapon: eight beams from round the dish meet in front of it, a ball of light builds there, and one beam leaves.
     Drawn over the station and seen from any side. uPar: how far the eight have come, the ball, the main beam, its length.
     uGlow.x: the strength of the eight, .y: green turning white-hot in an overload */
  free(
    'laser',
    `
const vec3 DD=vec3(.60,.53,.60);
/* nearest approach of the view ray to the line from A to B: distance, depth, place along the line */
vec3 near_(vec3 ro,vec3 d,vec3 A,vec3 B){vec3 u=B-A,w=ro-A;float b=dot(d,u),c=dot(u,u),e=dot(u,w),k=dot(d,w);float h=clamp((e-b*k)/max(c-b*b,1e-6),0.,1.),t=h*b-k;if(t<0.){t=0.;h=clamp(e/c,0.,1.);}return vec3(length(w+d*t-u*h),t,h);}
void main(){vec3 rd=normalize(vR),ro=uRot*(-uC)/uR,d=uRot*rd,ax=normalize(DD),F=ax*1.16;float a,b,far=999.;
  if(ball(ro,d,1.,a,b)){far=a;float k0,k1;if(length(ro+d*a-DD*1.28)<.46&&ball(ro-DD*1.28,d,.46,k0,k1))far=k1;}
  vec3 u=normalize(cross(ax,vec3(0.,1.,0.))),v=cross(ax,u),c=vec3(0.);const vec3 G=vec3(.10,1.,.28),W=vec3(.72,1.35,.85);
  if(uPar.x>0.)for(int i=0;i<8;i++){float g=clamp(uPar.x*1.9-float(i)*.115,0.,1.);if(g<=0.)continue;float an=(float(i)+.5)*TAU/8.;vec3 A=DD*1.28+.46*(-ax*cos(.62)+(u*cos(an)+v*sin(an))*sin(.62));vec3 q=near_(ro,d,A,mix(A,F,g*g*(3.-2.*g)));
    float see=smoothstep(far+.03,far-.01,q.y),w=max(.0065,uPx*q.y*.75);c+=(W*exp(-q.x*q.x/(w*w))*1.1+G*exp(-q.x/(w*1.8))*.34)*see*uGlow.x;}
  if(uPar.y>0.){vec3 q=near_(ro,d,F,F+ax*.001);float see=smoothstep(far+.10,far-.05,q.y),R=.045*uPar.y;c+=(W*2.6*smoothstep(R*1.25,R*.55,q.x)+G*(exp(-q.x/(R*1.5+.004))*1.5+exp(-q.x*5.5)*.20)*min(uPar.y,1.4))*see;}
  if(uPar.z>0.){vec3 q=near_(ro,d,F,F+ax*uPar.w);float see=smoothstep(far+.04,far-.02,q.y),w=max(.030*(.35+.65*uPar.z),uPx*q.y*.9);float run=.86+.14*sin(q.z*uPar.w*7.-uT*12.);
    c+=(W*2.4*exp(-pow(q.x/w,4.))+G*(exp(-q.x/(w*1.7))*1.2*run+exp(-q.x/(w*8.))*.16))*see*uPar.z;}
  o=vec4(c*mix(vec3(1.),vec3(4.2,1.15,.9),uGlow.y),0.);}
`,
  );

  /* its end. A flash, a ball of burning gas thrown out in fingers, and a flat ring that races away along the equator.
     uPar: seconds since it went, radius of the gas, radius of the ring, the flash. uGlow.x: what is left of the light.
     uBo: the planet it can pass behind, from the camera */
  free(
    'blast',
    `
uniform vec4 uBo;
vec3 heat(float t){return mix(mix(vec3(.26,.022,.004),vec3(1.7,.46,.07),smoothstep(0.,.45,t)),vec3(3.1,2.3,1.35),smoothstep(.45,1.,t));}
/* the ring between two depths along the ray */
float ring(vec3 ro,vec3 d,float a,float b,float j,out float hot){hot=0.;if(b<=a)return 0.;float R=uPar.z,h=.035+.020*R,st=(b-a)/14.,s=0.;
  for(int i=0;i<14;i++){float t=a+st*(float(i)+j);vec3 p=ro+d*t;float r=length(p.xz);vec2 q=p.xz/r;float y=(R-r)/R;if(y<-.08||y>.52)continue;float f=N4(vec3(q*.55,uSeed)).r,g=N4(vec3(q*2.3,y*.35+.2)).g;
    float x=(R*(1.+(f-.5)*.07+(g-.5)*.03)-r)/R,w=.5*st*abs(dot(q,d.xz))/R+.004;if(x<-w||x>.46)continue;float k=N4(vec3(q*7.5,y*.6)).a;float e=exp(-p.y*p.y/(h*h));
    float m=smoothstep(-w,.016+w,x)*(exp(-max(x,0.)*17.)*1.5+exp(-max(x,0.)*5.)*.34)*smoothstep(.46,.28,x)*(.04+3.*g*g*g*1.6+2.2*k*k*g*smoothstep(.0,.1,x))*e*smoothstep(.3,2.2,t);s+=m;hot+=m*exp(-x*12.);}
  hot/=max(s,1e-4);return s*st/h;}
void main(){vec3 rd=normalize(vR),ro=uRot*(-uC)/uR,d=uRot*rd,c=vec3(0.);float a,b,far=999.,A=0.,j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  if(ball(ro-uRot*(uBo.xyz-uC)/uR,d,uBo.w/uR,a,b))far=a;float dp=length(ro-d*dot(ro,d)),I=uGlow.x,T=uPar.x;
  /* the ring's far and near halves, either side of a hollow middle */
  float R=uPar.z*1.06,h=1.9*(.035+.020*uPar.z),fr=0.,nr=0.,fh=0.,nh=0.;float dy=abs(d.y)<1e-4?1e-4:d.y;float s0=(-h-ro.y)/dy,s1=(h-ro.y)/dy;
  if(ball(ro,d,R*1.03,a,b)){float t0=max(min(s0,s1),a),t1=min(max(s0,s1),min(b,far));if(t1>t0){float A2=dot(d.xz,d.xz),B2=dot(ro.xz,d.xz),D2=B2*B2-A2*(dot(ro.xz,ro.xz)-R*R*.29);float m0=-B2/A2,m1=m0;if(D2>0.){D2=sqrt(D2)/A2;m0-=D2;m1+=D2;}
    nr=ring(ro,d,t0,min(t1,m0),j,nh);fr=ring(ro,d,max(t0,m1),t1,j,fh);}}
  /* the gas: fingers of it, hottest in the middle, thinning as they go */
  float G=uPar.y;if(ball(ro,d,G*1.25,a,b)&&a<far){b=min(b,far);float st=(b-a)/22.,Tr=1.;for(int i=0;i<22;i++){vec3 p=ro+d*(a+st*(float(i)+.5));float r=length(p)/G;if(r>1.22||Tr<.02)continue;vec3 q=p/max(length(p),1e-3);
      float f=N4(q*.75+uSeed).r*.62+N4(q*2.4+uSeed).g*.38;float e=min(.26+2.5*f*f,1.2);if(r>=e)continue;float n=N4(p/G*.95-q*T*.010+uSeed).r*.55+N4(p/G*2.7-q*T*.022).g*.45;float k=smoothstep(e,e*.35,r)*smoothstep(1.22,1.,r)*smoothstep(.32,.72,n+.20*exp(-T*1.2));if(k<=0.)continue;
      float t=clamp((1.12-r/e*.62)*(.45+1.1*n)*exp(-T*.085)+.35*exp(-T*2.2),0.,1.);float al=1.-exp(-k*st/G*5.*(.25+.75*exp(-T*.16)));c+=Tr*al*heat(t)*(.16+.80*t*t)*I;Tr*=1.-al;}
    A=(1.-Tr)*smoothstep(0.,.25,I);}
  float rI=I*(.10+.90*exp(-T*.20))*.8;c+=(1.-A)*(1.-exp(-fr))*heat(.30+.52*fh+.18*exp(-T))*rI;c=c*(1.-.35*(1.-exp(-nr)))+(1.-exp(-nr))*heat(.30+.52*nh+.18*exp(-T))*rI;
  /* the flash swallows the station whole */
  float F=uPar.w,on=smoothstep(0.,.11,T);A=max(A,smoothstep(1.25,.98,dp)*on*(1.-smoothstep(.5,1.6,T)));
  c+=F*(vec3(5.,4.5,3.8)*exp(-pow(dp/(.5+.8*on),3.))+vec3(1.9,1.15,.55)*exp(-dp*.95)*.5);c+=vec3(1.,.42,.12)*exp(-dp*dp/(G*G*1.3))*.09*I;o=vec4(c,A);}
`,
  );

  /* and the sparks it throws every way. Each is a streak from where it was a moment ago to where it is, slowing and
     cooling at a rate of its own */
  free(
    'sparks',
    `
in vec4 vK;in vec2 vU;
void main(){float x=max(max(-vU.x,vU.x-vK.a),0.);o=vec4(vK.rgb*exp(-(x*x+vU.y*vU.y)*2.6)*mix(.12,1.,clamp((vU.x+.5)/(vK.a+.5),0.,1.)),0.);}
`,
  );
  O.sparks.vs =
    S.HEAD +
    S.VIEW +
    `
uniform vec3 uC,uGlow;uniform float uR;uniform vec4 uPar,uBo;out vec3 vR;out vec4 vK;out vec2 vU;
uvec4 rnd(uint n){uvec4 v=uvec4(n,n*7u+3u,n*13u+5u,n*29u+11u);v=v*1664525u+1013904223u;v.x+=v.y*v.w;v.y+=v.z*v.x;v.z+=v.x*v.y;v.w+=v.y*v.z;v^=v>>16u;v.x+=v.y*v.w;v.y+=v.z*v.x;v.z+=v.x*v.y;v.w+=v.y*v.z;return v;}
float way(float t,float v){return .55+v*1.9*(1.-exp(-t/1.9))+v*.05*t;}
void main(){vec4 a=vec4(rnd(uint(gl_InstanceID)))/4294967295.,b=vec4(rnd(uint(gl_InstanceID)+90001u))/4294967295.;vR=vec3(0.);vK=vec4(0.);vU=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;gl_Position=vec4(2.,2.,2.,1.);
  float T=uPar.x,z=a.x*2.-1.,w=a.y*TAU;vec3 q=vec3(sqrt(1.-z*z)*vec2(cos(w),sin(w)),z);float v=a.z<.5?2.0+.75*a.w:mix(.35,4.4,pow(a.w,1.6)),L=mix(5.,24.,b.x*b.x);
  vec3 W=q*uR,h=transpose(uBasis)*(uC+W*way(T,v)),e=transpose(uBasis)*(uC+W*way(max(T-.13,0.),v));float D=length(h);if(h.z>-.05||e.z>-.05)return;
  vec3 g=normalize(h),c=transpose(uBasis)*uBo.xyz;float k=dot(g,c),H=k*k-dot(c,c)+uBo.w*uBo.w;if(H>0.&&k>0.&&k-sqrt(H)<D)return;
  vec2 S=.5*uRes,A=h.xy/-h.z/uTan*S,B=e.xy/-e.z/uTan*S,m=A-B;float l=length(m);m=l>.01?m/l:vec2(1.,0.);
  float big=b.y>.95?2.6:1.,full=(.0075+.010*b.z)*big*uR/-h.z/uTan.y*S.y,s=clamp(full,.9,uRes.y*.008);
  vec2 P=mix(B,A,vU.x*.5+.5)+m*vU.x*s*1.6+vec2(-m.y,m.x)*vU.y*s*1.6;gl_Position=vec4(P/S,0.,1.);vU=vec2(mix(-1.6,l/s+1.6,vU.x*.5+.5),vU.y*1.6);
  float t=exp(-T/(L*.55));vec3 K=mix(mix(vec3(.9,.10,.015),vec3(1.7,.62,.12),smoothstep(.05,.5,t)),vec3(2.4,2.1,1.6),smoothstep(.45,.95,t));
  vK=vec4(K*exp(-T/L)*uGlow.x*min(1.,full/s*1.4)*(big>1.?1.8:1.25)*smoothstep(0.,.10,T)*(.22+.78*smoothstep(.2,2.4,T))*smoothstep(.3,1.6,D/uR),l/s);}
`;

  /* deep-space station: core, habitat ring, docking ring, three pairs of curved pylons */
  solid(
    'ringbase',
    84,
    0.82,
    `
float map(vec3 p){float r=length(p.xz),y=p.y;float d=cy(p,.125,.17);d=min(d,cy(p-vec3(0.,.02,0.),.205,.050));d=min(d,cy(p-vec3(0.,.225,0.),.080,.060));d=min(d,cy(p-vec3(0.,.33,0.),.018,.075));d=min(d,cy(p+vec3(0.,.24,0.),.070,.085));d=min(d,cy(p+vec3(0.,.36,0.),.030,.05));
  d=min(d,b2(vec2(r-.52,y),vec2(.052,.026))-.010);d=min(d,b2(vec2(r-1.,y),vec2(.026,.017))-.006);float id;vec2 a=pol(p.xz,3.,id);
  d=min(d,bx(vec3(a.x-.58,y,a.y),vec3(.42,.014,.026))-.004);vec2 k=vec2(a.x-.36,abs(y));float an=clamp(atan(k.y,k.x),0.,1.16);vec2 cp=.64*vec2(cos(an),sin(an));float w=mix(.040,.021,an/1.16);
  d=min(d,max(length(k-cp)-w*1.15,abs(a.y)-w));vec2 tp=k-.64*vec2(cos(1.16),sin(1.16));d=min(d,bx(vec3(tp.x*.4+tp.y*.917,tp.x*.917-tp.y*.4,a.y),vec3(.070,.030,.032))-.006);
  vec2 c=pol(p.xz,12.,id);d=min(d,bx(vec3(c.x-1.045,y,c.y),vec3(.022,.026,.030)));return d;}
vec4 mat(vec3 p,vec3 n,float px,out vec3 em){float r=length(p.xz),lo=atan(p.z,p.x);vec2 c=vec2(floor(lo*42.),floor(p.y*70.)+floor(r*36.)*13.);float h=hs(c+uSeed);vec3 al=mix(vec3(.17,.145,.125),vec3(.30,.265,.235),h)*(.8+.4*N4(p*3.).r);
  float id;vec2 a=pol(p.xz,3.,id);float fd=smoothstep(.006,.0015,px);vec2 g=vec2(floor(lo*r*105.),floor(p.y*105.));float side=smoothstep(.6,.2,abs(n.y));float rg=max(smoothstep(.07,.05,abs(r-.52)),max(smoothstep(.035,.03,abs(r-1.))*.8,step(r,.215)));
  float w=step(.60,hs(g+9.))*step(abs(fract(p.y*105.)-.5),.30)*side*rg;em=vec3(1.,.74,.40)*w*1.5*fd+vec3(1.,.74,.40)*.10*side*rg*(1.-fd);
  float tip=smoothstep(.52,.60,abs(p.y))*step(.25,r);em+=vec3(1.,.30,.10)*tip*(.25+.9*step(.80,fract(p.y*22.)));em+=vec3(.45,.75,1.)*smoothstep(.03,.0,abs(p.y-.225))*step(r,.09)*.9;return vec4(al,.10);}
`,
  );

  /* orbital dock: a great mushroom cap on a stem */
  solid(
    'dock',
    72,
    0.8,
    `
float map(vec3 p){vec2 q=vec2(length(p.xz),p.y);float cap=(length((q-vec2(0.,.30))/vec2(.68,.40))-1.)*.38;cap=max(cap,.30-q.y);cap=min(cap,b2(q-vec2(.655,.30),vec2(.030,.030))-.006);
  float cn=max(max(dot(q-vec2(.62,.28),normalize(vec2(.20,-.46))),q.y-.29),.09-q.y);float d=min(cap,cn);d=min(d,cy(p+vec3(0.,.22,0.),.120,.42));d=min(d,b2(q-vec2(0.,-.14),vec2(.215,.030))-.012);
  d=min(d,max((length((q+vec2(0.,.47))/vec2(.33,.16))-1.)*.155,-.60-q.y));d=min(d,cy(p+vec3(0.,.76,0.),.038,.17));d=min(d,b2(q+vec2(0.,.90),vec2(.075,.018)));d=min(d,cy(p-vec3(0.,.78,0.),.010,.12));
  float id;vec2 a=pol(p.xz,4.,id);d=min(d,bx(vec3(a.x-.16,p.y+.30,a.y),vec3(.10,.13,.010)));float dr=bx(vec3(a.x-.64,p.y-.425,a.y),vec3(.09,.060,.115));return max(d,-dr);}
vec4 mat(vec3 p,vec3 n,float px,out vec3 em){float r=length(p.xz),lo=atan(p.z,p.x);vec2 c=vec2(floor(lo*26.),floor(p.y*34.));float h=hs(c+uSeed);vec3 al=vec3(.34,.355,.38)*(.74+.34*h)*(.85+.3*N4(p*2.).r);al*=mix(.7,1.,smoothstep(0.,.05,abs(fract(p.y*17.)-.5)));
  float fd=smoothstep(.006,.0014,px);vec2 g=vec2(floor(lo*max(r,.1)*120.),floor(p.y*95.));float side=smoothstep(.96,.6,abs(n.y));float band=step(.45,hs(vec2(floor(p.y*24.),3.)));float w=step(.62,hs(g+4.))*step(abs(fract(p.y*95.)-.5),.28)*side*band;em=vec3(.85,.92,1.)*w*1.3*fd+vec3(.85,.92,1.)*.06*side*band*(1.-fd);
  float id;vec2 a=pol(p.xz,4.,id);float in_=smoothstep(.120,.112,abs(a.y))*smoothstep(.066,.060,abs(p.y-.425))*step(r,.655)*step(.45,r);if(in_>0.){al*=.5;em=mix(em,vec3(1.,.80,.48)*(.55+.5*step(.7,fract(a.y*40.))),in_);}
  em+=vec3(.35,.65,1.4)*smoothstep(-.875,-.90,p.y)*1.1;em+=vec3(1.2,.1,.06)*smoothstep(.885,.895,p.y)*2.*(.5+.5*sin(uT*1.6));return vec4(al,.12);}
`,
  );

  /* a ring big enough to fly through, with something other than space inside it */
  solid(
    'gate',
    64,
    0.86,
    `
float map(vec3 p){float r=length(p.xz),y=abs(p.y);float d=b2(vec2(r-.90,y),vec2(.095,.050))-.008;d=max(d,-b2(vec2(r-.862,y-.060),vec2(.030,.014)));float id;vec2 a=pol(p.xz,9.,id);
  d=min(d,max(bx(vec3(a.x-.955,y,a.y),vec3(.062,.074,.080)),abs(a.y)-.034-(a.x-.90)*.42));a=pol(p.xz.yx,3.,id);d=min(d,bx(vec3(a.x-1.085,y,a.y),vec3(.075,.045,.120))-.010);d=min(d,bx(vec3(a.x-1.17,y,abs(a.y)-.070),vec3(.040,.024,.024)));return d;}
vec4 mat(vec3 p,vec3 n,float px,out vec3 em){float r=length(p.xz),lo=atan(p.z,p.x);float s=lo/TAU*39.;float h=hs(vec2(floor(s),floor(r*40.)));vec3 al=vec3(.150,.158,.172)*(.75+.5*h)*(.8+.4*N4(p*4.).r);em=vec3(0.);
  float tr=smoothstep(.030,.024,abs(r-.862))*step(.5,abs(n.y));float gl=step(.16,abs(fract(s)-.5))*0.+smoothstep(.34,.28,abs(fract(s)-.5))*step(.42,hs(vec2(floor(s),floor((r-.834)*130.)))+.15*step(.1,fract(s*3.)));em+=vec3(.20,.62,1.)*tr*gl*.55;al*=1.-.4*tr;
  float id;vec2 a=pol(p.xz,9.,id);float cv=smoothstep(.022,.014,abs(a.y)-(a.x-.90)*.20)*smoothstep(.905,.92,a.x)*smoothstep(1.018,1.0,a.x)*step(.065,abs(p.y));em+=vec3(1.7,.42,.06)*cv*1.5;
  em+=vec3(.25,.7,1.3)*smoothstep(1.198,1.206,length(p.xz))*.9;em+=vec3(.10,.34,.60)*smoothstep(.84,.80,r)*.9;return vec4(al,.16);}`,
    `void extra(vec3 ro,vec3 d,float t,inout vec4 o){float s=-ro.y/d.y;if(s<0.||s>t)return;vec3 p=ro+d*s;float r=length(p.xz);if(r>.82)return;
  vec2 q=p.xz;float a=atan(q.y,q.x);vec3 k=vec3(q*.55,uT*.045);vec4 n1=N4(k),n2=N4(k*2.3+vec3(.3,.1,uT*.03));float rip=sin(r*30.-uT*2.2+n1.r*9.)*.5+.5;vec2 g=(vec2(n1.r,n1.g)-.5)*.9+(vec2(n2.g,n2.r)-.5)*.6+q/max(r,.01)*(rip-.5)*.18;
  vec3 n=normalize(vec3(g.x,1.2,g.y)*vec3(1.,-sign(d.y),1.));float f=pow(1.-abs(dot(n,d)),3.);float ca=pow(clamp(1.-abs(n2.r-.5)*5.5,0.,1.),3.)+.5*pow(clamp(1.-abs(n1.g-.5)*6.,0.,1.),4.);
  vec3 c=mix(vec3(.010,.085,.26),vec3(.05,.34,.80),smoothstep(.25,.75,n1.r))+vec3(.45,.85,1.15)*ca*.55+vec3(.35,.65,1.)*f*.5+sky((reflect(d,n))*uRot)*.5;c+=vec3(.35,.75,1.2)*smoothstep(.55,.82,r)*.55+vec3(.5,.85,1.2)*exp(-r*r*7.)*.35;float al=smoothstep(.82,.812,r);o=mix(o,vec4(c,1.),al);}
`,
  );

  /* city-ship: six piers in a snowflake, towers rising to a central spire, a shield bubble over it */
  solid(
    'city',
    96,
    0.72,
    `
float plan(vec2 v){float id;vec2 a=pol(v,6.,id);a.y=abs(a.y);float d=max(a.y-mix(.130,.050,smoothstep(.15,.95,a.x)),a.x-.95);vec2 b=a-vec2(.50,0.);b=vec2(b.x*.60+b.y*.80,-b.x*.80+b.y*.60);d=min(d,max(abs(b.y)-.042+b.x*.05,max(-b.x,b.x-.27)));return min(d,length(v)-.25);}
const float CS=.046;
float map(vec3 p){float s=plan(p.xz);float d=max(s+abs(p.y+.012)*.7,abs(p.y+.012)-.030);float r=length(p.xz);
  float sp=max(r-mix(.058,.010,clamp(p.y/.60,0.,1.)),abs(p.y-.30)-.30);sp=min(sp,b2(vec2(r,p.y-.335),vec2(.060,.007)));sp=min(sp,b2(vec2(r,p.y-.44),vec2(.040,.005)));d=min(d,sp);
  vec2 g=floor(p.xz/CS),c=(g+.5)*CS;float h=hs(g+17.),R=length(c),in_=step(plan(c),-.012);float H=in_*(.018+.055*h*h+(.22+.12*h)*exp(-R*R*26.)+.09*step(.86,h)*exp(-R*1.2));vec2 f=p.xz-c;
  float w=.0150+.0055*hs(g+3.);float tw=b2(vec2(max(abs(f.x),abs(f.y))-w,p.y-H*.5),vec2(0.,H*.5));tw=min(tw,b2(vec2(max(abs(f.x),abs(f.y))-w*.5,p.y-H*.66),vec2(0.,H*.66)));if(in_<.5)tw=1e3;
  /* neighbours are not in this cell's distance, so never step further than a cell while down among the towers */
  float guard=p.y<.40&&r<1.?max(CS*.62,p.y-.40):1e3;d=min(d,-min(-tw,0.));return min(d,max(guard,max(p.y-.10-.32*exp(-r*r*20.),s-.02)+CS*.5));}
vec4 mat(vec3 p,vec3 n,float px,out vec3 em){vec2 g=floor(p.xz/CS);float h=hs(g+17.);vec3 al=mix(vec3(.21,.24,.275),vec3(.40,.43,.46),h)*(.85+.3*N4(p*5.).r);float up=step(.6,n.y);al*=mix(1.,.72,up*step(p.y,.03));
  float fd=smoothstep(.0045,.0010,px);vec2 q=abs(n.x)>abs(n.z)?p.zy:p.xy;vec2 c=floor(q*vec2(210.,170.));float sd=smoothstep(.5,.2,abs(n.y))*step(.012,p.y);float w=step(.80,hs(c+g))*step(.3,fract(q.y*170.))*sd;vec3 wc=mix(vec3(.55,.85,1.15),vec3(1.1,.80,.45),step(.7,hs(g)));em=wc*w*.62*fd+wc*.035*sd*(1.-fd);
  float s=plan(p.xz);em+=vec3(.30,.75,1.2)*smoothstep(.007,.0,abs(s+.004))*step(p.y,.03)*.8;em+=vec3(.25,.6,1.3)*step(n.y,-.5)*(.10+.7*smoothstep(.12,.0,length(p.xz)));em+=vec3(.6,.9,1.3)*smoothstep(.56,.60,p.y)*1.5;return vec4(al,.14);}`,
    `void extra(vec3 ro,vec3 d,float t,inout vec4 o){vec3 q=vec3(1.,1.55,1.);float a,b;vec3 r2=(ro-vec3(0.,-.02,0.))*q,d2=d*q;float dl=length(d2);d2/=dl;if(!ball(r2,d2,1.06,a,b))return;for(int i=0;i<2;i++){float s=i==0?a:b;if(s/dl>t||s<=0.)continue;vec3 p=r2+d2*s;if(p.y<-.02)continue;vec3 n=normalize(p);float f=pow(1.-abs(dot(n,d2)),3.5);float h=smoothstep(.47,.5,max(abs(fract(p.x*9.+N4(p*.3).r)-.5),abs(fract(p.z*9.)-.5)));o.rgb+=vec3(.16,.50,1.)*(f*.42+.012+h*.02);}}
/* Shadows for the city, exact rather than marched: walk the light ray across the street grid and test the box of every
   tower it passes, then the spire as a cone, then the deck for light from below. Edges soften with distance. */
float slab(vec2 v,vec2 iv,float w,float y0,float ly,float H){vec2 a=(-w-v)*iv,b=(w-v)*iv,l=min(a,b),h=max(a,b);float t0=max(l.x,l.y),t1=min(h.x,h.y);if(t1<=t0||t1<=.0005)return 1.;t0=max(t0,0.);float y=y0+min(ly*t0,ly*t1);return smoothstep(-.0015-.035*t0,.0015+.035*t0,y-H);}
float shade(vec3 p,vec3 L){float sh=1.;if((p.y+.012)*L.y<0.){float t=-(p.y+.012)/L.y;if(plan(p.xz+L.xz*t)<0.)return 0.;}
  vec2 u=L.xz;float k=max(dot(u,u),1e-5);float tc=-dot(p.xz,u)/k;if(tc>0.){float y=p.y+L.y*tc;if(y>-.02&&y<.62){float w=length(p.xz+u*tc)-mix(.058,.010,clamp(y/.60,0.,1.));sh=smoothstep(-.002-.02*tc,.002+.02*tc,w);}}
  u=vec2(abs(u.x)<1e-4?1e-4:u.x,abs(u.y)<1e-4?1e-4:u.y);vec2 iv=1./u,g=floor(p.xz/CS),sg=sign(u),nx=((g+.5+.5*sg)*CS-p.xz)*iv,dt=CS*abs(iv);
  for(int i=0;i<22;i++){vec2 c=(g+.5)*CS;float R=length(c);if(plan(c)<-.012){float h=hs(g+17.),H=.018+.055*h*h+(.22+.12*h)*exp(-R*R*26.)+.09*step(.86,h)*exp(-R*1.2),w=.0150+.0055*hs(g+3.);
      sh=min(sh,min(slab(p.xz-c,iv,w,p.y,L.y,H),slab(p.xz-c,iv,w*.5,p.y,L.y,H*1.32)));}
    if(sh<.01)break;float t=min(nx.x,nx.y);if(p.y+L.y*t>.48||t>1.6)break;if(nx.x<nx.y){nx.x+=dt.x;g.x+=sg.x;}else{nx.y+=dt.y;g.y+=sg.y;}}
  return sh;}
`,
    true,
  );

  /* hive cube: a solid block eaten into at three scales, lit from inside. The scales are odd, so every face cuts its
   cells in half and the bites have a floor */
  solid(
    'hive',
    88,
    0.8,
    `
float h3(vec3 p){return hs(p.xy+p.z*17.3+uSeed);}
float bite(vec3 p,float k,float c,float m){vec3 q=p*k;return h3(floor(q)+k)<c?-bx(fract(q)-.5,vec3(.5-m))/k:-1.;}
float bars(vec3 p,float k,float w){vec3 f=fract(p*k)-.5;return min(b2(f.xy,vec2(w)),min(b2(f.yz,vec2(w)),b2(f.xz,vec2(w))))/k;}
float map(vec3 p){float b=bx(p,vec3(.5));if(b>.04)return b;vec3 a=abs(p);float mx=max(a.x,max(a.y,a.z)),mn=min(a.x,min(a.y,a.z)),md=a.x+a.y+a.z-mx-mn;float d=max(b,max(bite(p,5.,.46,.07),max(bite(p,15.,.40,.10),bite(p,45.,.42,.14))));
  d=min(d,max(bars(p,21.,.10),b+.022));d=min(d,max(b,.468-md));return min(d,bx(p,vec3(.425)));}
vec4 mat(vec3 p,vec3 n,float px,out vec3 em){vec3 a=abs(p);float dp=.5-max(a.x,max(a.y,a.z));vec3 c=floor(p*45.-n*.05),c2=floor(p*135.-n*.05);float h=h3(c),h2=h3(c2+5.);float N=N4(p*1.7+uSeed).r;
  vec3 al=mix(vec3(.030,.036,.034),vec3(.105,.115,.108),h*.55+h2*.45)*(.55+.9*N);float fd=smoothstep(.006,.0015,px);
  float in_=smoothstep(.030,.075,dp);float g=in_*smoothstep(.36,.70,N4(p*2.3+uSeed+uT*.006).g+.12*sin(uT*.35+h*6.));em=vec3(.08,1.0,.24)*g*(.12+.75*h2*h2);
  em+=vec3(.35,1.3,.55)*step(.985,h3(c2+31.))*(1.2*fd)+vec3(.35,1.3,.55)*.010*(1.-fd)*step(.5,h);return vec4(al,.10);}
`,
  );

  /* 1 : 4 : 9 */
  solid(
    'monolith',
    40,
    0.95,
    `
float map(vec3 p){return bx(p,vec3(.444,1.,.111));}
vec4 mat(vec3 p,vec3 n,float px,out vec3 em){vec3 v=normalize(p-uRot*(-uC)/uR);vec3 r=reflect(v,n);float f=.10+.75*pow(1.-max(dot(-v,n),0.),4.);em=sky(r*uRot)*f;vec3 b=vec3(.444,1.,.111)-abs(p);float e=min(min(max(b.x,b.y),max(b.y,b.z)),max(b.x,b.z));em+=uSun*smoothstep(.007,.0,e)*(.05+.30*max(dot(normalize(p),uRot*uL),0.));em+=uSun*pow(max(dot(r,uRot*uL),0.),24.)*.10;return vec4(vec3(.0030),.05);}
`,
  );

  /* wormhole. uPar.x 0: a glass ball showing somewhere else. 1: a blossoming funnel */
  free(
    'wormhole',
    `
void main(){vec3 rd=normalize(vR);float b=dot(rd,uC);o=vec4(0.);if(b<0.)return;vec3 pc=rd*b-uC;float dp=length(pc)/uR;vec3 u=pc/max(length(pc),1e-5);
  if(uPar.x<.5){float bd=uB/uR;if(dp>bd)return;
    /* outside: this sky, pulled around the rim */
    float k=1./max(dp,1.)-1./bd;vec3 a=sky(normalize(rd-u*k*k*1.5));vec3 c=a;float al=smoothstep(bd,bd*.72,dp);
    if(dp<1.){float z=sqrt(1.-dp*dp);vec3 n=normalize(u*dp-rd*z);vec3 e=normalize(refract(rd,n,.62)+n*(-.65)*dp*dp);vec3 w=normalize(vec3(e.z,e.x,-e.y)+vec3(0.,0.,uSeed*.002));vec3 s=sky(w);float l=dot(s,vec3(.33));s=mix(vec3(l),s.gbr,1.25)*1.9;
      vec3 q=w*170.,f=fract(q)-.5;float st=step(.984,hs(floor(q.xy)+floor(q.z)*7.))*smoothstep(.36,.05,length(f));s+=vec3(.8,.9,1.15)*st*1.2;s+=uGlow*(.05+.55*pow(dp,7.));float ed=smoothstep(1.,1.-uPx*b/uR*1.6,dp);c=mix(c,s,ed);al=max(al,ed);}
    c+=mix(uGlow,vec3(1.),.45)*(exp(-abs(dp-1.)*46.)*1.1+exp(-abs(dp-1.)*9.)*.13);o=vec4(c*al,al);return;}
  vec3 ro=uRot*(-uC)/uR,d=uRot*rd;vec3 c=vec3(0.);float A=0.;
  /* the mouth is a stack of petalled discs, each deeper and tighter than the one before. uPar.y opens it: 0 shut, 1 open. The
     throat comes first and the rim last, each disc turning as it unfolds; uPar.z is the flash as it bursts open or snaps shut */
  for(int i=0;i<9;i++){float f=float(i)/8.;float op=smoothstep((1.-f)*.55,(1.-f)*.55+.45,uPar.y);if(op<=0.)continue;float h=-f*.85*sign(ro.y);float s=(h-ro.y)/d.y;if(s<0.)continue;vec3 p=ro+d*s;float R=mix(1.,.20,pow(f,.62))*mix(.12,1.,op);float r=length(p.xz)/R;if(r>1.35)continue;float a=atan(p.z,p.x);
    float sw=a+log(r+.12)*1.9-uT*(.10+.16*f)+f*2.2+(1.-op)*3.2;vec2 e=vec2(cos(sw),sin(sw));float n=N4(vec3(e*.42,r*.28+uT*.030+f*.7)).r*.62+N4(vec3(e*1.25,r*.6+uT*.05+f)).g*.38;
    float pt=smoothstep(.36,.70,n)*smoothstep(1.30,.72,r+(n-.5)*.5)*smoothstep(.10,.55,r)*min(op*1.6,1.);vec3 k=mix(uGlow,mix(vec3(.30,.50,1.1),vec3(.85,.93,1.05),f),smoothstep(.45,.75,n)*.55+f*.30);float I=pt*(.30+.26*f+(1.-op)*.5);c+=k*I*(1.-A*.6);A+=pt*.13;}
  float sc=-ro.y/d.y;vec3 p0=ro+d*(((-.62*sign(ro.y))-ro.y)/d.y);float r0=length(p0.xz);float lit=min(uPar.y*3.,1.);c+=vec3(.75,.88,1.2)*(exp(-r0*r0*60.)*1.3+exp(-r0*6.)*.22)*lit;c+=uGlow*exp(-dp*2.6)*.22*smoothstep(uB/uR,.8,dp)*lit;
  c+=mix(uGlow,vec3(.85,.95,1.2),.6)*uPar.z*(exp(-dp*dp*90.)*2.4+exp(-dp*7.)*.8+exp(-dp*2.8)*.16*smoothstep(uB/uR,.8,dp));A=clamp((A+exp(-r0*r0*20.))*lit,0.,.92);o=vec4(c,A);}
`,
  );

  /* pulsar: two swept beams and the wisps thrown off around its equator. The sweep takes seconds, so nothing strobes */
  free(
    'beams',
    `
void main(){vec3 rd=normalize(vR),ro=uRot*(-uC)/uR,d=uRot*rd;vec3 ax=normalize(vec3(.40,.92,0.));float b=dot(d,ax),a=dot(ro,ax),c0=dot(ro,d);float den=max(1.-b*b,1e-4);float t=(b*a-c0)/den,s=(a-b*c0)/den;vec3 c=vec3(0.);
  if(t>0.){float ds=length(ro+d*t-ax*s),as=abs(s);float w=.010+as*.085;float tw=N4(vec3(as*.7-uT*.06,s>0.?.2:.7,uSeed)).r;float I=exp(-ds*ds/(w*w))*exp(-as*2.6)*smoothstep(1.,.55,as)*(.55+.9*tw)*min(1./sqrt(den),2.6);c+=mix(vec3(.65,.85,1.2),uGlow,smoothstep(0.,.7,as))*I*1.15;c+=vec3(.8,.92,1.2)*exp(-ds*ds/(w*w*.10))*exp(-as*4.)*.8;}
  float e=-ro.y/d.y;if(e>0.){vec3 p=ro+d*e;float r=length(p.xz),an=atan(p.z,p.x);float n=N4(vec3(cos(an)*.5,sin(an)*.5,r*.9-uT*.022)).r;float f=N4(vec3(cos(an)*1.4,sin(an)*1.4,r*2.4-uT*.05)).g;float wv=pow(.5+.5*sin(r*46.-uT*1.1+n*7.),3.);c+=uGlow*wv*smoothstep(.06,.16,r)*smoothstep(.62,.22,r)*(.10+.75*f*f)*.9;}
  c+=uGlow*exp(-length(rd*dot(rd,uC)-uC)/uR*7.)*.35;o=vec4(c,0.);}
`,
  );

  /* disc of dust around a newborn star, with lanes swept clear by planets that are still forming */
  free(
    'disc',
    `
void main(){vec3 rd=normalize(vR),ro=uRot*(-uC)/uR,d=uRot*rd;o=vec4(0.);float t,te;if(!ball(ro,d,1.,t,te))return;float ya=(.13-ro.y)/d.y,yb=(-.13-ro.y)/d.y;t=max(t,min(ya,yb));te=min(te,max(ya,yb));if(te<=t)return;
  float st=(te-t)/22.,j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));vec3 c=vec3(0.);float T=1.;
  for(int i=0;i<22;i++){vec3 p=ro+d*(t+st*(float(i)+j));float r=length(p.xz);if(r<.04||r>1.)continue;float H=.010+.085*pow(r,1.25);float a=atan(p.z,p.x)+uT*.018/pow(r+.08,1.5);vec2 e=vec2(cos(a),sin(a));
    float n=N4(vec3(e*r*1.4,p.y*2.+uSeed)).r*.6+N4(vec3(e*r*4.6,p.y*5.)).g*.4;float lane=N4(vec3(r*1.7+uSeed,.3,.6)).r;float gp=1.-.94*smoothstep(.030,.012,abs(r-uPar.x))-.90*smoothstep(.045,.018,abs(r-uPar.y));
    float sp=.72+.55*sin(a*2.+log(r+.02)*5.5);float D=exp(-pow(p.y/H,2.))*smoothstep(1.,.70,r)*smoothstep(.05,.12,r)*clamp(gp,.04,1.)*(.12+2.6*lane*n*n)*sp;float k=1.-exp(-D*st*30.);
    float fw=.6+1.3*pow(max(dot(normalize(p),-d),0.),4.);vec3 hot=mix(vec3(1.5,1.05,.62),mix(vec3(.95,.36,.12),vec3(.26,.10,.085),smoothstep(.25,.75,r)),smoothstep(.05,.36,r));vec3 l=hot*uSun*fw*(.95/(r*r*3.0+.42))*mix(.35,1.,smoothstep(0.,H,abs(p.y)));c+=T*k*l;T*=1.-k;if(T<.03)break;}
  o=vec4(c,1.-T);}
`,
  );

  /* gas thrown off by a dying star. uPar: bipolar 0..1, radius, filament scale */
  free(
    'shell',
    `
uniform vec3 uC1,uC2,uC3;
void main(){vec3 rd=normalize(vR),ro=uRot*(-uC)/uR,d=uRot*rd;o=vec4(0.);float t,te;if(!ball(ro,d,1.,t,te))return;float st=(te-t)/30.,j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));vec3 c=vec3(0.);float A=0.;
  for(int i=0;i<30;i++){vec3 p=ro+d*(t+st*(float(i)+j));float r=length(p);vec3 q=p/max(r,1e-3);float cs=abs(q.y);float n=N4(q*.42+uSeed).r-.5,m=N4(p*uPar.z+uSeed).r,g=N4(p*uPar.z*2.7+.3).g;
    float R=uPar.y*mix(1.,mix(.42,1.10,smoothstep(.0,.85,cs)),uPar.x)*(1.+n*.34);float x=r-R;float f=pow(clamp(1.-abs(m-.5)*4.6,0.,1.),2.2)*.8+pow(clamp(1.-abs(g-.5)*4.8,0.,1.),3.)*.55;
    float s=exp(-x*x*190.)*(.05+f*1.25)+exp(-pow(x+.10,2.)*60.)*.045*(.4+m);float hal=smoothstep(0.,.05,x)*exp(-x*7.)*.10*f;vec3 k=mix(uC2,uC1,smoothstep(-.09,.05,x+(g-.5)*.08));k=mix(k,uC3,smoothstep(.62,.80,g)*.55);c+=k*(s+hal)*st*smoothstep(1.,.90,r);A+=s*st*.28;}
  c*=1.45;float lm=dot(c,vec3(.3,.5,.2));o=vec4(max(mix(vec3(lm),c,1.35),0.),min(A,.45));}
`,
  );

  /* ringworld: land, sea and weather on the inside of a band, machinery on the outside */
  free(
    'halo',
    `
float lay(vec3 p,vec3 d,vec3 L,float px,out vec3 c){float w=uPar.x;float a=atan(p.z,p.x);float ed=smoothstep(w,w-px*1.6,abs(p.y));vec3 n=vec3(p.x,0.,p.z);bool in_=dot(n,d)>0.;vec3 q=vec3(p.x*2.2,p.y*2.2,p.z*2.2)+uSeed;float e=abs(p.y)/w;
  if(in_){float h=N4(q*.42).r*.55+N4(q*1.3).g*.28+N4(q*4.1).g*.17+smoothstep(.80,1.,e)*.22;float ld=smoothstep(.500,.512,h);vec3 g=mix(vec3(.055,.105,.030),vec3(.20,.16,.085),smoothstep(.50,.62,h+N4(q*.8+.4).r*.12-.06));g=mix(g,vec3(.34,.31,.29),smoothstep(.62,.72,h));g=mix(g,vec3(.7),smoothstep(.72,.80,h));vec3 al=mix(mix(vec3(.006,.030,.075),vec3(.02,.13,.17),smoothstep(.42,.50,h)),g*(.7+.7*N4(q*9.).r),ld);
    float cl=smoothstep(.52,.70,N4(q*.9+vec3(uT*.0016,0.,.5)).r*.6+N4(q*2.9+vec3(uT*.002,.3,0.)).g*.4)*smoothstep(1.,.86,e);float nl=max(dot(-n,L),0.);float sh=smoothstep(-.02,.10,dot(-n,L));al=mix(al,vec3(.82),cl);c=al*(uSun*(nl*.95+.10)*sh*1.6+uAmbC*1.2);
    vec3 v=reflect(d,-n);c+=uSun*pow(max(dot(v,L),0.),60.)*(1.-ld)*(1.-cl)*.7;float hz=pow(1.-abs(dot(n,d)),3.);c=mix(c,vec3(.24,.46,.95)*uSun*sh*.7,clamp(hz*.75+.05,0.,.85));c=mix(c,vec3(.30,.32,.35)*(uSun*sh*.8+uAmbC),smoothstep(.945,.955,e));}
  else{vec2 g=vec2(a*46.,p.y/w*5.);float h=hs(floor(g)),h2=hs(floor(g*vec2(15.,12.))+9.);vec2 f=fract(g);float ln=smoothstep(0.,.06,min(min(f.x,1.-f.x),min(f.y,1.-f.y)));vec3 al=vec3(.17,.18,.20)*(.6+.5*h+.3*h2)*mix(.55,1.,ln);c=al*(uSun*max(dot(n,L),0.)*1.9+uAmbC*2.);float fd=smoothstep(.006,.0015,px);c+=vec3(.45,.75,1.1)*step(.972,h2)*(.9*fd+.02);c+=vec3(.2,.55,1.)*smoothstep(.03,.0,abs(e-.5))*.35;}
  return ed;}
void main(){vec3 rd=normalize(vR),ro=uRot*(-uC)/uR,d=uRot*rd,L=uRot*uL;o=vec4(0.);float A=dot(d.xz,d.xz),B=dot(ro.xz,d.xz),C=dot(ro.xz,ro.xz)-1.,h=B*B-A*C;if(h<0.)return;h=sqrt(h);float T=1.;vec3 c=vec3(0.);
  for(int i=0;i<2;i++){float t=(-B+(i==0?-h:h))/A;if(t<=0.)continue;vec3 p=ro+d*t,k;if(abs(p.y)>uPar.x*1.05)continue;float e=lay(p,d,L,uPx*t,k)*clamp(h*h*400.,0.,1.);c+=T*e*k;T*=1.-e;}
  o=vec4(c,1.-T);}
`,
  );

  /* unfinished shell around a star. uPar.x is how much of it is built, uPar.y the star's radius inside it */
  free(
    'dyson',
    `
/* geodesic panels: hexagons, plus the twelve pentagons a closed sphere cannot do without. Mirror into one octant, find
   the icosahedron face, then round to the nearest point of a triangular lattice on it. m is 0 at a panel's centre and 1
   on its edge; q returns the panel's centre, which is what identifies it */
const float HN=8.;
float cell(vec3 p,out vec3 q,out float rib){const float F=1.618034;vec3 a=abs(p);mat3 M=mat3(0.,1.,F, 1.,F,0., F,0.,1.);vec3 b=inverse(M)*a;
  if(b.x<0.)M[0]=vec3(F,0.,-1.);else if(b.y<0.)M[1]=vec3(0.,-1.,F);else if(b.z<0.)M[2]=vec3(-1.,F,0.);b=inverse(M)*a;b*=HN/(b.x+b.y+b.z);
  vec3 r=floor(b+.5),e=abs(r-b);if(e.x>e.y&&e.x>e.z)r.x=HN-r.y-r.z;else if(e.y>e.z)r.y=HN-r.x-r.z;else r.z=HN-r.x-r.y;
  q=normalize(M*r)*vec3(p.x<0.?-1.:1.,p.y<0.?-1.:1.,p.z<0.?-1.:1.);vec3 f=b-r,g=abs(vec3(f.x-f.y,f.y-f.z,f.z-f.x));float m=max(g.x,max(g.y,g.z));rib=min(abs(g.x-g.y),min(abs(g.y-g.z),abs(g.z-g.x)));return m;}
/* a finished panel's lamp: fades out, stays dark a moment, fades back, then holds for seconds. Period and offset are the
   panel's own. They come from smooth noise, so rounding in q cannot split one lamp between two timings */
float lamp(vec3 q){vec4 a=N4(q*19.+uSeed),b=N4(q*27.-uSeed);float P=6.5+6.*fract(b.r*7.),x=fract(uT/P+fract(a.g*11.+b.b*5.))*P;return 1.-smoothstep(0.,1.3,x)*(1.-smoothstep(1.7,3.2,x));}
void main(){vec3 rd=normalize(vR),ro=uRot*(-uC)/uR,d=uRot*rd;o=vec4(0.);float t,te;if(!ball(ro,d,1.,t,te))return;float dp=length(ro+d*(-dot(ro,d)));float T=1.;vec3 c=vec3(0.);
  for(int i=0;i<2;i++){if(i==1&&dp<uPar.y)break;float s=i==0?t:te;vec3 p=normalize(ro+d*s);vec3 q;float rib,m=cell(p,q,rib);float h=N4(q*7.3+uSeed).b,h2=clamp((N4(q*5.1+uSeed+.4).r-.5)*2.4+.5,0.,1.);float e=1.-m,px=uPx*s*HN*1.8/max(abs(dot(p,d)),.25);
    /* building spreads over the shell in fronts: a slow field decides, each panel only nudges it */
    float bd=.5+(N4(q*.36+uSeed).r-.5)*1.5+(h-.35)*.22;float pl=step(bd,uPar.x)*smoothstep(.055,.055+px*1.6,e);
    float ri=smoothstep(.040+px*1.2,.028,e)*step(bd,uPar.x+.09);float sb=smoothstep(.02,.02+px*1.5+.02,abs(m-.60))*mix(1.,smoothstep(.01,.03+px*1.5,rib),step(.60,m));sb=mix(sb,.8,smoothstep(.10,.35,px));
    vec3 k;if(i==0){/* the star is inside, so the outer face has only starlight on it */k=vec3(.17,.18,.20)*(.6+.8*h2)*mix(.4,1.,sb)*uAmbC;k+=vec3(.5,.8,1.1)*step(.80,h2)*smoothstep(.16+px,.10,m)*.9*lamp(q);}else{k=uGlow*(.13+.16*h2)*mix(.45,1.,sb)*(.5+.7*abs(dot(p,d)));}
    float A=pl;c+=T*A*k;T*=1.-A;float r2=ri*.85;c+=T*r2*(i==0?vec3(.22)*uAmbC:uGlow*.32);T*=1.-r2;}
  o=vec4(c,1.-T);}
`,
  );
  window.WARP_OBJECTS = O;
})();
