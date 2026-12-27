
const meta=window.__oasisWeb.meta
let raw=window.__oasisWeb.scene
delete window.__oasisWeb
/* 星沙绿洲 · 米制世界坐标，Z 向上。按绝对秒采样，暂停或拖放后可直接重建画面。 */
const OasisTransit = (() => {
  'use strict';
  const TAU = 2 * Math.PI;
  const { sin, cos, atan2, hypot } = Math;
  const wrap = (s, period) => ((s % period) + period) % period;
  const clamp = x => Math.min(1, Math.max(0, x));
  const mix = (a, b, u) => a + (b - a) * u;
  function smooth(x) {
    const u = clamp(x);
    return u * u * (3 - 2 * u);
  }

  // 弧长表仅在载入时生成。航行时用二分查找恢复参数，避免急弯处突然减速。
  function arcTable(curve, divisions) {
    const lengths = new Float64Array(divisions + 1);
    let last = curve(0);
    for (let i = 1; i <= divisions; i++) {
      const q = curve(i / divisions);
      lengths[i] = lengths[i - 1] + hypot(q[0] - last[0], q[1] - last[1], q[2] - last[2]);
      last = q;
    }
    function sample(s) {
      if (s <= 0) return 0;
      if (s >= lengths[divisions]) return 1;
      let lo = 0, hi = divisions;
      while (hi - lo > 1) {
        const mid = (hi + lo) >> 1;
        if (lengths[mid] <= s) lo = mid;
        else hi = mid;
      }
      return (lo + (s - lengths[lo]) / (lengths[hi] - lengths[lo])) / divisions;
    }
    return { length: lengths[divisions], sample };
  }

  // 星汐号在内圈做一整圈，西坪起落时水平速度和升降速度都归零。
  // 其余五只保持外圈错位，越过北崖时增高，南岸上方缓降。
  const airPeriod = 270;
  const phases = [0, 2.85, .36, 1.74, 3.61, 5.21];
  const ignition = [0, 7, 13, 18, 24, 6.65];
  // 两侧上升气流让近景主球与远处小球错开，避免六只球同时压住三穹顶。
  function thermal(i,a) {
    if (i === 1) return 12.5 * Math.max(0,cos(a-3.39))**4;
    if (i === 2) return -9 * smooth(sin(a));
    if (i === 4) return -7.35 * smooth(-sin(a));
    if (i === 5) return 6.4 * Math.max(0,cos(a-5.74))**4;
    return 0;
  }
  function balloon(i, t) {
    const time = wrap(t, airPeriod), phase = TAU * time / airPeriod;
    const a = i === 0 ? phase - sin(phase) : phase + phases[i];
    const rx = i === 0 ? 48 : 71.5, ry = i === 0 ? 53 : 75;
    const x = -rx * cos(a), y = (i === 0 ? 26 : 22) + ry * sin(a);
    const lift = smooth(Math.min(time, airPeriod - time) / 30);
    const z = i === 0
      ? mix(42.14, 70 + 1.75 * sin(3 * (phase - TAU / 9)), lift)
      : 63.8 + 8 * sin(a) + 1.65 * sin(3 * a + 1.23 * i) + (i % 2) * 1.2
        + thermal(i,a);
    const flame = wrap(time + 1 + ignition[i], 30);
    const fire = smooth(flame) * (1 - smooth((flame - 1.38) / 1.85));
    return { p: [x, y, z], yaw: atan2(-rx * sin(a), ry * cos(a)), fire };
  }

  // 南湾的长圆弧让开码头和神殿，同时保留西侧巴扎台阶前的水面。
  const bay = [
    [[0,-55.45],[18,-55.45],[45,-56.5],[45,-45]],
    [[45,-45],[45,-32],[22,-47],[0,-47]],
    [[0,-47],[-20,-47],[-43,-35],[-43,-47]],
    [[-43,-47],[-43,-56],[-18,-55.45],[0,-55.45]]
  ];
  function lane(u) {
    const j = Math.min(3, Math.floor(4 * u));
    const s = u * 4 - j, v = 1 - s, [a, b, c, d] = bay[j];
    const point = k => v*v*v*a[k] + 3*v*v*s*b[k] + 3*v*s*s*c[k] + s*s*s*d[k];
    const speed = k => v*v*(b[k]-a[k]) + 2*v*s*(c[k]-b[k]) + s*s*(d[k]-c[k]);
    return [point(0), point(1), 0, atan2(-speed(0), speed(1))];
  }
  const boatPeriod = 168;
  const boatTrack = arcTable(lane, 1024);
  function boat(i, t) {
    const f = wrap(t / boatPeriod + i / 4, 1);
    const [x, y, , yaw] = lane(boatTrack.sample(f * boatTrack.length));
    const z = .032 * sin(35 * TAU * f) + .012 * sin(53 * TAU * f + .7);
    return { p: [x, y, z], yaw, fire: 0 };
  }

  // 端点是车厢地板中心，侧门沿局部 +X。西段爬升越过花台，东段从渠顶上方进站。
  const west = [-6.95, -14.68, 8.5], east = [112.68, 36.9, 50.94];
  const dx = east[0] - west[0], dy = east[1] - west[1];
  const yaw = atan2(-dx, dy);
  // 首跨坡比约 0.74，兼顾悬园树梢与车尾蓬顶的净空。
  const saddle = (53.5 - west[0]) / dx;
  const crest = 57.42, round = 3 / dx;
  function span(u, right) {
    const width = right ? 1 - saddle : saddle;
    const v = (u - (right ? saddle : 0)) / width;
    const a = right ? crest : west[2], b = right ? east[2] : crest;
    const sag = right ? .69 : .09;
    return [mix(a,b,v) - sag * 4*v*(1-v), (b-a - 4*sag*(1-2*v)) / width];
  }
  const [z1, slope1] = span(saddle - round, false);
  const [z2, slope2] = span(saddle + round, true);
  function cable(u) {
    u = clamp(u);
    let z;
    if (Math.abs(u - saddle) >= round) z = span(u, u > saddle)[0];
    else {
      // 用两边跨距的切线作圆滑过渡，过托架时保持速度方向连续。
      const r = (u - saddle + round) / (2 * round), q = 1 - r;
      z = mix(z1, z2, smooth(r)) + 2*round*r*q*(q*slope1-r*slope2);
    }
    return [west[0] + dx*u, west[1] + dy*u, z + 4.20];
  }
  const cableTrack = arcTable(cable, 4096);
  const cruise = 3, ramp = 2, dwell = 4;
  const run = cableTrack.length / cruise + ramp;
  const carPeriod = 2 * (run + dwell);
  const accelerating = t => cruise * t * t / (2 * ramp);
  function car(t) {
    const time = wrap(t, carPeriod), back = time >= run + dwell;
    const elapsed = time - (back ? run + dwell : 0) - dwell;
    const s = elapsed <= 0 ? 0
      : elapsed < ramp ? accelerating(elapsed)
      : elapsed < run - ramp ? cruise * (elapsed - ramp/2)
      : cableTrack.length - accelerating(Math.max(0,run - elapsed));
    const p = cable(cableTrack.sample(back ? cableTrack.length - s : s));
    p[2] -= 4.20;
    // 往复索道返程倒行，不让吊舱在站内原地掉头。
    return { p, yaw, fire: 0 };
  }

  const roster = {
    H3: { count: 6, period: airPeriod, main: [0,1], firePeriod: 30, lookoutTime: 30 },
    BOAT: { count: 4, period: boatPeriod, length: boatTrack.length },
    CAR: {
      count: 1, period: carPeriod, length: cableTrack.length, cruise, dwell, run, ramp,
      stops: [west.slice(), east.slice()], supports: [cable(saddle)], supportU: [saddle],
      boarding: [west,east].map(([x,y,z]) => [x + 1.15*cos(yaw), y + 1.15*sin(yaw), z])
    }
  };
  function pose(kind, index, t) {
    if (!Object.hasOwn(roster,kind) || !Number.isInteger(index) || index < 0 || index >= roster[kind].count) {
      throw new RangeError('未知的绿洲载具编号。');
    }
    if (!Number.isFinite(t)) throw new TypeError('绝对时间须为有限秒数。');
    return kind === 'H3' ? balloon(index,t) : kind === 'BOAT' ? boat(index,t) : car(t);
  }
  return { pose, cable, roster };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = OasisTransit;

'use strict'
// D01 | GLSL ES 3.00. Coordinates in metres, Z up, optical axis points north.
const vertHead=`#version 300 es
precision highp float;
precision highp int;
`
const baseGL=vertHead+`
uniform float time, aspect, lens, wet, dream;
uniform vec2 cue;
uniform vec3 palm;
float callFor(float who){return abs(cue.x-who)<.1?cue.y:0.;}
uniform int palette,pass;
uniform vec3 eye,up,right,front,sun,sx,sy,focus;
uniform float localSun;
uniform vec4 state;
uniform vec2 viewport;
const float PI=3.141592654;
#define DAY state.x
#define EVE state.y
#define NIGHT state.z
#define MIR state.w
float civil(){return NIGHT+.34*EVE+.14*wet;}
float sunlit(){return DAY+EVE;}
vec2 impact(int i){return i==0?vec2(-.81,.297):i==1?vec2(.79,.318):vec2(.0,-.845);}
float dropAge(int i){return mod(time-7.438-1.336*float(i)+1.,10.)-1.;}
float hash(vec2 p){
 vec3 a=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
 a+=dot(a,a.yzx+19.19);
 return fract((a.x+a.y)*a.z);
}
float noise2(vec2 uv){
 vec2 p=floor(uv),t=fract(uv);t=t*t*(3.-2.*t);
 return mix(mix(hash(p),hash(p+vec2(1.,0.)),t.x),mix(hash(p+vec2(0.,1.)),hash(p+1.),t.x),t.y);
}
float field(vec2 p){
 mat2 r=mat2(1.656,1.047,-1.047,1.656);
 return .528*noise2(p)+.264*noise2(r*p+1.7)+.135*noise2(r*r*p-13.7)+.073*noise2(r*r*r*p+7.);
}
vec3 hazeColor(){
 return mix(vec3(.893,.806,.706)*DAY+vec3(.954,.732,.543)*EVE+vec3(.257,.321,.434)*NIGHT,vec3(.675,.623,.643),wet*.7);
}
vec3 keyTone(){return DAY*vec3(1.,.897,.736)+EVE*vec3(1.,.665,.371)+NIGHT*vec3(.392,.528,.806);}
vec3 filmic(vec3 c){
 c=max(c,vec3(.0));
 return pow(clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.),vec3(.455));
}
vec4 clipV(vec3 p){
 vec3 v=p-eye;
 float z=dot(v,front);
 return vec4(dot(v,right)*lens/aspect,dot(v,up)*lens,z*1.00004857-.06800165,z);
}
vec3 shadowCoord(vec3 p){
 vec3 v=p-focus;
 return vec3(vec2(dot(v,sx),dot(v,sy))/mix(126.,20.,localSun),-dot(v,sun)/244.);
}
`
const screenV=vertHead+`
out vec2 uv;
void main(){
 uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
 gl_Position=vec4(uv*2.-1.,.0,1.);
}
`
const skies=baseGL+`
in vec2 uv;
out vec4 C;
float stars(vec2 q,float count,float key){
 vec2 p=q*count,i=floor(p);
 vec2 u=fract(p)-.5;
 float a=hash(i+key);
 vec2 d=u+.54*vec2(hash(i-1.6)-.5,hash(i+1.6)-.5);
 float s=.048+.082*pow(a,8.);
 return (1.-smoothstep(.001,s,length(d)))*smoothstep(.87,1.,a)*(.86+.14*sin(4.8*a*time));
}
void main(){
 vec2 k=uv*2.-1.;
 vec3 d=normalize(front+(k.x*aspect*right+k.y*up)/lens);
 float z=max(0.,d.z);
 float solar=max(0.,dot(d,sun));
 vec3 zen=DAY*vec3(.096,.268,.358)+EVE*vec3(.136,.232,.313)+NIGHT*vec3(.015,.044,.102);
 zen=mix(zen,vec3(.202,.294,.396),wet*.7);
 vec3 low=hazeColor();
 low+=vec3(.058,.093,.117)*DAY;
 low+=vec3(.245,.117,.094)*pow(solar,7.);
 vec3 sky=mix(low,zen,pow(smoothstep(-.036,.906,z),.354));
 sky+=EVE*vec3(.134,.103,.052)*exp(-abs(z-.056)*10.);
 vec2 q=d.xy/(.085+z);
 vec2 drift=vec2(time*.0027,0.);
 float vapor=field(q*vec2(.639,1.05)+drift);
 float silk=field(q*vec2(1.1,3.2)+vapor*.95+drift);
 float cloud=smoothstep(.495-wet*.24,.792-wet*.12,vapor*.619+silk*.381)*smoothstep(.018,.27,z);
 vec3 veil=mix(mix(vec3(.969,.936,.861),vec3(1.,.741,.596),EVE),vec3(.253,.325,.429),NIGHT);
 sky=mix(sky,veil,cloud*(.408-.227*NIGHT+.28*wet));
 sky+=vec3(1.,.726,.394)*(.11*pow(solar,18.)+.407*pow(solar,224.)+1.21*smoothstep(.99982,.99991,solar))*(1.-.75*cloud)*sunlit()*(1.-wet*.9);
 if(NIGHT>.005){
  vec2 s=d.xy/(.93+z);
  vec2 cosmo=vec2(d.x*.86+d.y*.46,d.z+.35*d.x);
  float b=exp(-5.4*abs(cosmo.y-.55-.17*sin(cosmo.x*4.)));
  float mist=field(cosmo*5.11+2.*field(cosmo*2.7));
  float milky=pow(mist,1.6)*b;
  vec3 star=vec3(.357,.378,.559)*milky+vec3(.288,.174,.192)*pow(milky,2.);
  star+=vec3(.943,.815,.673)*(stars(s,98.,6.1)*.95+stars(s,187.,12.01)*(.33+milky*1.7));
  float m=distance(d,normalize(vec3(-.582,.821,.322)));
  star+=vec3(1.,.842,.618)*(.061*exp(-m*8.)+.139*exp(-m*29.)+1.-smoothstep(.019,.0209,m));
  sky+=star*NIGHT*smoothstep(.008,.233,z)*(1.-cloud*.75);
 }
 C=vec4(sky,1.);
}
`
const geomV=baseGL+`
layout(location=0)in vec3 P;
layout(location=1)in vec4 N;
layout(location=2)in vec4 Color;
layout(location=3)in vec4 Material;
uniform vec4 pose[48];
uniform vec4 rig;
uniform float heat[48];
uniform int person;
uniform vec4 movement[48];
uniform vec3 joints[11];
mat2 turn(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
uniform int lifeType;
uniform float shopCurtain;
uniform vec4 neck[32],lean[32];
vec3 axisTurn(vec3 d,vec3 k,float w){
 float c=cos(w);
 return d*c+cross(k,d)*sin(w)+k*dot(k,d)*(1.-c);
}
void sustain(inout vec3 p,inout vec3 n,int bone,vec4 v){
 if(lifeType==5){
   vec4 vertex=vec4(p,1.),a=neck[bone],b=lean[bone],c=movement[bone];
   p=vec3(dot(a,vertex),dot(b,vertex),dot(c,vertex));
   n=normalize(vec3(dot(a.xyz,n),dot(b.xyz,n),dot(c.xyz,n)));
 }else if(lifeType==6){
   if(bone>0){
     int j=bone%32;
     vec4 q=neck[j];
     vec3 dp=2.*cross(q.xyz,cross(q.xyz,p)+q.w*p)+lean[j].xyz;
     vec3 dn=2.*cross(q.xyz,cross(q.xyz,n)+q.w*n);
     if(bone>=32&&j<31){
       float f=.25*float(bone/32);q=neck[j+1];
       dp=mix(dp,2.*cross(q.xyz,cross(q.xyz,p)+q.w*p)+lean[j+1].xyz,f);
       dn=mix(dn,2.*cross(q.xyz,cross(q.xyz,n)+q.w*n),f);
     }
     p+=dp;n+=dn;
   }
 }else if(lifeType==1){
   if(bone>0){
      float s=bone<3?1.:-1.;
      if(bone==2||bone==4){
         vec2 wrist=vec2(s*.247,.065);
         mat2 r=turn(s*v.w);
         p.xz=wrist+r*(p.xz-wrist);n.xz=r*n.xz;
      }
      vec2 shoulder=vec2(.042*s,.041);
      mat2 flap=turn(s*v.z);
      p.xz=shoulder+flap*(p.xz-shoulder);n.xz=flap*n.xz;
   }
   p.yz=turn(v.x)*p.yz;n.yz=turn(v.x)*n.yz;
   p.zx=turn(v.y)*p.zx;n.zx=turn(v.y)*n.zx;
 }else if(lifeType==4){
   int part=bone/32;
   if(part==1){
     mat2 q=turn(neck[0].w);
     p.yz=neck[0].yz+q*(p.yz-neck[0].yz);
     n.yz=q*n.yz;
   }else if(part>=2){
     vec2 end=vec2(.494,.037)*(part==2?-1.:1.);
     p.yz+=turn(neck[0].w)*end-end;
   }
 }else if(bone>0&&bone<26){
   vec4 a=neck[bone],b=lean[bone];
   if(lifeType==2){
      p.xy=a.xy+turn(a.w)*(p.xy-a.xy);n.xy=turn(a.w)*n.xy;
   }
   p=a.xyz+axisTurn(p-a.xyz,b.xyz,b.w);
   n=axisTurn(n,b.xyz,b.w);
 }
}
void bend(inout vec3 p,inout vec3 n,int j,float r){
  p.yz=joints[j].yz+turn(r)*(p.yz-joints[j].yz);
  n.yz=turn(r)*n.yz;
}
void animate(inout vec3 p,inout vec3 n,int j,vec4 move){
  float seed=move.w,walk=move.y,gesture=move.z;
  float u=time*(1.483+.124*sin(seed))+seed;
  float idle=sin(u*.335)*.152+sin(u*.91)*.059;
  float side=j==1||j==7||j==3||j==9?1.:-1.;
  bool arms=(j==1||j==2||j==7||j==8);
  bool leg=(j==3||j==4||j==9||j==10);
  if(person==2){
     float welcome=gesture+walk*(.31+.19*cos(.872*u));
     if(j==5){
        p.xy=joints[5].xy+turn(idle*.52+move.x)*(p.xy-joints[5].xy);
        n.xy=turn(idle*.52+move.x)*n.xy;
        bend(p,n,j,-.042*sin(.72*u)-.084*welcome*(.47+.53*sin(2.761*u)));
     }
     if(arms){
        if(side<.0){
          float aim=callFor(4.)*.189+callFor(0.)*.074+callFor(7.)*.084;
          aim*=gesture;
          float raise=.127*welcome+.014*sin(u*.471)+aim;
          float tilt=callFor(2.)*.192*sin(11.*u)+-callFor(5.)*.384-callFor(6.)*.216-callFor(1.)*.276;
          tilt*=gesture;
          if(j==8)bend(p,n,8,-.66*raise+.049*gesture*sin(2.022*u)+tilt+aim*.486);
          bend(p,n,2,raise);
        }else{
          if(j==7)bend(p,n,7,.346*welcome+.014*sin(u));
          bend(p,n,1,.167*welcome+.012*sin(u));
        }
     }
     if(!leg)p.z+=.0036*sin(u)*smoothstep(.79,1.38,p.z);
     return;
  }
  walk=max(walk,0.); // Negative move.y is the down-angle of an idle onlooker.
  // A negative gesture carries the heading of a sidestep.
  float shuffle=0.;
  if(gesture<0.){shuffle=-gesture-3.;gesture=0.;}
  float a=move.x;
  float wave=sin(a),cycle=cos(a);
  float sway=walk*.018*wave;
  // A foot travels 0.5785 m per contact, equal to half a stride. Inverse kinematics
  // lets the bent knee pass under the robe while the planted ankle stays level.
  float sink=walk*(.012+.048*cycle*cycle);
  if(leg&&walk>.001){
     int hip=side>.0?3:4,knee=side>.0?9:10;
     float ph=fract(a/(2.*PI)+(side>.0?.0:.5));
     float ahead=ph<.50?(.5-2.*ph):-.5+smoothstep(.50,1.,ph);
     float swing=ph<.50?.0:sin((ph-.5)*2.*PI);
     float dy=ahead*.5785*walk;
     float vertical=joints[hip].z-sink-.085*swing*swing*walk;
     float leanOut=0.;
     if(shuffle!=0.){
       float across=sin(shuffle);
       float dx=walk*(.266*ahead*across-.101*side*abs(across));
       dy*=cos(shuffle);
       leanOut=atan(dx,vertical);
       vertical=length(vec2(vertical,dx));
     }
     float A=joints[hip].z-joints[knee].z,B=joints[knee].z;
     float len=clamp(length(vec2(dy,vertical)),abs(A-B)+.001,A+B-.00001);
     float thigh=atan(dy,vertical)+acos(clamp((A*A+len*len-B*B)/(2.*A*len),-.99999,.99999));
     float shin=-acos(clamp((len*len-A*A-B*B)/(2.*A*B),-.99999,.99999));
     if(j==knee)bend(p,n,knee,shin);
     bend(p,n,hip,thigh);
     if(leanOut!=0.){
       mat2 sideStep=turn(leanOut);
       p.xz=joints[hip].xz+sideStep*(p.xz-joints[hip].xz);
       n.xz=sideStep*n.xz;
     }
     p.z-=sink;
     if(P.z<.15&&p.z<.095){
        float w=1.-smoothstep(.055,.146,P.z);
        p.z=mix(p.z,P.z+.085*swing*swing*walk,w);
     }
  }else{
    if(j==6){
       if(shuffle!=0.)p.x+=walk*abs(sin(shuffle))*.113*clamp(P.x*8.,-1.,1.)*(1.-smoothstep(.345,.912,P.z));
       float bias=clamp(-P.x*5.,-1.,1.);
       float signDir=.6*sign(P.y)+.4*bias*cycle;
       p.y+=walk*signDir*.214*(1.-smoothstep(.338,.957,P.z))*(.34+.66*abs(cycle));
       // The tunic rides over the flexed knee. This uses the same contact
       // phase, left/right blend and cloth weights as the baked armature.
       if(P.y>0.&&walk>0.){
          vec2 phase=fract(vec2(a/(2.*PI))+vec2(0.,.5));
          vec2 lift=smoothstep(.592,.77,phase)*(1.-smoothstep(.865,1.,phase));
          float front=mix(lift.y,lift.x,clamp(.5-5.*P.x,0.,1.));
          float extra=person==3?.038+.242*front:.142*front;
          p.y+=walk*.6*extra*(1.-smoothstep(.338,.957,P.z));
       }
    }
    if(arms){
       float left=max(side,0.);
       float f=gesture*left;
       if(j==7||j==8)bend(p,n,j,f*.654+walk*.051+.016*sin(u)*side);
       bend(p,n,side>.0?1:2,-.261*side*cycle*walk+.048*sin(u+side)+.284*f);
    }
    if(j==5){
       float freeLook=1.-.79*smoothstep(0.,.075,-move.y);
       float turnHead=freeLook*(idle+.119*gesture)+(move.y<0.?move.x:0.);
       p.xy=joints[5].xy+turn(turnHead)*(p.xy-joints[5].xy);
       n.xy=turn(turnHead)*n.xy;
       bend(p,n,j,freeLook*(.035*sin(u)-gesture*.138)+min(0.,move.y));
    }
    p.z-=sink;
    p.x+=sway*smoothstep(.45,1.5,P.z);
    p.z+=.0047*sin(u)*smoothstep(.78,1.346,P.z);
  }
}
out vec3 pos,norm;
out vec4 col,prop;
out float pulse,occlusion;
flat out int kind;
void main(){
 vec4 m=pose[gl_InstanceID];
 float c=cos(m.w),s=sin(m.w);
 mat2 spin=mat2(c,s,-s,c);
 kind=int(Material.w*255.+.5);
 vec3 local=P,normal=N.xyz;
 if(lifeType>0)sustain(local,normal,int(round(N.w*127.)),movement[gl_InstanceID]);
 if(person>0)animate(local,normal,int(round(N.w*127.)),movement[gl_InstanceID]);
 if(rig.w<0.){
   // XZ is the face of the relief. Keep its depth and normal offsets.
   vec4 p=movement[0],q=movement[1];
   mat2 hinge=mat2(q.x,-q.y,q.y,q.x);
   local.xz=p.xy+p.zw+hinge*((local.xz-p.xy)*q.zw);
   normal.xz=hinge*(normal.xz/max(q.zw,vec2(.0001)));
   normal=normalize(normal);
 }else if(rig.w>0.){
   vec3 pivot=rig.w<1.5?vec3(-.06241,.037875,.407275):rig.w<2.5?vec3(.063037,.02807,.400726):vec3(-.013,-.135,.104);
   float a=rig.w>2.5?(.044+.223*callFor(8.))*sin(time*2.38):(.088+.278*callFor(8.))*sign(1.5-rig.w)*(.26*sin(time*2.+rig.w)+.74*pow(max(0.,cos(time*1.761+rig.w*.44)),12.));
   mat2 flick=mat2(cos(a),sin(a),-sin(a),cos(a));
   if(rig.w>2.5){local.xy=pivot.xy+flick*(local.xy-pivot.xy);normal.xy=flick*normal.xy;}
   else{local.zx=pivot.zx+flick*(local.zx-pivot.zx);normal.zx=flick*normal.zx;}
 }
 if(rig.x!=0.){
   mat2 pitch=mat2(cos(rig.x),sin(rig.x),-sin(rig.x),cos(rig.x));
   mat2 roll=mat2(cos(rig.y),sin(rig.y),-sin(rig.y),cos(rig.y));
   local.yz=pitch*local.yz;local.zx=roll*local.zx;
   normal.yz=pitch*normal.yz;normal.zx=roll*normal.zx;
 }
 pos=vec3(spin*local.xy,local.z);
 norm=vec3(spin*normal.xy,normal.z);
 if(rig.z!=0.){
   mat2 slope=mat2(cos(rig.z),sin(rig.z),-sin(rig.z),cos(rig.z));
   pos.yz=slope*pos.yz;norm.yz=slope*norm.yz;
 }
 pos+=m.xyz;
 if(lifeType==0&&person==0&&kind==6&&abs(pos.y+33.607)<.047&&abs(pos.x+29.34)<.595&&shopCurtain>.0){
   float u=pos.x+29.34;
   float k=(1.-smoothstep(6.064,7.29,pos.z)*.842)*(1.-.963*abs(u)/.591);
   pos.x+=sign(u)*min(.626*k,.579)*shopCurtain;
   pos.y+=sin(pos.z*3.4+u*11.)*.086*k*shopCurtain;
   pos.z+=.067*k*shopCurtain;
 }
 col=Color;occlusion=lifeType==4?mod(round(N.w*127.),32.)/31.:(person>0||lifeType>0?.067:clamp(N.w,0.,1.));
 if(person==1||person==3)col.rgb*=vec3(.959+.068*sin(3.11*movement[gl_InstanceID].w),.968+.052*cos(.774*movement[gl_InstanceID].w),.972+.05*sin(1.9*movement[gl_InstanceID].w));
 prop=Material;
 pulse=max(heat[gl_InstanceID],callFor(4.)*.981);
 if(kind==7&&pass!=1){
   float flex=smoothstep(1.6,4.4,P.z)*.034;
   pos.x+=flex*(sin(time*1.476+P.z+P.x*.59)+.69*sin(time*.993+P.y));
 }
 gl_Position=pass==1?vec4(shadowCoord(pos),1.):clipV(pos);
}
`
const shadowF=vertHead+`
void main(){}
`
const mainF=baseGL+`
in vec3 pos,norm;
in vec4 col,prop;
in float pulse,occlusion;
flat in int kind;
uniform highp sampler2DShadow shade,shadeNext,movingShade,guestShade;
uniform vec3 guestFocus,trackRect;
uniform highp sampler2D trackMap;
uniform float guestSun,poolLevel;
uniform highp sampler2D poolImage;
uniform mat3 matrixA,matrixB;
uniform float fadeShade,moving;
uniform highp sampler2D refl,cliffMap,stoneMap,sandMap,bankMap,tileMap,soundings;
uniform float showcase;
uniform int person,feetCount,lifeType;
uniform vec4 feet[22];
uniform vec3 wick[8];
out vec4 C;
float sq(float x){return x*x;}
float sampleLight(highp sampler2DShadow tex,vec3 uv,float nl){
 float f=max(abs(uv.x-.5),abs(uv.y-.5))*2.;
 if(f>.998)return 1.;
 uv.z-=mix(.000293,.000073,max(.0,nl));
 vec2 d=vec2(.00024,.00024);
 float z=.4*texture(tex,uv)+.15*(texture(tex,uv+vec3(d,0))+texture(tex,uv-vec3(d,0))+texture(tex,uv+vec3(d.x,-d.y,0))+texture(tex,uv+vec3(-d.x,d.y,0)));
 return mix(z,1.,smoothstep(.958,.993,f));
}
float shadowAt(vec3 p,vec3 n,float nl){
 vec3 a=p+n*.042-focus;
 float light=sampleLight(shade,a*matrixA*.5+.5,nl);
 if(fadeShade>.001)light=mix(light,sampleLight(shadeNext,a*matrixB*.5+.5,nl),fadeShade);
 if(moving>.0){
    vec3 r=p+n*.032-vec3(0.,-34.,8.);
    vec3 depth=vec3(dot(r,sx)/20.,dot(r,sy)/20.,-dot(r,sun)/244.);
    light=min(light,sampleLight(movingShade,.5+.5*depth,nl));
 }
 if(guestSun>.5){
    vec3 r=p+n*.028-guestFocus;
    vec3 uv=.5+.5*vec3(dot(r,sx)/20.,dot(r,sy)/20.,-dot(r,sun)/244.);
    float fade=smoothstep(.38,.498,max(abs(uv.x-.5),abs(uv.y-.5)));
    if(fade<.997&&abs(uv.z-.5)<.07){
       uv.z-=.000055+.000043*(1.-nl);
       float z=texture(guestShade,uv)*.312;
       const vec2 off=vec2(.00081,.00037);
       z+=.172*(texture(guestShade,uv+vec3(off,0.))+texture(guestShade,uv-vec3(off,0.))+
                texture(guestShade,uv+vec3(off.y,-off.x,0.))+texture(guestShade,uv+vec3(-off.y,off.x,0.)));
       light=min(light,mix(.046+.954*z,1.,fade));
    }
 }
 return light;
}
float seam(float x,float w){
 float s=abs(fract(x+.5)-.5);
 return 1.-smoothstep(w*.5,w*1.45+.0001,s);
}
float rivulet(vec2 st, float t){
 vec2 k=st*vec2(1.7,3.7)+vec2(.03,.371)*t;
 return sin(k.y+1.62*sin(k.x*.63+.246*t))*.425+.282*sin(dot(k,vec2(1.4,-2.36))+.791*t)+.293*sin(k.y*4.86+.978*cos(k.x*2.315)+.52*t);
}
// The hand-built basins have dressed, honey-coloured limestone linings.
// An air/water interface displaces the seams, the cross wind and the reflected opening.
// This is deliberately independent of the lake's deep-water material.
vec3 springSurface(vec3 p,vec3 v,float distanceToEye,float shadeAt,float film,float chop){
 bool bath=length(p.xy-vec2(59.,-14.))<4.63&&p.z>33.655&&p.z<33.898;
 bool centre=abs(p.x)<9.12&&p.y>-16.6&&p.y<8.14&&p.z<6.;
 bool channel=centre&&p.z<4.4;
 bool upper=p.z>48.;
 bool lotus=p.z>53.7;
 vec2 origin=bath?vec2(59.,-14.):centre?vec2(0.,-4.95):lotus?vec2(36.,31.16):upper?vec2(36.,16.34):vec2(0.,-17.3);
 vec2 u=p.xy-origin;
 float reach=length(u);
 float rim=bath?4.3-reach:channel?.27-min(abs(u.x),abs(u.y)):centre?2.105-reach:
   lotus?min(1.92-abs(u.x),2.11-abs(u.y)):upper?.71-abs(u.y):.62;
 if(p.z>49.&&p.z<53.66)rim=1.07-abs(p.x-36.);
 if(upper&&p.z<49.&&p.y>17.)rim=.765-abs(p.x-36.);
 if(abs(p.x-34.32)<2.6&&p.z>34.&&p.z<34.5)rim=min(1.69-abs(p.x-34.32),2.86-abs(p.y-5.52));
 if(p.z<1.15&&abs(p.x)<2.&&p.y<-16.&&p.y>-19.)rim=1.54-length(u);
 float side=1.-smoothstep(.0,bath?.78:.38,max(.0,rim));
 float depth=bath?.889:channel?.126:centre?.341:lotus?.448:upper?.294:.363;
 depth*=1.-.49*side;
 vec2 wind=vec2(rivulet(.847*u+vec2(.4,1.24),time*.88),rivulet(u.yx*1.3,time*1.273));
 float glitter=field(u*2.16+wind*.137);
 vec2 furrow=vec2(0.);
 float foam=0.,sunRipple=0.;
 // Local sources, with decay and a second low-frequency return from the coping.
 for(int i=0;i<2;i++){
    vec2 D=u-(i==0?vec2(1.071,3.186):vec2(3.267,-.854));
    if(centre){
       float da=2.*PI/8.;
       float a=(floor(atan(u.y,u.x)/da)+.5+float(i))*da;
       D=u-1.399*vec2(cos(a),sin(a));
    }
    if(!bath&&(!centre||channel))break;
    float dist=length(D);
    float phase=dist*(bath?31.:48.)-time*(bath?6.96:8.1)+wind.x*1.473;
    float amount=exp(-dist*(bath?1.61:3.417));
    float stripe=.46+.46*cos(phase)+.075*sin(phase*1.792+wind.y);
    furrow+=normalize(D+.0001)*amount*(sin(phase)+.52*cos(phase*1.749));
    foam+=(.31+.69*glitter)*exp(-dist*dist*(bath?26.:71.));
    sunRipple+=pow(stripe,6.)*amount;
 }
 float stillness=channel?.53:lotus?.62:.92;
 vec2 waves=stillness*wind*.041+vec2(film,chop)*.021+.16*furrow;
 vec3 normal=normalize(vec3(waves,1.));
 float angle=max(.015,dot(v,normal));
 float fres=.026+.974*pow(1.-angle,4.81);
 vec3 ray=refract(-v,normal,.7502);
 vec2 r=u+ray.xy*(depth/max(.4,-ray.z));
 r+=waves*depth*.641;
 float glass=1.-smoothstep(12.,38.,distanceToEye);
 // Staggered lime joints in the pool below the moving surface.
 vec2 slab=r/(bath?vec2(.687,.375):vec2(.476,.314));
 slab.x+=.5*mod(floor(slab.y),2.);
 float tile=hash(floor(slab));
 vec2 seamDist=abs(fract(slab+.0)-.5);
 float grout=smoothstep(.472,.499,max(seamDist.x,seamDist.y));
 vec3 stone=texture(stoneMap,r*.333).rgb;
 float grain=dot(stone,vec3(.27,.56,.17));
 float weather=field(.946*r+.268*wind);
 vec3 limestone=mix(vec3(.323,.256,.192),vec3(.468,.408,.329),.73*tile+.27*weather);
 limestone*=.838+.61*(grain-.32)+.136*weather-.289*grout*glass;
 if(bath||centre&&!channel){
    float medallion=length(r);
    float line=1.-smoothstep(.016,.036,abs(medallion-(bath?2.81:1.716)));
    float rosette=1.-smoothstep(.019,.05,abs(medallion-(bath?1.69:.941)-.244*cos(8.*atan(r.y,r.x))));
    limestone=mix(limestone,vec3(.162,.101,.065),(.127*rosette+.751*line)*glass);
 }
 float tight=abs(rivulet(r*3.21+wind*.41,time*.953)+.58*rivulet(r.yx*2.98,time*.718));
 float flash=pow(max(.0,1.-tight),8.)*smoothstep(.162,.783,glitter+.27*wind.y);
 // The limestone stays warm through a few handspans of clear water.
 vec3 scatter=bath?vec3(.091,.123,.123):vec3(.057,.068,.074);
 vec3 absorption=bath?vec3(1.965,1.402,1.216):vec3(.984,.718,.613);
 vec3 transmission=exp(-absorption*(depth+.064)/max(.51,-ray.z));
 vec3 bottom=limestone*transmission+scatter*(1.-transmission);
 float bounced=.48+.082*weather+.143*sunlit();
 float window=bath?.853+.181*clamp(-u.y*.31-.18*u.x,-1.,1.):.666;
 vec3 through=bottom*(vec3(.701,.722,.732)*bounced*window+shadeAt*keyTone()*(.714-.512*NIGHT-.437*EVE));
 through*=1.-.374*side;
 if(bath){
    // The broad south opening is the source of the scattered pool light.
    through+=vec3(.009,.021,.027)*(.52+.48*glitter)*(.597+.403*sunlit())*(1.-.59*side);
 }
 if(upper)through*=.666+.184*weather;
 through+=keyTone()*flash*(.036+.084*shadeAt)*(.73+.27*glitter)*glass;
 through+=vec3(.35,.325,.263)*(.647*foam+.283*sunRipple)*(.42+.58*sunlit());
 vec3 reflection=vec3(.118,.137,.166)*(.717+.343*sunlit())*(.76+.36*glitter);
 if(pass==0&&abs(p.z-poolLevel)<.071){
    vec2 st=gl_FragCoord.xy/viewport;
    vec2 disp=vec2(.346,.579)*waves*(1.04-.392*angle);
    vec2 f=clamp(st+disp,.001,.999);
    // Stored in the same display transform as the full view. Undo its toe
    // before compositing the reflected lights with the transmitted floor.
    vec3 mirror=texture(poolImage,f).rgb;
    vec3 linear=pow(max(vec3(.0),mirror),vec3(2.22));
    reflection=linear*(.48/(1.317-.985*linear))+.003;
 }
 float strength=clamp(fres*.938+(bath?.173:lotus?.213:.181)+.012*chop,.0,.872);
 vec3 water=mix(through,reflection,strength);
 vec3 bounce=reflect(-v,normal);
 float pin=pow(max(.0,dot(bounce,sun)),241.);
 water+=keyTone()*shadeAt*(.819*pin+.039*pow(max(.0,dot(bounce,sun)),24.));
 if(bath){
    float flare=.76+.24*chop;
    water+=vec3(.112,.073,.037)*flare*pow(max(.0,wind.y),9.)*(.42+.58*fres);
 }
 return water;
}
vec3 rippled(vec3 p,float dist,vec3 v){
 float r=1./(1.+.011*dist);
 vec2 t=p.xy*.72;
 float a=rivulet(t,time);
 float b=rivulet(t.yx+.571,time*.66);
 vec2 warp=vec2(b*.0024,a*.0066)*(.43+r)*mix(1.,1.65,wet);
 vec2 uv=gl_FragCoord.xy/viewport;
 vec3 ref=texture(refl,clamp(uv+warp,.001,.999)).rgb;
 vec3 n=normalize(vec3(.021*b,.049*a,1.));
 float fres=.31+.69*pow(1.-abs(dot(v,n)),3.);
 float h=dot(reflect(-v,n),sun);
 // Bathymetry is projected from the actual submerged triangles. Thin water at the
 // river's edge transmits bottom colour. Deep channels absorb it exponentially.
 float depth=max(.0,3.75-4.25*texture(soundings,(p.xy+vec2(84.,99.))/vec2(168.,105.)).r);
 float fine=noise2(p.xy*.079+time*.007);
 float shadeAtWater=shadowAt(p,vec3(0.,0.,1.),sun.z);
 float dayFill=1.-.77*NIGHT-.134*EVE;
 vec3 base=mix(vec3(.117,.267,.235),vec3(.037,.085,.104),civil());
 base*=.739+.259*shadeAtWater+.185*fine;
 vec3 bed=texture(sandMap,p.xy*.357+warp*3.).rgb*vec3(1.161,1.332,1.176);
 vec3 gravel=texture(bankMap,p.xy*.594+warp*2.).rgb*vec3(.745,1.025,.724);
 bed=mix(bed,gravel,smoothstep(.21,.77,noise2(p.xy*.415)));
 float wav=rivulet(p.xy*2.1+warp*23.3,time*1.625);
 float flares=pow(max(.0,1.-abs(wav+.6*a)),6.);
 bed=(bed+.082*flares*keyTone())*dayFill*(.527+.523*shadeAtWater);
 vec3 under=mix(base,bed,vec3(.995,.974,.813)*exp(-depth*vec3(1.757,.918,1.192)));
 vec3 water=mix(under,ref,clamp(fres*.692+.127+.072*NIGHT,.0,.882));
 water*=vec3(.933,.987,1.);
 water.g+=.012;water.b+=.014;
 water+=vec3(.075,.059,.031)*exp(-abs(depth-.04)*6.1)*dayFill*(.75+.25*b);
 float far=1.-exp(-max(0.,dist-24.)*.00141);
 water=mix(water,hazeColor(),far*.65);
 water+=shadeAtWater*keyTone()*(.787*pow(max(.0,h),348.)+.112*pow(max(.0,h),46.));
 float R=distance(p.xy,vec2(.0,-34.));
 float star=sin(atan(p.x,p.y+34.)*8.0+time*.084);
 float ring=exp(-2.67*abs(R-10.6-star*.151))+.42*exp(-1.22*abs(R-12.9));
 water+=vec3(.551,.781,.729)*(dream*.221+.009)*(ring+.18*exp(-.012*R*R))*(.71+.29*a);
 water+=vec3(.39,.65,.581)*(.48+.52*b)*exp(-.028*abs(R-11.9))*dream*.014;
 return water;
}
vec3 relativeFilm(vec3 source,vec3 mid){
 vec3 c=clamp(source/mid,.15,1.96);
 return mix(vec3(dot(c,vec3(.39,.49,.12))),c,.484);
}
vec3 patina(vec3 base,vec3 n,float dist,vec2 st,out float height){
 height=0.;
 bool rock=kind==22||kind==24;

 float value=dot(base,vec3(.272,.651,.077));
 if(kind==1||rock){
    base=mix(vec3(value*1.234,value*.972,value*.806),base,.508);
 }else if(kind==3||kind==6||kind==12)base=mix(vec3(value),base,.741);
 else if(kind==7)base=mix(vec3(value*1.026,value,value*.833),base,.764);
 else if(kind==10)base=mix(vec3(value*1.271,value*1.041,value*.714),base,.631);
 float near=1.-smoothstep(35.,135.,dist);
 if(kind==1||rock){
   // Irregular lenses in the sandstone. Coarse veins cross mesh boundaries in world space.
   vec2 p=vec2(pos.x+.414*pos.y,pos.z);
   float drift=.96*noise2(pos.xy*.112)+.44*sin(pos.x*.215+pos.y*.189)+.17*noise2(p*.725);
   float stress=field(p*vec2(.128,.37)+drift*.417);
   float strata=pos.z+.158*pos.x-.0756*pos.y+drift+1.641*stress;
   float fine=field(vec2(p.x*.48,strata*2.16));
   float tint=noise2(vec2(.045*p.x,.82*strata))-.5;
   float stria=noise2(vec2(p.x*.446,strata*4.8)+.8*stress);
   float chips=field(st*.916+drift);
   float pore=near*(1.-smoothstep(8.,23.,dist))*smoothstep(.713,.97,noise2(st*32.)+.129*(chips-.5));
   float crack=smoothstep(.69,.94,stria)*(.228+.202*near)*smoothstep(.34,.785,chips);
   float pat=.23*(stress-.5)+.31*(chips-.5)+.12*(fine-.5)-.187*pore-crack;
   base=base*(vec3(.939,.913,.898)+pat+(.59+.41*near)*vec3(.169,.284,.412)*tint);
   base+=vec3(.111,.112,.101)*smoothstep(.645,.918,fine);
   float tide=1.-smoothstep(.09,1.35+.47*stress,pos.z);
   vec3 film;
   if(rock){
     vec2 k=st*vec2(.046,.059)+.04*stress+.018*drift;
     film=relativeFilm(texture(cliffMap,k).rgb,vec3(.486,.324,.194));
     film=mix(film,relativeFilm(texture(cliffMap,k*2.11+vec2(.224,.77)).rgb,vec3(.486,.324,.194)),.379);
     base*=mix(vec3(1.),film,.846);
     height=.28*film.g+.079*stress-.09*crack;
   }else{
     film=relativeFilm(texture(stoneMap,st*vec2(.173,.223)).rgb,vec3(.336,.326,.293));
     base*=mix(vec3(1.),film,.308+.147*near);
     height=(.11*film.g+.021*stress)*mix(1.,.224,smoothstep(76.,80.,-pos.y));
   }
   if(tide>.0){
     vec3 moss=relativeFilm(texture(bankMap,st*.362).rgb,vec3(.451,.391,.279));
     base=mix(base,base*moss*vec3(.693,.801,.723),tide);
   }
 }else if(kind==14||kind==19){
   float shallow=1.-smoothstep(.047,.522+.104*noise2(pos.xy),pos.z);
   vec3 sand=relativeFilm(texture(sandMap,pos.xy*.187).rgb,vec3(.424,.377,.309));
   base=mix(base,vec3(.831,.673,.508),.954)*sand;
   base*=mix(vec3(1.),vec3(.574,.617,.611),shallow);
   height=.053*sand.g;
   if(trackRect.z>.0&&kind==14&&pos.y< -82.45){
      vec2 pixel=(pos.xy-trackRect.xy)*trackRect.z;
      vec2 falloff=abs(pixel-.5);
      float fade=1.-smoothstep(.34,.48,max(falloff.x,falloff.y));
      float printDepth=texture(trackMap,pixel).r*fade;
      base*=1.-.23*printDepth*(.864+.136*sand.r);
      height-=.028*printDepth;
   }
   float f=sin(pos.y*3.32+pos.x*1.036+2.4*sin(.442*pos.x+.043*pos.y)+2.61*noise2(pos.xy*.42));
   base*=.968+.093*(.64+.36*f)*f*near+.088*noise2(pos.xy*.673);
   if(dream>.0){
     float w=sin(pos.y*.734+pos.x*.24+2.4*sin(.056*pos.x)+time*.513+2.*noise2(pos.xy*.19));
     base=mix(base,vec3(.517,.558,.587),dream*(.24+.29*max(.0,w)));
   }
 }else if(kind==26||kind==27){
   // The hall's marble, jasper and tesserae are already cut in geometry.
   // Give them a polished grain, with a single running bond on the flags.
   vec2 vein=vec2(.876*st.x+.436*st.y,.888*st.y-.401*st.x);
   float cloud=field(vein*vec2(1.19,2.04));
   float grit=noise2(vein*21.);
   float drift=field(vein*vec2(1.68,5.14)+cloud*.794);
   float hair=1.-smoothstep(.004,.066,abs(drift-.538));
   float dry=.221*(cloud-.471)+.116*(drift-.496)+near*(.041*(grit-.5)-.036*hair);
   height=.0052*cloud+.0016*drift+.00076*grit;
   if(kind==27){
     vec2 joint=(st-vec2(0.,23.92))*vec2(1.155,1.72);
     joint.x+=.5*mod(floor(joint.y),2.);
     vec2 distToLine=abs(fract(joint+.5)-.5)*vec2(.866,.5814);
     float span=min(distToLine.x,distToLine.y);
     float pix=max(.0006,max(fwidth(st.x),fwidth(st.y)));
     float groove=(1.-smoothstep(.001,.005+.63*pix,span))*.012/(.012+pix);
     float lip=1.-smoothstep(.003,.014+.58*pix,span);
     dry+=near*(.074*(hash(floor(joint))-.5)-.268*groove-.048*lip-.019);
     height-=.0021*lip;
   }
   base*=1.+dry;
 }else if(kind==2||kind==15||kind==21){
   float wall=1.-abs(n.z);vec2 l=st*vec2(1.62,2.88);
   l.x+=.5*mod(floor(l.y),2.);
   float braid=seam(l.x,.018)+seam(l.y,.029);
   float grain=field(st*1.97);
   float var=field(st*.386+grain*.584);
   base*=.96+.17*(var-.5)+.163*(grain-.457)+near*(.069*hash(floor(l))-.039-.124*braid*(kind==15?1.:wall*.34));
   base*=1.-.121*near*pow(noise2(st*55.),7.);
   vec3 tessera=relativeFilm(texture(tileMap,st*vec2(.259,.224)).rgb,vec3(.555,.493,.424));
   base*=mix(vec3(1.),tessera,kind==15?.885:.578);
   height=.042*tessera.g+.019*grain-.003*braid;
   if(kind==15)base*=.975+.025*cos(6.283*l.y);
   if(kind==21){
     vec2 band=vec2(st.x+st.y,st.y-st.x)*6.35;
     float detail=clamp(1.-length(fwidth(band))*.73,.0,1.)*near;
     float crossing=max(seam(band.x,.095),seam(band.y,.095));
     vec2 k=fract(band)-.5;
     vec2 rosette=vec2(max(abs(k.x),abs(k.y)),.7071*(abs(k.x)+abs(k.y)));
     float star=1.-smoothstep(.212,.285,min(rosette.x,rosette.y));
     base*=1.+detail*(.09-.245*crossing-.162*star);
     height+=detail*(.0027*star-.0033*crossing);
   }
 }else if(kind==3){
   vec2 t=st*4.3; t.x+=.25*floor(t.y)*.5;
   float grout=max(seam(t.x,.047),seam(t.y,.047));
   base*=.93+(.22*hash(floor(t))-.296*grout)*near;
   base+=near*grout*.086;
 }else if(kind==4){
   float wear=noise2(st*28.);
   float tarnish=smoothstep(.534,.791,noise2(st*7.)+.224*(.41-wear));
   base*=.885+.161*wear;
   base=mix(base,base*vec3(.451,.676,.709),tarnish*.614+.094);
   height=.000544*wear;
 }else if(kind==5){
   float fiber=noise2(st*vec2(29.,2.6)+vec2(.88*noise2(st*vec2(4.,1.)),0.));
   base*=.817+.259*fiber;
   height=.00287*fiber;
   if(abs(abs(pos.x)-8.52)<.191&&pos.y>-10.83&&pos.y<4.53&&abs(pos.z-6.07)<1.03){
      float sh=fract((pos.y+9.755)/2.57+.5);
      float edge=1.-smoothstep(.281,.332,abs(sh-.5));
      vec2 wood=vec2(pos.y+pos.z,pos.y-pos.z)*8.37;
      float grate=max(seam(wood.x,.143),seam(wood.y,.143));
      base*=1.-edge*.426;
      base+=vec3(.188,.101,.061)*grate*edge;
      height+=.015*grate*edge;
   }
 }else if(kind==6||kind==12){
   float fibres=sin(376.*st.x+.413)*sin(423.*st.y);
   base*=.958+.027*near*fibres+.047*(noise2(66.*st)-.5);
 }
 if(near>.12)base*=1.+near*.091*(noise2(st*114.)-.5);
 if(palette==1){
   if(kind==3)base=mix(base,vec3(.046,.28,.635),.387);
   if(kind==2)base=mix(base,vec3(.748,.832,.822),.24);
 }else if(palette==2){
   if(kind==2||kind==15)base=mix(base,vec3(.294,.589,.831),.384+.209*float(pos.x<0.));
   if(kind==1)base=mix(base,vec3(.868,.689,.531),.26);
 }else if(palette==3){
   if(kind==3)base=mix(base,vec3(.047,.531,.499),.545);
   if(kind==2||kind==1)base*=vec3(.886,.939,1.064);
 }
 return base;
}
// At night, low lamps graze the base of each inclined wall. These diffuse bounces
// use architectural masks in world coordinates. The bright surface stays on the stone.
float oval(vec3 p,vec3 centre,vec3 radius){
 vec3 v=(p-centre)/radius;return 1./(1.+dot(v,v)*1.64+sq(dot(v,v))*.591);
}
float gateLight(vec3 p){
 vec3 q=vec3(abs(p.x),p.yz);
 float g=.976*oval(q,vec3(5.82,10.7,7.32),vec3(2.94,4.19,9.9));
 g+=.91*oval(q,vec3(4.38,-7.32,5.24),vec3(2.5,6.46,3.91));
 g+=.68*oval(q,vec3(3.95,-19.88,2.76),vec3(2.89,3.8,3.12));
 g+=.95*oval(q,vec3(3.82,15.6,6.41),vec3(3.53,6.24,2.51));
 g+=.87*oval(p,vec3(-21.93,17.33,39.),vec3(8.12,2.78,5.12));
 g+=.81*oval(p,vec3(12.51,7.43,11.2),vec3(5.,4.46,7.88));
 g+=.877*oval(p,vec3(-22.,-27.,10.),vec3(6.43,7.42,5.01));
 g+=.615*oval(p,vec3(-36.,-10.92,14.),vec3(7.57,9.39,5.38));
 g+=.838*oval(p,vec3(30.,14.1,37.),vec3(8.41,6.43,6.21));
 g+=.736*oval(p,vec3(54.,-20.,34.),vec3(6.41,4.78,5.13));
 return g;
}
float corona(vec3 p){
 float a=(p.z-56.)*.14;
 float w=exp(-.62*sq(a-1.06));
 float roll=length((p.xy-vec2(.0,52.))*vec2(1.,1.09));
 float stars=cos(atan(p.y-52.,p.x)*12.);
 float light=w*(.23+.27*smoothstep(-.4,.9,stars))*(1.-smoothstep(9.,14.,roll));
 light+=.671*oval(vec3(abs(p.x),p.yz),vec3(19.6,43.79,60.3),vec3(6.65,6.04,6.31));
 light+=.69*oval(p,vec3(14.,56.,78.),vec3(2.45,2.45,5.84));
 return light;
}
vec3 floorLight(vec2 p){
 vec2 q=p*1.363+vec2(.216*sin(time*.26),.163*cos(time*.221));
 float t=time*.112;
 mat2 R=mat2(cos(t),sin(t),-sin(t),cos(t));
 vec2 i=floor(q),a=fract(q)-.5;
 float v=hash(i),k=length(a);
 vec2 b=R*a;
 float shape=.67*(1.-smoothstep(.12,.43,k))+.4*(1.-smoothstep(.027,.072,abs(k-.32)));
 float cuts=abs(cos(4.*atan(b.x,b.y)+v*6.28));
 vec3 color=v<.15?vec3(.057,.251,.476):v<.31?vec3(.154,.417,.396):v<.48?vec3(.512,.152,.059):vec3(.701,.358,.114);
 return color*shape*(.537+.69*cuts*cuts);
}
void main(){
 if(pass==2&&pos.z<.02||pass==4&&(pos.z<poolLevel+.006||kind==11))discard;
 vec3 v=eye-pos;
 float d=length(v);v/=max(d,.00001);
 if(kind==16){
   C=vec4(rippled(pos,d,v),1.);
   return;
 }
 vec3 n=norm/max(length(norm),.00001);
 if(dot(n,v)<0.)n*=-1.;
 vec3 an=abs(n);
 vec2 uv=an.z>.69?pos.xy:(an.x>an.y?pos.yz:pos.xz);
 float height;
 vec3 base=patina(col.rgb,n,d,uv,height);
 vec3 udir=dFdx(pos),vdir=dFdy(pos),sdir=cross(vdir,n),tdir=cross(n,udir);
 float det=dot(udir,sdir);
 vec3 slope=sign(det)*(sdir*dFdx(height)+tdir*dFdy(height))/max(abs(det),.000001);
 float relief=kind==1?mix(.491,.157,smoothstep(76.,80.,-pos.y)):.491;
 // Preserve the incised pattern, but do not let pebbles turn the
 // normal of a dressed slab all the way past the terminator.
 float observatory=smoothstep(54.,60.,pos.z)*smoothstep(29.,35.,pos.y)*(1.-smoothstep(28.,33.,abs(pos.x)));
 if(kind==1||kind==2||kind==15||kind==21)relief*=mix(.573,.187,observatory);
 else relief*=1.-.763*observatory;
 n=normalize(n-slope*min(relief/max(length(slope),.001),1.-smoothstep(37.,214.,d)));

 float rough=prop.r,metal=prop.g,emit=prop.b;
 float alpha=col.a;
 if(kind==13&&pulse<.01)discard;
 float nl=dot(n,sun);
 float shadow=(nl>.0&&kind!=19)?shadowAt(pos,n,nl):1.;
 float air=.38+.62*smoothstep(-.96,.93,n.z);
 float access=kind==14?1.-.308*occlusion:1.-.819*occlusion;
 float threshold=(1.-smoothstep(2.87,6.22,abs(pos.x)))*smoothstep(8.,18.,pos.y)*(1.-smoothstep(21.,28.,pos.z));
 threshold*=1.-smoothstep(22.93,25.24,pos.y);
 access*=1.-.72*threshold;
 float ndv=clamp(dot(n,v),.0,1.);
 vec3 h=normalize(v+sun);
 float spec=pow(max(0.,dot(h,n)),mix(6.,298.,sq(1.-rough)));
 vec3 alb=pow(max(base,vec3(0.)),vec3(2.12));
 vec3 sky=DAY*vec3(.156,.224,.321)+EVE*vec3(.103,.155,.224)+NIGHT*vec3(.057,.091,.158);
 vec3 ambient=(sky*air+vec3(.18,.102,.058)*(.031+.47*sunlit())*(1.-n.z*.65))*access;
 vec3 key=keyTone()*mix(1.696,.276,NIGHT)*max(0.,nl)*shadow*(1.-.782*wet);
 ambient+=vec3(.011,.015,.018)*(.75+.25*sunlit());
 vec3 color=alb*(ambient+key);
 color+=key*(.056+.91*metal)*spec*(1.35-rough)*mix(vec3(1.),base,metal);
 color+=sky*access*pow(1.-ndv,3.5)*(.042+metal*.191+.276*(1.-rough));
 if(kind==4&&d<15.){
   vec3 arc=reflect(-v,n);
   float skyLine=smoothstep(-.081,.181,arc.z)*(.67+.27*arc.z);
   float edgeOfRoof=exp(-61.*sq(arc.z-.163+.121*arc.x));
   float aperture=pow(abs(sin(atan(arc.x,arc.y)*4.)),13.)*smoothstep(-.32,.46,arc.z);
   color=color*(.56+.512*skyLine)+base*access*(edgeOfRoof*.14+aperture*.387);
 }
 if(kind==4||kind==3)color+=base*access*mix(.013,.086,metal)*(.64+.27*n.z+.284*sin(11.*n.y+5.*n.z));
 float night=civil();
 float lanterns=.063+night*.972;
 if(kind==10||kind==13)color+=alb*emit*lanterns*(kind==13?2.81*pulse:1.81);
 else if(kind==12)color+=vec3(1.,.343,.069)*emit*(max(0.,pulse)*1.656+.356*night);
 else if(kind==8){
   if(alpha<.09&&emit>.0){color=vec3(1.,.826,.571)*(.366+.552*sunlit());alpha*=mix(.46,1.04,DAY);}
   else color+=sky*(.214+.672*pow(1.-ndv,2.));
 }else if(kind==9){
   if(pos.z<5.55&&pos.z>4.45&&length(pos.xy-vec2(0.,-4.95))<1.49){
      // A highlight travels down the jet with the accelerating water.
      vec2 dir=normalize(pos.xy-vec2(0.,-4.95));
      float seed=dot(dir,vec2(91.71,22.56));
      float flight=sqrt(max(.0,(5.5-pos.z)/1.013));
      float trail=(flight-2.214*time);
      float swish=noise2(vec2(16.5*trail,seed));
      float rivet=noise2(vec2(43.*trail,seed+swish));
      float edge=1.-clamp(abs(dot(n,v)),.0,1.);
      float fold=pow(swish,3.8)*(.532+.818*rivet);
      float spark=pow(max(.0,rivet),9.)*(.24+.76*flight);
      vec3 room=mix(vec3(.123,.099,.087),vec3(.283,.324,.357),.233+.767*swish);
      float bounce=clamp(dot(reflect(-v,n),sun),.0,1.);
      color=room*(.261+.631*sunlit())+vec3(.779,.777,.738)*(.235*edge+.937*fold+.525*spark)*(.337+.663*sunlit());
      color+=keyTone()*(pow(bounce,39.)*.786+.159*pow(bounce,4.))*(.34+.66*shadow);
      alpha=clamp(.148+.131*rivet+.177*edge+.455*fold+.321*spark,.17,.82);
   }else{
     float t=pos.z+time*2.4;
     float ribbon=field(vec2((pos.x+pos.y)*6.12,t*1.12));
     color=mix(sky*vec3(.91,1.09,1.07),keyTone(),.084*ribbon)+vec3(.411,.47,.458)*pow(ribbon,2.931);
     color*=.621+.316*sunlit()+.491*shadow;
     alpha=clamp(.181+.726*ribbon,.0,.86);
   }
 }else if(kind==11){
   float rip=rivulet(pos.xy,time*1.72);
   float crest=rivulet(pos.xy*5.31,time*1.525);
   color=springSurface(pos,v,d,shadow,rip,crest);
   if(dream>.994&&distance(pos.xy,vec2(.0,-34.))<2.19&&pos.z<1.02&&pos.z>.77){
      vec2 p=pos.xy-vec2(.0,-34.);
      // The dome is reflected in two levels of the pool. The reflected pinholes
      // shift under a light cross-wind and after each of three surface impacts.
      float r=length(p);
      float bands=.0;
      float wake=.0;
      for(int j=0;j<3;j++){
         vec2 q=p-impact(j);
         float age=dropAge(j);
         float u=length(q)-age*.88+.016*crest;
         float damping=smoothstep(.0,.072,age)*(1.-smoothstep(1.125,2.73,age));
         wake+=sin(u*53.)*exp(-61.*u*u)*damping;
         bands+=exp(-1214.*u*u)*damping+.719*exp(-2025.*sq(u+.119))*damping;
         bands+=.58*exp(-.5*sq(length(q)*10.))*exp(-2.*abs(age));
      }
      vec2 a=reflect(-v,vec3(.0,.0,1.)).xy;
      vec2 x=(a+.31*p)+(.048*crest+.018*wake)*normalize(p+.00001);
      vec2 cell=x*14.62;
      vec2 c=floor(cell),q=fract(cell)-vec2(.34,.46);
      q+=.51*vec2(hash(c+1.)-.45,hash(c-2.)-.59);
      float st=hash(c);
      float spark=exp(-101.*dot(q,q))*smoothstep(.78,.96,st);
      float veins=cos(atan(x.y,x.x)*16.+.68*wake);
      float starBand=.14+exp(-.6*sq(4.*x.y+.27*sin(3.74*x.x)));
      color=vec3(.009,.038,.063)*(.91+crest*.13)+vec3(.063,.087,.145)*starBand*(.16+.82*noise2(x*3.17));
      color+=vec3(.077,.061,.038)*pow(max(.0,veins),21.)*(.36+.62*rip);
      color+=vec3(.96,.77,.462)*spark*(.632+.221*sin(st*87.65+2.43*time));
      color+=vec3(.129,.27,.308)*(.697+.344*crest+.083*sin(rip*12.11))*bands;
      color+=vec3(.034,.06,.073)*wake;
      // A moving pin of amber on the water below each folded light.
      for(int i=0;i<8;i++){
         vec2 d=pos.xy-wick[i].xy;
         float dist=length(d);
         vec2 dx=d-.101*v.xy/max(.24,v.z)+.025*vec2(crest-.45,rip-.52);
         float lobe=exp(-228.*dot(dx,dx));
         float rim=exp(-640.*sq(dist-.142-.012*sin(4.*time+float(i))));
         color+=vec3(1.03,.406,.105)*(.153*exp(-19.*dot(d,d))+.063*rim+lobe*(.537+1.02*crest));
      }
   }
   // D3. The jets and the pool share a material in the source mesh. Shade 
   // the thin airborne sheets by film thickness and the pool by depth.
   if(distance(pos.xy,vec2(59.,-14.))<4.66&&pos.z>33.7&&pos.z<35.36){
     vec2 q=pos.xy-vec2(59.,-14.);
     vec2 crush=q-(q.y>1.8?vec2(1.071,3.186):vec2(3.267,-.854));
     float r=length(crush);
     if(pos.z>33.885){
        float across=q.y>1.8?dot(crush,vec2(.944,-.329)):dot(crush,vec2(.25,.969));
        float run=(sqrt(max(.02,35.362-pos.z))-.29)*4.4;
        float field1=field(vec2(across*48.+.77*sin(run*4.3+time*3.),run-time*6.51));
        float field2=noise2(vec2(across*65.+field1*4.,run*3.12-time*20.));
        float glister=pow(max(.0,field2),6.)+.59*pow(field1,3.);
        float rim=pow(1.-ndv,2.87);
        vec3 stone=mix(vec3(.206,.175,.143),vec3(.137,.188,.173),field2);
        color=stone*(.62+.74*field1)+vec3(.686,.757,.789)*(.271*rim+.91*glister);
        color+=vec3(.855,.631,.415)*pow(field1,5.71)*.784;
        alpha=clamp(.17+.26*field1+.144*field2+.33*rim+.39*glister,.17,.84);
     }else{
        float edge=pow(1.-ndv,3.);
        alpha=.794+.188*edge;
     }
   }
 }
 if(kind==7)color+=alb*.097*sunlit()*access;
 if((kind==14||kind==19)&&dream>.0){
   float crest=sin(pos.y*.734+pos.x*.24+2.4*sin(.056*pos.x)+time*.513+2.*noise2(pos.xy*.19));
   color+=dream*vec3(.271,.231,.169)*(.008+pow(hash(floor(uv*16.)),18.))*pow(max(crest,.0),43.);
 }
  // Brass wall-lamps in the rock-cut stair. Each source is fixed in masonry.
 // Fold the two opposed runs by pairs of flights, changing pitch at the exits.
 if(showcase<.5&&pos.y>20.72&&pos.y<34.7&&
    pos.z>6.27&&pos.z<60.26&&pos.x> -36.06&&pos.x<21.29&&d<58.){
    float ax=abs(pos.x),glow=0.,shaft=0.,wash=0.,grainLight=0.;
    float fade=(1.-smoothstep(37.,58.,d))*smoothstep(6.27,6.69,pos.z);
    bool masonry=person==0&&lifeType==0;
    float here=masonry?1.-smoothstep(12.,26.,d):0.;
    float local=here;
    vec3 lamp=vec3(0.);
    float recess=(pos.z<49.33&&pos.y>=26.075&&pos.y<=32.205)?.468:0.;
    if(ax<3.59+recess&&pos.y>22.63&&pos.z>=13.70){
       float pitch=pos.z<37.53?3.699375:pos.z<50.11?3.125:3.833333;
       float z0=pos.z<37.53?6.405:pos.z<50.11?36.:48.5;
       bool north=pos.y>29.14;
       float side=pos.x>0.?1.:-1.;
       float q=north?4.62:1.55;
       // Keep the existing exterior light unchanged, including the gate relief.
       if(ax>3.417+recess||pos.y<23.746||pos.y>34.406||pos.z>60.02){local=0.;masonry=false;}
       float skew=side<0.&&masonry?.05:0.;
       float winding=side>0.?q/6.12:2.-(q-skew)/6.12;
       vec3 wall=vec3(pos.x-side*(3.209+recess),pos.y-26.08-q+skew,
                      mod(pos.z-z0-1.69+pitch*(1.-winding),pitch*2.)-pitch);
       vec3 niche=vec3(pos.x,pos.y-(north?34.09:24.055),
                       mod(pos.z-z0-1.67+(north?0.:pitch),pitch*2.)-pitch);
       float dw=dot(wall,wall),dn=dot(niche,niche);
       lamp=dw<dn?wall:niche;
       glow=.94/(1.+2.67*dw)+1.26/(1.+2.94*dn);
       shaft=exp(-.526*ax*ax)*(.12+.138*smoothstep(20.,59.,pos.z));
       vec3 reveal=vec3((ax-1.91)*.76,niche.y*1.51,niche.z-.233);
       wash=(north?.078:.197)/(1.+dot(reveal,reveal));
       if(pos.y<24.){glow*=smoothstep(22.63,24.,pos.y);shaft*=.3;}
       // Rough brass and glazed tesserae catch the last sconce on the approach.
       // Only a view reflection changes with the eye. The source never moves.
       if((kind==4||kind==3)&&local>0.&&abs(niche.y)<.39&&ax>.788&&ax<3.10&&abs(niche.z-.267)<.81){
          float run=north?1.:-1.;
          vec3 toLamp=vec3((3.209+(pos.z<49.33?.468:0.))*run-pos.x,-run*3.68,-.245*pitch-niche.z);
          float specFoil=max(0.,dot(reflect(-v,n),normalize(toLamp)));
          specFoil=sq(sq(sq(specFoil)));
          grainLight=specFoil*(kind==4?.364:.054);
       }
       // The roof slot is open above the last return. Project the real sky
       // vector through its clear span and soften the rail's crossed braces.
       if(pos.z>49.&&local>0.&&kind!=10){
          vec2 p=pos.xy+sun.xy*((60.-pos.z)/max(.21,sun.z));
          float aperture=smoothstep(-.17,.24,min(3.41-abs(p.x),4.20-abs(p.y-28.0)));
          float tx=(3.52-pos.x*sign(sun.x))/max(.03,abs(sun.x));
          float ty=(pos.y-23.598)/max(.18,-sun.y);
          vec3 edge=pos+sun*min(tx,ty);
          float span=tx<ty?(edge.y-23.408)/1.96:(edge.x+3.542)/1.771;
          float crossbar=abs(abs(edge.z-60.485)-.609*abs(fract(span)-.5));
          float openSky=smoothstep(49.,55.7,pos.z)*aperture*local*(.23+.77*max(nl,0.));
          color+=alb*keyTone()*openSky*(.041+.097*smoothstep(.025,.119,crossbar))*(.24+.76*sunlit())*(1.-wet);
       }
    }else if(ax>3.786&&pos.y>22.996&&pos.y<27.527){
       // Real paired, recessed lamps. At the high canal the chamber widens
       // north, away from the exposed south parapet. No repeats past a jamb.
       bool west=pos.x<0.,high=pos.z>44.;
       float origin=west?4.937:high?4.719:4.928;
       float bay=west?3.7638333:high?2.89:3.18475;
       float dy=pos.y-(!west&&high?25.576:24.95);
       float dz=pos.z-(west?43.91:high?50.16:37.66);
       if(ax<(west?28.657:high?8.53:18.804)&&abs(dy)<1.95&&dz> -1.676&&dz<2.54){
          float index=clamp(floor((ax-origin)/bay),0.,west?5.:high?0.:3.);
          vec3 a=vec3(ax-origin-(index+.5)*bay,abs(dy)-1.708,dz);
          lamp=vec3(sign(pos.x)*a.x,sign(dy)*a.y,a.z);
          float r2=dot(a,a);
          glow=1.26/(1.+2.45*r2)+.92/(1.+2.17*(r2+6.832*abs(dy)));
          wash=(west?.113:high?.088:.078)*glow;
       }
    }
    if(glow>0.){
       // A pair of low, incommensurate motions per wick. A shade above the
       // shelf cuts off the lower lobe, leaving a wider amber fan on the wall.
       float high=smoothstep(19.,56.,pos.z);
       float phase=dot(pos-lamp,vec3(1.83,-1.48,.913));
       float flame=masonry?sin(1.77*time+phase)+.43*sin(3.81*time-1.128*phase):sin(2.02*time+pos.y*.53);
       if(local>0.&&kind!=10){
          float lateral=an.x>.65?lamp.y:lamp.x;
          float reach=abs(lateral+.014*flame)-.32*max(.0,lamp.z);
          float fan=(1.-smoothstep(.059,.313,reach))*smoothstep(-.144,.119,lamp.z);
          glow*=1.+(.53*fan-.106)*local*(1.-an.z)/(1.+.79*dot(lamp,lamp));
       }
       vec3 bounced=mix(vec3(1.,.62,.317),vec3(.47,.725,.992),high);
       vec3 oil=vec3(1.,.446,.119)+local*mix(vec3(0.,-.036,-.021),vec3(-.018,.056,.067),high);
       color+=alb*fade*(bounced*wash+vec3(.326,.449,.612)*shaft+oil*glow*(.62+.32*night+(.031-.005*local)*flame));
       color+=base*vec3(1.,.741,.393)*grainLight*local*(.91+.042*flame);
       if(kind==10)color+=alb*fade*vec3(.69,.291,.081)*glow*(1.+.038*flame*local);
    }
    // Only three short, open elbow galleries have an exterior sun path.
    // Evaluate the ray at the arch plane in metres. No sampling or light loop.
    if(here>0.&&kind!=10&&pos.y<26.065){
       bool west=pos.x< -29.01&&abs(pos.y-21.944)<1.11&&abs(pos.z-43.93)<1.73;
       bool tea=abs(pos.x-20.104)<1.126&&pos.y>21.28&&abs(pos.z-37.69)<1.74;
       bool water=abs(pos.x-9.83)<1.12&&pos.y>21.96&&abs(pos.z-50.19)<1.74;
       if(tea||water||west){
          float depth=west?pos.x+35.966:pos.y-(tea?21.39:22.08);
          float u=west?pos.y-21.944:pos.x-(tea?20.104:9.83);
          float z=pos.z-(west?42.25:tea?36.:48.5);
          float incidence=west?-sun.x:-sun.y;
          vec2 arch=vec2(u,z)+vec2(west?sun.y:sun.x,sun.z)*depth/max(.16,incidence);
          float hole=min(1.047-abs(arch.x),3.253-.747*sq(arch.x)-arch.y);
          float f=smoothstep(-.18,.094,hole)*smoothstep(-.09,.27,depth)*smoothstep(.09,.43,incidence);
          vec2 weave=vec2(arch.x+arch.y*.733,arch.x-arch.y*.733);
          vec2 fret=abs(fract(weave*vec2(1.326,1.271))-.5);
          float clear=smoothstep(.048,.187,min(fret.x,fret.y));
          float leaf=tea?.71+.29*sin(weave.x*5.87+weave.y*3.22+.36*sin(time*.84+weave.y)):1.;
          vec3 bounce=west?vec3(.169,.091,.041):tea?vec3(.116,.144,.092):vec3(.081,.141,.192);
          float rim=1.-smoothstep(1.02,1.126,abs(u));
          float ambientHole=rim*smoothstep(-.094,.237,depth)/(1.+.19*depth*depth);
          color+=here*alb*(bounce*ambientHole*(.23+.77*sunlit())+
                 keyTone()*f*leaf*(.101+.599*clear)*max(nl,0.)*sunlit()*(1.-wet));
       }
    }
 }
 // The entrance stays in shade. Sunlight comes through the raised alabaster
 // disc and the two banks of side lights, never from the visitor's camera.
 if(showcase<.5&&abs(pos.x)<10.75&&pos.y>23.635&&pos.y<44.755&&d<64.&&
    pos.z>6.32&&pos.z<21.64){
    float ax=abs(pos.x),y=pos.y,z=pos.z;
    float soffit=13.30+clamp((y-26.08)*.606,0.,3.70);
    if(z<soffit||ax>3.751||y>34.607){
       vec3 p=vec3(ax,y,z);
       vec3 glass=vec3(0.,44.40,16.48);
       vec3 fromWindow=glass-pos;
       float wall=length(fromWindow);
       float pupil=smoothstep(23.637,24.13,y)*(1.-smoothstep(45.,64.,d));
       float lobe=.58+.42*max(0.,dot(n,normalize(fromWindow)));
       float halo=1./(1.+.0457*wall*wall);
       vec3 fill=vec3(.046,.075,.134)*(.89-.34*night);
       vec3 amber=vec3(1.,.571,.226);
       float lamp=.0;
       vec3 r=p-vec3(ax>5.22?6.52:3.93,30.43,z>13.88?17.74:10.46);
       lamp+=2.29/(1.+1.24*dot(r,r));
       r=p-vec3(3.134,y<38.41?34.95:41.67,y<38.41?8.08:11.79);
       lamp+=1.89/(1.+2.38*dot(r,r));
       r=p-vec3(7.07,y<29.4?24.1:34.595,8.06);
       lamp+=1.22/(1.+2.04*dot(r,r));
       r=p-vec3(4.632,39.152,15.59);
       lamp+=1.88/(1.+1.39*dot(r,r));
       float jamb=oval(p,vec3(1.7,24.345,8.546),vec3(4.8,6.34,4.73));
       float transom=oval(p,vec3(9.711,30.34,9.091),vec3(5.77,4.77,4.69));
       float spill=oval(p,vec3(6.97,30.221,7.77),vec3(3.58,3.3,2.71));
       vec3 shafts=vec3(.0);
       if(z<12.36&&y>26.24&&ax<8.37){
           // Soft pools through the disk. Compress the motif on vertical steps.
           float f=clamp((16.48-z)*.099,0.,1.);
           vec2 uv=vec2(pos.x+.086*f*(DAY-EVE),y-44.4+(16.48-z)*1.393)*vec2(.281,.183);
           float u=length(uv);
           float phi=atan(uv.y,uv.x);
           // Light through the window softens at the focus. Do not print a
           // second sharp set of spokes over the sixteen cut metal points.
           float petals=smoothstep(-.49,.843,sin(14.*phi+.28));
           float clear=.18+.82*mix(.535,petals,smoothstep(.18,.835,u));
           float glassRay=(1.-smoothstep(.79,1.16,u))*(.232+.714*clear)+.351*exp(-91.*sq(u-1.053));
           shafts=glassRay*amber*(.33+.67*max(.0,dot(n,vec3(.05,.721,.692))))*(1.-.67*night);
       }
       // Recess the masonry under the two galleries. Only an oblique beam
       // through the stone and its reflected fan on the stair escape this falloff.
       float westShade=.88-.36*smoothstep(5.,9.74,ax);
       if(kind!=10&&person==0&&lifeType==0){
           color*=mix(vec3(1.),vec3(.394,.465,.598)*westShade*mix(vec3(1.),vec3(.52,.76,1.27),NIGHT),pupil);
       }
       float fire=1.+.032*sin(2.82*time+y*.27);
       vec3 local=fill+amber*(halo*.599*lobe+lamp*fire*(.451+.281*night)+.096*transom+.164*spill)
                +shafts+keyTone()*.65*jamb;
       color+=alb*pupil*local*(.97-.31*occlusion);
       if(kind==10){
          float inside=(length(pos.xz-vec2(0.,16.48))<3.12&&y>44.1)?1.:0.;
          color+=pupil*alb*emit*mix(.41,2.08,inside)*(1.-.76*NIGHT);
          color*=1.-pupil*inside*.481*NIGHT;
       }else if(kind==4){
          vec3 v1=reflect(-v,n);
          float glint=pow(max(.0,dot(v1,normalize(fromWindow))),17.);
          color+=pupil*base*amber*(glint*.29+.105*lamp+.127*halo+.071*spill);
       }
       // Cast narrow, cool side-light through the grilles. The two breaks are
       // aligned to the stone shafts. Gold catches separate from the sand.
       if(ax>1.05&&y<35.&&z<13.12){
          float g=10.34-ax;
          float u=pos.y-30.482+g*.304;
          float h=z-6.405+g*.572;
          float opening=smoothstep(.65,1.,h)*(1.-smoothstep(4.81,5.25,h+u*u*.27))*
                        (1.-smoothstep(1.68,1.93,abs(u)));
          float feather=.024+.047*g;
          vec2 cell=abs(fract(vec2(u+h*.816,u-h*.816)*1.052)-.5);
          float grid=smoothstep(.077-feather,.161+feather,min(cell.x,cell.y));
          vec3 dir=normalize(vec3(sign(pos.x),.304,.572));
          float beam=opening*smoothstep(.08,.71,g)*(.221+.743*grid)*(1.-.719*night);
          vec3 warm=vec3(1.,.771,.471);
          color+=beam*alb*warm*max(0.,dot(n,dir));
          if(kind==4)color+=beam*base*warm*pow(max(0.,dot(n,normalize(dir+v))),12.);
       }
       if(lifeType!=0&&y>27.7&&y<32.53&&pos.x< -6.99&&z<8.8){
          float k=max(0.,dot(n,vec3(.58,.509,.621)));
          color+=alb*(.12+.85*k)*vec3(.788,.588,.39)+.046*vec3(1.,.715,.26)*sq(1.-ndv);
       }
       // Integrate a short column of dusty air from the camera to the first
       // surface. The disk is recessed, so the projection falls inside the nave.
       if(d>.66&&y>28.&&ax<8.55&&eye.y<43.91&&eye.z<20.0){
          float ray=0.;
          float off=.418+.069*sin(.378*pos.x+.376*pos.y);
          for(int j=0;j<6;j++){
             vec3 point=pos+v*(d*(float(j)+off)/6.);
             float travel=44.3-point.y;
             vec2 coord=vec2(point.x+.061*travel,point.z-16.48+.718*travel);
             float r=length(coord);
             float star=cos(14.*atan(coord.y,coord.x)+.07);
             float lobes=.286+.714*smoothstep(.35,1.,star);
             ray+=lobes*(1.-smoothstep(2.37,3.46,r))*(1.-smoothstep(5.,14.,travel))*smoothstep(0.,1.41,travel);
          }
          color+=vec3(1.,.589,.246)*ray*min(22.,d)*.00269*(1.-.88*night);
       }
    }
 }
// 局部反照与透光投影。光场由实际建筑边界限定。
 if(abs(pos.x+22.)<7.5&&abs(pos.y+16.)<13.&&pos.z>7.9&&pos.z<18.2){
   float local=(1.-smoothstep(9.,13.,abs(pos.y+16.)))*(1.-smoothstep(3.,7.5,abs(pos.x+22.)));
   color+=local*alb*vec3(1.,.576,.236)*(.086+.275*night)*(.57+.43*access);
   if(pos.z<8.72&&n.z>.35)color+=local*floorLight(pos.xy)*(.141+.609*NIGHT)*(.35+alb.r*.724);
 }
 if(pos.x< -28.5&&pos.x> -37.&&pos.y> -16.7&&pos.y<2.17&&pos.z>8.39&&pos.z<21.3){
    float arch=oval(pos,vec3(-31.6,-7.41,13.167),vec3(3.17,7.74,5.37));
    color+=alb*vec3(.18,.238,.344)*arch;
 }
 if(abs(pos.x+32.73)<4.76&&abs(pos.y+18.33)<3.67&&abs(pos.z-10.24)<2.71){
    float edge=oval(pos,vec3(-32.93,-19.68,10.82),vec3(2.64,3.33,3.2));
    float blue=oval(pos,vec3(-32.15,-17.99,10.03),vec3(3.41,2.22,3.7));
    color+=alb*(vec3(.52,.294,.144)*edge+vec3(.15,.215,.297)*blue)*(.49+.51*access);
    if(kind==4)color+=base*edge*vec3(.093,.061,.029);
 }
 if(pos.x< -35.1&&pos.y>2.2&&abs(pos.z-17.7)<2.9){
    float ember=oval(pos,vec3(-37.08,7.99,16.85),vec3(3.78,2.76,2.728));
    color+=alb*vec3(.689,.31,.086)*ember*(.81+.046*sin(time*2.812));
 }
 if(abs(pos.x-27.)<5.47&&abs(pos.y-15.)<5.51&&abs(pos.z-37.)<2.613){
    float sconce=oval(pos,vec3(28.73,15.03,37.783),vec3(1.91,2.27,1.84));
    color+=alb*vec3(.707,.473,.216)*sconce;
    if(kind==4)color+=base*vec3(.116,.072,.036)*sconce;
 }
 if(abs(pos.x-22.)<6.39&&abs(pos.y-48.9)<7.95&&abs(pos.z-60.31)<3.1){
   vec3 taper=pos-vec3(22.16,49.86,59.533);
   float shine=1.13*oval(pos,vec3(23.33,50.374,59.34),vec3(2.66,2.45,2.24))+
               1.38*oval(pos,vec3(19.49,48.,59.647),vec3(2.49,2.816,2.86));
   float aperture=oval(pos,vec3(26.815,46.527,60.),vec3(3.46,2.91,2.765));
   vec3 bounce=vec3(.836,.473,.252)*shine*(.787+.213*access)*(.77+.23*n.z);
   color+=alb*(bounce+vec3(.287,.394,.584)*aperture)*(.39+.77*night+.096*sin(time*2.23+taper.x*.27)*night);
   if(kind==4)color+=base*vec3(.094,.074,.063)*shine;
 }
 if(distance(pos,vec3(59.,-14.,34.8))<11.){
   float edge=exp(-.084*sq(distance(pos.xy,vec2(59.,-14.))-6.));
   color+=edge*alb*vec3(.747,.351,.119)*(.126+.413*night);
   if(kind==11&&pos.z<33.89)color+=vec3(.004,.003,.002)*(.71+.15*sin(pos.x*4.+time));
   float lantern=oval(pos,vec3(57.63,-21.73,36.),vec3(2.2,2.7,1.73))+oval(pos,vec3(66.311,-12.99,35.874),vec3(2.,2.9,2.63));
   color+=alb*vec3(.55,.308,.143)*lantern;
   if(kind==4)color+=base*vec3(.18,.122,.068)*lantern;
 }
 if(distance(pos.xy,vec2(0.,52.))<11.83&&pos.z>61.4&&pos.z<63.2){
   vec2 q=pos.xy-vec2(0.,52.);
   vec2 ray=vec2(atan(q.y,q.x)/6.283+.5+time*.0014,length(q)*.187);
   vec2 frag=fract(ray*vec2(19.,3.))-.5;
   color+=vec3(1.,.742,.253)*(.012+.553*exp(-77.*dot(frag,frag)))*(.634+.408*DAY);
 }
 if(pos.z>0.&&pos.z<15.&&distance(pos.xy,vec2(0.,-34.))<8.5){
   color+=dream*vec3(.062,.333,.439)*(.59+.347*sin(pos.z+time))*alb;
 }
 if(abs(pos.x)>6.15&&abs(pos.x)<8.95&&pos.z>4.14&&pos.z<8.92&&pos.y> -11.4&&pos.y<4.6){
    float arch=.546+.454*cos(2.446*(pos.y+9.755));
    float bank=smoothstep(6.15,6.94,abs(pos.x))*(1.-smoothstep(8.72,8.99,abs(pos.x)));
    color+=alb*vec3(.399,.258,.133)*bank*(.671+.413*arch)*(.973+.469*night)*(.184+.816*access);
    if(kind==4||kind==3)color+=bank*base*vec3(.066,.043,.026);
 }
 if(cue.y>.001){
   int id=int(cue.x+.01);
   float u=cue.y;
   if(id==0&&abs(pos.x+22.)<5.7&&abs(pos.y+16.)<13.){
      float cascade=.5+.5*sin(time*4.4-abs(pos.y+18.9)*1.87);
      if(kind==10)color+=u*vec3(1.9,.73,.27)*(.87+.53*cascade);
      if(pos.z<8.691&&pos.z>8.45)color+=u*floorLight(pos.xy)*(.38+.478*cascade);
      color+=alb*vec3(1.06,.437,.105)*u*exp(-distance(pos,palm-vec3(0,0,.23))*1.29);
   }else if(id==1&&abs(pos.z-62.)<4.5&&length(pos.xy-vec2(0.,55.))<10.){
      vec2 q=pos.xy-vec2(0.,55.);
      float r=length(q),theta=atan(q.y,q.x)-time*.257;
      float ray=pow(max(.0,cos(theta*20.)),13.);
      float g=exp(-sq((r-3.27)*18.))+.73*exp(-sq((r-3.74)*11.))+.82*ray*exp(-sq((r-3.55)*4.456));
      if(abs(pos.z-62.)<.14&&n.z>.31)color+=vec3(.878,.51,.141)*g*u;
      if(kind==4)color+=u*.194*base;
   }else if(id==2){
      color+=alb*vec3(.714,.321,.071)*u*(.62+.25*sin(time*11.42))*exp(-.544*distance(pos,palm));
   }else if(id==4&&(kind==13||kind==12)){
      color+=u*vec3(.914,.376,.105)*(.93+.22*sin(time*12.318))*emit;
   }else if(id==5&&kind==3){
      float shine=exp(-17.5*abs(pos.z-palm.z-.126*sin(time*3.23)-.29*(pos.y-palm.y)));
      color+=u*vec3(.28,.469,.534)*shine*(.068+.837*exp(-5.24*distance(palm,pos)));
   }else if(id==6&&distance(palm,pos)<.75){
      color+=base*u*vec3(.214,.168,.091)*exp(-distance(palm,pos)*4.);
   }else if(id==7&&pos.z<5.41&&kind==10&&pos.y< -23.){
      color+=u*vec3(1.812,.837,.28)*(.739+.7*sin(pos.x*.083+time*2.));
   }
 }
 if(kind==18)color+=alb*.28;
 if(showcase<.5&&night>.01&&kind!=9&&kind!=11&&kind!=13){
    float g=0.;
    if(pos.z<55.&&pos.y> -40.&&pos.y<36.&&abs(pos.x)<81.)g+=gateLight(pos);
    if(pos.z>55.&&pos.y>34.&&pos.y<69.&&abs(pos.x)<37.)g+=corona(pos);
    if(pos.y< -63.&&abs(pos.x)<28.){
       g+=.89*oval(vec3(abs(pos.x),pos.yz),vec3(2.23,-90.,2.61),vec3(2.96,3.52,2.55));
       g+=.638*oval(pos,vec3(9.39,-85.,2.06),vec3(4.42,4.1,2.77));
    }
    if(pos.z<17.&&pos.y< -19.){
       g+=.672*oval(pos,vec3(23.7,-30.1,1.58),vec3(5.48,3.74,3.8));
       g+=.52*oval(pos,vec3(39.7,-45.4,1.94),vec3(6.45,6.3,4.68));
       g+=.719*oval(pos,vec3(-37.6,-47.4,2.48),vec3(4.7,7.17,6.5));
       g+=.783*oval(pos,vec3(-6.4,-83.1,2.4),vec3(4.8,4.2,3.8));
    }
    if(pos.z<20.&&abs(pos.y+34.)<8.52&&abs(pos.x)<8.)g+=dream*1.143*exp(-.076*sq(pos.z-4.1));
    if(kind==6||kind==12)g*=.52;
    color+=alb*vec3(1.,.478,.163)*g*night*(.47+.635*access);
    if(kind==8&&alpha>.11&&pos.z>55.)color+=vec3(.873,.417,.08)*g*night*.68;
 }
 // A broad warm bounce under the shade roofs. Keep silhouettes legible in the lamps.
 if(person>0){
   float warm=.53*EVE+.85*NIGHT;
   vec3 fill=mix(vec3(.361,.322,.273),vec3(.297,.218,.169),warm);
   color+=alb*fill*(.54+.45*max(0.,dot(v,n)))*(.76+.24*n.z);
   if(person==2&&kind==0)color+=alb*vec3(.119,.101,.087)*(.66+.34*max(n.z,.0));
   if(person==2&&kind==10)color+=alb*(.375+.347*night);
 }else if(d<22.&&pos.z>=.0&&n.z>.245){
    float cover=.0;
    for(int j=0;j<22;j++){
       if(j>=feetCount)break;
       vec3 m=pos-feet[j].xyz;
       m.xy*=feet[j].w;
       cover=max(cover,exp(-13.6*dot(m.xy,m.xy)-72.3*m.z*m.z)*.368+exp(-3.7*dot(m.xy,m.xy)-25.8*m.z*m.z)*.217);
    }
    color*=1.-cover;
 }
 if(pos.y>16.&&pos.y<23.62&&abs(pos.x)<4.6&&pos.z>5.31&&pos.z<12.55){
   float gleam=oval(vec3(abs(pos.x),pos.yz),vec3(1.71,22.21,8.256),vec3(3.33,2.61,3.58));
   color+=alb*vec3(.61,.367,.174)*gleam*(.824+.31*night);
   if(kind==4)color+=base*gleam*vec3(.161,.101,.054)*(.686+.314*n.z);
 }
 if(kind==1&&threshold>.04)color+=alb*vec3(.361,.215,.083)*exp(-.98*abs(pos.x))*threshold;
 // The room's strongest colour should fall on the activity and the hands.
 // Local bounce functions cost no additional lights, nor any extra geometry.
 if(d<27.){
   float core=1.-smoothstep(17.,27.,d);
   vec3 side=vec3(.0);
   float strength=.0;
   if(pos.y< -31.&&pos.y> -43.&&pos.x< -25.&&pos.x> -39.&&pos.z>3.91&&pos.z<8.1){
      // Warm falloff from the two lamps under the awning. Let the cloth,
      // weighing dish and hands read against the recessed door at sunset.
      strength=oval(pos,vec3(-30.68,-38.12,5.56),vec3(2.19,1.91,1.22))
               +.511*oval(pos,vec3(-29.33,-34.36,5.52),vec3(1.66,2.25,1.68));
      side=vec3(.86,.584,.319)*(.76+.28*EVE+.51*NIGHT);
   }else if(pos.x< -10.&&pos.z>7.8&&pos.z<14.8){
      strength=oval(pos,vec3(-19.49,-25.28,9.89),vec3(1.46,1.27,1.))+
         oval(pos,vec3(-19.4,-12.18,9.855),vec3(1.23,1.524,1.19))+
         oval(pos,vec3(-26.09,-20.28,10.17),vec3(1.046,1.026,1.018))+
         oval(pos,vec3(-13.39,-1.72,10.442),vec3(1.448,1.719,1.31));
      side=vec3(.71,.482,.277);
   }else if(pos.x>21.&&pos.x<47.&&pos.y>8.){
      strength=oval(pos,vec3(23.83,12.55,36.852),vec3(1.776,2.79,1.13))+
         oval(pos,vec3(28.01,12.98,36.978),vec3(1.376,2.711,1.31))+
         oval(pos,vec3(41.07,14.325,41.94),vec3(2.643,1.136,1.21));
      side=vec3(.634,.54,.406);
   }else if(pos.x>45.&&pos.z>33.9&&pos.z<38.69){
      strength=oval(pos,vec3(57.788,-7.42,35.329),vec3(1.85,1.03,1.31))+
         oval(pos,vec3(63.418,-8.124,35.041),vec3(1.77,1.433,1.12))+
         oval(pos,vec3(62.532,-19.912,35.019),vec3(1.436,1.781,.97))+
         oval(pos,vec3(50.985,-11.75,34.922),vec3(1.82,1.077,1.34));
      side=vec3(.573,.37,.218);
   }
   if(pos.z>=56.61&&pos.y>43.11){
      strength=oval(pos,vec3(24.91,47.624,59.023),vec3(1.35,1.364,1.327))+
         oval(pos,vec3(23.747,50.113,59.021),vec3(1.308,1.539,.827))+
         oval(pos,vec3(19.32,51.176,59.382),vec3(1.313,1.027,1.41))+
         oval(pos,vec3(-5.34,46.809,62.961),vec3(2.131,1.583,1.387))+
         oval(pos,vec3(4.762,54.225,63.37),vec3(1.423,1.621,1.388));
      side=vec3(.663,.493,.31);
   }
   float grazing=max(.0,dot(n,normalize(-.58*vec3(-.42,.31,-1.)+.507*v)));
   vec3 pool=side*strength*core*(.53+.47*grazing);
   color+=pool*alb*(1.-.393*occlusion);
   if(kind==4)color+=pool*.273*base;
   if(lifeType==2||lifeType==3||lifeType==5||lifeType==6){
      color+=alb*vec3(.234,.199,.168)*(.521+.476*ndv+.21*grazing);
      color+=vec3(.057,.032,.019)*pow(1.-ndv,3.)*max(.0,n.z);
   }
 }
 // Dust sits in the lower valley. Forward scattering toward the low sun.
 float dist=max(.0,d-8.);
 float dust=(.56+.44*exp(-max(.0,pos.z)*.016))*(.000955+.000436*EVE+.00027*NIGHT+.00366*wet);
 if(kind==24)dust*=1.52+.24*smoothstep(169.,600.,d);
 float facing=pow(max(0.,dot(-v,sun)),5.);
 float mist=1.-exp(-dist*dust*(1.+1.413*facing*sunlit()));
 vec3 scene=filmic(color*mix(1.022,1.032,NIGHT));
 vec3 veil=hazeColor()+vec3(.088,.047,-.017)*facing;
 scene=mix(scene,veil,min(.982,mist*(1.-.92*showcase)));
 C=vec4(scene,alpha);
}
`
const postF=baseGL+`
in vec2 uv;
uniform highp sampler2D beauty,zBuffer;
uniform float focalPlane;
out vec4 C;
float distAt(vec2 a){
  return .034/(1.000024285-texture(zBuffer,a).x);
}
float luma(vec3 rgb){return dot(rgb,vec3(.2126,.7152,.0722));}
void main(){
 vec2 pixel=1./viewport;
 vec3 c=texture(beauty,uv).rgb;
 float Z=distAt(uv);
 // For the authored portraits the target is the point of focus. Reject near
 // silhouettes when gathering the far blur, retaining edges at the fingertips.
 if(focalPlane>.0){
   float confusion=abs(1.-focalPlane/max(.05,Z));
   float blur=clamp((confusion-.152)*.0076*lens*viewport.y/max(.857,focalPlane),.0,viewport.y*.0051);
   if(blur>.42){
      vec2 d=vec2(.6,.8);
      vec3 gather=c;
      float weight=1.;
      for(int i=0;i<12;i++){
        d=mat2(-.73737,.67549,-.67549,-.73737)*d;
        vec2 samplePt=uv+pixel*d*blur*sqrt((float(i)+.59)/12.);
        float other=distAt(samplePt);
        float keep=Z<focalPlane?.98:smoothstep(.028,.233,other/focalPlane-1.);
        gather+=texture(beauty,samplePt).rgb*keep;
        weight+=keep;
      }
      c=mix(c,gather/weight,.85*smoothstep(.41,1.42,blur));
   }
 }
 float exposure=luma(c);
 float occl=0.;vec3 bloom=vec3(0.);
 vec2 dir=vec2(.707,.707);
 float r=clamp(.179*lens*viewport.y/Z,2.5,21.);
 for(int i=0;i<10;i++){
    dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
    vec2 point=pixel*dir;
    vec2 t=point*r*(.16+float(i)*.088);
    if(Z<274.){
      float x=Z-distAt(uv+t);
      float y=Z-distAt(uv-t);
      float delta=max(.16,Z*.052);
      occl+=smoothstep(.013,.11,(x+y)/delta)*(1.-smoothstep(.48,2.5,max(abs(x),abs(y))/delta));
    }
    vec3 b=texture(beauty,uv+point*(2.+float(i)*1.44)).rgb;
    bloom+=b*smoothstep(.699,.953,max(b.r,b.g)*.472+luma(b)*.528);
 }
 c*=1.-.027*occl;
 c+=bloom*(.007+.022*NIGHT+.009*EVE)*(1.-c);
 // 极轻的场景提色与边缘暗角
 vec2 p=uv*2.-1.;
 c=mix(vec3(luma(c)),c,.766+.043*NIGHT);
 c=c*(.956+.117*smoothstep(vec3(.051),vec3(.733),c))-.011;
 c+=vec3(.026,.043,.057)*pow(max(0.,1.-exposure),2.21)*(.726+.16*NIGHT);
 c+=vec3(.022,.014,-.008)*pow(exposure,3.);
 c=clamp(c,vec3(.013,.018,.021),vec3(1.));
 c*=1.-.088*dot(p,p)*.677;
 if(wet>.01){
   vec2 rainuv=(uv+vec2(uv.y*.068,time*.823))*vec2(344.,16.);
   vec2 a=fract(rainuv)-.5;
   c+=vec3(.482,.526,.55)*wet*step(.937,hash(floor(rainuv)))*(.43-.42*smoothstep(0.,.217,length(a*vec2(1.9,.58))));
 }
 if(dream>.994&&distance(eye,vec3(.0,-34.,1.))<14.1){
   for(int i=0;i<3;i++){
     float age=dropAge(i);
     if(age<-.745||age>.316)continue;
     float z=.808+max(.0,2.66-4.9*pow(clamp(.737+age,.0,.737),2.));
     if(age>.0)z=.808+.084*sin(9.9*age);
     vec3 delta=vec3(impact(i),z)-eye;
     float dep=dot(delta,front);
     if(dep>.19&&dep<Z+.049){
       vec2 q=p*vec2(aspect,1.)*dep/lens-vec2(dot(delta,right),dot(delta,up));
       q.y*=age<.0?.57:1.;
       float r=length(q);
       float core=1.-smoothstep(.021,.039,r);
       float highlight=1.-smoothstep(.004,.011,length(q-vec2(-.012,.009)));
       float halo=exp(-15.*r);
       float show=smoothstep(-.744,-.591,age)*(1.-smoothstep(.013,.301,age));
       c+=show*(vec3(.331,.484,.536)*halo+vec3(.341,.217,.087)*core+vec3(.504,.584,.637)*highlight);
     }
   }
 }
 if(cue.y>.001&&(abs(cue.x-3.)<.1||abs(cue.x)<.1||abs(cue.x-6.)<.1)){
   vec3 d=palm+vec3(0.,0.,cue.x<1.?-.237:cue.x>5.?.04:.148)-eye;
   float dep=dot(d,front);
   if(dep>.24&&dep<Z+.276){
     vec2 local=(uv-.5)*vec2(aspect,1.)*2.*dep/lens-vec2(dot(d,right),dot(d,up));
     if(cue.x<1.){
        c+=cue.y*exp(-length(local)*8.63)*vec3(.471,.214,.046);
     }else if(cue.x>5.){
        vec2 trace=local*12.;
        float specks=0.;
        for(int j=0;j<14;j++){
          float f=float(j),k=fract(f*.37+time*(.175+.13*hash(vec2(f))));
          vec2 grain=vec2(2.21*sin(f*1.72+.719*time),k*5.);
          specks+=exp(-length(trace-grain)*19.)*sin(PI*k);
        }
        c+=cue.y*vec3(.981,.737,.39)*specks;
     }else if(local.y>0.&&local.y<.34){
        float h=local.y;
        float w=.023+.096*h;
        float f=field(local*vec2(38.,9.)+vec2(time*.216,-time*1.13));
        float dx=local.x+.023*sin(26.*h-time*2.84)+.055*(f-.52)+h*.109;
        float vapor=smoothstep(.01,.059,h)*(1.-smoothstep(.084,.339,h))*exp(-(dx/w)*(dx/w));
        c+=vec3(.46,.438,.37)*cue.y*vapor*f;
     }
   }
 }
 C=vec4(c+.0132*(hash(gl_FragCoord.xy)-.5),1.);
}
`


// D2 水庭与 D3 温泉。主画面透明面结束后、后处理之前调用。
// 所有局部现象共用一组实例四边形，不改离屏贴图，不参与阴影或反射。
const OasisSpray=(()=>{
'use strict'
const {PI,sin,cos,hypot,max,min,sqrt,floor,abs}=Math,TAU=PI*2
const vertex=`#version 300 es
precision highp float;
layout(location=0) in vec2 corner;
layout(location=1) in vec4 center;
layout(location=2) in vec4 tangent;
layout(location=3) in vec4 bitangent;
layout(location=4) in vec4 detail;
uniform vec3 eye,right,front,up;
uniform vec2 lens;
out vec2 uv;
out float height;
flat out vec4 params;
void main(){
  vec3 p=center.xyz+tangent.xyz*corner.x+bitangent.xyz*corner.y;
  vec3 d=p-eye;
  float z=dot(d,front);
  gl_Position=vec4(vec2(dot(d,right),dot(d,up))*lens,1.00004857*z-.06800165,z);
  uv=corner;
  height=p.z-detail.x;
  params=vec4(center.w,tangent.w,bitangent.w,detail.y);
}
`
const fragment=`#version 300 es
precision highp float;
in vec2 uv;
in float height;
flat in vec4 params;
uniform vec3 warm,cool,drop,bloom;
uniform float time;
out vec4 color;
float hash(vec2 p){
  vec3 f=fract(p.xyx*vec3(.11369,.1031,.13787));
  f+=dot(f,f.yzx+19.19);
  return fract((f.x+f.y)*f.z);
}
float noise(vec2 p){
  vec2 c=floor(p),u=fract(p);
  u=u*u*(3.-2.*u);
  return mix(mix(hash(c),hash(c+vec2(1,0)),u.x),
             mix(hash(c+vec2(0,1)),hash(c+vec2(1)),u.x),u.y);
}
float curl(vec2 p){
  mat2 r=mat2(1.673,1.146,-1.146,1.673);
  return .59*noise(p)+.282*noise(r*p+6.34)+.128*noise(r*r*p-3.86);
}
void main(){
  float type=params.x,opacity=params.y,seed=params.z,age=params.w;
  vec2 q=uv;
  if(type>6.5){
    float q2=dot(q,q);
    color=vec4(vec3(.973,.804,.55),opacity*(exp(-5.6*q2)+.116*exp(-1.72*q2)));
  }else if(type>5.5){
    vec2 p=q*1.74+vec2(.381*time+seed*19.,seed*47.1-.63*age);
    float drift=curl(p),silt=curl(p*2.07+drift*1.17);
    float d=length(q+vec2(.36,.52)*(drift-.47))+.155*(silt-.47);
    float a=opacity*(1.-smoothstep(.07,.98,d))*(.66*drift+.7*silt)*smoothstep(-.01,.041,height);
    color=vec4(mix(warm*vec3(.96,.816,.65),cool*vec3(.86,.70,.56),.24*silt),a);
  }else if(type>4.5){
    // A coherent, tapering filament bridges the surface and the looser warm vapor.
    float v=q.y*.5+.5;
    float s=seed*37.1+age;
    vec2 w=vec2(1.29*q.x+s,2.31*v-.279*time+s*.71);
    float n=curl(w);
    float m=curl(w*2.37+vec2(.47*n,.58*n-.12*time));
    float slide=.32*sin(v*6.27+s-.64*time)+.48*(n-.5);
    float width=.23+.61*v;
    float core=(q.x-slide)/width;
    float fold=(q.x+slide*.57+.68*(m-.46))/(width*.54);
    float density=(.5*exp(-2.17*core*core)+.67*exp(-2.91*fold*fold))*(.263+1.43*n);
    float alpha=smoothstep(.001,.061,height)*(1.-smoothstep(.24,.96,v))*(1.-smoothstep(.72,.99,abs(q.x)));
    color=vec4(mix(warm,cool,.09+.13*m),opacity*alpha*density);
  }else if(type>3.5){
    // Ripples lie on the water plane. Only short broken arcs resolve in grazing views.
    float n=curl(q*4.1+vec2(seed*17.4-time*.29,time*.24));
    float m=noise(q*21.7+vec2(time*.613,seed*19.8+time*.684));
    float r=length(q)+.098*(n-.5)+.029*(m-.5);
    float crest=abs(fract(r*3.76+seed*5.7-time*1.18)-.5);
    float arc=(1.-smoothstep(.018,.089+clamp(fwidth(r),0.,.06),crest))*smoothstep(.318,.729,n);
    float wash=length(q*vec2(.68,1.54))+.131*(n-.49)+.051*(m-.5);
    float foam=(1.-smoothstep(.11,.353,wash))*(.121+.86*smoothstep(.279,.774,m));
    float alpha=(foam+.69*arc*(1.-smoothstep(.32,.999,r)))*(1.-smoothstep(.82,.99,r));
    color=vec4(mix(cool,drop,.31+.49*n),opacity*alpha);
  }else if(type<1.5){
    bool steam=type<.5;
    float below=smoothstep(.001,steam?.11:.042,height);
    float border=(1.-smoothstep(.782,.997,max(abs(q.x),abs(q.y))))*below;
    if(border<.002)discard;
    float clock=time*(steam?.194:.579);
    vec2 w=q*vec2(1.61,1.34)+vec2(seed*47.81,seed*17.91-clock);
    float n=curl(w);
    float m=curl(w*1.633+vec2(n+.12*clock,n*2.));
    q.x+=.75*(n-.5)+.114*sin(q.y*4.7+seed*23.17-clock);
    q.y+=.378*(m-.5);
    q.x*=steam?1.15-.25*q.y:.94;
    float plume=exp(-2.78*dot(q,q));
    float density=plume*(.21+1.32*smoothstep(.19,.78,.62*m+.38*n));
    vec3 tint=mix(cool,warm,steam?.82+.18*seed:.07);
    color=vec4(tint*(.941+.086*n),opacity*border*density);
  }else if(type<2.5){
    // The small, tapered drop is aligned with the projected velocity.
    q.x*=1.+.28*q.y;
    float r=dot(q,q);
    float bead=1.-smoothstep(.06,1.,r);
    float glint=1.-smoothstep(.0,.26,dot(q-vec2(-.17,-.23),q-vec2(-.17,-.23)));
    color=vec4(mix(drop*.875,vec3(.977,.988,.976),glint),opacity*bead*(.72+.21*glint));
  }else{
    // A narrow heel, split lobe and central crease catch the light as the petal rolls.
    q.x+=.102*q.y*q.y;
    q.y+=.112*exp(-37.*q.x*q.x)*smoothstep(.39,.91,q.y);
    q.x*=1.-.32*q.y;
    float r=dot(q,q);
    float aa=clamp(fwidth(r)*.54,.038,.41);
    float a=1.-smoothstep(.81-aa,.81+aa,r);
    float fold=exp(-65.*q.x*q.x);
    float vein=.957+.12*q.y+.086*fold-.062*abs(q.x);
    vec3 c=bloom*mix(.79,1.11,seed)*vein;
    color=vec4(c,opacity*a);
  }
}
`

// start x, y, surface elevation, end elevation, sheet width, forward throw.
// Coordinates and the parabolic fall match the seven fall() strips in build_D2.py.
const lips=[
 [36,28.77,53.99,52.02,.74,1],
 [36,19.77,52.02,48.375,.803,.29],
 [33,14.94,48.375,41.71,.949,.92],
 [33,11.19,41.71,36.31,.819,1.15],
 [33.73,8.57,36.31,34.31,.725,1],
 [34.32,2.345,34.31,.31,.663,3.8],
 [34.32,-3.91,.31,.021,.789,.45]
]
const vents=[
 [58.3777,-11.0918,33.88,.61,1.19],
 [61.5796,-15.3813,33.88,.77,1.61],
 [56.1901,-13.5312,33.88,.58,.85]
]
const petals=[
 // The flowering sills overhang the tea room and the garden decks.
 [21.87,9.17,40.39,36.41,1.54,-.84,3],
 [29.42,9.06,40.27,36.36,-1.23,-.72,3],
 [36.07,11.20,41.92,36.48,-1.54,-1.45,4],
 [40.04,8.65,36.61,34.43,-1.31,-.81,2],
 [31.26,2.51,34.64,31.72,1.24,-.81,2],
 [37.79,2.53,34.51,31.49,-1.18,-.92,2]
]
const pools=[
 [36,27.77,52.02,36,19.89,2],[33,14.02,41.71,33,11.42,2],
 [33,10.04,36.31,33.73,8.73,2],[33.73,7.57,34.31,34.32,2.57,4],
 [34.32,-1.455,.31,34.32,-3.74,2],
 // Follow the open channel after the stilling basin. Its surface is the lake at z=0.
 [34.32,-4.36,0,35.21,-11.1,3],[35.21,-11.1,0,35.88,-18.7,2],
 [35.88,-18.7,0,35.52,-22.3,1]
]
const frac=x=>x-floor(x)
function ease(a,b,n){
 const u=max(0,min(1,(n-a)/(b-a)))
 return u*u*(3-2*u)
}
function dots(count,key){
 // Fixed local seeds make scrubbing, pauses and frame export reproducible.
 let n=(key*16777619+1327217885)>>>0
 const sample=()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296)
 return Array.from({length:count},(_,j)=>[(j+sample())/count,sample(),sample(),sample(),sample()])
}
const sunDust=dots(62,914)
const vapour=vents.map((v,i)=>({v,plumes:dots(9,91+i)}))
const falls=lips.map(([x,y,z,end,w,run],i)=>{
 const h=z-end,k=h>20?76:h>4?36:h>1?22:12
 return {x,y,z,end,w,run,h,flight:sqrt(2*h/9.81),
         stream:dots(k,501+i),splash:dots(k,201+i),
         haze:dots(h>20?12:h>3?7:5,24+i),
         reds:dots(h>20?11:h>1?3:1,39+i)}
})
const windblown=petals.map((v,i)=>({v,reds:dots(v[6],119+i)}))
const afloat=pools.map((v,i)=>({v,reds:dots(v[5],146+i)}))
const CAP=750
function shader(gl,kind,source){
 const sh=gl.createShader(kind)
 gl.shaderSource(sh,source);gl.compileShader(sh)
 if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)){
   const log=gl.getShaderInfoLog(sh);gl.deleteShader(sh);throw Error(log)
 }
 return sh
}
function init(gl){
 const program=gl.createProgram()
 const vs=shader(gl,gl.VERTEX_SHADER,vertex),fs=shader(gl,gl.FRAGMENT_SHADER,fragment)
 gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program)
 gl.deleteShader(vs);gl.deleteShader(fs)
 if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
   const log=gl.getProgramInfoLog(program);gl.deleteProgram(program);throw Error(log)
 }
 const u={}
 for(const name of ['eye','front','right','up','lens','time','warm','cool','drop','bloom'])
   u[name]=gl.getUniformLocation(program,name)
 const vao=gl.createVertexArray(),quad=gl.createBuffer(),instances=gl.createBuffer()
 const rows=new Float32Array(CAP*16)
 const A=gl.ARRAY_BUFFER
 gl.bindVertexArray(vao)
 gl.bindBuffer(A,quad)
 gl.bufferData(A,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW)
 gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0)
 gl.bindBuffer(A,instances);gl.bufferData(A,rows.byteLength,gl.STREAM_DRAW)
 for(let i=0;i<4;i++){
   gl.enableVertexAttribArray(i+1);gl.vertexAttribPointer(i+1,4,gl.FLOAT,false,64,i*16)
   gl.vertexAttribDivisor(i+1,1)
 }
 gl.bindVertexArray(null);gl.bindBuffer(A,null)
 function draw(camera,t,aspect,o={},sand=[]){
   const {eye,front,right:R,up:U,lens}=camera
   const {state=[1,0,0,0],rain=0,rise=0,quiet=false}=o
   const empty={draws:0,tris:0}
   if(o.single||o.nospray||!(lens>0&&aspect>0))return empty
   const [day,eve,night]=state,fw=aspect/lens,fh=1/lens
   const extX=hypot(1,fw),extY=hypot(1,fh)
   const [ex,ey,ez]=eye
   // Test emission volumes first. In a distant vista there is no GL work at all.
   function visible(x,y,z,r,range){
     const a=x-ex,b=y-ey,c=z-ez,d=a*front[0]+b*front[1]+c*front[2]
     return a*a+b*b+c*c<(r+range)**2&&d+r>.06&&
       abs(a*R[0]+b*R[1]+c*R[2])<d*fw+r*extX&&
       abs(a*U[0]+b*U[1]+c*U[2])<d*fh+r*extY
   }
   const hot=visible(59,-14,34.65,4.96,20)
   const garden=visible(33,4,26,39.5,30)
   const cups=!quiet&&visible(23.94,11.917,36.855,.615,9.5)
   const burner=visible(22.81,50.31,59.1,.572,7.81)
   const nave=ey>16&&ez<22&&abs(ex)<11&&visible(0,36.4,10.98,7.2,17.4)
   if(!hot&&!garden&&!cups&&!burner&&!sand.length&&!nave)return empty
   const density=(quiet?.74:1)*(1-rain*.19)
   let n=0
   function put(x,y,z,kind,ax,ay,az,bx,by,bz,alpha,seed,bed,age,range){
     if(n>=CAP||alpha<.003)return
     const radius=abs(ax)+abs(ay)+abs(az)+abs(bx)+abs(by)+abs(bz)
     if(!visible(x,y,z,radius,range))return
     const dx=x-ex,dy=y-ey,dz=z-ez
     const distance=sqrt(dx*dx+dy*dy+dz*dz)
     const near=kind<2||kind>3?1.16:.43
     alpha*=ease(.19,near,distance)*(1-ease(range*.59,range,distance))
     if(alpha<.005)return
     const k=n++*16
     rows[k]=x;rows[k+1]=y;rows[k+2]=z;rows[k+3]=kind
     rows[k+4]=ax;rows[k+5]=ay;rows[k+6]=az;rows[k+7]=alpha
     rows[k+8]=bx;rows[k+9]=by;rows[k+10]=bz;rows[k+11]=seed
     rows[k+12]=bed;rows[k+13]=age;rows[k+14]=rows[k+15]=0
   }
   function mist(x,y,z,type,rx,ry,lean,opacity,seed,bed,age,far){
     const tilt=.26+.52*abs(front[2])
     put(x,y,z,type,R[0]*rx,R[1]*rx,0,
       U[0]*ry*tilt+lean,U[1]*ry*tilt+lean*.31,ry*(1-tilt+U[2]*tilt),
       opacity*density,seed,bed,age,far)
   }
   for(const {hit,age}of sand){
      const [at,x,y,z,yaw,r,id,leg]=hit,seed=frac(at*2.371+leg*.219)
      const scale=id<3?1.:.621
      const u=age/(1.33+.585*seed)
      if(u>1)continue
      const alpha=.36*ease(0,.105,u)*(1.-ease(.147,.99,u))
      const radius=(.125+.628*u)*scale
      const dx=.4*u+.216*u*sin(at),dy=-.232*u+.215*u*cos(at*.7)
      mist(x+dx,y+dy,z+scale*(.042+.315*u),6,radius,radius*.68,dx*.24,
            alpha,seed,z-.038,u,31.)
      if(id<3)mist(x+dx*.59,y+dy*.64,z+.05+.109*u,6,.85*radius,.42*radius,.055,alpha*.63,1.-seed,z-.039,u,22)
   }
   if(cups||burner){
      // Narrow, slowly unravelling wisps over a fresh pour and the scholar's incense.
      for(const [x,y,z] of (cups?[[23.939,11.906,36.73]]:[[22.9,50.378,59.097]])){
        for(let j=0;j<4;j++){
           let a=(t*(.261+.031*j)+.25*j)%1
           const drift=(.018+.034*a)*sin(3.44*a+1.51*t+j*.538)
           mist(x+drift,y+.019*sin(6.*a+j),z+.055+.265*a,0,.041+.038*a,.128+.046*a,drift*.471,(cups?.264:.133)*sin(PI*a),.418*j,z,a,8.64)
        }
      }
   }
   if(hot){
     for(const [sx,sy] of [[60.052,-10.86],[62.212,-14.807]]){
       put(sx,sy,33.848,4,.594,0,0,0,.558,0,.423*density,frac(sx),33.833,0,18)
     }
     for(const {v:[x,y,z,r,h],plumes} of vapour){
       if(!visible(x,y,z+h*.5,r+h*.65,20))continue
       for(let j=0;j<2;j++){
         const a=.241*t+1.86*j+x
         const rate=.085+.126*j
         const dx=(59-x)*rate+.103*sin(a),dy=(-14-y)*rate+.081*cos(a)
         const mid=z+h*.474
         mist(x+dx,y+dy,mid,5,r*(.754+j*.204),h*.57,.071*sin(a*1.1),.213,frac(y*.817+j*.23),33.833,j,20)
         // Air from the entry moves the low blanket across the pool between vents.
         const drift=.327+.274*j+.146*sin(a)
         mist(x+(59-x)*drift+.156*sin(a*1.23),y+(-14-y)*drift+.212*cos(a*.78),
           z+.142+.074*cos(a),0,2.14*r,.226+r*.228,.088*sin(a),.092,frac(x*.13+j*.74),33.833,j,17)
       }
       for(const [p,a,b,c,s] of plumes){
         const u=frac(p+t*(.135+.056*b)),phi=a*TAU+.319*t
         const mix=ease(.0,.19,u)*(1-ease(.47,.999,u))
         const xx=x+r*(.573*cos(phi)*c+.088*sin(1.4*t+phi))+.28*u*u
         const yy=y+r*(.537*sin(phi)*c+.126*cos(.76*t+phi))-.128*u
         const level=z+h*(.069+.741*u+.174*u*u)
         mist(xx,yy,level,0,r*(.362+.38*u+.12*b),h*(.314+.143*s+.092*u),
           .071*sin(phi+t*.714),(.093+.079*c)*mix,s,33.833,u,20)
       }
       // A shallow layer ties the rising wisps to the water.
       const f=t*.42+x
       put(x+.087*sin(f),y+.085*cos(f),z+.047,0,r*1.45,0,0,0,r*1.74,.021,
           .112*density,frac(x*.31),33.833,0,17)
     }
   }
   if(garden){
     for(const {x,y,end,run,h,w,haze} of falls){
       if(!visible(x,y-run,end+.39,1.87,30))continue
       const scale=h>20?1.6:h>4?1.04:h>1?.8:.52
       const rz=run<.31?.367:.581*scale
       put(x,y-run-.051,end+.016,4,w*.41+.554*scale,0,0,0,rz,0,
           .71*density,frac(y*.913),end,0,26)
       for(const [p,a,b,c,s] of haze){
         const u=frac(p+t*(.392+.377*a))
         const xx=x+w*(a-.5)*.72+(c-.37)*u*.56*scale
         const yy=y-run-.165*b-u*.41*scale
         const level=end+(.046+u*(.251+.346*c))*scale
         const mix=ease(.0,.16,u)*(1-ease(.28,.99,u))
         mist(xx,yy,level,1,(.29+.276*u)*scale,(.156+.152*u+.081*s)*scale,
           (b-.49)*.142,(.17+.095*s)*mix*(h>20?.677:.89),s,end,u,30)
       }
     }
   }
function bead(x,y,z,vx,vy,vz,width,length,alpha,s){
     const a=vx*R[0]+vy*R[1]+vz*R[2],b=vx*U[0]+vy*U[1]+vz*U[2]
     const speed=hypot(a,b)||1
     const c=b/speed,d=a/speed,l=length+width
     put(x,y,z,2,(R[0]*c-U[0]*d)*width,(R[1]*c-U[1]*d)*width,(R[2]*c-U[2]*d)*width,
       (R[0]*d+U[0]*c)*l,(R[1]*d+U[1]*c)*l,(R[2]*d+U[2]*c)*l,
       alpha*density,s,0,0,24)
   }
   if(garden)for(const {x,y,z,end,w,run,h,flight,stream,splash} of falls){
     if(!visible(x,y-run*.5,z-h*.5,h*.5+1.3,24))continue
     for(const [p,a,b,c,s] of stream){
       // Release through the lip with horizontal speed = run / sqrt(2H/g).
       const u=frac(p+t*(1+.036*(b-.5))/flight)
       if(u<.096)continue
       const xx=x+w*(a-.5)*(1-.27*u+.11*u*u)+(.044+.18*u)*(b-.49)*u
       const yy=y-run*u-(.021+.149*s)*u
       const zz=z-h*u*u
       const velocity=2*h*u/flight
       bead(xx,yy,zz,.16*(b-.5),-run/flight,-velocity,.0052+.0069*c,
            min(.054,velocity*.0036),(.313+.392*s)*ease(.096,.64,u),s)
     }
     if(!visible(x,y-run,end+.32,1.54,24))continue
     for(const [p,a,b,c,s] of splash){
       const lift=(.019+.282*c*c)*min(2.58,sqrt(h)*.59)
       const duration=sqrt(8*lift/9.81)
       const u=frac(p+t/duration)
       const dx=(a-.5)*.84,dy=-.094-.68*b
       const xx=x+w*(s-.5)*.817+dx*u*duration
       const yy=y-run+(.5-b)*.151+dy*u*duration
       const zz=end+.017+4*lift*u*(1-u)
       bead(xx,yy,zz,dx,dy,4*lift*(1-2*u)/duration,.0061+.0067*a,
            .005+.013*c*abs(1-2*u),(.351+.391*s)*(1-ease(.855,1,u)),s)
     }
   }
   function petal(x,y,z,a,b,s,age,flat=false){
     // Actual rolling plane, with both directions in world space. A falling petal can turn edge-on.
     const angle=TAU*a+t*(flat?.19:1.72+1.03*b),c=cos(angle),d=sin(angle)
     const roll=flat?.027*sin(t*2.14+b*16):1.17*sin(3.39*t+18*s)
     const pitch=flat?.045*cos(t*2.22+13*a):.71*sin(4.36*t+12*b)-.31
     const cr=cos(roll),sr=sin(roll),cp=cos(pitch),sp=sin(pitch)
     const r=.024+.018*s,w=r*(.596+.192*a)
     put(x,y,z,3,(-d*cr-c*sp*sr)*w,(c*cr-d*sp*sr)*w,cp*sr*w,
       c*cp*r,d*cp*r,sp*r,.934*ease(0,.086,age)*(1-ease(.818,1,age)),
       b*.65+.35*abs(cr),0,age,18)
   }
   if(garden&&!quiet){
     for(const {v:[x,y,z,end,dx,dy],reds} of windblown){
       if(!visible(x,y,(z+end)*.5,3.35,18))continue
       for(const [p,a,b,c,s] of reds){
         const u=frac(p+t*(.62+.33*c)/(z-end))
         const xx=x+.64*(a-.5)+dx*u+.21*sin(2.43*t+23*b)*sin(u*PI)
         const yy=y-.21+dy*u+.151*cos(2.16*t+15*s)
         petal(xx,yy,z-(z-end)*u+.106*sin(t*3.147+15*s),a,b,s,u)
       }
     }
     for(const {x,y,z,h,w,run,reds} of falls){
       if(!visible(x,y-run*.5,z-h*.5,h*.5+1.8,18))continue
       for(const [p,a,b,c,s] of reds){
         const u=frac(p+t*(.976+.574*b)/(.7+h))
         const xx=x+w*(a-.5)*1.65+.246*sin(t*1.91+18*c)+.36*u*(s-.41)
         const yy=y-run*sqrt(u)-.147-.09*sin(t*1.13+14*s)
         petal(xx,yy,z-h*u+.06*sin(2.93*t+17*s),a,b,s,u)
       }
     }
     for(const {v:[x,y,z,x1,y1],reds} of afloat){
       if(!visible(x,y,z,abs(y1-y)+1.,18))continue
       for(const [p,a,b,c,s] of reds){
         const u=frac(p+t*(.235+.213*c)/abs(y1-y))
         const xx=x+u*(x1-x)+(a-.5)*.8+.075*cos(1.51*t+21*c)
         petal(xx,y+u*(y1-y),z+.014+.004*sin(4*t+17*s),a,b,s,u,true)
       }
     }
   }
   if(nave)for(const [i,a,b,c,s]of sunDust){
     // Motes cross the real column of light. They fade in and out as
     // they drift past the filigree. The room clock pauses them too.
     const f=frac(i+t*(.011+.013*s))
     const y=28.1+14.68*b+.124*cos(.611*t+i*22)
     const x=-2.376+a*4.752+.224*sin(t*.461+24*c)
     const z=16.47-(44.4-y)*.718+(f-.5)*4.973
     if(z<6.51||y>34.94&&z<6.46+.55*(min(41.67,y)-34.95))continue
     const w=.0085+.023*c,soft=sin(3.141592*f)
     put(x,y,z,7,R[0]*w,R[1]*w,R[2]*w,U[0]*w,U[1]*w,U[2]*w,
       soft*soft*(.29+.199*sin(s*22+t*(.82+c)))*(1-.61*night),s,z-1,f,19.8)
   }
   if(!n)return empty
   gl.useProgram(program)
   gl.uniform3fv(u.eye,eye);gl.uniform3fv(u.right,R);gl.uniform3fv(u.up,U);gl.uniform3fv(u.front,front)
   gl.uniform2f(u.lens,lens/aspect,lens);gl.uniform1f(u.time,t)
   // The bound color surface already contains filmic scene colors. No additive glow.
   function tint(location,dayColor,eveningColor,nightColor){
     function ch(k){return dayColor[k]*day+eveningColor[k]*eve+nightColor[k]*night}
     gl.uniform3f(location,ch(0),ch(1),ch(2))
   }
   tint(u.warm,[.929,.874,.791],[.969,.782,.621],[.727,.642,.583])
   tint(u.cool,[.792,.867,.878],[.844,.841,.797],[.441,.574,.727])
   tint(u.drop,[.934,.976,.967],[.98,.902,.812],[.642,.752,.883])
   tint(u.bloom,[.784,.179,.203],[.826,.194,.136],[.482+.05*rise,.119,.178])
   gl.bindVertexArray(vao);gl.bindBuffer(A,instances)
   gl.bufferSubData(A,0,rows,0,n*16)
   gl.enable(gl.BLEND)
   gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
   gl.depthMask(false)
   gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,n)
   gl.depthMask(true);gl.disable(gl.BLEND)
   gl.bindVertexArray(null);gl.bindBuffer(A,null)
   return {draws:1,tris:n*2}
 }
 function dispose(){
   gl.deleteBuffer(instances);gl.deleteBuffer(quad);gl.deleteVertexArray(vao)
   gl.deleteProgram(program)
 }
 return {draw,dispose}
}
return {init}
})()
// Each shot and its reflection use the same solved hand/prop poses.  In a
// walking view the caller supplies elapsed seconds keyed by encounter.  The
// editorial cameras show the contact frame when their clock reads 25.75 s.
const RoomPlay=(()=>{
 const cues={}
 for(const mesh of meta.meshes||[])for(const clip of mesh.roomplay||[])cues[clip.key]=clip.cue
 const decoded=new WeakMap(),rotation=new Float32Array(4*32),offset=new Float32Array(4*32)
 function frames(clip){
   if(decoded.has(clip))return decoded.get(clip)
   const src=atob(clip.data),buf=new Int16Array(src.length>>1)
   for(let i=0;i<buf.length;i++)buf[i]=src.charCodeAt(2*i)|(src.charCodeAt(2*i+1)<<8)
   decoded.set(clip,buf)
   return buf
 }
 const ease=x=>(x=Math.max(0,Math.min(1,x)),x*x*(3-2*x))
 function passing(clip,station,u){
   const c=clip.passing
   if(!c||!Number.isFinite(station))return
   const dt=(station-c.start)/(meta.dromeway?.speed||1.29)
   if(dt<=0||dt>=c.duration)return
   const phase=dt*c.rate,f=Math.min(c.duration*c.rate-1,Math.floor(phase)),stride=7*c.subset.length
   const weight=ease(Math.min(dt,c.duration-dt)/.91)
   // A full flask needs both hands. Only wave the free hand before or
   // after filling. The left hand never releases the narrow neck.
   const free=ease(Math.max(1.55-u,u-7.61)/1.31)
   return {data:frames(c),c,i:f*stride,j:(f+1)*stride,k:phase-f,weight,free}
 }
 // A turn towards the road can interrupt a reach from any point in it.
 // During that blend solve the two sleeve lengths again. The grip and the
 // object stay in their sampled positions while the elbow finds its arc.
 const sum=(a,b,r=1)=>[a[0]+b[0]*r,a[1]+b[1]*r,a[2]+b[2]*r]
 const diff=(a,b)=>sum(a,b,-1)
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
 const unit=p=>{const r=1/(Math.sqrt(dot(p,p))||1);return [p[0]*r,p[1]*r,p[2]*r]}
 function turned(q,p){return sum(p,cross(q,sum(cross(q,p),p,q[3])),2)}
 function point(part,p=part.p){
   const a=part.id*4
   return sum(turned(rotation.subarray(a,a+4),p),offset.subarray(a,a+3))
 }
 function steer(part,source,goal,base){
   const a=part.id*4,q=rotation.subarray(a,a+4),u=unit(source),v=unit(goal)
   const axis=cross(u,v),w=1+dot(u,v)
   const r=1/(Math.hypot(...axis,w)||1),s=w*q[3]-dot(axis,q)
   const mix=sum(sum(cross(axis,q),q,w),axis,q[3])
   q[0]=mix[0]*r;q[1]=mix[1]*r;q[2]=mix[2]*r;q[3]=s*r
   offset.set(diff(base,turned(q,part.p)),a)
 }
 function adjust(upper,lower,hand,body){
   const s=point(body,upper.p),e=point(lower),h=point(hand)
   const u=diff(point(upper,lower.p),point(upper)),l=diff(point(lower,hand.p),e)
   const path=diff(h,s),d=Math.hypot(...path),axis=unit(path)
   const along=(dot(u,u)-dot(l,l)+d*d)/(2*Math.max(.001,d))
   const pole=unit(cross(cross(axis,diff(e,s)),axis))
   const bend=sum(sum(s,axis,along),pole,Math.sqrt(Math.max(0,dot(u,u)-along*along)))
   steer(upper,u,diff(bend,s),s);steer(lower,l,diff(h,bend),bend)
 }
 function sample(m,t,eye,events){
   for(const clip of m.roomplay){
     const {cue,parts,key}=clip,raw=frames(clip),stride=parts.length*7
     const elapsed=events?.[key]
     const u=events==null?cue.hero+.16*Math.sin(1.69*(t-25.75)):Math.min(cue.duration,Math.max(0,elapsed||0))
     const phase=u*clip.rate,f=Math.floor(phase),k=phase-f,i=f*stride,j=Math.min(f+1,cue.duration*clip.rate)*stride
     const side=passing(clip,events?.dromStation,u)
     for(let h=0;h<parts.length;h++){
       const {id,p,front,seed:head,slide}=parts[h],a=id*4,s=i+7*h,v=j+7*h
       let x=raw[s]+k*(raw[v]-raw[s]),y=raw[s+1]+k*(raw[v+1]-raw[s+1])
       let z=raw[s+2]+k*(raw[v+2]-raw[s+2]),w=raw[s+3]+k*(raw[v+3]-raw[s+3])
       let dx=raw[s+4]+k*(raw[v+4]-raw[s+4]),dy=raw[s+5]+k*(raw[v+5]-raw[s+5])
       let dz=raw[s+6]+k*(raw[v+6]-raw[s+6]),attention=0
       if(side){
          const index=side.c.subset.indexOf(h)
          if(index>=0){
             const a=side.i+index*7,b=side.j+index*7,r=side.data
             const read=l=>r[a+l]+side.k*(r[b+l]-r[a+l])
             const i=read(0),j=read(1),Z=read(2),W=read(3)
             const turn=front ? .34+.66*side.free:side.free
             attention=side.weight*(key==='wellLift'?turn:1)
             const v=x*i+y*j+z*Z+w*W<0?-attention:attention
             x=x*(1-attention)+i*v;y=y*(1-attention)+j*v
             z=z*(1-attention)+Z*v;w=w*(1-attention)+W*v
             // The porters and water carrier keep their main torso pose.
             // Turn the face at the moving neck, never lift it off the collar.
             if(!front||key==='clayRim'){
               dx+=attention*(read(4)-dx);dy+=attention*(read(5)-dy);dz+=attention*(read(6)-dz)
             }
          }
       }
       const r=1/Math.hypot(x,y,z,w)
       x*=r;y*=r;z*=r;w*=r
       if(front){
         // Idle eye contact attenuates as the actor turns to the handoff.
         const free=(1-attention)*(elapsed==null?1:Math.max(0,1-1.9*Math.min(u,cue.duration-u)))
         const seed=2.481*(head||id)+.478*p[0]+.316*p[1],time=t*(1+.118*Math.sin(seed))+seed
         const dx=eye[0]-p[0],dy=eye[1]-p[1],dz=eye[2]-p[2]
         const side=Math.atan2(front[0]*dy-front[1]*dx,front[0]*dx+front[1]*dy)
         const glance=Math.max(0,Math.min(1,(4-Math.hypot(dx,dy,dz))*.5))*Math.max(0,Math.min(1,(1.23-Math.abs(side))*2.4))
         const turn=.5*(free*(.15*side*glance+.058*Math.sin(time*.771))+.014*Math.sin(2.466*time))
         const nod=.5*((.008+.026*free)*Math.sin(.91*time)+.023*free*Math.max(0,Math.sin(time*2.372))**4)
         let c=Math.cos(turn),d=Math.sin(turn)
         const X=c*x-d*y,Y=c*y+d*x,Z=c*z+d*w,W=c*w-d*z
         c=Math.cos(nod);d=Math.sin(nod)/Math.hypot(front[0],front[1])
         const l=-d*front[1],b=d*front[0]
         x=c*X+l*W+b*Z;y=c*Y+b*W-l*Z;z=c*Z+l*Y-b*X;w=c*W-l*X-b*Y
       }
       rotation[a]=x;rotation[a+1]=y;rotation[a+2]=z;rotation[a+3]=w
       // Solve the world offset after interpolation around a local pivot.
       // Interpolating world offsets directly makes a wrist drift on an arc.
       const rx=y*p[2]-z*p[1]+w*p[0],ry=z*p[0]-x*p[2]+w*p[1],rz=x*p[1]-y*p[0]+w*p[2]
       offset[a]=dx/25000-2*(y*rz-z*ry)
       offset[a+1]=dy/25000-2*(z*rx-x*rz)
       offset[a+2]=dz/25000-2*(x*ry-y*rx)
       if(slide&&events!=null){
         const seed=2.481*head+.478*p[0]+.316*p[1]
         const cycle=3.82+.78*Math.sin(seed),dt=t+seed*1.71
         const u=dt-cycle*Math.round(dt/cycle)
         const blink=Math.max(0,1-Math.abs(u)/(u<0?.093:.146))
         if(blink>0){
           const idle=elapsed==null?1:Math.max(0,1-1.9*Math.min(phase/clip.rate,cue.duration-phase/clip.rate))
           const f=blink*blink*(3-2*blink)*idle*(1-attention)
           const r=y*slide[2]-z*slide[1]+w*slide[0],g=z*slide[0]-x*slide[2]+w*slide[1],b=x*slide[1]-y*slide[0]+w*slide[2]
           offset[a]+=f*(slide[0]+2*(y*b-z*g))
           offset[a+1]+=f*(slide[1]+2*(z*r-x*b))
           offset[a+2]+=f*(slide[2]+2*(x*g-y*r))
         }
       }
     }
     if(side&&key!=='baleLift'){
       let body
       for(let h=0;h<parts.length;h++){
          const part=parts[h]
          if(part.label.endsWith('.body'))body=part
          else if(part.label.endsWith('arm')&&side.c.subset.includes(h)){
             const blend=side.weight*(key==='wellLift'?side.free:1)
             if(blend>0)adjust(part,parts[h+1],parts[h+2],body)
          }
       }
     }
   }
   return {rotation,offset}
 }
 function active(gl,uniform,m,t,eye,events){
   sample(m,t,eye,events)
   gl.uniform1i(uniform.lifeType,6)
   if(uniform.neck)gl.uniform4fv(uniform.neck,rotation)
   if(uniform.lean)gl.uniform4fv(uniform.lean,offset)
 }
 return {active,cues,sample}
})()

// A single survey, indexed in real metres and shared with Blender and the foot map.
const Dromeway=(()=>{
 let track,L,speed,arrival,period,dock,release
 const bound=(n,lo=0,hi=1)=>Math.min(hi,Math.max(lo,n))
 const interp=(a,b,v)=>a+(b-a)*v
 const ease=t=>(t=bound(t),t*t*(3-2*t))
 const load=data=>{
   track=data
   if(!track)return
   L=data.m.counter;dock=data.dock;speed=data.speed;period=data.period;release=data.release
   arrival=L/speed+.55
 }
 function sample(s,u=0){
   const {path:p,step,offset,half,delta}=track
   const a=bound((s-offset)/step,0,p.length-1-1e-6),i=Math.floor(a),t=a-i
   const f=p[i],g=p[i+1]
   const xy=k=>interp(f[k],g[k],t)
   const dx=g[0]-f[0],dy=g[1]-f[1],r=u/(Math.hypot(dx,dy)||1)
   const b=bound(u/delta+half,0,half*2-1e-6),j=Math.floor(b)
   return [xy(0)+r*dy,xy(1)-r*dx,interp(xy(2+j),xy(3+j),b-j)]
 }
 function route(s,after,time,outbound=0){
    const r={sample,s,L,side:1,topZ:dock[2]+.86,after,time,outbound,hide:outbound>=27.15}
    // The north curtain is a straight walk across the quay. It is independent
    // of the animals' left turn into the stable lane.
    if(after>=1.08&&after<22.2){
       const S=(a,b,t=after)=>ease((t-a)/(b-a))
       const travel=(time,duration)=>{
          const h=.59,t=bound(time,0,duration)
          const d=t<h?t*t/(2*h):t>duration-h?duration-h-(duration-t)**2/(2*h):t-.5*h
          return 5.52*d/(duration-h)
       }
       const inbound=after<15.1
       const walk=inbound?travel(after-1.25,5.66):travel(after-16.24,5.69)
       const y=v=>inbound?6.64-v:1.12+v
       const x=v=>2.983+.327*S(1.25,5.11,y(v))
       const angle=t=>Math.PI*(1.-.5*S(6.324,7.422,t)-.5*S(15.21,16.18,t))
       const a=angle(after)
       r.buyer={inbound,walk,x,y,angle}
       if(after>=7.297){
          const push=S(12.31,13.507),pickup=S(14.138,14.823),raise=S(13.96,14.588)
          const gait=S(16.25,16.78)*(1-S(21.48,21.93))
          const bob=gait*Math.sin(4*Math.PI*walk/1.054)
          const reach=.369+.037*Math.sin(Math.PI*S(14.71,15.44))+.014*bob
          const px=interp(1.99+.294*push,x(walk)-reach*Math.sin(a),pickup)
          const py=interp(1.12,y(walk)+reach*Math.cos(a),pickup)
          const height=.98+.226*raise+.062*Math.sin(Math.PI*raise)+.014*bob
          r.bolt={p:[dock[0]+px,dock[1]+py,dock[2]+height],yaw:a,
                  pitch:1.103*push*(1-S(14.127,15.167)),roll:.044*pickup*Math.sin(Math.PI*S(14.79,15.45))}
       }
    }
    if(after>=22.2)r.sold=1
    return r
 }
 // End velocity is zero both at the counter and at the start of the departure.
 function pace(t){return t<=0?0:t<1.10?speed*t*t/2.20:speed*(t-.55)}
 function frame(time){
   if(!track)return null
   const tick=(time%period+period)%period,after=tick-arrival
   return route(L-pace(-after),after,time,Math.min(27.2,pace(after-release)))
 }
 function passing(x,y){
   if(!track)return
   const {path,offset,step}=track
   let d=Infinity,s=0
   for(let i=0;i<path.length&&offset+step*i<L;i+=3){
     let r=Math.hypot(path[i][0]-x,path[i][1]-y)
     if(r<d){d=r;s=offset+step*i}
   }
   return {d,s,time:Math.max(0,s/speed)}
 }
 return{load,frame,route,sample,passing,get period(){return period},get length(){return L},get arrival(){return arrival},get marks(){return track?.m}}
})()
if(typeof module==='object'&&module.exports)module.exports={Dromeway}
else Dromeway.load(meta.dromeway)

// 星沙南路 / D01. Travel is measured on the centre line, in metres, not clock ticks.
// World-space targets are solved once per pose. Blender samples this same function.
const OasisTrain=(()=>{
 const {sin,cos,atan2,PI,min,max,abs,hypot,sqrt,floor,acos}=Math,tau=PI*2
 const X=[1,0,0],Y=[0,1,0],Z=[0,0,1],O=[0,0,0]
 const add=(a,b,s=1)=>[a[0]+s*b[0],a[1]+s*b[1],a[2]+s*b[2]]
 const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
 const mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s]
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
 const len=a=>hypot(a[0],a[1],a[2])
 const unit=a=>mul(a,1/max(1e-9,len(a)))
 const mix=(a,b,s)=>a+(b-a)*s
 const lerp=(a,b,s)=>[mix(a[0],b[0],s),mix(a[1],b[1],s),mix(a[2],b[2],s)]
 const sat=x=>min(1,max(0,x))
 const ease=x=>sat(x)**2*(3-2*sat(x))
 const S=(a,b,t)=>ease((t-a)/(b-a))
 const wrap=a=>atan2(sin(a),cos(a))
 const turn=(a,b,t)=>a+wrap(b-a)*t
 const mixv=(a,b,s)=>unit(lerp(a,b,s))
 const ident=[X,Y,Z,O]
 const rz=(a,p=O)=>[[cos(a),sin(a),0],[-sin(a),cos(a),0],Z,p]
 const rx=a=>[X,[0,cos(a),sin(a)],[0,-sin(a),cos(a)],O]
 const ry=a=>[[cos(a),0,-sin(a)],Y,[sin(a),0,cos(a)],O]
 const vector=(m,p)=>[m[0][0]*p[0]+m[1][0]*p[1]+m[2][0]*p[2],
                     m[0][1]*p[0]+m[1][1]*p[1]+m[2][1]*p[2],
                     m[0][2]*p[0]+m[1][2]*p[1]+m[2][2]*p[2]]
 const at=(m,p)=>add(m[3],vector(m,p))
 const chain=(m,r)=>[vector(m,r[0]),vector(m,r[1]),vector(m,r[2]),at(m,r[3])]
 const orient=(yaw,pitch=0,roll=0,p=O)=>chain(chain(rz(yaw,p),rx(pitch)),ry(roll))
 const scale=(m,f)=>[mul(m[0],f),mul(m[1],f),mul(m[2],f),m[3]]
 function pivot(parent,center,swing){
    const m=chain(parent,swing)
    m[3]=sub(at(parent,center),vector(m,center))
    return m
 }
 function basis(d,right,p=O){
    let y=unit(d),z=unit(cross(right,y))
    if(len(z)<.1)z=unit(cross(abs(y[0])>.9?Z:X,y))
    return [cross(y,z),y,z,p]
 }
 function segment(a,b,right,rest,size){
    const d=sub(b,a),m=basis(d,right,a)
    return [mul(m[0],size),mul(m[1],len(d)/rest),mul(m[2],size),a]
 }
 function rig(name,p,yaw,r){
    return {name,p,yaw,r,bones:[],feet:[],sockets:{}}
 }
 function seal(q){
    const n=q.bones.length,inv=rz(-q.yaw)
    let rows=[new Float32Array(4*n),new Float32Array(4*n),new Float32Array(4*n)]
    for(let j=0;j<n;j++){
       const m=q.bones[j]||ident
       for(let k=0;k<4;k++){
           const a=vector(inv,k===3?sub(m[k],q.p):m[k])
           rows[0][4*j+k]=a[0];rows[1][4*j+k]=a[1];rows[2][4*j+k]=a[2]
       }
    }
    q.rows=rows
    delete q.bones
    return q
 }
 // Each foot keeps a physical stance target while the body crosses over it.
 // The first and final strides change length to plant all the feet at rest.
 function stride(x,end,step,phase){
    const first=(.405+phase)*step
    let a=first+floor((x-first)/step)*step,b=a+step
    if(a>end-.366*step){a-=step;b=end}
    a=max(0,a)
    if(b>end-.366*step)b=end
    const margin=min(.255*step,(b-a)*.262)
    const t=sat((x-a-margin)/max(.00001,b-a-2*margin))
    const blend=ease(t)
    return {a,b,t,blend,lift:sin(PI*t)**2,at:mix(a,b,blend)}
 }
 function floorFrame(sample,s,x,angle=0){
    const p=sample(s,x)
    const d=sub(sample(s+.082,x),sample(s-.082,x))
    const a=atan2(-d[0],d[1]),k=atan2(d[2],hypot(d[0],d[1]))
    const roll=atan2(p[2]-sample(s,x+.067)[2],.067)
    return chain(orient(a,k,roll,p),rz(angle))
 }
 function grounded(f,sample,station,lateral,h,heel,seat=0){
    function point(v){
       const m=floorFrame(sample,station(v),lateral(v),seat)
       // The full-resolution dune has individual exposed stones. In the
       // offline pass raise the start/end supports before blending the swing.
       if(sample.pad)sample.pad(m,h,seat)
       return m
    }
    let m
    if(f.t<=0||f.t>=1)m=point(f.at)
    else{
       const a=point(f.a),b=point(f.b)
       const p=lerp(a[3],b[3],f.blend)
       const actual=sample(station(f.at),lateral(f.at))[2]
       p[2]=max(p[2],actual)+h*f.lift
       const foot=basis(mixv(a[1],b[1],f.blend),mixv(a[0],b[0],f.blend),p)
       m=chain(foot,rx(-heel*sin(2*PI*f.t)*sin(PI*f.t)))
    }
    return m
 }
 function twoJoint(A,B,pole,l,r){
    const d=sub(B,A),n=unit(d),v=unit(add(pole,n,-dot(n,pole)))
    const span=len(d),x=min(span,l+r-.0001)
    const along=(l*l+x*x-r*r)/(2*max(.001,x))
    return add(add(A,n,along*span/max(.001,x)),v,sqrt(max(0,l*l-along*along)))
 }
 const lim=[[[.555,1.40],[.402,1.081],[.535,.636],[.495,.173]],
            [[-.677,1.41],[-.490,1.05],[-.795,.654],[-.712,.175]]]
 const lens=lim.map(p=>p.slice(1).map((b,i)=>hypot(b[0]-p[i][0],b[1]-p[i][1])))
 function camel(route,i){
    const {sample,time,L,after,side}=route
    const size=[1,.927,.968][i],gap=[0,3.85,7.85][i]
    const hi=route.outbound>0,dist=hi?route.outbound:route.s
    const offset=(hi?L:0)-gap
    const end=hi?1e8:L,center=offset+dist
    const move=S(.01,.53,min(dist,end-dist))
    const step=[1.77,1.649,1.718][i],seed=[.047,.306,.176][i]
    const phase=tau*(dist/step-.405-seed)
    const p=sample(center,0)
    const d=sub(sample(center+.61*size,0),sample(center-.61*size,0))
    const yaw=atan2(-d[0],d[1])
    const grade=atan2(d[2],hypot(d[0],d[1]))
    const crossfall=atan2(sample(center,-.24)[2]-sample(center,.24)[2],.48)
    const q=rig('trainDrom'+i,p,yaw,.645*size)
    const u=time*(1+.041*i)+2.54*i,breath=sin(1.46*u)
    const sway=.043*move*sin(phase-.29)+.007*sin(1.03*u)
    const bounce=move*(-.058+.019*cos(2*phase+.43))+.0045*breath
    const walk=rz(yaw,p)
    const B=q.bones
    // Pitch about the rib cage instead of about a point on the ground. A
    // forward slope otherwise translates the shoulders half a stride downhill.
    const chest=scale(rz(yaw,at(walk,[sway,0,bounce-.206*abs(grade)])),size)
    B[0]=pivot(chest,[0,0,.63],orient(.018*move*cos(phase),grade*.91-.017*move*sin(2*phase),
       .26*crossfall+.027*move*sin(phase+.26)+.006*sin(.95*u)))
    const watch=(1-move)*S(.27,1.93,after)*(1-S(6.94+i,8.36+i,after))
    const sniff=(1-move)*max(0,sin(.588*u+.81))**3
    const nod=.027*sin(u*1.15)+.038*move*sin(phase*2-.9)-.105*sniff-.083*watch
    const glance=.038*sin(.82*u)-side*watch*(i===0?.165:.074)
    B[4]=pivot(B[0],[.014,1.006,1.399],orient(glance*.54,.68*nod-.39*grade,.012*sin(.97*u)))
    B[5]=pivot(B[4],[.038,1.148,1.752],orient(glance*.55,nod*.42-.24*grade,-.013*cos(.77*u)))
    B[6]=pivot(B[5],[.10,1.485,2.332],orient(glance-.038,-.047+.44*nod+.021*sin(2.46*u)-.18*grade,.024*sin(.97*u)))
    for(const s of [-1,1]){
       const twitch=max(0,cos((2.25+.12*s)*u+1.34*s))**16
       B[s<0?3:2]=pivot(B[6],[.1+.081*s,1.411,2.418],orient(s*.09*sin(1.232*u),.16*twitch,s*(.228*twitch+.033*sin(u))))
    }
    B[1]=pivot(B[0],[-.026,-.86,1.521],ry(.103*sin(1.68*u)+.235*sin(phase+.58)*move+.42*max(0,sin(1.13*u))**8))
    B[7]=pivot(B[5],[.063,1.333,1.895],orient(0,.12*move*sin(phase*2-.45)+.022*sin(3.2*u),.19*move*sin(phase-.47)))
    q.sockets.ring=at(B[6],[.1-side*.091,1.754,2.224])
    q.sockets.tie=at(B[0],[-side*.281,-.536,1.69])
    q.sockets.cargo=chain(B[0],rz(side*PI/2,[side*.554,-.066-.044*side,1.348-.051*side+.351]))
    for(let j=0;j<4;j++){
       const h=j%2,r=j<2?1:-1
       const knee=lim[h],lengths=lens[h]
       const x=r*(h?.219:.206),toe=h?-.645:.57
       const a=8+j*4
       const f=stride(dist,end,step,(seed+(h?0:.143)+(r<0?.5:0))%1)
       const st=v=>offset+v+toe*size
       const foot=grounded(f,sample,st,()=>x*size,.146*size,.24,-r*.039)
       B[a+3]=scale(foot,size)
       q.feet.push({p:foot[3],r:.125*size,lift:f.lift})
       const root=at(B[0],[x,...knee[0]])
       const E=at(B[a+3],[0,knee[3][0]-toe,knee[3][1]])
       const n=unit(sub(E,root)),fwd=walk[1]
       const pole=unit(add(fwd,n,-dot(n,fwd)))
       const [l,b,c]=lengths
       // On a steep downhill the shoulder slides against the chest. The
       // upper two rings stay on the body and the cannon keeps its length.
       const excess=max(0,len(sub(E,root))/size-l-b-c+.009)
       const A=add(root,n,size*min(.186,excess*.893))
       const t=len(sub(E,A))/size
       const maxBend=acos(max(-1,min(1,(t*t+l*l-(b+c)**2)/(2*l*max(.01,t)))))
       const angle=(h?1:-1)*min(maxBend*.872,(h?.474:.332)+f.lift*(h?.195:.145))
       const C=add(A,add(mul(n,cos(angle)),pole,sin(angle)),l*size)
       const D=twoJoint(C,E,mul(fwd,h?-1:1),b*size,c*size)
       B[a]=segment(A,C,walk[0],l,size)
       B[a+1]=segment(C,D,walk[0],b,size)
       B[a+2]=segment(D,E,walk[0],c,size)
    }
    return q
 }
 // A quarter turn is two little repositioning steps, each lifted separately.
 // The receiver stays by the counter when the rest of the party goes offscreen.
 function actor(route,i){
    const {L,after:w,time,side}=route
    let sample=route.sample
    const lead=i===0,porter=i===1,store=i===2,buyer=i===3
    const size=[1.018,.997,.962,.983][i],u=time*(1+.07*i)+2.73*i
    const go=route.outbound>0
    const next=route.outbound||0
    const home=buyer||store||porter&&!go&&w>=0
    let dist=go?next:route.s,end=go?1e8:L
    let lane=v=>(go?L:0)+v+(lead?2.65:-1.32)
    let offset=v=>lead?-.476*side:side*(.77+(go?0:.38*S(L-1.45,L,v)))
    const greeting=S(15,4.5,L-route.s)*(1-S(19,24,w))
    const present=S(3.13,4.07,w)
    const place=S(5.83,6.77,w)
    const back=S(5.91,7.54,w)
    function face(dt=0){
       if(buyer)return route.buyer.angle(w+dt)
       if(store){
          const g=S(15,4.5,L-route.s+dt)*(1-S(19,24,w+dt))
          return -side*g*(PI-.5*PI*S(5.83,6.77,w+dt))
       }
       if(porter)return side*PI*.5*S(.82,1.58,w+dt)*(1-S(3.13,4.07,w+dt))
       return 0
    }
    if(porter&&home){
       // During the short reverse walk, each foot traverses the same support points.
       lane=v=>L-1.32+v
       offset=v=>side*(1.15+.103*present-(1-v/1.22)*.483*(w>5.85?1:0))
       end=1.22
       dist=end*S(.03,1.39,w)*(1-back)
    }
    const counterStep=t=>.108*S(5.83,6.77,t)*(1-S(19,24,t))
    if(store){lane=()=>L+1.12;offset=()=>side*(1.32+counterStep(w));dist=0;end=.001}
    if(buyer){
       const path=route.buyer,origin=route.sample(L,0)
       sample=(v,x)=>[origin[0]+x,origin[1]+v-L,origin[2]]
       lane=v=>L+path.y(v);offset=path.x
       dist=path.walk;end=5.52
    }
    const p=sample(lane(dist),offset(dist))
    const d=sub(sample(lane(dist)+.31,offset(dist)),sample(lane(dist)-.31,offset(dist)))
    const routeYaw=atan2(-d[0],d[1])
    const yaw=routeYaw+face()
    const q=rig(['trainLead','trainPorter','trainReceiver','trainBuyer'][i],p,yaw,.27*size)
    const B=q.bones
    const step=home?1.054:lead?1.226:1.146
    const shift=lead?.226:.021
    const wave=tau*(dist/step-.405-shift)
    const move=store?0:S(.002,home?.205:.36,min(dist,end-dist))
    const pressure=sin(wave)*move
    const local=rz(yaw,p)
    const get=S(1.17,1.88,w)*(1-S(2.21,2.91,w))
    const pass=S(3.81,4.63,w)*(1-S(5.24,5.94,w))
    const set=S(6.39,7.26,w)*(1-S(7.52,8.32,w))
    const lookback=S(.41,1.54,w)*(1-S(5.59,7.39,w))
    const pay=S(8.354,9.288,w)*(1-S(9.694,10.473,w))
    const inspect=S(10.087,10.635,w)*(1-S(11.281,11.931,w))
    const roll=S(11.733,12.482,w)*(1-S(13.546,14.231,w))
    const buy=S(13.032,13.87,w)*(1-S(14.177,14.929,w))
    const lean=lead?.028*move:porter?.265*get+.153*pass+.039*move:
       buyer?.461*pay+.489*buy+.036*move:.243*pass+.35*set+.516*pay+
       (.29+.281*S(12.31,13.502,w))*roll+.303*S(15.137,15.76,w)*(1-S(15.996,16.71,w))
    const yawTorso=lead?-.65*side*lookback:.043*pressure
    const pitch=-.005-.012*sin(1.47*u)-lean
    const drop=move*(-.036+.014*cos(2*wave+.14))-.016*set-.09*abs(d[2])
    const height=at(local,[.022*pressure,0,drop+.0026*sin(1.864*u)])
    B[0]=pivot(scale(rz(yaw,height),size),[0,0,.949],
               orient(yawTorso,pitch,-.022*pressure+.005*sin(1.074*u)))
    // The lower robe follows the hips rather than the upper body's large lean.
    B[6]=pivot(scale(rz(yaw,height),size),[0,0,1.018],orient(.022*pressure,-.019*pressure,-.027*pressure))
    B[6][1]=mul(B[6][1],1+.107*move)
    B[6][3]=add(B[6][3],local[1],.011*move)
    const nod=sin(4.16*u)*.012
    let glance=.089*sin(.883*u),dip=nod-.016+.036*sin(1.27*u)
    if(lead){
       glance-=side*(1.095*lookback+.34*max(0,sin(.73*u))**4)
       dip+=.052*lookback-.116*max(0,sin(4.3*w))**4*lookback
    }else if(porter){
       glance+=side*(.51*S(.11,.75,w)*(1-S(.95,1.41,w))-.277*S(2.91,3.47,w)*(1-present))
       dip+=.183*get-.331*S(2.33,3.03,w)*(1-S(4.49,5.14,w))-.139*pass
       dip-=.19*S(5.14,5.46,w)*(1-S(5.46,5.97,w))
    }else if(store){
       glance+=side*(.49*S(5.17,5.97,w)*(1-place)-.26*greeting*(1-S(3.59,4.56,w)))
       dip+=-.183*pass-.266*S(5.31,6.24,w)*(1-S(7.6,8.61,w))-.114*set
       dip-=.12*S(8.17,8.46,w)*(1-S(8.46,9.04,w))
       glance+=.316*inspect-.162*roll+.526*S(15.091,15.65,w)*(1-S(17.42,18.56,w))
       dip+=.222*pay-.521*inspect-.222*roll-.172*S(11.186,11.45,w)*(1-S(11.45,11.87,w))
       dip-=.344*S(15.253,15.742,w)*(1-S(16.92,17.63,w))
    }else{
       glance+=.31*S(5.02,5.89,w)*(1-S(6.79,7.37,w))-.166*inspect
       dip+=-.322*S(6.583,7.165,w)*(1-S(7.783,8.236,w))+.177*pay-.227*inspect
       dip-=.487*S(11.572,12.45,w)*(1-S(13.496,13.904,w))+.608*S(14.26,14.93,w)*(1-S(15.081,15.702,w))
       dip-=.196*S(14.887,15.151,w)*(1-S(15.152,15.44,w))
    }
    B[5]=pivot(B[0],[0,.008,1.451],orient(glance,dip,.023*sin(.93*u)))
    // The corners stay fixed; four rows carry the shared portrait's upper lids.
    const blink=max(0,cos(u*1.81+.55*sin(.78*u)+i))**184
    for(let j=1;j<=4;j++){
       const e=B[5]
       B[21+j]=[e[0],e[1],e[2],at(e,[0,.00292*.25*j*blink,-.0106*.25*j*blink])]
    }
    const hem=[]
    for(let k=0;k<2;k++){
       const s=k?1:-1,base=3+k
       const f=stride(dist,end,step,(shift+k*.5)%1)
       const lateral=v=>offset(v)+s*.109*size
       let foot,rise=0
       if(home){
          const dt=.187*s*side
          const angle=face(dt)
          rise=.047*min(1,abs(face(dt+.242)-face(dt-.242))*1.23)
          const right=cos(angle)*s*.109*size
          const advance=sin(angle)*s*.109*size
          const shift=porter?.103*(S(3.13,4.07,w+dt)-present):store?counterStep(w+dt)-counterStep(w):0
          foot=grounded(f,sample,v=>lane(v)+advance,v=>offset(v)+right+side*shift,.078*size,.247,angle-s*.09)
          foot[3]=add(foot[3],Z,rise)
       }else foot=grounded(f,sample,lane,lateral,.093*size,.253,-s*.09)
       B[11+k]=scale(foot,size)
       q.feet.push({p:foot[3],r:.077,lift:max(f.lift,rise/.047)})
       const hip=at(local,[s*.09*size+.012*pressure,-.018*size,.884*size+drop])
       const ap=at(B[11+k],[0,-.044,.101])
       const hp=add(hip,unit(sub(ap,hip)),max(0,len(sub(ap,hip))-.809*size))
       const kp=twoJoint(hp,ap,add(local[1],local[0],s*.055),.411*size,.401*size)
       B[base]=segment(hp,kp,local[0],.411,size)
       B[base+6]=segment(kp,ap,local[0],.401,size)
       const under=lerp(kp,ap,lead?.137:porter?.017:.219)
       hem.push(dot(sub(under,p),local[1]))
    }
    const depth=(lead?.242:porter?.211:.266)*size
    const rim=[mul(B[6][0],1.079),mul(B[6][1],1.094),B[6][2],B[6][3]]
    function skirt(j,y,up){
        B[j]=[rim[0],rim[1],rim[2],add(add(rim[3],local[1],y),Z,up)]
    }
    const front=hem.map(v=>max(.013,v+.139-.82*depth))
    const backEdge=hem.map(v=>min(-.003,v-.113+.86*depth))
    for(let k=0;k<2;k++){
       skirt(15+k,front[k],.124*front[k])
       skirt(17+k,backEdge[k],-.084*backEdge[k])
    }
    skirt(19,max(...front),.057*max(...front))
    skirt(20,min(...backEdge),-.054*min(...backEdge))
    skirt(21,.012*move,.004*pressure)
    q.sockets.eye=at(B[5],[0,.096,1.596])
    q.motion={size,move,wave,u,yaw,routeYaw}
    return q
 }
 function bundle(route,beast,porter,receiver){
    const {after:w,side,L,sample}=route
    const saddle=beast.sockets.cargo
    const y=porter.motion.routeYaw
    // A short upward tug clears the binding before the roll travels outwards.
    const tug=S(1.86,2.331,w)
    const draw=S(2.151,2.877,w)
    const lower=S(2.474,3.144,w)
    const offer=S(3.859,4.7,w)
    const take=S(5.216,5.888,w)
    const settle=S(6.571,7.297,w)
    const share=lerp(porter.p,receiver.p,.5)
    share[2]+=1.257+.014*sin(w*4.23)
    const high=add(saddle[3],Z,tug*.094)
    const held=at(rz(porter.yaw,porter.p),[0,.347,mix(1.713,1.263,lower)])
    const wait=at(rz(receiver.yaw,receiver.p),[0,.385,1.212+.028*sin(w*2.95)])
    const rest=sample(L+1.12,side*1.99).slice()
    rest[2]=(route.topZ??sample(L+1.12,side*2.18)[2]+.86)+.120
    const pass=lerp(lerp(high,held,draw),share,offer)
    let p=lerp(lerp(pass,wait,take),rest,settle)
    p[2]+=.031*sin(PI*settle)
    const twist=side*(.051*sin(PI*draw)-.037*sin(PI*offer)+.048*sin(PI*take))
    let angle=turn(porter.yaw,receiver.yaw+side*PI,S(4.7,5.193,w))+twist
    angle=turn(angle,y+side*PI/2,settle)
    let m=basis(mixv(saddle[1],rz(angle)[1],tug),mixv(saddle[0],rz(angle)[0],tug),p)
    if(w>=7.297){
        m=rz(receiver.motion.routeYaw+side*PI/2,rest)
        if(route.bolt)m=orient(route.bolt.yaw,route.bolt.pitch||0,route.bolt.roll||0,route.bolt.p)
        p=m[3]
    }
    if(route.sold>0){
       const k=1-S(0,1,route.sold)
       m=scale(m,max(.0001,k));m[3]=add(m[3],Z,-.12*(1-k));p=m[3]
    }
    const q=rig('trainBolt',p,atan2(m[0][1],m[0][0]),0)
    q.bones[0]=m
    return q
 }
 // The tied loop is the buyer's grip. The shopkeeper catches the bottom of
 // this same leather pouch, tests its weight twice, then tucks it into her sash.
 function money(route,buyer,shop){
    const w=route.after,origin=route.sample(route.L,0)
    const {wave,move}=buyer.motion
    const atDesk=(x,y,z)=>add(origin,[x,y,z])
    const lift=S(7.354,8.367,w),show=S(8.436,9.287,w)
    const take=S(9.742,10.452,w)
    const feel=(.091*sin(PI*S(10.416,10.934,w))+.051*sin(PI*S(10.963,11.424,w)))
    const set=S(11.447,12.231,w),pick=S(15.791,16.434,w),stow=S(16.473,17.168,w)
    let p=at(rz(buyer.yaw,buyer.p),[.292,.112-move*.062*sin(wave),.781+.028*move*cos(2*wave)])
    p=lerp(p,atDesk(2.676,1.389,1.146),lift)
    p=lerp(p,atDesk(2.177,1.469,1.289),show)
    p=lerp(p,atDesk(1.726,1.413,1.199+feel),take)
    p=lerp(p,atDesk(1.928,1.496,.928),set)
    p=lerp(p,atDesk(1.606,1.355,1.13),pick)
    p=lerp(p,at(shop.bones[0],[-.033,.016,.947]),stow)
    const q=rig('trainPurse',p,0,0)
    q.bones[0]=orient(.095*sin(.57*w)*(1-set),.122*move*sin(wave)*(1-lift),-.088*show*(1-set)+.61*feel,p)
    q.sockets.handle=at(q.bones[0],[0,0,.126])
    q.sockets.bottom=at(q.bones[0],[-.016-.042*set*(1-pick),0,-.071+.035*set*(1-pick)])
    return q
 }
 function arms(route,q,i,roll,purse=null){
    const {side,after:w,L}=route
    const {size,move,wave,u,yaw}=q.motion
    const B=q.bones,local=rz(yaw,q.p)
    const lead=!i,porter=i===1,shop=i===2,buyer=i===3
    const reach=porter?S(1.212,1.873,w)*(1-S(5.137,5.661,w)):S(3.674,4.658,w)*(1-S(7.372,8.02,w))
    const ready=porter?S(.691,1.289,w)*(1-S(5.639,6.442,w)):S(2.317,3.745,w)*(1-S(7.9,8.764,w))
    for(let k=0;k<2;k++){
       const s=k?1:-1
       const lift=move*s*sin(wave-.03)
       const shoulder=at(B[0],[s*.188,-.017,1.371])
       let target=at(local,[s*(.311+.007*sin(u)+.023*move)+.021*move*sin(wave),.082-lift*.193+.024*sin(2.07*u),
                           .742+.012*cos(u)+lift*lift*.058])
       let finger=unit(vector(local,[.035*s,.29-.19*lift,-1]))
       let palm=mul(local[0],-s)
       let cup=0
       // A supported roll sits against the palm. On reaching the wood the
       // hands rotate to the sides first, leaving room for the fingers.
       function cradle(weight,frame,across,theta){
          const F=frame[1],up=frame[2]
          const n=add(mul(F,sin(theta)),up,cos(theta))
          const f=add(mul(F,cos(theta)),up,-sin(theta))
          const p=add(at(frame,[across*s,0,0]),n,-.137)
          const bend=sin(PI*weight)
          target=add(add(lerp(target,p,weight),F,-.117*bend),up,.027*bend)
          finger=mixv(finger,f,S(0,.69,weight))
          palm=mixv(palm,n,S(0,.69,weight))
          cup=weight
       }
       if(lead&&s===side){
          const draw=S(.08,.96,w)*(1-S(6.81,8.29,w))
          target=at(local,[s*(.326+.044*draw),-.193-.121*draw+.020*sin(1.723*u),
                           .801+.058*draw+.026*sin(2*u)+.019*move*sin(2*wave)])
          finger=unit(vector(local,[.06*s,-.301,-1]))
          palm=unit(vector(local,[-s*.84,-.44,.16]))
       }else if(porter||shop){
          let welcome=0
          if(!porter&&s===side){
             welcome=S(7.3,2.36,L-route.s)*(1-S(.285,1.874,w))
             const greet=at(local,[s*(.327+.073*sin(5.46*u)),.255,1.492+.063*sin(4.618*u)])
             target=lerp(target,greet,welcome)
             finger=mixv(finger,unit(vector(local,[.34*s,.277,1])),welcome)
             palm=mixv(palm,local[1],welcome)
          }
          const pre=at(local,[s*(porter?.288:.199),.336,porter?1.216:1.109])
          target=lerp(target,pre,ready)
          finger=mixv(finger,unit(add(local[1],Z,.183)),ready)
          palm=mixv(palm,unit(add(Z,local[0],-.316*s)),ready)
          if(reach>0){
             const grip=porter?roll:chain(roll,rz(PI))
             const angle=porter?1.24-.707*S(2.302,2.866,w)+.616*S(4.935,5.274,w):
                      .668+.704*S(6.633,7.25,w)
             cradle(reach,grip,porter?.208:.106,angle)
          }
       }
       // All interaction points are evaluated in world space before solving
       // the two elbow triangles. Both people can therefore touch one prop.
       function touch(t,p,v,n,grip=false){
          if(t<=0)return
          if(grip){
             const f=unit(v),u=unit(cross(f,n)),z=cross(u,f)
             p=add(add(p,f,-.048*size),z,-.034*size)
          }
          target=lerp(target,p,t)
          finger=mixv(finger,unit(v),t)
          const desired=unit(n)
          const twist=max(0,-dot(palm,desired))**3*sin(PI*t)
          palm=unit(add(lerp(palm,desired,t),local[0],-s*twist))
       }
       if(purse&&buyer){
          if(s>0){
             const held=1-S(9.633,10.297,w)
             touch(held,purse.sockets.handle,add(local[1],Z,-.228),add(mul(local[0],-1),Z,-.335),true)
          }else{
             const inspect=S(7.13,7.845,w)*(1-S(8.13,8.948,w))
             touch(inspect,at(local,[-.17,.398,1.104]),add(local[1],Z,-.18),Z)
             const rest=S(8.016,8.726,w)*(1-S(11.297,11.913,w))
             touch(rest,at(local,[-.273,.446,.902+.009*cos(w*6.212)]),add(local[1],Z,-.046),mul(Z,-1))
          }
          const pre=S(12.076,13.083,w)
          touch(pre,at(local,[s*.192,.306,1.037]),add(local[1],Z,.016),Z)
          const take=S(13.091,13.946,w)
          const along=roll[0],forward=unit(cross(Z,along))
          const grip=[along,forward,cross(along,forward),roll[3]]
          const under=S(13.947,14.741,w)
          if(take>0)cradle(take,grip,.177,1.394-.817*under)
       }
       if(purse&&shop){
          if(s<0){
             const reach=S(8.374,9.324,w)*(1-S(12.238,12.854,w))
             const take=S(14.943,15.736,w)*(1-S(16.758,17.403,w))
             const tuck=S(16.324,16.826,w)
             const low=lerp(purse.sockets.bottom,at(B[0],[-.152,.176,1.011]),tuck)
             touch(reach+take,low,add(add(local[1],Z,-.128),local[0],1.94*tuck),add(Z,local[1],.246))
             if(w<9.324){
                 target[2]+=.147*sin(PI*reach)
                 target[1]+=.102*sin(PI*reach)
             }
          }else{
             const ready=S(8.11,8.876,w)*(1-S(9.94,10.468,w))
             touch(ready,at(local,[.39,.439,.898]),add(local[1],Z,-.058),mul(Z,-1))
             const palmUp=S(9.822,10.493,w)*(1-S(11.042,11.652,w))
             touch(palmUp,at(local,[.117,.327,1.135]),add(local[1],Z,.095),Z)
             const push=S(11.551,12.288,w)*(1-S(13.527,14.151,w))
             const pushPoint=add(roll[3],[-.099,-.128,.097])
             touch(push,pushPoint,add(local[1],Z,1.011),add(local[1],Z,-.971))
             target[2]+=.12*sin(PI*push)
             target[0]-=.09*sin(PI*push)
             cup=max(cup,push)
             const nod=S(14.282,14.862,w)*(1-S(15.62,16.475,w))
             touch(nod,at(local,[.242,.267,1.357]),add(local[1],Z,.874),add(Z,local[0],-.649))
          }
       }
       const right=unit(cross(finger,palm))
       // Keep the arc of a withdrawing wrist above the lip of the counter.
       if((shop||buyer)&&w>5.7&&w<18.2&&!(buyer&&s>0&&w<8.4)){
          const a=route.sample(L,0)
          const dx=abs(target[0]-a[0]-2.18),dy=abs(target[1]-a[1]-1.12)
          const guard=S(.653,.513,dx)*S(1.1,.95,dy)
          const f=finger[2],z=cross(right,finger)[2],r=abs(right[2])
          const low=max(.026+.039*r,.076*f+.031,-.093*f-.046*z+.035*r+.01,
                        -.032*f-.049*z+.052*r+.013,-.064*f+.032*r+.014)
          const edge=(route.topZ??a[2]+.86)+low*size+.002
          target[2]+=guard*max(0,edge-target[2])
       }
       const hand=scale([right,finger,cross(right,finger),target],size)
       const wrist=at(hand,[0,-.073,0])
       const close=lead&&s===side?1:buyer&&s>0?1-S(9.634,10.304,w):0
       B[26+k]=pivot(hand,[0,.031,0],rx(1.092*close))
       B[28+k]=pivot(hand,[s*.024,-.035,0],rx(-.435*cup))
       if(lead&&s===side)q.sockets.grip=at(hand,[0,.048,.034])
       const hoist=porter?S(1.226,1.685,w)*(1-S(2.463,3.036,w)):0
       const pole=vector(local,lead&&s===side?[s*.741,-.698,-.273]:
           lerp([s*(.541-.118*cup),-.875,-.643],[s*.652,.041,-1.],hoist))
       const elbow=twoJoint(shoulder,wrist,pole,.316*size,.274*size)
       B[1+k]=segment(shoulder,elbow,local[0],.316,size)
       B[7+k]=segment(elbow,wrist,local[0],.274,size)
       const bend=add(unit(B[1+k][1]),unit(B[7+k][1]))
       B[30+k]=scale(basis(bend,local[0],elbow),size)
       B[13+k]=hand
       q.sockets[k?'right':'left']=target
    }
    delete q.motion
 }
 function reins(route,animals,guide){
    const q=rig('trainLeadRope',animals[1].p,animals[1].yaw,0)
    for(let i=0;i<3;i++){
       const a=animals[i].sockets.ring,b=i?animals[i-1].sockets.tie:guide.sockets.grip
       const length=i?1.79:1.872
       const d=sub(b,a)
       const sag=.052+.248*sqrt(max(0,length*length-dot(d,d)))
       const normal=unit(cross(d,Z))
       const ripple=.021*sin(route.time*3.13+i*2.713)
       for(let k=0;k<8;k++){
          const t=k/7,f=t*(1-t)*4
          const p=add(add(lerp(a,b,t),Z,-sag*f),normal,ripple*f)
          const tangent=add(add(d,Z,-4*sag*(1-2*t)),normal,4*ripple*(1-2*t))
          q.bones[8*i+k]=basis(tangent,normal,p)
       }
    }
    return q
 }
 function stage(route,eye,quiet=false){
    const out={}
    if(!route||quiet)return out
    const v={side:1,after:-1,time:0,outbound:0,...route}
    function put(q){out[q.name]=[seal(q)]}
    const shop=actor(v,2)
    if(v.hide){
        arms({...v,after:30},shop,2,ident)
        put(shop)
        return out
    }
    const animals=[0,1,2].map(i=>camel(v,i))
    const lead=actor(v,0),porter=actor(v,1)
    const bolt=bundle(v,animals[0],porter,shop)
    const buyer=v.buyer?actor(v,3):null
    const purse=buyer?money(v,buyer,shop):null
    arms(v,lead,0,bolt.bones[0])
    arms(v,porter,1,bolt.bones[0])
    arms(v,shop,2,bolt.bones[0],purse)
    if(buyer){
       arms(v,buyer,3,bolt.bones[0],purse)
       put(buyer)
       if(v.after<17.18)put(purse)
    }
    const rope=reins(v,animals,lead)
    for(const q of animals)put(q)
    put(lead);put(porter);put(shop);put(rope)
    if(!(v.sold>=1))put(bolt)
    return out
 }
 function active(gl,u,xf){
    const rows=xf[0].rows
    gl.uniform1i(u.lifeType,5)
    gl.uniform4fv(u.neck,rows[0])
    gl.uniform4fv(u.lean,rows[1])
    gl.uniform4fv(u.movement,rows[2])
 }
 return {stage,active}
})()
if(typeof module!=='undefined'&&module.exports)module.exports={OasisTrain}


// West livery. The rebates are on the south leaf, so the north leaf clears
// the centre first and settles into the doorway last. Same pivots and cubic
// curves as stablegate.py. Input is the LOCAL delivery clock, including holds.
const StableGate=(()=>{
 const lift=(t,a,b)=>{
   const f=Math.min(1,Math.max(0,(t-a)/(b-a)))
   return f*f*(3.-2.*f)
 }
 function stage(after=-1){
    function leaf(side,start,open,close,end){
       const k=lift(after,start,open)-lift(after,close,end)
       return [{p:[-43.485,-32.19+1.884*side,4.18],
                yaw:-side*1.546*k,fire:0,feet:[]}]
    }
    return {
       stableSouth:leaf(-1,17.90,19.42,29.59,30.59),
       stableNorth:leaf( 1,17.68,19.20,29.695,30.683)
    }
 }
 return {stage}
})()
if(typeof module==='object'&&module.exports)module.exports={StableGate}

// Contact events are sampled in footfall.cjs from each IK stance, on the same
// spline as the moving group. Sand is shaded in world space, never a floating card.
function createSandTrace(gl,data){
 const N=data?.length?768:1,size=17.28,ppm=N/size,map=new Uint8Array(N*N)
 const id=gl.createTexture(),T=gl.TEXTURE_2D
 function bind(){gl.activeTexture(gl.TEXTURE14);gl.bindTexture(T,id)}
 bind()
 for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(T,key,gl.LINEAR)
 for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(T,key,gl.CLAMP_TO_EDGE)
 gl.texImage2D(T,0,gl.R8,N,N,0,gl.RED,gl.UNSIGNED_BYTE,map)
 gl.activeTexture(gl.TEXTURE0)
 const steps=data?.filter(a=>a[2]<-82.64)||[]
 let prev='',marks=0
 const off=[0,0,0]
 function update(road,eye,hidden){
    bind()
    if(!steps.length||!road||hidden||eye[1]>-68||eye[2]>24)return {rect:off,puffs:[]}
    const t=road.after+Dromeway.arrival
    const a=Math.round(eye[0]/1.44)*1.44-size/2,b=Math.round(eye[1]/1.44)*1.44-size/2
    const key=Math.floor(t*12)+'/'+a+'/'+b,fresh=prev!==key
    if(fresh){map.fill(0);marks=0;prev=key}
    const puffs=[]
    for(let hit of steps){
       const [start,x,y,z,yaw,r,i,foot]=hit
       if(start>t)break
       const age=t-start
       if(age>36)continue
       const beast=i<3
       if(age<1.92&&hypot(x-eye[0],y-eye[1],z-eye[2])<33)puffs.push({hit,age})
       if(!fresh)continue
       const u=(x-a)*ppm,v=(y-b)*ppm
       if(u<0||u>N||v<0||v>N)continue
       const strength=(1.-smooth(13,36,age))*(beast?.91:.765)
       if(strength<.02)continue
       marks++
       const rotation=yaw+(beast?(foot<2?-.04:.04):(foot?-.09:.09))
       const cs=cos(rotation)/ppm,sn=sin(rotation)/ppm
       for(let j=max(0,Math.floor(v-10));j<min(N,v+10);j++)for(let k=max(0,Math.floor(u-10));k<min(N,u+10);k++){
          const dx=k+.5-u,dy=j+.5-v
          const localX=(cs*dx+sn*dy)/r,localY=(-sn*dx+cs*dy)/r
          const noise=.044*sin(x*105+k*21.5+j*3.4)+.037*sin(y*68+j*51.2)
          let dist
          if(beast){
             const p=abs(localX)-.26-.085*localY
             dist=hypot(p/(.58-.074*localY),(localY-.072)/1.054)
             dist+=.28*smooth(.17,.83,localY)*(1.-smooth(.0,.253,abs(localX)))
          }else{
             const sole=hypot(localX/.663,(localY-.613)/.973)
             const heel=hypot(localX/.596,(localY+.827)/.648)
             dist=min(sole,heel)
          }
          const mark=(1-smooth(.518,1.16,dist+noise))*strength
          if(mark>.001)map[j*N+k]=max(map[j*N+k],Math.round(mark*255))
       }
    }
    if(fresh&&marks)gl.texSubImage2D(T,0,0,0,N,N,gl.RED,gl.UNSIGNED_BYTE,map)
    return {rect:marks?[a,b,1/size]:off,puffs,marks}
 }
 return update
}

// A small flock at the open west stair. No marker, input capture, or camera
// changes. Update even when the birds are behind the player: it can take a
// further circuit for a dove to find a quiet approach back to its perch.
const Doves=(()=>{
 const {sin,cos,atan2,hypot,min,max,sqrt,PI}=Math,tau=2*PI
 const clamp=x=>max(0,min(1,x)),mix=(a,b,u)=>a+(b-a)*u
 const ease=(a,b,t)=>{const u=clamp((t-a)/(b-a));return u*u*(3-2*u)}
 const gate=(a,b,c,d,t)=>ease(a,b,t)*(1-ease(c,d,t))
 const add=(a,b,s=1)=>[a[0]+s*b[0],a[1]+s*b[1],a[2]+s*b[2]]
 const line=(a,b,u)=>[mix(a[0],b[0],u),mix(a[1],b[1],u),mix(a[2],b[2],u)]
 const x=a=>[sin(a*.5),0,0,cos(a*.5)],y=a=>[0,sin(a*.5),0,cos(a*.5)],z=a=>[0,0,sin(a*.5),cos(a*.5)]
 const inv=q=>[-q[0],-q[1],-q[2],q[3]]
 function mul([a,b,c,d],[e,f,g,h]){
    return [d*e+a*h+b*g-c*f,d*f+b*h+c*e-a*g,d*g+c*h+a*f-b*e,d*h-a*e-b*f-c*g]
 }
 function turn([a,b,c,d],[e,f,g]){
    const u=b*g-c*f,v=c*e-a*g,w=a*f-b*e
    return [e+2*(d*u+b*w-c*v),f+2*(d*v+c*u-a*w),g+2*(d*w+a*v-b*u)]
 }
 function blend(a,b,u){
    const s=a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3]<0?-1:1
    const q=a.map((v,i)=>mix(v,s*b[i],u)),k=1/hypot(...q)
    return q.map(v=>v*k)
 }
 const state=new WeakMap(),zero=[0,0,0]
 const delays=[0,.24,.54],arrive=[0,.34,.67],period=4.32,w=tau/period,run=2.86
 const entry=(i)=>[-5.28-.42*i,-5.62+.28*i,3.84-.73*i]
 function orbit(i,elapsed){
    const a=entry(i),angle=w*elapsed,r=2.83+.13*i
    // Every circuit remains south-west of the rail; even the inner arc is
    // clear of the last stair tower and the gallery on the west side.
    return {p:[a[0]-r*sin(angle),a[1]+r*(cos(angle)-1),a[2]+.176*sin(2*angle)],
            v:[-w*r*cos(angle),-w*r*sin(angle),.352*w*cos(2*angle)]}
 }
 function curve(a,b,t,d){
    const u=clamp(t/d),h=u*u*(3-2*u),f=u*(u-1),g=6*u*(1-u)/d
    const p=add(add(line(a.p,b.p,h),a.v,d*f*(u-1)),b.v,d*f*u)
    const v=add(add(add(zero,add(b.p,a.p,-1),g),a.v,(3*u-1)*(u-1)),b.v,u*(3*u-2))
    return {p,v}
 }
 const launch={p:zero,v:[-.72,-1.69,2.31]},touch={p:zero,v:[.77,1.44,-.73]}
 function trajectory(h,i,t){
    const first=h.lift+delays[i],circle=h.circle+delays[i]
    if(t<circle){
       const start=h.abort?h.abort.at:first
       const a=h.abort?h.abort.from[i]:launch
       return curve(a,orbit(i,0),t-start,circle-start)
    }
    if(h.turn!=null&&t>=h.turn+delays[i]){
       return curve(orbit(i,period*.5),touch,t-h.turn-delays[i],run+arrive[i]-delays[i])
    }
    return orbit(i,t-circle)
 }
 function cue(e,key,age){
    if(age>=0&&age<2)e[key]=age
    else delete e[key]
 }
 function step(s,t){
    const e=s?.events
    if(!e)return
    let h=state.get(e)
    const d=hypot(s.x+5.03,s.y-35.3,(s.z-60)*1.28)
    if(!h&&d>6.83)return
    if(!h||t<h.last){
       h={last:t,alert:0,lift:null,turn:null,rest:t-.1,focus:[s.x,s.y,0]}
       state.set(e,h)
    }
    const dt=min(.24,t-h.last);h.last=t
    h.focus=line(h.focus,[s.x,s.y,0],1-Math.exp(-11*dt))
    const exposed=s.y>35.21&&s.z>58.79&&s.z<60.53
    const near=exposed&&d<2.72
    // There is room to retreat by only a few steps at the north corner.
    // A motionless visitor beyond the alarm radius also lets them settle.
    if(d>3.008&&hypot(h.focus[0]-s.x,h.focus[1]-s.y)<.041)h.calm=h.calm??t
    else h.calm=null
    const clear=!exposed||d>4.54||h.calm!=null&&t-h.calm>.88
    const alert=exposed?1-ease(2.673,3.067,d):0
    h.alert=mix(h.alert,alert,1-Math.exp(-dt*(alert>h.alert?9.32:2.2)))
    if(h.turn!=null&&t>h.turn+run+arrive[2]+.383){
       h.rest=t;h.lift=h.turn=h.abort=null
    }
    if(h.lift==null&&near&&t>=h.rest){
       h.lift=t+.404
       h.circle=h.lift+1.79;h.next=h.circle+period*.5
       h.far=null;h.turn=null;h.abort=null
    }
    if(h.lift!=null){
       if(clear)h.far=h.far??t
       else h.far=null
       if(h.turn==null&&t>=h.next){
          if(h.far!=null&&t-h.far>.62)h.turn=h.next
          else h.next+=period
       }
       // If the walker doubles back during the approach, preserve each
       // incoming tangent, bank away and rejoin the next clear circuit.
       if(h.turn!=null&&near&&t<h.turn+run-.538){
          const from=[0,1,2].map(i=>trajectory(h,i,t))
          // Keep a short sample of the old turn for the bank at the join.
          const past=[0,1,2].map(i=>trajectory(h,i,t-.103))
          h.abort={at:t,from,past};h.turn=null
          h.circle=t+2.164;h.next=h.circle+period*.5
       }
    }
    cue(e,'doveRise',h.lift==null?-1:t-h.lift)
    if(h.turn!=null&&t>=h.turn+run-.26)h.landing=h.turn+run-.26
    cue(e,'doveLand',h.landing==null?-1:t-h.landing)
 }
 const rotation=new Float32Array(4*32),offset=new Float32Array(4*32)
 function sample(m,t,eye,events){
    const spec=m.doves,h=state.get(events)
    const {body,feet,throat,head,rows}=spec
    for(let i=0;i<3;i++){
       const [home,yaw,size]=spec.birds[i],base=1+10*i,r0=z(yaw),undo=inv(r0)
       const u=h?.lift!=null?t-h.lift-delays[i]:-10
       const left=h?.turn!=null?h.turn+run+arrive[i]-t:1e5
       const air=u>=0&&left>=0,launch=ease(-.179,.016,u)*(1-ease(-.21,.008,-left))
       const open=ease(-.091,.085,u)*ease(-.245,.031,left)
       const fly=ease(.004,.314,u)*ease(.004,.42,left)
       const alert=max(h?.alert||0,ease(-.394,-.257,u)*ease(-.312,.022,left))
       const seed=2.316*i+.62,beat=sin(3.628*t+seed)
       const phase=(t+1.137+3.071*i)%(8.175+.416*i)
       const peck=(1-alert)*(gate(.31,.566,.635,.932,phase)+gate(1.061,1.24,1.29,1.54,phase))
       const preen=(1-alert)*gate(3.468,4.016,4.958,5.49,phase)
       const wash=preen*(.75+.25*sin(17.1*phase))
       const crouch=gate(-.223,-.061,-.047,.041,u)+.82*gate(-.057,.052,.095,.314,-left)
       const focus=h?.focus||eye
       const signal=atan2(home[0]-focus[0],focus[1]-home[1])-yaw
       const angleToEye=atan2(sin(signal),cos(signal))
       const glance=max(-1.16,min(1.16,angleToEye))*(1-ease(2.331,PI,Math.abs(angleToEye)))
       const rhythm=tau*((6.17+.277*i)*u+.15*sin(1.42*u))-.823
       const coast=ease(.62,1.05,u)*ease(.68,1.35,left)*ease(.38,.904,sin(2.03*u+i*.46))
       const swing=.986-.786*coast
       let yawNow=yaw,bank=0,path=zero,climb=0
       if(air||launch>0||open>0){
          const now=trajectory(h,i,t),a=trajectory(h,i,t-.103),b=trajectory(h,i,t+.103)
          if(h.abort&&t<h.abort.at+.103)
             a.v=line(h.abort.past[i].v,h.abort.from[i].v,clamp((t-h.abort.at)/.103))
          const [vx,vy,vz]=now.v
          const angle=atan2(-vx,vy)-yaw
          yawNow+=atan2(sin(angle),cos(angle))*ease(-.197,.189,u)*ease(-.162,.346,left)
          const da=atan2(-b.v[0],b.v[1])-atan2(-a.v[0],a.v[1])
          bank=max(-.722,min(.722,-atan2(atan2(sin(da),cos(da))*hypot(vx,vy),2.021)))*fly
          path=now.p;climb=atan2(vz,hypot(vx,vy))*fly
       }
       const pitch=-.278*peck-.081*preen-.116*crouch+.031*alert
          +fly*(-.181+.39*climb)+.358*launch*ease(.319,.063,left)
       const breath=.0013*(.68+.32*beat)*(1-alert)
       const height=breath-.012*crouch-.008*peck+.003*alert
            -.007*swing*cos(rhythm-.52)*fly
       const center=add(add(home,path),[0,0,body[2]*size+height])
       const torso=mul(z(yawNow),mul(x(pitch),y(bank)))
       function local(p){return add(center,turn(torso,add(p,body,-1)),size)}
       function write(j,q,p,target){
          const wq=mul(q,undo),k=4*(base+j)
          const old=add(home,turn(r0,p),size)
          rotation.set(wq,k)
          offset.set(add(target,turn(wq,old),-1),k)
       }
       const idle=1-alert
       const turnHead=idle*(1-.91*peck)*(.243*sin(2.13*t+seed)+.131*sin(.67*t+seed)+.193*beat**5)
              +(i===1?-1.98:1.96)*preen+glance*alert*(1-open)
       const nod=idle*(.045*beat+.044*sin(1.227*t+seed))
       const neck=mul(torso,mul(z(.546*turnHead),x(-1.021*peck-.49*wash+nod-.12*open+.121*alert-.443*fly)))
       const gaze=mul(neck,mul(z(.454*turnHead),x(-.275*peck-.78*wash-.014*alert-.114*open+.462*fly)))
       if(peck>.75){
          const tip=add(add(local(throat),turn(neck,add(head,throat,-1)),size),
             turn(gaze,add([0,.137,.168],head,-1)),size)
          center[2]-=(tip[2]-home[2]-.0016)*ease(.75,1,peck)
       }
       write(0,torso,body,center)
       const root=local(throat)
       write(1,neck,throat,root)
       write(2,gaze,head,add(root,turn(neck,add(head,throat,-1)),size))
       const tuck=ease(.002,.185,u)*ease(.032,.341,left)
       if(air){
          // Legs leave the coping at lift-off, before the ankle folds.
          const q=blend(r0,mul(torso,x(-1.25*tuck)),tuck)
          const pivot=add(add(home,turn(r0,feet),size),path)
          write(3,q,feet,line(pivot,local(feet),tuck))
       }else write(3,r0,feet,add(home,turn(r0,feet),size))
       for(const s of [-1,1]){
          let p=[s*rows[0][0][0],rows[0][0][1],rows[0][0][2]]
          for(let j=1;j<=3;j++){
             const [c,[az,ax,ay]]=rows[j],rest=[s*c[0],c[1],c[2]]
             const fold=mul(z(az*s),mul(x(ax),y(ay*s)))
             const a=rhythm-[0,.017,.433,.819][j]
             // Brake with a high, cupped wing and fold it over the back.
             // A last unrestricted downstroke can hit the coping on arrival.
             const phi=mix(.116+swing*cos(a)*(.664+j*.12)+.072*s*bank,
                           .91+.15*sin(a),ease(.289,.113,left))
             const back=max(0,-sin(a))
             const bend=(.047+.151*back)*(j===1?-1:1)
             const extent=[0,.078,.089,.147][j]*(1-.167*back)
             p=add(p,[s*cos(phi)*cos(bend),sin(bend),sin(phi)],extent)
             const ahead=mul(y(-s*phi),mul(x(.064+.19*sin(a)),z(s*bend)))
             const flex=blend(fold,ahead,open)
             const station=line(rest,p,open)
             if(!air)station[2]+=j*.0007*wash
             const q=mul(torso,mul(flex,inv(fold)))
             write((s<0?3:6)+j,q,rest,local(station))
          }
       }
    }
    return {rotation,offset}
 }
 function active(gl,uniform,m,t,eye,events){
    sample(m,t,eye,events)
    gl.uniform1i(uniform.lifeType,6)
    if(uniform.neck)gl.uniform4fv(uniform.neck,rotation)
    if(uniform.lean)gl.uniform4fv(uniform.lean,offset)
 }
 return {step,active,sample}
})()

// The stair's gilt pictures are small physical automata. Each moving plate
// has the same world pivot, tracks and interpolation as the Blender object.
const Marquetry=(()=>{
 const pieces=new Map()
 if(typeof meta!=='undefined')for(const {relief:q} of meta.meshes||[])if(q){
    const {floor,anchor}=q
    const g=pieces.get(floor)||{floor,anchor,id:'brass'+floor,duration:0}
    g.duration=Math.max(g.duration,q.keys.at(-1)[0])
    pieces.set(floor,g)
 }
 function sample(keys,t){
    if(t<=keys[0][0])return keys[0]
    if(t>=keys.at(-1)[0])return keys.at(-1)
    let i=0,j=keys.length-1
    while(j-i>1){
       const k=(i+j)>>1
       if(t<keys[k][0])j=k
       else i=k
    }
    const a=keys[i],b=keys[j],f=(t-a[0])/(b[0]-a[0])
    return t===a[0]?a:a.map((v,j)=>v+(b[j]-v)*f)
 }
 function active(gl,u,q,events){
    const t=events?.['brass'+q.floor]??0
    const [,dx,dz,a,sx,sz]=sample(q.keys,t)
    // Only this rigid mesh uses these two rows. They never share a draw
    // with a person, animal or animated prop.
    gl.uniform4fv(u.movement,[q.pivot[0],q.pivot[2],dx,dz,Math.cos(a),Math.sin(a),sx,sz])
 }
 function step(s,t){
    if(!s.brass&&(s.y<23.64||s.y>34.54||Math.abs(s.x)>3.45))return
    const on=/^cp_flight(\d+)$/.exec(s.a.id)
    if(!s.brass&&!on)return
    const level=on?+on[1]:-1,eye=s.zView+pavement.eye
    let front
    for(const {floor,anchor:p,duration,id} of pieces.values()){
       const start=s.brass?.[id]
       const dx=p[0]-s.x,dy=p[1]-s.y,dz=p[2]-eye
       if(start==null){
          // A return stair shares XY with the floor above. Admit an approach
          // from its own flight or from the open landing immediately above.
          if((level!==floor&&level!==floor+1)||dz>3.04||dz<-.86||Math.abs(dx)>2.91||Math.abs(dy)>6.2)continue
          const d=Math.hypot(dx,dy,dz)
          if(d>6.61)continue
          front??=basis(view).front
          if((dx*front[0]+dy*front[1]+dz*front[2])<.60*d)continue
          s.brass??={}
          s.brass[id]=t
          s.events[id+'P']=p
       }
       const age=Math.max(0,t-s.brass[id])
       if(age>=duration&&(dz>4.12||dz< -1.91||Math.abs(dy)>7.34||Math.abs(dx)>4.75)){
          delete s.events[id];delete s.events[id+'P'];delete s.brass[id]
       }else s.events[id]=Math.min(age,duration)
    }
    if(s.brass&&!Object.keys(s.brass).length)s.brass=null
 }
 // Only the optional ascent tour slows down. The player's own stride and
 // the regular route guide do not change, even on this same landing.
 function glance(s,aim){
    if(!s.brass)return 1
    for(const {floor,id,anchor:p} of pieces.values()){
       if(s.brass[id]==null||s.a.id!=='cp_flight'+String(floor).padStart(2,'0'))continue
       const dx=p[0]-s.x,dy=p[1]-s.y,d=Math.abs(dy)
       // Across a landing the radial distance increases again. Use only
       // progress along the stair so the camera never turns back to the wall.
       if(Math.abs(dx)>1.48)return 1
       const k=smooth(1.95,2.96,d)*(1-smooth(4.54,5.85,d))
       if(k>0){
          const z=s.zView+pavement.eye
          const f=Math.hypot(aim[0]-s.x,aim[1]-s.y)/Math.hypot(dx,dy)
          // Delay the turn into the next flight until the picture has passed
          // the centre of the frame. This also works in narrow portrait views.
          aim[0]=mix(aim[0],s.x+dx*f,.86*k)
          aim[1]=mix(aim[1],s.y+dy*f,.86*k)
          aim[2]=mix(aim[2],z+(p[2]-z)*f,.74*k)
          return 1-.476*k
       }
    }
    return 1
 }
 // Direct views use the actual tread. The camera is never pushed
 // through the wall to fit the full panel on a narrow phone.
 function visit(floor){
    const m=pieces.get(floor),a=footnet.byId.get('cp_flight'+String(floor).padStart(2,'0'))
    if(!m||!a)return false
    const p=m.anchor,side=floor%2?1:-1
    const aspect=board.clientWidth/Math.max(1,board.clientHeight)
    const distance=Math.max(1.96,Math.min(4.64,2.08/Math.max(aspect,.2)))
    const x=p[0],y=p[1]-distance*side,z=footnet.cell(a,x,y)
    if(z===null)return false
    walkStart(a,[x,y,z],p)
    if(window.innerWidth<=860)window.scrollTo(0,0)
    return true
 }
 return {active,step,glance,visit,pieces,sample}
})()
if(typeof module==='object'&&module.exports)module.exports={Marquetry}
// Screen-size culling for the light-weight street sets and crossing flocks.
// All the associated paths use metres and the Blender 24 fps clock.
const Habitat=(()=>{
 function flight(t){
   return meta.life.paths.map(path=>{
     const k=((t*24)%path.length+path.length)%path.length
     const a=path[Math.floor(k)],b=path[(Math.floor(k)+1)%path.length]
     const pose=lerp(a,b,k%1)
     const yaw=a[3]+atan2(sin(b[3]-a[3]),cos(b[3]-a[3]))*(k%1)
     return {p:pose.slice(0,3),yaw,move:pose.slice(4)}
   })
 }
 function candles(t,h){
   return meta.life.candles.map(path=>{
      const k=((t*12)%path.length+path.length)%path.length
      const p=lerp(path[Math.floor(k)],path[(Math.floor(k)+1)%path.length],k%1)
      return {p:[p[0],p[1]-34,p[2]+.7-22*(1-h)],yaw:p[3]}
   })
 }
 function what(g,eye,o,front){
   const m=g[0],k=m.life
   if(m.doves&&o.bake)return null
   if(k==='floatlamp')return !o.bake&&o.rise>.64&&hypot(eye[0],eye[1]+34,eye[2]-1)<30?m:null
   if(k==='skimmer')return o.bake?null:m
   if(k==='guest'&&(o.quiet||o.bake))return null
   if(k==='plant'&&o.bake)return g.at(-1)
   if(o.bake)return m
   let gap=hypot(...m.lo.map((a,j)=>max(0,a-eye[j],eye[j]-m.hi[j])))
   if(dot(sub(m.center,eye),front)<-m.radius-1.)return null
   if(k==='prop'&&gap>43)return null
   if(k==='pet'&&gap>(m.doves?29:73))return null
   if(k==='guest'&&gap>36)return null
   if(k==='plant'&&gap>48.)return g.at(-1)
   if(k==='plant'&&m.tier===-1&&gap>7.5)return g[1]
   return m
 }
 function active(gl,uniform,m,xf,t,eye,events){
   const seabird=m.life==='skimmer',guest=m.life==='guest',pet=m.life==='pet'
   if(!uniform.lifeType)return
   if(m.doves){Doves.active(gl,uniform,m,t,eye,events);return}
   if(m.roomplay){RoomPlay.active(gl,uniform,m,t,eye,events);return}
   gl.uniform1i(uniform.lifeType,seabird?1:guest?2:pet?3:m.balance?4:0)
   if(m.balance&&uniform.neck){
      const u=events==null?(t-25.75)*2*Math.PI/13.5:
        Math.max(-Math.PI,Math.min(Math.PI,((events.jug||0)-2.5)*1.14))
      const tilt=.105*(.5+.5*cos(u))**4*cos(7*u)-atan2(.037,.494)
      gl.uniform4fv(uniform.neck,[...m.balance,tilt])
   }
   if(seabird)gl.uniform4fv(uniform.movement,xf.flatMap(q=>q.move))
   else if(guest||pet){
      const A=new Float32Array(4*26),B=new Float32Array(4*26)
      if(guest)for(const head of m.gazes){
        const id=head.index,base=4*id,pt=head.point
        const seed=2.481*id+.478*pt[0]+.316*pt[1]
        const u=t*(1+.118*sin(seed))+seed
        const turn=.124*sin(u*.771)+.046*sin(2.466*u)
        const dip=.048*sin(.91*u)+.058*Math.pow(max(0,sin(u*2.372)),4)
        const v=sub(eye,pt),f=head.front
        const a=atan2(f[0]*v[1]-f[1]*v[0],f[0]*v[0]+f[1]*v[1])
        const glance=.21*(1.-smooth(1.6,4.4,hypot(...v)))*(1.-smooth(.84,1.2,abs(a)))
        A.set([...pt,turn+a*glance],base)
        B.set([...unit([-f[1],f[0],0]),dip],base)
      }
      if(guest)for(const h of m.hands||[]){
        const k=4*h.index
        A.set([...h.pivot,0],k)
        B.set([...h.axis,h.amp*sin(t*h.rate+h.phase)],k)
      }
      if(pet)movePets(m,A,B,t,eye)
      gl.uniform4fv(uniform.neck,A)
      gl.uniform4fv(uniform.lean,B)
   }
 }
 function movePets(m,A,B,t,eye){
   for(const part of meta.life.pets[m.name]||[]){
     const i=part.id*4,u=t*part.rate+part.phase
     const wiggle=part.part.includes('ear')?.17*sin(u)+.83*max(0,cos(1.3*u))**12:sin(u)
     const focus=1.-smooth(1.2,4.1,hypot(...sub(eye,part.pivot)))
     const a=part.amp*wiggle*(.921+.079*focus)
     A.set([...part.pivot,0],i)
     B.set([...part.axis,a],i)
   }
 }
 return {flight,what,active,candles}
})()
// Single WebGL 2 context, batched material attributes, one instanced draw per rigid group and pass.
const {sin,cos,atan2,PI,min,max,abs,tan,hypot,sqrt}=Math
const rad=PI/180,mix=(a,b,t)=>a+t*(b-a),clamp=(x,a=0,b=1)=>max(a,min(b,x))
const smooth=(a,b,t)=>{t=clamp((t-a)/(b-a));return t*t*(3.-2.*t)}
const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),mul=(a,v)=>a.map(x=>x*v)
const lerp=(a,b,v)=>a.map((x,i)=>mix(x,b[i],v)),dot=(a,b)=>a.reduce((u,v,i)=>u+v*b[i],0)
const unit=a=>mul(a,1/(hypot(...a)||1)),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const flipZ=a=>[a[0],a[1],-a[2]]
function rotation(v,a){return[v[0]*cos(a)-v[1]*sin(a),v[0]*sin(a)+v[1]*cos(a),v[2]]}
function toWorld(m,q){return add(m.p,rotation(q,m.yaw))}
function toCam(eye,target,fov=46){
 const d=sub(target,eye)
 return{target:[...target],dist:hypot(...d),yaw:atan2(d[0],d[1]),pitch:atan2(-d[2],hypot(d[0],d[1])),fov}
}
function basis(cam){
 const {yaw:a,pitch:b,dist:r,target:t,fov}=cam
 const x=[cos(a),-sin(a),0],y=[cos(b)*sin(a),cos(a)*cos(b),-sin(b)]
 return {eye:sub(t,mul(y,r)),right:x,front:y,up:cross(x,y),lens:1/tan(fov*.5*rad)}
}
const still={p:[0,0,0],yaw:0,fire:0}
function rigid(name,time,scene){
 if(scene.single)return [name==='scale'?{...still,p:scene.rulerBase||still.p}:still]
 if(name==='tern')return Habitat.flight(time)
 if(name==='DROM')return [{p:[5.1,-86.7,1.18165],yaw:2.25,fire:0}]
 if(name==='H3_back')return [2,3,4,5].map(i=>OasisTransit.pose('H3',i,time))
 if(name==='H3'||name==='BOAT'||name==='CAR'){
   const count=name==='H3'?2:OasisTransit.roster[name].count
   return Array.from({length:count},(_,i)=>OasisTransit.pose(name,i,time))
 }
 if(name==='FOX')return [{p:[1.52,-88.89,1.50225],yaw:2.41,fire:0}]
 if(name==='petal_lamp')return Habitat.candles(time,scene.rise)
 if(name==='TEMPLE'||name==='wicks_lip')return [{p:[0,-34,.7-22.*(1.-scene.rise)],yaw:0,fire:0}]
 return [still]
}
function rotateOrrery(t){
 const a=t*.084,p=[0,55,65.05]
 return [{p:sub(p,rotation(p,a)),yaw:a,fire:0}]
}
// Decode directly to bytes. Array.from on an entire 3D world constructs
// a large intermediate array of per-character values on some engines.
async function unpackIsland(text){
 let compressed
 if(text instanceof Uint8Array)compressed=text
 else if(typeof Uint8Array.fromBase64==='function')compressed=Uint8Array.fromBase64(text)
 else{
    const binary=atob(text)
    compressed=new Uint8Array(binary.length)
    for(let i=0;i<binary.length;i++)compressed[i]=binary.charCodeAt(i)
 }
 const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate'))
 return new Response(stream).arrayBuffer()
}
// A single mesh can span an entire district. A nearby wall may fill the
// view while thousands of paving and dune faces are behind the camera.
// Cull consecutive index ranges without changing the original triangle
// order, normals, shadows, or the number of draw calls.
function districtBlocks(m,bytes,offset,ibo){
 if(m.tri<1024||m.life||m.anim||m.mirror||m.alpha||m.wellRef||
    !/^(sand|rose|citadel|garden|canopy|D[0-4]|Pass|Court|Quay|lakework|PAD|wire|gate|loggia)$/.test(m.name))return null
 const span=48*3,p=new Float32Array(bytes,offset,m.n*6)
 const ix=new Uint32Array(bytes,offset+m.n*24,m.tri*3).slice()
 const groups=Math.ceil(ix.length/span)
 const boxes=new Float32Array(groups*6)
 for(let i=0,j=0;i<ix.length;i+=span,j+=6){
    let x=Infinity,y=x,z=x,X=-x,Y=X,Z=X
    const end=min(i+span,ix.length)
    for(let k=i;k<end;k++){
       const v=ix[k]*6,a=p[v],b=p[v+1],c=p[v+2]
       x=min(x,a);y=min(y,b);z=min(z,c)
       X=max(X,a);Y=max(Y,b);Z=max(Z,c)
    }
    boxes[j]=x;boxes[j+1]=y;boxes[j+2]=z
    boxes[j+3]=X;boxes[j+4]=Y;boxes[j+5]=Z
 }
 return {ibo,ix,span,boxes,on:new Uint8Array(groups),dirty:true}
}
function blockCount(blocks,planes){
 const {on,span,boxes,ix}=blocks
 let size=0
 for(let i=0,j=0;i<on.length;i++,j+=6){
    let show=1
    for(let k=0;k<planes.length;k++){
       const n=planes[k]
       if(n[0]*boxes[j+n[4]]+n[1]*boxes[j+n[5]]+n[2]*boxes[j+n[6]]<n[3]){show=0;break}
    }
    if(show!==on[i]){blocks.dirty=true;on[i]=show}
    if(show)size+=min(span,ix.length-i*span)
 }
 return size/3
}
function bindBlocks(gl,blocks,count){
 const {on,span,ix}=blocks
 if(!blocks.buffer){
   blocks.buffer=gl.createBuffer()
   blocks.list=new Uint32Array(ix.length)
 }
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,blocks.buffer)
 if(!blocks.dirty)return
 let at=0
 for(let j=0;j<on.length;){
    if(!on[j]){j++;continue}
    const begin=j*span
    while(j<on.length&&on[j])j++
    const end=min(j*span,ix.length)
    blocks.list.set(ix.subarray(begin,end),at);at+=end-begin
 }
 gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,blocks.list,gl.DYNAMIC_DRAW,0,count*3)
 blocks.dirty=false
}
function loadMesh(gl,manifest,bytes){
 let start=0
 const out=manifest.map(entry=>{
   const {n,tri,lo,hi}=entry
   const vao=gl.createVertexArray();gl.bindVertexArray(vao)
   const vbo=gl.createBuffer(),ibo=gl.createBuffer()
   const blocks=entry.family!=null?districtBlocks(entry,bytes,start,ibo):null
   gl.bindBuffer(gl.ARRAY_BUFFER,vbo)
   gl.bufferData(gl.ARRAY_BUFFER,new Uint8Array(bytes,start,n*24),gl.STATIC_DRAW);start+=n*24
   gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ibo)
   gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(bytes,start,tri*3),gl.STATIC_DRAW);start+=tri*12
   for(const [i,size,type,offset] of [[0,3,gl.FLOAT,0],[1,4,gl.BYTE,12],[2,4,gl.UNSIGNED_BYTE,16],[3,4,gl.UNSIGNED_BYTE,20]]){
     gl.enableVertexAttribArray(i)
     gl.vertexAttribPointer(i,size,type,i>0,24,offset)
   }
   gl.bindVertexArray(null)
   return {...entry,vao,blocks,center:lerp(lo,hi,.5),radius:hypot(...sub(hi,lo))*.5}
 })
 if(start!==bytes.byteLength)throw Error('模型长度与清单不符')
 return out
}
async function oasisGraphics(canvas,manifest,blob,progress=()=>{}){
 const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true,powerPreference:'high-performance',depth:true})
 if(!gl)throw Error('请使用启用了 WebGL 2 的浏览器')
 const F=gl.FRAMEBUFFER,T=gl.TEXTURE_2D
 const parallel=gl.getExtension('KHR_parallel_shader_compile')
 const cache=new Map()
 function shader(src,type){
    if(cache.has(src))return cache.get(src)
    const s=gl.createShader(type)
    gl.shaderSource(s,src);gl.compileShader(s);cache.set(src,s)
    return s
 }
 function link(v,f){
   const id=gl.createProgram()
   gl.attachShader(id,shader(v,gl.VERTEX_SHADER));gl.attachShader(id,shader(f,gl.FRAGMENT_SHADER))
   gl.linkProgram(id)
   return {id,loc:{}}
 }
 const sky=link(screenV,skies),model=link(geomV,mainF),depth=link(geomV,shadowF),post=link(screenV,postF)
 const programs=[sky,model,depth,post]
 // Let the driver compile lighting and shadow programs while the browser
 // unpacks the geometry. Reading a compile status early forces a GPU wait.
 async function shadersReady(){
   if(parallel){
      while(programs.some(p=>!gl.getProgramParameter(p.id,parallel.COMPLETION_STATUS_KHR))){
         if(gl.isContextLost())throw Error('图形设备暂时不可用，请刷新页面。')
         await new Promise(done=>setTimeout(done,16))
      }
   }
   for(const {id,loc}of programs){
      if(!gl.getProgramParameter(id,gl.LINK_STATUS)){
         const errors=gl.getAttachedShaders(id).map(s=>gl.getShaderInfoLog(s)).filter(Boolean)
         throw Error([...errors,gl.getProgramInfoLog(id)].filter(Boolean).join(' / ')||'图形程序载入失败')
      }
      const n=gl.getProgramParameter(id,gl.ACTIVE_UNIFORMS)
      for(let j=0;j<n;j++){
         const key=gl.getActiveUniform(id,j).name
         loc[key.replace('[0]','')]=gl.getUniformLocation(id,key)
      }
   }
   for(const s of cache.values())gl.deleteShader(s)
   cache.clear()
 }
 const [cw,ch,hmap]=meta.depth
 progress(.24,'正在铺设驼道和石阶')
 const images=meta.maps.map(async jpeg=>{
    const im=new Image()
    im.src='data:image/jpeg;base64,'+jpeg
    await im.decode()
    return im
 })
 const [geometry,textures,heights]=await Promise.all([
    unpackIsland(blob).then(buf=>{progress(.49,'正在点亮廊灯');return buf}),
    Promise.all(images),unpackIsland(hmap),shadersReady()
 ])
 progress(.62,'正在布置绿洲和人群')
 const spray=manifest.some(v=>v.name==='Court')?OasisSpray.init(gl):null
 const trace=createSandTrace(gl,meta.steps)
 const meshes=loadMesh(gl,manifest,geometry)
 const grouped=new Map(),mirrors=new Map(),wellRefs=new Map()
 for(const m of meshes){
    if(m.wellRef){wellRefs.set(m.wellRef,m);continue}
    if(m.mirror){mirrors.set(m.family,m);continue}
    let k=m.family??m
    if(!grouped.has(k))grouped.set(k,[])
    if(m.borrowClip)m.roomplay=grouped.get(k)[0].roomplay
    grouped.get(k).push(m)
 }
 const all=[...grouped.values()]
 const history={grades:new Map(),plans:new Map()}
 // Each series verifies the mesh name and every tier before using a filmed
 // setup. A changed asset automatically falls back to normal live selection.
 if(meta.shotLevels)for(const g of all){
    const m=g[0],id=m.family
    if(g.length>1&&meta.shotLevels.families[id]===detailKey(g))history.plans.set(g,id)
 }
 function tex(depth=false,compare=false){
   let id=gl.createTexture();gl.bindTexture(T,id)
   const method=depth&&!compare?gl.NEAREST:gl.LINEAR
   gl.texParameteri(T,gl.TEXTURE_MIN_FILTER,method);gl.texParameteri(T,gl.TEXTURE_MAG_FILTER,method)
   gl.texParameteri(T,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(T,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
   if(compare){
     gl.texParameteri(T,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE)
     gl.texParameteri(T,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL)
   }
   return id
 }
 function layer(d=false){
   const f=gl.createFramebuffer(),z=tex(true,d),color=d?null:tex()
   function size(w,h){
     gl.bindFramebuffer(F,f);gl.bindTexture(T,z)
     gl.texImage2D(T,0,gl.DEPTH_COMPONENT24,w,h,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null)
     gl.framebufferTexture2D(F,gl.DEPTH_ATTACHMENT,T,z,0)
     if(d){gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE)}
     else{
       gl.bindTexture(T,color);gl.texImage2D(T,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
       gl.framebufferTexture2D(F,gl.COLOR_ATTACHMENT0,T,color,0)
     }
     if(gl.checkFramebufferStatus(F)!==gl.FRAMEBUFFER_COMPLETE)throw Error('离屏画面分配失败')
     gl.bindFramebuffer(F,null);gl.bindTexture(T,null)
   }
   return{f,z,color,size}
 }
 const shine=layer(true),mirror=layer(),screen=layer(),actorsDepth=layer(true),basinFrame=layer()
 let cap=min(gl.getParameter(gl.MAX_TEXTURE_SIZE),3072)
 const shadowSize=mirrors.size?min(cap,1024):cap
 shine.size(shadowSize,shadowSize)
 const actorsSize=mirrors.size?min(cap,matchMedia('(pointer:coarse)').matches?640:1280):1
 actorsDepth.size(actorsSize,actorsSize)
 let W=0,H=0,RW=0,RH=0,BW=0,BH=0,keyPrev='',dirty=true
 function bindTex(unit,tex){gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(T,tex)}
 // Packaged photographs of stone and sand require no origin permissions or network.
 textures.forEach((im,k)=>{
   bindTex(k+4,gl.createTexture())
   gl.texImage2D(T,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im)
   gl.texParameteri(T,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
   gl.texParameteri(T,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
   gl.texParameteri(T,gl.TEXTURE_WRAP_S,gl.REPEAT)
   gl.texParameteri(T,gl.TEXTURE_WRAP_T,gl.REPEAT)
   gl.generateMipmap(T)
 })
 const contour=new Uint8Array(heights)
 if(contour.length!==cw*ch)throw Error('岸线高程数据维度异常')
 gl.activeTexture(gl.TEXTURE9);tex()
 gl.pixelStorei(gl.UNPACK_ALIGNMENT,1)
 gl.texImage2D(T,0,gl.R8,cw,ch,0,gl.RED,gl.UNSIGNED_BYTE,contour)
 gl.pixelStorei(gl.UNPACK_ALIGNMENT,4)
 gl.activeTexture(gl.TEXTURE0)

 // Fixed light directions get their own static depth texture. Build one per frame once.
 // Only the small, rising island changes its shadow in the live pass.
 const sealed=[],sunCost=[]
 const handheld=matchMedia('(pointer:coarse)').matches||(navigator.deviceMemory||8)<5
 const lightSizes=handheld?[1792,1792,1280,1024]:[3072,3072,2304,1536]
 const matrix=(sx,sy,sun)=>[...mul(sx,1/126),...mul(sy,1/126),...mul(sun,-1/244)]
 async function warm(tones){
   if(sealed.length||!mirrors.size)return
   for(let j=0;j<tones.length;j++){
     await new Promise(requestAnimationFrame)
     progress(.72+.076*j,'正在校准四种天光　'+(j+1)+' / '+tones.length)
     const dim=min(cap,lightSizes[j])
     const depthMap=layer(true)
     depthMap.size(dim,dim)
     const boot={state:tones[j],rain:0,rise:0,palette:0,quiet:true,bake:{dim,depthMap}}
     const bill=draw(toCam([0,-172,38],[0,8,28]),22,boot)
     sunCost.push(bill.tris)
   }
   await new Promise(requestAnimationFrame)
 }
 function lights(s){
    // Overlapping day directions are dissolved in linear shadow space.
    const rain=min(s[0]/.3,s[1]/.41,s[2]/.29)
    const weights=[s[0]-.3*rain,s[1]-.41*rain,s[2]-.29*rain,rain]
    const [a,b]=[0,1,2,3].sort((i,j)=>weights[j]-weights[i])
    return [sealed[a],sealed[b],weights[b]/max(.000001,weights[a]+weights[b])]
 }
 // The visible water need not be an 84 m sphere. Reject footprints above
 // the horizon, behind the eye or entirely on the other side of a tiled bank.
 const basins=[]
 if(mirrors.size)for(let j=0;j<ch;j+=32)for(let i=0;i<cw;i+=32){
   let open=false
   for(let y=j;y<min(ch,j+32)&&!open;y++)for(let x=i;x<min(cw,i+32);x++){
     if(contour[y*cw+x]<237){open=true;break}
   }
   if(open)basins.push([168*(i+16)/cw-84,105*(j+16)/ch-99,0])
 }
 function seesLake(b,aspect){
   const x=aspect/b.lens,y=1/b.lens
   const planes=[b.front,add(b.right,mul(b.front,x)),sub(mul(b.front,x),b.right),
                 add(b.up,mul(b.front,y)),sub(mul(b.front,y),b.up)]
   return basins.some(p=>{
      const v=sub(p,b.eye)
      return planes.every(q=>dot(q,v)+4.81*(abs(q[0])+abs(q[1]))>=-.09)
   })
 }
 function draw(cam,t,o){
   const scaling=min(o.scale||1.7,max(window.devicePixelRatio||1.,1.42),sqrt(4100000/(canvas.clientWidth*canvas.clientHeight)))
   let w=max(1,Math.round(canvas.clientWidth*scaling)),h=max(1,Math.round(canvas.clientHeight*scaling))
   if(w!==W||h!==H){
     canvas.width=W=w;canvas.height=H=h;RW=Math.ceil(w*.675);RH=Math.ceil(h*.675)
     BW=Math.ceil(w*.448);BH=Math.ceil(h*.448)
     screen.size(w,h);mirror.size(RW,RH);basinFrame.size(BW,BH);dirty=true
   }
   const [day,eve,night]=o.state
   const b=basis(cam),B={eye:flipZ(b.eye),front:flipZ(b.front),up:flipZ(b.up),right:flipZ(b.right),lens:b.lens}
   const sun=unit([-.41*day-.818*eve+.373*night,-.49*day-.351*eve-.471*night,.775*day+.296*eve+.603*night])
   const sx=unit(cross(sun,[0,0,1])),sy=cross(sx,sun),focus=o.single?o.center:[0,0,33]
   const key=sun.map(a=>Math.round(400*a)).join('/')+':'+o.rise.toFixed(2)+':'+(o.layer||0)+':'+(o.active||'')+':'+(o.ruler?1:0)
   const population=Caravan.stage(t,b.eye,o)
   let shopCurtain=0.,road=null
   if(!o.quiet&&!o.bake&&!o.single&&meta.dromeway&&(!o.observer||!QuayYield.hidden(o.observer))){
     road=o.road||o.observer?.road||Dromeway.frame(t)
     const a=road.after
     shopCurtain=smooth(1.22,2.03,a)*(1.-smooth(2.76,3.53,a))+smooth(19.79,20.58,a)*(1.-smooth(21.57,22.07,a))
     const q=road.sample(road.s+road.outbound)
     if(hypot(...sub(q,b.eye))<126||hypot(...sub(meta.dromeway.dock,b.eye))<112){
       const train=OasisTrain.stage(road,b.eye)
       Object.assign(population,train)
       if(o.observer)o.observer.train=Object.values(train).flat()
     }else if(o.observer)o.observer.train=[]
   }
   if(meta.dromeway)Object.assign(population,StableGate.stage(road?.after))
   const tracks=trace(road,b.eye,o.quiet||o.bake||o.single)
   const cached=!o.single&&!o.bake&&sealed.length===4
   const moving=cached&&o.rise>.168
   const turn=matrix(sx,sy,sun)
   const [A,D,fade]=cached?lights(o.state):[{turn,depthMap:shine},{turn,depthMap:shine},0]
   const balance=!!o.single||cached&&seesLake(b,w/h)
   // This conservative south-facing set is already ordered in the mirror's
   // index buffer. Budget it upfront so a passing caravan cannot change the
   // model of the city behind it. The waterline and boats stay intact.
   const southMirror=balance&&cached&&b.eye[1]<-83.&&b.eye[1]>-157.&&
      abs(b.eye[0])<20.&&b.eye[2]<15.5
   let limit=218400
   const reflection=[]
   if(cached){
     if(moving)limit-=8600
     if(balance)for(let m of mirrors.values()){
       if(m.name==='TEMPLE'&&!moving)continue
       const instances=rigid(m.name,t,o).filter(q=>{
          const p=toWorld(q,m.center)
          return p[2]+m.radius>.01&&inView(p,m.radius,B)
       })
       if(instances.length){
          reflection.push([m,instances])
          limit-=(southMirror&&m.southCount||m.tri)*instances.length
       }
     }
   }
   // Choose the nearest visible water plane. Reproject a fresh, room-scale
   // mirror every frame so that the openings stay fixed as the visitor moves.
   let basin=null
   if(cached){
     let best=Infinity
     const channelX=clamp(b.eye[0]+b.front[0]*4,11.9,107.9)
     for(const v of [
       ['bath',59,-14,33.83,4.36],['court',0,-4.95,4.58,2.24],
       ['steps',0,-17.3,.74,1.63],['garden',34.32,5.53,34.31,3.42],
       ['garden',33.73,10.02,36.31,2.51],['well',36,31.15,53.99,2.72],
       ['well',36,24.35,52.02,4.46],['river',channelX,16.33,48.38,5.8]
     ]){
       const [k,x,y,z,r]=v,p=[x,y,z],m=wellRefs.get(k)
       if(!m||b.eye[2]<z+.01||!inView(p,r,b))continue
       const rel=sub(p,b.eye),d=hypot(...rel)
       const score=d*(1.27-.64*dot(b.front,unit(rel)))/Math.sqrt(r)
       if(d>30+r||score>best)continue
       best=score
       basin={m,z,cam:{...B,eye:[b.eye[0],b.eye[1],z*2-b.eye[2]]}}
     }
     if(basin)limit-=basin.m.tri
   }
   // A second, tightly framed light map for moving feet, pack saddles, and nearby guests.
   // Unlike static contact decals the silhouettes follow both the pose and the dune grade.
   const passing=[]
   let poolCentre=add(b.eye,mul(b.front,7.2))
   const train=population.trainDrom1?.[0]
   if(train&&hypot(...sub(train.p,b.eye))<71&&dot(sub(train.p,b.eye),b.front)>-3.5)
      poolCentre=add(train.p,[0,0,1.])
   const localCentre=poolCentre.map(v=>Math.round(v*2)/2)
   let mobileCost=0
   if(cached){
      for(const g of all){
         const m=g.at(-1)
         let xf
         if(m.life==='train'||m.anim==='worker'||m.anim==='wayfarer'||m.anim==='stableGate'){
            if(m.name==='trainLeadRope'||m.name==='distant')continue
            xf=population[m.name]?.filter(q=>hypot(...sub(q.p,localCentre))<17.5)
         }else if((m.life==='guest'&&!o.quiet||m.life==='pet')&&!m.alpha){
            if(hypot(...sub(m.center,localCentre))>14+m.radius)continue
            xf=[still]
         }
         if(!xf?.length)continue
         const cost=m.tri*xf.length
         if(m.life!=='train'&&mobileCost+cost>10100)continue
         passing.push([m,xf]);mobileCost+=cost
      }
      limit-=mobileCost
   }
   const handShadow=passing.length>0
   // Reflections can include the shore behind the camera. They have their own
   // culling list, so invisible rooms no longer cost the nearest visitor an LOD.
   const transforms={},countVisible=new Map(),frameVisible=new Map()
   const frustum=[b.front]
   for(const [dir,d]of [[b.right,w/h/b.lens],[b.up,1/b.lens]])
      for(const sign of [-1,1])frustum.push(unit(add(mul(b.front,d),mul(dir,sign))))
   function hits(m,q){
      if(m.relief)return inView(m.relief.anchor,1.46,b)
      if(m.life==='train')return inView(add(q.p,[0,0,.98]),m.name==='trainLeadRope'?9.5:2.78,b)
      const p=toWorld(q,m.center)
      if(!inView(p,m.radius+.42,b))return false
      if(m.anim||m.life||q.yaw!==0)return true
      const v=sub(p,b.eye),size=mul(sub(m.hi,m.lo),.5)
      return frustum.every(n=>dot(v,n)+size[0]*abs(n[0])+size[1]*abs(n[1])+size[2]*abs(n[2])>=-.48)
   }
   const mainSet=all.filter(g=>{
      const m=g[0],tag=m.family??m
      // Keep the base and shadow caster, but spend no draw budget on the
      // inlaid top while the observer is below this solid floor.
      if(cached&&m.topOnly&&b.eye[2]<m.lo[2]-.01)return false
      if(m.relief&&(!cached||abs(m.relief.anchor[2]-b.eye[2])>8.4||abs(m.relief.anchor[1]-b.eye[1])>15.6||abs(b.eye[0])>12.5))return false
      if(!(m.name in transforms))transforms[m.name]=population[m.name]||((m.anim==='wayfarer'||m.anim==='worker'||m.life==='train')?[]:rigid(m.name,t,o))
      if(!cached)return true
      const xf=m.anim==='orrery'?rotateOrrery(t):transforms[m.name]
      const shown=xf.filter(q=>g.some(a=>hits(a,q)))
      frameVisible.set(tag,shown)
      countVisible.set(tag,shown.length)
      return shown.length>0||moving&&m.name==='TEMPLE'
   })
   // The same padded planes feed accounting and drawing. The largest
   // vertex motion here is the market curtain (under 0.60 metres).
   const clipped=cached&&!cam.take&&!o.measureLevels?new Map():null
   if(clipped){
      const planes=frustum.map(n=>[...n,dot(n,b.eye)-.83,n[0]<0?0:3,n[1]<0?1:4,n[2]<0?2:5])
      for(const g of mainSet)for(const m of g)if(m.blocks)clipped.set(m,blockCount(m.blocks,planes))
   }
   const choice=chooseGeometry(mainSet,b.eye,cam,o,population,limit,cached?countVisible:null,frameVisible,cached?history:null,w/h,clipped)
   const groundContacts=Object.values(population).flat().flatMap(q=>q.feet?q.feet.map(v=>({...v,sole:true})):[q]).concat(o.quiet||o.single?[]:meta.life.guests,meta.life?.animals||[]).sort((a,c)=>hypot(...sub(a.p,b.eye))-hypot(...sub(c.p,b.eye))).slice(0,22)
   const centres=groundContacts.flatMap(q=>[...q.p,q.sole?2.82:1])
   const shadowKey=key
   const [performer,heat]=o.event||[-1,0]
   const cue=(performer>=0&&performer<8&&heat>0)?meta.cast.residents[performer]:null
   const palm=cue?meta.cast.rigs[performer].props:null
   // Recover the moving palm from the very same two bends used by the vertex stage.
   let propPoint=[0,0,0]
   const pose=population['resident'+performer]?.[0]
   if(palm&&pose){
     let v=[...(palm.mode==='grip'?palm.gripR:palm.palmR)]
     const [focus,walk,greet,seed]=pose.move,u=t*(1.483+.124*sin(seed))+seed
     const aim=heat*greet*([.074,0,0,0,.189,0,0,.084][performer]||0)
     const lift=.127*(greet+walk*(.31+.19*cos(.872*u)))+.014*sin(u*.471)+aim
     const tilt=heat*greet*([0,-.276,.192*sin(11*u),0,0,-.384,-.216,0][performer]||0)
     function bend(j,angle){
       const q=meta.cast.rigs[performer].pivot[j],a=cos(angle),b=sin(angle),y=v[1]-q[1],z=v[2]-q[2]
       v[1]=q[1]+a*y-b*z;v[2]=q[2]+b*y+a*z
     }
     bend(8,-.66*lift+.049*greet*sin(2.022*u)+tilt+aim*.486);bend(2,lift)
     propPoint=toWorld(pose,v)
   }
   const loc=[performer,heat]
   const stats={draws:0,tris:0,scene:0,visible:0,shadow:0,reflected:0,people:0,actors:[],far:0}
   stats.near=[...new Set(choice.filter(m=>m.tier===-1).map(m=>m.name))]
   const tables=[[],[],reflection,passing,basin?[[basin.m,[still]]]:[]]
   stats.water=basin?.m.wellRef||null
   stats.tracks=tracks.marks||0
   stats.mobileCost=mobileCost
   stats.quay=choice.filter(q=>q.name==='Quay'||q.name==='TEMPLE').map(q=>[q.family,q.tier,q.tri])
   function inView(p,r,c){
     const q=sub(p,c.eye),z=dot(q,c.front),ratio=w/h
     if(z< -r||z>1398+r)return false
     return abs(dot(q,c.right))<=z*ratio/c.lens+r*hypot(1,ratio/c.lens)&&abs(dot(q,c.up))<=z/c.lens+r*hypot(1,1/c.lens)
   }
   for(const m of choice){
     if(o.single&&o.active&&m.name!==o.active&&m.name!=='scale'&&m.name!=='plinth'&&m.name!=='lake')continue
     if(m.name==='scale'&&!o.ruler)continue
     if(m.name==='TEMPLE'&&!o.single&&o.rise<.168)continue
     if(m.name==='lake'&&o.single&&!o.lake)continue
     const xf=m.anim==='orrery'?rotateOrrery(t):transforms[m.name]
     const visible=[[],[],[]]
     const actor=m.anim==='wayfarer'||m.anim==='worker'
     const dynamic=['CAR','H3','H3_back','BOAT','tern'].includes(m.name)||actor||m.anim==='stableGate'||m.anim==='relief'||m.name==='Drape'||m.life==='train'||m.life==='guest'||m.life==='floatlamp'
     stats.scene+=m.tri*xf.length
     for(const q of xf){
       const p=toWorld(q,m.center)
       const train=m.life==='train'
       if(cached?(m.anim==='orrery'?countVisible.get(m.family??m)>0:frameVisible.get(m.family??m).includes(q)):inView(p,m.radius,b)){
         visible[0].push(q)
         if(actor){stats.people++;if(m.name==='distant')stats.far++;if(m.person!=null)stats.actors.push(m.person)}
       }
       if(!m.alpha&&(!dynamic||o.single)&&m.anim!=='orrery'&&m.name!=='horizon'&&m.name!=='lake'&&m.name!=='sand'&&(!cached||moving&&m.name==='TEMPLE'))visible[1].push(q)
       if(o.single&&m.name!=='lake'&&p[2]+m.radius>.01&&inView(p,m.radius,B))visible[2].push(q)
     }
     for(let i=0;i<3;i++)if(visible[i].length){
        // The mirror and the baked shadow use a coarser surface than the hero pass.
        let lod=grouped.get(m.family)
        let display=i>0&&lod?lod.findLast(q=>q.tier<=2)||lod.at(-1):m
        tables[i].push([display,visible[i]])
     }
   }
   const lake=balance&&tables[0].some(([m])=>m.name==='lake')
   stats.mirror=lake;stats.warm=sunCost;stats.southMirror=!!southMirror
   stats.life=tables[0].filter(([m])=>m.life).map(([m,v])=>m.name+':'+(m.gazes?.length||v.length))
   stats.people+=tables[0].reduce((n,[m])=>n+(m.gazes?.length||(/^train(Lead|Porter|Receiver|Buyer)$/.test(m.name)?1:0)),0)
   function use(prog,mode,c){
     const {id,loc:u}=prog
     gl.useProgram(id)
     const liveShadow=mode===1&&moving||mode===3
     for(let [name,v] of Object.entries({eye:c.eye,up:c.up,right:c.right,front:c.front,sun,sx,sy,guestFocus:localCentre,focus:mode===3?localCentre:liveShadow?[0,-34,8]:focus}))if(u[name])gl.uniform3fv(u[name],v)
     if(u.matrixA)gl.uniformMatrix3fv(u.matrixA,false,A.turn)
     if(u.matrixB)gl.uniformMatrix3fv(u.matrixB,false,D.turn)
     for(let [name,v] of Object.entries({shopCurtain,poolLevel:basin?.z??-120,guestSun:handShadow?1:0,focalPlane:o.portrait?cam.dist:0,fadeShade:fade,moving:moving?1:0,localSun:liveShadow?1:0,time:t,aspect:w/h,lens:c.lens,wet:o.rain,dream:o.rise,showcase:o.single?1:0}))if(u[name])gl.uniform1f(u[name],v)
     for(let [name,v] of Object.entries({palette:o.palette,pass:mode===3?1:mode,guestShade:12,poolImage:13,shade:0,shadeNext:10,movingShade:11,refl:1,beauty:2,zBuffer:3,cliffMap:4,stoneMap:5,sandMap:6,bankMap:7,tileMap:8,soundings:9}))if(u[name])gl.uniform1i(u[name],v)
     if(u.trackRect)gl.uniform3fv(u.trackRect,tracks.rect)
     if(u.trackMap)gl.uniform1i(u.trackMap,14)
     if(u.cue)gl.uniform2fv(u.cue,loc)
     if(u.palm)gl.uniform3fv(u.palm,propPoint)
     if(u.wick)gl.uniform3fv(u.wick,transforms.petal_lamp?transforms.petal_lamp.flatMap(q=>q.p):Array(24).fill(-300))
     if(u.feetCount)gl.uniform1i(u.feetCount,groundContacts.length)
     if(u.feet&&centres.length)gl.uniform4fv(u.feet,centres)
     if(u.state)gl.uniform4fv(u.state,o.state)
     if(u.viewport)gl.uniform2f(u.viewport,mode===4?BW:mode===2?RW:W,mode===4?BH:mode===2?RH:H)
   }
   function panel(prog,mode,c){
     use(prog,mode,c);gl.bindVertexArray(null);gl.disable(gl.DEPTH_TEST)
     gl.drawArrays(gl.TRIANGLES,0,3);stats.draws++
   }
   function pass(mode,f,w,h){
     const c=mode===4?basin.cam:mode===2?B:b
     gl.bindFramebuffer(F,f);gl.viewport(0,0,w,h)
     gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
     if(mode!==1&&mode!==3)panel(sky,mode,c)
     gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL)
     let alpha=false
     const prog=mode===1||mode===3?depth:model
     use(prog,mode,c)
     let items=tables[mode]
     items.sort(([a],[b])=>Number(!!a.alpha)-Number(!!b.alpha)||(a.name==='lake'?-1:b.name==='lake'?1:0))
     for(const [m,transforms] of items){
       if(!alpha&&m.alpha&&m.name!=='lake'){
         alpha=true;gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
         gl.depthMask(false)
       }
       gl.bindVertexArray(m.vao)
       if(prog.loc.rig)gl.uniform4fv(prog.loc.rig,m.relief?[0,0,0,-1]:o.single?[0,0,0,0]:m.name==='DROM'?[.1533,.0429,0,0]:m.name==='FOX'?[0,0,-.07486,({earL:1,earR:2,tail:3})[m.anim]||0]:[0,0,0,0])
       if(m.life==='train')OasisTrain.active(gl,prog.loc,transforms)
       else Habitat.active(gl,prog.loc,m,transforms,t,b.eye,o.observer?.events)
       if(m.relief)Marquetry.active(gl,prog.loc,m.relief,o.observer?.events)
       const who=m.anim==='wayfarer'?(m.name==='walk2'?3:1):m.anim==='worker'?2:0
       if(prog.loc.person)gl.uniform1i(prog.loc.person,who)
       if(who){
          if(prog.loc.joints)gl.uniform3fv(prog.loc.joints,(who!==2?meta.cast.pivots:meta.cast.rigs[m.person].pivot).flat())
          if(prog.loc.movement)gl.uniform4fv(prog.loc.movement,transforms.flatMap(q=>q.move))
       }
       gl.uniform4fv(prog.loc.pose,transforms.flatMap(q=>[...q.p,q.yaw]))
       if(prog.loc.heat)gl.uniform1fv(prog.loc.heat,transforms.map(q=>q.fire||0))
       const triangles=mode===0?(clipped?.get(m)??m.tri):mode===2&&southMirror&&m.southCount?m.southCount:m.tri
       if(!triangles)continue
       const partial=mode===0&&triangles!==m.tri
       if(partial)bindBlocks(gl,m.blocks,triangles)
       gl.drawElementsInstanced(gl.TRIANGLES,triangles*3,gl.UNSIGNED_INT,0,transforms.length)
       if(partial)gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,m.blocks.ibo)
       stats.draws++
       stats.tris+=triangles*transforms.length
       stats[['visible','shadow','reflected','shadow','reflected'][mode]]+=triangles*transforms.length
     }
     if(alpha){gl.depthMask(true);gl.disable(gl.BLEND)}
   }
   if(o.bake){
     const {depthMap,dim}=o.bake
     bindTex(0,null);pass(1,depthMap.f,dim,dim)
     sealed.push({depthMap,turn})
     gl.bindFramebuffer(F,null)
     return stats
   }
   if((!cached||moving)&&(dirty||shadowKey!==keyPrev)){
     bindTex(0,null);bindTex(10,null);bindTex(11,null)
     pass(1,shine.f,shadowSize,shadowSize)
     keyPrev=shadowKey;dirty=false
   }
   if(handShadow){
     bindTex(12,null)
     pass(3,actorsDepth.f,actorsSize,actorsSize)
   }
   bindTex(12,actorsDepth.z)
   bindTex(0,A.depthMap.z);bindTex(10,D.depthMap.z);bindTex(11,shine.z);bindTex(1,null)
   bindTex(13,null)
   if(basin)pass(4,basinFrame.f,BW,BH)
   bindTex(13,basinFrame.color)
   if(lake){pass(2,mirror.f,RW,RH)}
   bindTex(1,mirror.color)
   bindTex(2,null);bindTex(3,null)
   pass(0,screen.f,W,H)
   if(spray&&!o.single){
     const mist=spray.draw(b,t,w/h,o,tracks.puffs)
     stats.draws+=mist.draws;stats.tris+=mist.tris;stats.visible+=mist.tris;stats.scene+=mist.tris
     stats.spray=mist.tris
   }
   gl.bindFramebuffer(F,null);gl.viewport(0,0,W,H)
   bindTex(2,screen.color);bindTex(3,screen.z)
   panel(post,0,b)
   return stats
 }
 return {gl,draw,warm,meshes,shore:[cw,ch,contour],force(){dirty=true}}
}

// Kinematic staging shared by the normal view, postcards and the guided tour.
const Caravan=(()=>{
  let tracks=[],selected=-1,start=-50
  function setup(blocking){
    if(tracks.length)return
    for(const [i,q]of blocking.lanes.entries()){
      const d=[0],angles=[]
      for(let j=1;j<q.points.length;j++){
        const v=sub(q.points[j],q.points[j-1])
        d.push(d.at(-1)+hypot(...v))
        angles.push(atan2(-v[0],v[1]))
      }
      const length=d.at(-1),v=.888+.223*(.5+.5*sin(i*41.94))
      tracks.push({...q,d,angles,length,span:length/v+.58,dwell:2.57+.44*(i%5),v})
    }
  }
  const wrap=r=>atan2(sin(r),cos(r))
  function stroll(path,i,t){
     const {length,span,v,angles,points,d,dwell}=path
     const cycle=span+dwell,now=t+4.98*i+12.82
     const leg=Math.floor(now/cycle),back=(leg&1)!==0
     const u=now-leg*cycle
     const acc=.58
     const elapsed=clamp(u,0,span)
     const a=elapsed<acc?.5*elapsed*elapsed/acc:elapsed<span-acc?elapsed-.5*acc:span-acc-.5*(span-elapsed)**2/acc
     const at=clamp(v*a,0,length)
     const pos=back?length-at:at
     let k=0
     while(k<d.length-2&&pos>d[k+1])k++
     let p=lerp(points[k],points[k+1],(pos-d[k])/max(.001,d[k+1]-d[k]))
     let yaw=angles[0]
     for(let j=1;j<angles.length;j++)yaw+=wrap(angles[j]-angles[j-1])*smooth(d[j]-.285,d[j]+.285,pos)
     let go=clamp(min(elapsed,span-elapsed)/acc)
     let turn=smooth(span+.36*dwell,span+.88*dwell,u)
     yaw+=PI*((back?1:0)+turn)
     const wave=smooth(span+.21,span+.74,u)*(1.-smooth(span+1.04,span+1.559,u))
     return {p,yaw,move:[(at/1.157)*2*PI,go,wave*.536,i+1]}
  }
  // Keep the centreline clock and the actual last rendered position together.
  // On a blocked shoulder it is safer to wait than to snap back through a visitor.
  function yieldTo(path,index,t,observer){
     if(!observer)return stroll(path,index,t)
     const arcade=index===7
     const bank=observer.passing??=[]
     let h=bank[index]
     const fresh=!h||t<h.stamp||t-h.stamp>1.
     if(fresh)h=bank[index]={time:t,stamp:t,shift:0,side:0,gait:1}
     const dt=clamp(t-h.stamp,0,.14)
     h.stamp=t
     if(!fresh&&!dt)return h.actor
     function remember(q){
        // moveWalk accepts a collision radius in slot 4. The renderer still
        // gets an ordinary 3-component position, shared by all render passes.
        const d=hypot(observer.x-q.p[0],observer.y-q.p[1])
        q.move[2]*=smooth(.72,1.27,d)
        if(arcade){
           // Follow the displacement across the arch. A full sideways cycle
           // is shorter than a forward stride. Hold phase through the step.
           h.oldX=observer.x;h.oldY=observer.y
           const m=q.move,step=abs(h.shift-(h.prevShift||0))>.00002
           if(dt&&h.actor&&(step||h.turn||h.lift)){
              const dx=q.p[0]-h.actor.p[0],dy=q.p[1]-h.actor.p[1]
              const c=cos(q.yaw),s=sin(q.yaw)
              const x=(dx*c+dy*s)/0.532,y=(dy*c-dx*s)/1.157
              const heading=step?clamp(atan2(x,y),-2.,2.):0
              const target=step?clamp(hypot(dx,dy)/(dt*path.v)):0
              h.turn=(h.turn||0)+clamp(heading-(h.turn||0),-10*dt,10*dt)
              h.lift=(h.lift||0)+clamp(target-(h.lift||0),-7*dt,7*dt)
              h.extra=h.actor.move[0]+2.*PI*hypot(x,y)-m[0]
              m[1]=max(m[1],h.lift)
              if(h.turn&&!m[2])m[2]=-3.-h.turn
           }
           if(!m[1])h.extra=0
           m[0]+=h.extra||0
           h.prevShift=h.shift
        }
        h.actor=q
        h.pose={...q,p:[...q.p,.69]}
        return q
     }
     let base=stroll(path,index,h.time)
     const dist=p=>hypot(p[0]-observer.x,p[1]-observer.y)
     const prior=h.actor?.p||base.p
     const range=dist(prior)
     if(!h.shift&&(abs(observer.z-prior[2])>=1.06||range>2.48)){
       h.gait=mix(h.gait,1.,1.-Math.exp(-6.*dt))
       h.side=0
       h.time+=dt*h.gait
       const q=stroll(path,index,h.time)
       q.move[1]*=h.gait
       return remember(q)
     }
     // With both feet down, finish turning in place before walking on.
     if(!fresh&&arcade&&!base.move[1]){
        const still=stroll(path,index,h.time+dt)
        if(!still.move[1]){
           h.time+=dt;h.gait=1
           still.p=prior
           return remember(still)
        }
     }
     const d=sub(path.points.at(-1),path.points[0])
     d[2]=0
     const u=unit(d),n=[u[1],-u[0],0]
     const v=[observer.x-base.p[0],observer.y-base.p[1],0]
     const lateral=dot(n,v),along=dot(u,v)
     const close=abs(observer.z-prior[2])<1.06&&abs(along)<2.16&&abs(lateral)<1.03
     function footing(p){
        const z=groundCell(observer.a,p[0],p[1])
        return z===null||abs(z-p[2])>.134||occupied(p)?null:z
     }
     function place(p,k){
        if(!k)return p
        const q=add(p,mul(n,k)),z=footing(q)
        if(z===null)return null
        // Hands and travelling bags project beyond the hip. Leave room on
        // the outside of a sidestep, particularly next to a low parapet.
        if(abs(k)>.19&&footing(add(q,mul(n,.144*Math.sign(k))))===null)return null
        q[2]=mix(q[2],z,.82)
        return q
     }
     const ahead=stroll(path,index,h.time+.12)
     const incoming=dot(sub(ahead.p,base.p),v)>.0001
     let side=h.side,goal=0,room=.716
     if(close){
       // Choose a shoulder at the predicted crossing, before drifting.
       let shoulder=lateral
       if(arcade&&dt&&h.oldX!==undefined&&abs(h.shift)<.15){
          const vx=(observer.x-h.oldX)/dt,vy=(observer.y-h.oldY)/dt
          const speed=hypot(vx,vy)
          if(speed>.42&&speed<4.){
             const delta=dot(sub(ahead.p,base.p),u)/.12-vx*u[0]-vy*u[1]
             const time=clamp(along*delta/(delta*delta+.1),0,0.73)
             shoulder+=time*(vx*n[0]+vy*n[1])
          }
       }
       if(!side||(arcade&&abs(h.shift)<.055&&abs(shoulder)>.14))side=abs(shoulder)>.056?-Math.sign(shoulder):index%2?-1:1
       // Check the passing point, not just the patch under the current shoe.
       function clear(s){
          const offset=max(0,room+s*shoulder)
          if(offset>.86)return false
          const p=add(base.p,mul(u,along))
          for(const x of [0,-.42,.42])if(!place(add(p,mul(u,x)),s*offset))return false
          return true
       }
       if(abs(h.shift)<.07&&!clear(side)&&clear(-side))side=-side
       if(abs(h.shift)<.33&&incoming&&abs(along)<1.26&&abs(lateral)<.10){
          const free=k=>place(base.p,k)&&place(ahead.p,k)
          if(!free(side*room)){
             const narrow=.692
             if(!free(side*narrow)&&free(-side*narrow))side=-side
             room=narrow
          }
       }
       // If the visitor already stepped aside while we were waiting, do not
       // follow them into the same narrow pocket.
       if(abs(along)<.86&&abs(lateral)>.05&&side*(lateral-h.shift)>.039)side=-side
       if(!place(base.p,side*room)&&place(base.p,side*.692))room=.692
       const taper=incoming?smooth(.506,2.16,abs(along)):smooth(.184,1.016,abs(along))
       goal=side*clamp(room+side*lateral,0.,.86)*(1.-taper)
     }else if(abs(h.shift)<.07)side=0
     h.side=side
     if(fresh){
        // The visitor can enter right on a moving character. Resolve the initial
        // pose before it is drawn, even on authored lanes outside the walk grid.
        const p=place(base.p,goal)
        if(p&&dist(p)>=.69){
           base.p=p
           h.shift=goal
        }else if(range<.69){
           for(let j=1;j<=32;j++){
              const at=t+.29*(j%2?1:-1)*Math.ceil(j/2)
              const q=stroll(path,index,at)
              if(dist(q.p)>=.69){h.time=at;base=q;break}
           }
        }
        return remember(base)
     }
     const clearWalk=incoming?max(smooth(.694,1.08,range),smooth(.59,.712,abs(lateral-h.shift))):1
     const pace=min(clearWalk,mix(.425,1.,smooth(.69,1.12,range)))
     const gait=pace<h.gait?pace:mix(h.gait,pace,1.-Math.exp(-6.*dt))
     if(goal){
        const probe=stroll(path,index,h.time+.37).p
        // Reserve a guided stop when choosing a shoulder. Keep the original lane
        // available even if it passes closer than a body, a grid step and 5.4 cm.
        const stop=observer.trip?.walk&&observer.trip.dest?.p
        const gap=p=>hypot(p[0]-stop[0],p[1]-stop[1])
        const roomAtStop=stop&&abs(stop[2]-probe[2])<1.1?min(.924,gap(probe)):0
        while(abs(goal)>.061||roomAtStop&&goal){
           const q=place(probe,goal)
           if(q&&(!roomAtStop||gap(q)>=roomAtStop))break
           goal=abs(goal)>.061?goal*.75:0
        }
     }
     const limit=(close?1.12:1.26)*dt
     const drift=k=>h.shift+clamp((k-h.shift)*(1.-Math.exp(-10.*dt)),-limit,limit)
     const next=drift(goal),home=drift(0)
     const clearance=min(range,.69)
     function advance(speed,k){
        if(abs(k)<.0005)k=0
        const at=h.time+dt*speed
        const pose=stroll(path,index,at),p=place(pose.p,k)
        if(!p)return false
        const dx=p[0]-prior[0],dy=p[1]-prior[1]
        // Sweep the whole frame. A player's movement has already been limited
        // against the previous pose in moveWalk, so never close that gap again.
        const t=clamp(((observer.x-prior[0])*dx+(observer.y-prior[1])*dy)/max(1e-10,dx*dx+dy*dy))
        if(hypot(prior[0]+t*dx-observer.x,prior[1]+t*dy-observer.y)<clearance-.0000001)return false
        if(k||h.shift){
           const steps=Math.ceil(hypot(dx,dy)/.078)
           for(let j=1;j<steps;j++)if(footing(lerp(prior,p,j/steps))===null)return false
        }
        h.time=at;h.gait=speed;h.shift=k
        pose.p=p;pose.move[1]*=speed
        remember(pose)
        return true
     }
     if(advance(gait,next)||advance(gait,h.shift)||advance(gait,home)||
        advance(0,incoming?next:home)||advance(0,incoming?home:next))return h.actor
     h.gait=0
     h.actor.move[1]=0
     return h.actor
  }
  // Attention on the west arcade. The delivery clock also holds the glance
  // when the group gives way. Use only the idle bystanders' spare gait fields.
  function quayLook(i,m,d,s){
    if(i<9||i>11||d>=22.4||!s?.road||s.road.hide)return
    const id=s.a?.id
    if(id!=='quay'&&id!=='bridge'&&id!=='bazaar')return
    if(typeof QuayYield!=='undefined'&&QuayYield.hidden(s))return
    const r=s.road,a=r.after
    if(!(a>-11.7&&a<30.48))return
    const glance=(u,v,w,x)=>smooth(u,v,a)*(1.-smooth(w,x,a))
    let k,h=2.13,along=1.72,offset=0,nod=0
    if(i===9){
      // The stair faces the bridge, then the buyer beyond the counter.
      k=a<0?glance(-11.7,-10.01,-3.71,-2.23):glance(5.32,6.79,11.63,13.58)
    }else if(i===10){
      if(a<8){
        k=glance(-7.12,-5.61,2.14,4.35)
        const guide=1.-smooth(-3.08,-1.54,a)
        along+=.93*guide;offset=-.476*guide;h-=.57*guide
        nod=.157*glance(-3.92,-3.57,-3.48,-2.98)
      }else k=glance(13.12,14.55,16.23,17.68)
    }else if(a<21){
      // The west-facing neighbour notices the turn, then the last camel.
      k=glance(16.84,17.88,18.34,19.32)
      along=2.65;offset=-.476;h=1.58
    }else{
      k=glance(22.37,23.62,28.48,30.48)
      along-=7.85
    }
    if(k<=0)return
    let p
    if(i===9&&a>0){
      const b=r.buyer
      if(!b)return
      p=add(r.sample(r.L,0),[b.x(b.walk),b.y(b.walk),0])
      h=1.52-.41*glance(8.13,9.17,10.04,11.37)
    }else p=r.sample(r.s+r.outbound+along,offset)
    const x=p[0]-m.p[0],y=p[1]-m.p[1]
    const yaw=wrap(atan2(-x,y)-m.yaw)
    const down=atan2(m.p[2]+1.59-p[2]-h,hypot(x,y))
    const weight=k*(1.-smooth(15.4,22.4,d))
    m.move[0]=weight*clamp(.93*yaw,-.793,.793)
    m.move[1]=-weight*clamp(.92*down+nod,.028,.352)
  }
  function stage(t,eye,o){
    const C=meta.cast
    if(!C||o.single||o.quiet)return {}
    setup(C)
    const result={walk0:[],walk1:[],walk2:[],distant:[]}
    function put(k,v){(result[k]??=[]).push(v)}
    let near=[]
    for(const [i,q] of C.street.entries()){
      const d=hypot(...sub(eye,q.p))
      const step=sin(1.64*t+i*3.72)
      const wave=1.-smooth(3.7,7.1,d)
      const welcome=wave*(.68+.32*step)
      let m={...q,move:[0,0,welcome,i*3.14+1.6]}
      if(!o.bake&&i>=9&&i<=11)quayLook(i,m,d,o.observer)
      if(d<=22.75)near.push({d,name:q.name,m});else put('distant',m)
    }
    for(let i=0;i<tracks.length;i++){
      const v=yieldTo(tracks[i],i,t,o.observer),d=hypot(...sub(eye,v.p))
      if(d<=33.4)near.push({d,name:'walk'+(i%3),m:v})
      else put('distant',v)
    }
    near.sort((a,b)=>a.d-b.d)
    for(const [i,v]of near.entries())put(i<12?v.name:'distant',v.m)
    C.residents.forEach((q,i)=>{
      const d=hypot(...sub(eye,q.p)),v=sub(eye,q.p),a=wrap(atan2(-v[0],v[1])-q.yaw)
      const near=(1-smooth(2.85,7.34,d))*(1.-smooth(.89,1.976,abs(a)))
      const on=i===selected?clamp((t-start)/5.4):0
      const greet=smooth(0,.115,on)*(1.-smooth(.762,1.,on))
      const focus=near*clamp(a,-.59,.59)
      let pose={p:q.p,yaw:q.yaw+.28*focus,move:[focus*.72,near,greet,1.67+i*8.126],person:i}
      if(C.finished&&d<19.4)put('resident'+i,pose)
      else put(d<26?'walk'+i%3:'distant',{...pose,move:[0,0,near*.512,i+61]})
    })
    return result
  }
  return {stage,stroll,tracks,greet(i,t){selected=i;start=t},clear(){selected=-1}}
})()

// Use the actual footprint for detail selection. This is important on a long, narrow aqueduct.
function districtAt([x,y,z],state){
 if(state.rise>.81&&Math.abs(x)<9.3&&Math.abs(y+34.)<11.6&&z<21.65)return 'TEMPLE'
 if(z>54.51&&y>34.2&&x>-35&&x<35)return 'D4'
 if(z>30.4&&z<43&&y>-28&&y<1.8&&x>45&&x<73)return 'D3'
 if(z>29.9&&z<59.93&&x>15&&x<78&&y>4.8&&y<38.4)return 'D2'
 if(x<-9.443&&x>-48.954&&y>-39.09&&y<17.036&&z<31.44)return 'D1'
 if(z<13.&&y<-54.&&y>-101.3&&Math.abs(x)<18.79)return 'D0'
 return ''
}
// Architectural levels persist across nearby views. Keep a separate history
// for each renderer. Asset turntables and the shadow bake never touch it.
function detailKey(g){
 return g[0].name+':'+g.map(m=>m.tier+'/'+m.tri).join(',')
}
function beginLevels(mem,eye,front,view,aspect){
 if(!mem)return null
 const cut=view.take||''
 const d=mem.eye?hypot(...sub(eye,mem.eye)):Infinity
 if(d>5.5||cut!==mem.cut||dot(front,mem.front)<.57||
    abs(mem.fov-view.fov)>14||abs(mem.aspect-aspect)>.15)mem.grades.clear()
 mem.frame=(mem.frame||0)+1
 mem.eye=eye;mem.cut=cut;mem.front=front;mem.fov=view.fov;mem.aspect=aspect
 const plans=meta.shotLevels
 return cut&&plans?plans.cuts[cut]?.[aspect<1.31?0:aspect<=1.87?1:2]:null
}
function chooseGeometry(all,eye,view,state,pop,limit=218400,visible=null,poses=null,history=null,aspect=1,clipped=null){
 const price=m=>clipped?.get(m)??m.tri
 const visiting=state.single?'':districtAt(eye,state)
 const pool=[],signal=new Map(),front=basis(view).front
 const plan=beginLevels(history,eye,front,view,aspect)
 const grades=history?.grades
 const fresh=!grades?.size
 // Interior views cannot resolve the exterior street from the enclosed
 // flights. Keep distant architecture steady when turning on a landing.
 const tower=abs(eye[0])<4.18&&eye[1]>23.68&&eye[1]<34.42&&eye[2]>14.18&&eye[2]<56.7
 function nearLevel(g,dist,range){
    if(g.length===1)return g[0]
    const prev=grades?.get(g)
    const reach=!prev||state.measureLevels?1:prev.i===0?1.19:.92
    const i=dist>range*reach?g.length-1:0
    if(view.take){
       const count=visible?.get(g[0].family)??1
       signal.set(g[0].family,{i,g,count,score:i?dist*.02:-64,lock:dist<range*.63})
    }else grades?.set(g,{i})
    return g[i]
 }
 let reserve=0
 for(const g of all){
    const m=g[0],shown=visible?.get(m.family??m),actor=m.anim==='wayfarer'||m.anim==='worker'
    if(m.life==='train'){
       const q=pop[m.name]?.[0]
       if(!q)continue
       const d=hypot(...sub(eye,q.p))
       const r=m.name==='trainLeadRope'?9.7:3.
       if(d>114||dot(sub(q.p,eye),front)<-r)continue
       const pick=nearLevel(g,d,14.3)
       if(!view.take||g.length===1)pool.push(pick)
       reserve+=pick.tri
       continue
    }
    if(m.life){
       const picked=Habitat.what(g,eye,state,front)
       if(picked){
          const count=shown??(m.life==='skimmer'?meta.life.paths.length:(m.copies||1))
          if(g.length>1&&!state.bake){
             const gap=hypot(...m.lo.map((a,j)=>max(0,a-eye[j],eye[j]-m.hi[j])))
             const plant=m.life==='plant',k=g.indexOf(picked)
             const i=gap>(plant?31.5:18.6)?g.length-1:k
             const score=plant?-7+gap:(gap<5.6?-56.:gap<10.?-23.:gap-18.)
             signal.set(m.family,{g,i,score,count})
             reserve+=g[i].tri*count
          }else{pool.push(picked);reserve+=picked.tri*count}
       }
       continue
    }
    if(actor){
       const count=shown??pop[m.name]?.length??0
       if(count){
          let actor=m
          if(g.length>1)actor=nearLevel(g,hypot(...sub(eye,pop[m.name][0].p)),5.88)
          if(!view.take||g.length===1)pool.push(actor)
          reserve+=count*actor.tri
       }
       continue
    }
    if(m.name==='TEMPLE'&&!state.single&&state.rise<.168)continue
    const apply=m.name==='TEMPLE'?[0,-34,.7-22.*(1.-state.rise)]:m.name==='DROM'?[5.1,-86.7,1.18]:[0,0,0]
    const count=shown??(m.name==='H3_back'||m.name==='BOAT'?4:m.name==='H3'?2:1)
    if(g.length===1||state.single){pool.push(m);reserve+=price(m)*count;continue}
    // Moving boats, balloons and cabins share meshes across instances.
    // Select their nearest *visible* instance, not the local model origin.
    if(poses&&(m.name==='H3'||m.name==='BOAT'||m.name==='CAR')){
       let gap=Infinity
       for(const q of poses.get(m.family)||[])
          gap=min(gap,hypot(...sub(toWorld(q,m.center),eye))-m.radius)
       const i=gap<(m.radius0||30)*1.06?0:gap<68.?min(1,g.length-1):g.length-1
       const item={i,g,score:gap<17.?-54.:gap*.043,count,lock:gap<9.,range:gap}
       signal.set(m.family,item)
       reserve+=g[i].tri*count
       continue
    }
    const p=sub(eye,apply)
    const distance=hypot(...m.lo.map((a,j)=>max(0,a-p[j],p[j]-m.hi[j])))
    const targetDist=hypot(...m.lo.map((a,j)=>max(0,a-(view.target[j]-apply[j]),view.target[j]-apply[j]-m.hi[j])))
    const centre=add(m.center,apply)
    let quality=distance/(m.radius0||20)
    if(m.name==='rose')quality=.57
    if((m.name==='Pass'||m.name==='Quay'||m.name==='TEMPLE'&&m.tier===0)&&distance<12.)quality=distance<6.3?-67.:-35.
    const aim=dot(unit(sub(centre,eye)),basis(view).front)
    let want=quality<=1.06?0:quality<=5.7?1:2
    if(targetDist<2.5&&quality<2.14)want=0
    if(m.tier===-1){
       const gate=m.name==='gate'&&distance<(clipped?14:7.62)
       const room=m.name==='loggia'&&distance<4.8&&eye[0]*m.wall>2.
       const spill=m.name==='lakework'&&distance<52.&&eye[1]<-5.
       const arcades=m.name==='Court'&&abs(eye[0])<10.518&&eye[1]>=-18.27&&eye[1]<8.25&&eye[2]<14.88
       const closePalms=clipped&&(m.harbour==='grove'||m.harbour==='lamps')&&distance<26.
       const local=closePalms||visiting===m.name&&(!m.harbour||distance<(m.harbour==='grove'?7.3:11.5))||arcades
       if(gate||room||spill||local){
          want=-1
          quality=gate||room||local?-43.:-4.59
       }else want=max(0,want)
    }
    if(tower&&m.name!=='Pass'&&m.name!=='citadel')want=distance>22?3:distance>9?2:want
    // If the nearest part of an architectural group is within a few
    // paces, protect the ordinary model even when the room is busy.
    if(distance<8.4&&want>=0&&m.tier===-1&&m.name!=='loggia')quality=min(quality,-22.)
    if(clipped){
       // Keep the rocky silhouette and the nearest lit facade stable. A
       // street's walls can be just outside the district's walking bounds.
       if(m.name==='citadel'||m.name==='rose')quality=-17
       if(/^D[1-4]$/.test(m.name)&&distance<9.)quality=min(quality,-47)
    }
    const i=g.findLastIndex(a=>a.tier<=want)
    if(m.harbour==='shore'&&distance<10.6)quality=-45.
    if(m.harbour&&distance<6.5)quality=-61.
    const score=quality-.24*aim-.63*(targetDist<.85)-.4*(m.name==='gate')
    const lock=m.name==='Quay'&&distance<6.35&&m.tri<1400||m.name==='Pass'&&distance<1.6
    const item={i:max(0,i),g,score,count,lock,range:distance}
    signal.set(m.family,item)
    reserve+=price(g[item.i])*count
 }
 // In the aerial reveal the full domes, west stair and gallery are in
 // focus throughout the dolly, including its first and last frames.
 if(view.take==='shot_05')for(const item of signal.values()){
   const {g,i,count}=item,m=g[0]
   if(m.name==='D4'||m.name==='citadel'||m.name==='H3'||m.name==='Pass'&&m.hi[2]>40){
     reserve+=(m.tri-g[i].tri)*count
     item.i=0;item.score=-64
   }
 }
 // The optional offline planner collects the unconstrained choices for
 // each visible frame before it solves one set of levels per take.
 if(state.measureLevels)state.measureLevels(signal,reserve,limit)
 const sorted=[...signal.values()]
 const restore=[]
 for(const item of sorted){
   const {g,count}=item,raw=item.i,m=g[0],last=grades?.get(g)
   item.baseScore=item.score
   const signed=plan?.[history.plans.get(g)]
   if(signed!=null){
      item.i=signed
   }else if(last&&last.eye&&!(clipped&&raw<last.i&&item.range<45&&history.frame-last.seen>8)){
      // Re-enter at the preferred level after a group left the frame.
      const shift=hypot(...sub(last.eye,eye)),angle=dot(last.front,front)
      const mobile=m.name==='H3'||m.name==='BOAT'||m.name==='CAR'
      const moved=mobile?abs((item.range??0)-(last.range??0)):shift
      // A walk cycle, a boat passing out of view or a step back over the
      // district boundary should never flip a whole facade back and forth.
      const liveFocus=item.score<=-23||item.lock
      const release=mobile?5.5:m.name==='gate'||m.name==='loggia'?2.4:liveFocus?3.6:clipped?min(34.,13.+.27*(item.range||0)):7.2
      const hold=moved<release&&angle>(clipped&&!mobile?-.14:.601)&&abs(view.fov-last.fov)<9
      const entering=raw<last.i&&liveFocus&&(last.score> -23.||raw===0&&last.score>-39.)
      // Delay an upgrade of a distant building while the visitor turns.
      // The quay and the facade behind it can occupy very different depths.
      const skyline=clipped&&state.observer&&/^D[1-4]$/.test(m.name)&&item.range>41&&view.fov>49&&raw<last.i
      if(!item.lock&&(hold||skyline)&&!entering)item.i=last.i
      else if(raw<last.i&&!liveFocus&&!item.lock){
         item.i=last.i
         if(!clipped||mobile||shift>release||angle<-.14||abs(view.fov-last.fov)>=9){
            item.request=raw
            item.previous=last
            restore.push(item)
         }
      }
      // New groups on the periphery yield to already visible architecture.
      if(item.i===last.i)item.score-=min(2.45,.62+1.61*max(0,angle))
   }
   reserve+=(price(g[item.i])-price(g[raw]))*count
 }
 // Give interactive views some headroom for the changing cost of performers,
 // water and shadows. A promotion needs spare capacity; a demotion only
 // happens under genuine pressure. Never decimate the active walking surface.
 const headroom=grades&&!plan?8400:0
 const ceiling=limit-(fresh||reserve>limit?headroom:0)
 while(reserve>ceiling){
    let best=null
    for(let item of sorted){
       let {g,i,score}=item
       if(!g[i+1]||item.lock)continue
       let next=i+1
       while(g[next]&&price(g[next])>=price(g[i]))next++
       if(!g[next])continue
       item.next=next
       const priority=score-.739*i-(g[next].tier===3?9.98:0.)
       if(!best||priority>best.priority){item.priority=priority;best=item}
    }
    if(!best||reserve<=limit&&best.priority< -20)break
    reserve-=(price(best.g[best.i])-price(best.g[best.next]))*(best.count??1)
    best.i=best.next
 }
 if(restore.length&&reserve<limit-headroom){
    restore.sort((a,b)=>a.score-b.score)
    for(const item of restore){
       const {g,i,request,count}=item,cost=(price(g[request])-price(g[i]))*count
       // Ignore transient spare capacity at frame edges and during a turn.
       const prev=item.previous
       if(reserve+cost>limit-headroom-4800){prev.ready=0;continue}
       prev.ready=(prev.ready||0)+1
       if(prev.ready<9&&reserve+cost>limit-32500)continue
       item.i=request;reserve+=cost
    }
 }
 for(const item of sorted){
    const {g,i}=item,prev=grades?.get(g)
    if(grades&&prev?.i!==i)grades.set(g,{i,eye,front,fov:view.fov,range:item.range,score:item.baseScore,seen:history.frame})
    else if(prev)prev.seen=history.frame
    pool.push(g[i])
 }
 return pool
}
// A day told through the work left on tables, people exchanging things, and animals.
// Anchor lenses are stored with the editable camera list in data/moments.json.
const Snapshots=(()=>{
 const list=meta.moments||[]
 const places=['镜湖渡口','万花灯市','空中悬园','岩洞温泉','北崖观象殿','回廊泉庭']
 const outline=[
   [24,3.6,0.17,"天还没热，沙坡上已经有人了。"],
   [30,7.1,-0.242,"井绳一响，空罐就挨了过来。"],
   [27,10.5,0.098,"再搭上最后一卷行毯。"],
   [4,14,-0.187,"偏有一头，还想多躺一会儿。"],
   [9,17.1,-0.066,"城里，织机停在最后一行。"],
   [7,20.6,0.112,"「石榴红，配青色好看吗？」"],
   [39,23.7,-0.085,"金穗上头，一线就够。"],
   [10,26.9,-0.079,"隔壁的客人等着秤落平。"],
   [37,30.9,-0.034,"一袋，两枚。刚刚好。"],
   [38,33.9,0.039,"笔一搁，铜钱落了桌。"],
   [23,37,0.055,"听见了？"],
   [33,40.5,-0.046,"上一窑，蓝的是底。"],
   [32,43.75,0.035,"这一回，娜迪亚换了个画法。"],
   [41,47,-0.029,"把蓝留给花。"],
   [11,50.3,-0.103,"午后，临窗那桌人齐了。"],
   [12,53.7,0.045,"第一道茶，趁热。"],
   [13,56.9,-0.106,"隔壁桌的客人还在等。"],
   [42,60,0.074,"第二杯也倒好了。"],
   [15,63.3,0.068,"池边，刚好赶上一叠干巾。"],
   [18,66.5,0.058,"灯下的老客，一条也用不着。"],
   [19,70.2,-0.095,"「那颗星，昨晚也在那儿吗？」"],
   [21,73.5,0.069,"把旧星册再翻一遍。"],
   [40,76.5,0.037,"往下挪一指。"],
   [34,79.7,-0.041,"有人把星星折进纸里。"],
   [35,83.1,0.069,"顺着水纹漂过去，"],
   [36,86.7,-0.183,"一片花瓣，一点灯火。"],
   [2,90,0.16,"岸上，还有谁在等船？"]
 ]
 const script=list.length?outline.map(([id,end,x,caption],i)=>{
   const pose={...list[id-1]}
   if(id===10)pose.time=23.15
   if(id===37)pose.time=26.75
   if(id===23)pose.light=0
   if(id===21||id===40)pose.light=2
   return {pose,id:pose.id,startSec:i?outline[i-1][1]:0,endSec:end,x,
      caption,subCaption:places[+pose.site[1]]+' · '+pose.name}
 }):[]
 function frame(s,w,duration){
    const m=s.pose
    const k=clamp(w),slide=mix(k,smooth(0,1,k),.52)-.5
    const home=toCam(m.eye,m.target,m.fov),b=basis(home)
    const forward=slide*min(.314,home.dist*.111)
    const eye=add(m.eye,add(mul(b.right,slide*s.x),mul(b.front,forward)))
    const point=add(m.target,mul(b.right,-slide*s.x*.131))
    view=toCam(eye,point,m.fov+(k-.53)*-.84)
    light=m.light;mode=m.shrine?3:m.light;rise=m.shrine?1:0;rain=palette=0;hues=[...tones[light]]
    t=m.time+slide*duration
    if(m.id==='V06')t=m.time+(k-.5)*duration
    return 0
 }
 // A sequence is local to the viewer. It has no persistent progress or quest state.
 const chapters=(meta.chapters||[]).map(a=>{
   let length=0
   const shots=a.cuts.map(([id,n,x,caption,crop=1],index)=>{
     const startSec=length;length+=n
     const anchor=list[id-1]
     const pose={...anchor,fov:anchor.fov*crop}
     if(a.key==='scale'){
        // Carry the same damped swing across the wide shot and the close-up.
        pose.time=23.+startSec+n/2-1.75
        pose.light=0
     }
     if(a.key==='caravan')pose.light=1
     return {pose,id:a.key+index,endSec:length,startSec,x,caption,
       subCaption:a.title+'   ·   '+anchor.name}
   })
   return {...a,length,shots}
 })
 function chapter(i){
   const preferred=list[i]?.story
   return (preferred&&chapters.find(v=>v.key===preferred))||chapters.find(v=>v.cuts.some(c=>c[0]===i+1))
 }
 function watch(a,user=true,at=null){
   if(!a)return
   startMovie(a.length,user,at,2,a)
 }
 return {list,places,script,frame,chapters,chapter,watch}
})()
// Close environmental sounds made of noise, impact resonances and water droplets.
// Share exact cue placement between the real-time player and the offline recorder.
const Foley=(()=>{
 const rate=24000,pi=Math.PI,tau=pi*2
 const memo=new WeakMap()
 function cues(shots){return shots.map(s=>[+s.pose.id.slice(1),s.startSec,s.endSec])}
 function render(cuts,length){
   const data=new Float32Array(Math.ceil(rate*length))
   for(const [id,begin,end] of cuts){
     let seed=63701*id+311
     function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
     const put=(at,n,fn)=>{
       const j=Math.floor((begin+at)*rate),last=Math.min(data.length,Math.floor((end-.06)*rate),j+Math.ceil(n*rate))
       const fade=Math.max(3,Math.min(Math.round(.04*rate),(last-j)*.26))
       for(let i=j;i<last;i++)data[i]+=fn((i-j)/rate)*Math.min(1,(last-i)/fade)
     }
     function impact(t,base,tail,amp,metal){
       const a=metal?[1,1.047,1.936,2.511,3.628]:[1,1.592,2.38,3.82]
       let low=0
       put(t,tail*3.9,x=>{
          const p=tau*x*base
          let y=0
          for(let j=0;j<a.length;j++)y+=Math.sin(p*a[j])*(j?(.56/j):1)*Math.exp(-x*(1+j*.7)/tail)
          low+=.52*(rand()*2-1-low)
          return amp*(y+low*Math.exp(-x*237))*Math.min(1,x*3300)
       })
     }
     function brush(t,len,g,grit=.38){
        let a=0,b=0,lfo=0
        put(t,len,x=>{
           a+=grit*(rand()*2-1-a)
           b+=.138*(a-b);lfo+=.0026*(rand()*2-1-lfo)
           return g*(a-b)*Math.max(0,Math.sin(pi*x/len))**1.35*(.73+Math.min(.9,Math.abs(lfo)*13))
        })
     }
     function water(t,len,amp,n=54){
        brush(t,len,.29*amp,.74)
        for(let i=0;i<n;i++){
           const r=rand(),a=t+r*len
           const hz=530+2580*rand()**2,d=.005+.029*rand(),g=amp*(.27+.81*rand())*Math.sin(pi*r)
           put(a,4*d,x=>g*Math.exp(-x/d)*Math.min(1,x*870)*Math.sin(tau*x*hz*(1+x*(.59+hz*.00007))))
        }
     }
     function leaves(t,g){
        brush(t,.46,.158*g,.6);brush(t+.1,.573,.101*g,.34)
        brush(t+.414,.095,.066*g,.75);brush(t+.563,.26,.077*g,.62)
     }
     switch(id){
       case 1:case 6:case 35: water(.19,2.57,.019,140);break
       case 5:case 30:
         impact(.46,236,.053,.054,false);brush(.52,.34,.075,.225);water(.75,1.43,.026,112);break
       case 27:case 15:case 8:case 39:brush(.53,1.05,.10,.32);brush(1.26,.45,.064,.48);break
       case 9:impact(.34,314,.029,.059,false);brush(.39,.49,.088,.67);impact(.834,439,.021,.042,false);break
       case 29:case 28:case 33:impact(.58,1759,.057,.027,false);impact(.63,1231,.081,.044,false);break
       case 37:
         impact(.21,2054,.096,.035,true);impact(.314,2717,.058,.019,true)
         impact(1.14,1832,.092,.026,true);impact(2.13,2149,.07,.012,true);break
       case 26:case 38:
         impact(.58,1951,.082,.077,true);impact(.704,2543,.068,.043,true)
         impact(.94,2249,.088,.045,true);impact(1.019,1529,.042,.031,true)
         brush(1.22,.32,.071,.23);break
       case 11:case 42:impact(.335,1234,.106,.039,false);impact(.382,1549,.089,.028,false);break
       case 12:water(.15,2.67,.032,233);break
       case 16:case 17:water(.219,2.267,.017,73);break
       case 21:case 34:leaves(.32,id===34?.48:.84);break
       case 22:case 40:case 41:
         for(const [at,d]of [[.39,.16],[.63,.26],[.97,.44],[1.64,.131]])brush(at,d,id===41?.067:.115,.77)
         break
     }
   }
   return data
 }
 function layer(ctx,shots,length){
   if(!memo.has(shots)){
      const data=render(cues(shots),length)
      const audio=ctx.createBuffer(1,data.length,rate)
      audio.getChannelData(0).set(data)
      memo.set(shots,audio)
   }
   const track=ctx.createBufferSource()
   track.buffer=memo.get(shots)
   track.onended=()=>track.disconnect()
   return track
 }
 return {cues,layer,render,rate}
})()
if(typeof module!=='undefined'&&module.exports)module.exports=Foley
// All cues are recomputed from absolute time. Scrubbing never creates another audio context.
let liveCtx=null,playingAudio=null,soundTicket=0,muted=false,decodedScores={}
function contextForOasis(){
 const C=window.AudioContext||window.webkitAudioContext
 if(!C)return null
 if(!liveCtx)liveCtx=new C()
 if(liveCtx.state==='suspended')liveCtx.resume().catch(()=>{})
 return liveCtx
}
function silenceTrack(){
 soundTicket++
 if(playingAudio){
   const {src,volume,fx}=playingAudio,now=liveCtx.currentTime
   volume.gain.cancelScheduledValues(now);volume.gain.setTargetAtTime(.0001,now,.013)
   try{src.stop(now+.072)}catch{}
   try{fx?.stop(now+.072)}catch{}
   playingAudio=null
 }
}
async function score(){
 silenceTrack()
 if(!movie.active||!movie.sound||movie.held||movie.position>=movie.len)return
 const ctx=contextForOasis()
 if(!ctx)return
 const current=soundTicket
 const length=movie.chapter?90:movie.len
 try{
   if(!decodedScores[length]){
      decodedScores[length]=fetch(meta.music[length]).then(r=>{
          if(!r.ok)throw Error('Audio '+r.status)
          return r.arrayBuffer()
      }).then(a=>ctx.decodeAudioData(a)).catch(e=>{delete decodedScores[length];throw e})
   }
   const buffer=await decodedScores[length]
   if(current!==soundTicket||!movie.sound||!movie.active||movie.held)return
   const fx=movie.street===2?Foley.layer(ctx,movie.chapter?.shots||Snapshots.script,movie.len):null
   const offset=clamp((performance.now()-movie.begin)*.001,0,buffer.duration)
   if(offset>=buffer.duration-.025)return
   const src=ctx.createBufferSource(),volume=ctx.createGain()
   src.buffer=buffer;src.connect(volume);volume.connect(ctx.destination)
   volume.gain.value=.0001;volume.gain.setTargetAtTime(.71,ctx.currentTime,.024)
   if(movie.chapter){
      const left=movie.len-offset,phase=ctx.currentTime+max(.03,left-.77)
      if(left<.016)return
      volume.gain.setValueAtTime(.69,phase)
      volume.gain.linearRampToValueAtTime(.0001,phase+min(.741,left))
      src.start(0,offset+movie.chapter.offset,left)
   }else src.start(0,offset)
   if(fx){fx.connect(volume);fx.start(0,offset)}
   playingAudio={src,volume,fx}
   src.onended=()=>{src.disconnect();volume.disconnect();if(playingAudio?.src===src)playingAudio=null}
 }catch{
   if(current!==soundTicket)return
   movie.sound=false;$('#audio').textContent='声音不可用'
 }
}
// Foley triggered by a deliberate click. Each strike is one damped metal object.
function smallNoise(index){
 if(muted||index!==2&&index!==0&&index!==3&&index!==8)return
 let c=contextForOasis();if(!c)return
 const start=c.currentTime+.012
 const bright=index===2
 const base=[1342,0,1097,1880,0,0,0,0,683][index]
 for(let [ratio,strength,duration] of [[1,.022,.713],[1.013,.014,.429],[2.618,.008,.221],[3.744,.004,.232],[4.943,.004,.144]]){
   let a=c.createGain(),o=c.createOscillator()
   const level=bright?1.:index===8?.22:.49,d=duration*(bright?1.77:.53)
   o.frequency.value=base*ratio
   a.gain.setValueAtTime(.0,start);a.gain.linearRampToValueAtTime(strength*level,start+.004)
   a.gain.exponentialRampToValueAtTime(.00001,start+d)
   o.connect(a).connect(c.destination);o.start(start);o.stop(start+d+.01);o.onended=()=>{o.disconnect();a.disconnect()}
 }
}
function setupCamera(s,j,L){
 const B=2*PI
 // Film time is independent of the geographic simulation clock.
 let a=smooth(0,1,j)*.55+.45*j
 let near=(v)=>{view=toCam(v.eye,v.target,v.fov)}
 let look=(e0,e1,q0,q1,f,g=f,u=a)=>{view=toCam(lerp(e0,e1,u),lerp(q0,q1,u),mix(f,g,u))}
 function crossAt(k){
   let width=.445/L
   return 1.-smooth(0,width*.5,abs(k-j))
 }
 let splice=0
 const phase=(l,r)=>{splice=l;let w=clamp((j-l)/(r-l));return mix(w,smooth(0,1,w),.45)}
 let fade=.0
 mode=s.mirageState;light={day:0,sunset:1,blue_hour:2,rain:3}[s.light]??1
 rain=light===3?.937:0;hues=[...tones[light]];rise=mode===3?1:0;palette=0
 t=23+movie.position
 switch(s.id){
   case 'shot_01':
      if(j<.365){
         const w=phase(0,.365)
         look([-1.49,-95.5,3.07],[-.36,-89.62,4.057],[-1.712,-90.379,3.147],[0.,-5,15.501],38,45,w*w)
      }else{
         let w=phase(.365,1)
         look([.31,-99.42,9.74],[0,-172,38],[0,15,26.23],[0,7,28],43,46,w)
      }
      t=16.75+j*9
      fade=crossAt(.365)*.83
      break
   case 'shot_02':
      if(j<.446){
         let w=phase(0,.446)
         look([-31.67,-14.27,10.357],[-31.47,-10.556,11.592],[-31.346,-4.647,14.18],[-31.804,-2.877,16.587],57,56,w)
      }else{
         let w=phase(.446,1)
         look([9.53,-22.84,43.236],[23.6,-8.4,51.207],[30.86,12.57,38.6],[37.01,16.33,40.291],43,53,w)
      }
      fade=crossAt(.446)*.63
      break
   case 'shot_03':
      if(j<.35){
         let w=phase(0,.35)
         look([-22.18,-25.819,10.1],[-22.33,-20.41,10.1],[-21.69,-16.629,12.06],[-21.19,-15.11,11.17],65,63,w)
      }else if(j<.681){
         let w=phase(.35,.681)
         look([64.67,-10.476,35.61],[65.173,-12.387,35.61],[53.65,-17.04,35.24],[52.44,-19.194,35.512],61,56,w)
      }else{
         let w=phase(.681,1)
         look([21.37,44.44,59.6],[21.13,47.07,59.6],[21.82,49.976,59.27],[19.41,49.327,59.16],58,53,w)
      }
      fade=max(crossAt(.35),crossAt(.681))
      break
   case 'shot_04':
      if(j<.62){
        let w=phase(0,.62)
        look([.05,41.802,63.6],[-.96,49.71,63.723],[0,55,65.232],[.412,55.,67.013],60,66,w)
      }else{
        let w=phase(.62,1)
        look([-2.131,51.357,64.158],[-.681,50.2,63.621],[0,55,65.473],[0,54,76.44],49,68,w)
      }
      fade=crossAt(.62)*.42
      break
   case 'shot_05':{
      t=19.4+15.331*j
      let m=OasisTransit.pose('H3',0,t),e=add(m.p,lerp([-8.942,-21.34,4.672],[-7.428,-29.91,17.017],a))
      view=toCam(e,lerp(add(m.p,[0,0,8.375]),[-21.838,41.016,68.884],.921*a),mix(49,53,a))
      break}
   case 'shot_06':
      if(j<.474){
         let w=phase(.0,.474)
         t=20.8+6.488*w
         const q=OasisTransit.pose('CAR',0,t)
         view=toCam(add(q.p,lerp([6.836,-9.29,6.95],[-6.62,-12.37,4.65],w)),add(q.p,[0,0,1.869]),39)
      }else{
         let w=phase(.474,1)
         t=36.+w*7.6
         let m=OasisTransit.pose('BOAT',3,t)
         view=toCam(add(m.p,lerp([-6.26,-10.76,3.68],[4.26,-9.67,2.36],w)),add(m.p,[.324,1.07,2.434]),43)
      }
      fade=crossAt(.474)*.614
      break
   case 'shot_07':
      t=11.1+j*10
      rise=smooth(.008,.884,j)
      look([9.482,-62.73,5.804],[2.45,-54.8,4.102],[.0,-34,1.755],[.0,-34,8.668],41,51,smooth(.0,.918,j))
      break
   case 'shot_08':
      t=21.1+j*10
      look([.0,-42.11,2.34],[.173,-36.37,2.741],[0.,-34.,5.044],[0.,-34.,.986],71,55,phase(0,.812))
      break
   case 'shot_09':
      rise=1
      look([26.64,15.803,37.486],[25.514,14.608,37.483],[26.53,11.03,37.163],[26.39,11.11,37.123],59,62)
      break
   case 'shot_10':
      t=19.75+j*6
      look([4.551,-110.864,13.31],major[0].eye,[0,22.653,22.7],major[0].target,44,46)
      break
   default:near(major[0])
 }
 // Only an actual edit releases the shot's architectural detail.
 view.take=splice?s.id+'@'+splice:s.id
 return fade
}


// One minute at street level. Each cut has its own time of day and a matching focal length.
// Eye and target are stored as world positions to keep an actor's feet fixed during a slow dolly.
const streetCuts=[
 [ 4.1,0,'水刚刚漫过最低的一级石阶。','星月镜湖 · 南埠',
   [-.092,-78.6,2.36],[.371,-74.951,2.36],[.56,-72.632,1.269],[.411,-64.2,3.76],53,52],
 [ 8.5,0,'达里娅收起缆绳，回头望了一眼湖面。','船娘 · 镜湖渡口',7],
 [12.7,0,'进城的路，贴着泉水往上走。','双水阶 · 釉砖与铜嵌条',
   [-4.68,-22.52,2.157],[-4.72,-19.676,3.761],[-4.01,-18.576,2.073],[-3.65,-15.32,5.647],56,55],
 [17.3,0,'廊柱之间，只有风和水声。','八瓣泉 · 水庭',
   [-.946,-13.31,5.86],[1.061,-10.35,5.86],[.23,-4.77,5.853],[-.41,-4.67,5.505],56,56],
 [20.7,0,'杯沿还沾着一点薄荷香。','东廊 · 铜壶与椰枣',
   [7.104,-3.361,5.565],[7.46,-2.487,5.438],[8.31,-2.035,5.27],[8.337,-2.103,5.23],44,44],
 [24.7,0,'抬头，门楣上刻着白昼的星辰。','山门 · 十三级石阶',
   [1.007,13.51,5.86],[.756,17.18,5.86],[-.014,22.31,8.42],[.1,22.419,9.233],52,54],
 [27.8,0,'手碰得到的地方，铜色最亮。','山门 · 雪松与旧铜',
   [-1.21,20.633,7.807],[-.459,21.13,7.86],[.414,22.801,7.947],[-.31,22.853,7.84],54,45],
 [31.3,0,'蓝巷里，门边的陶罐在晒太阳。','舍夫蓝巷 · 雪松门',
   [-29.613,-17.577,10.101],[-30.666,-18.636,10.111],[-33.212,-18.681,10.064],[-33.181,-18.557,10.204],59,57],
 [35.9,0,'娜迪亚转动手里的砖，釉面闪了一下。','陶匠 · 花砖工坊',5],
 [40.2,0,'雅斯敏从茶亭端来一杯新茶。','茶师 · 悬园',3],
 [44.6,1,'斜阳越过水面，落在池边的铜灯上。','玫瑰温泉 · 岩窟',
   [65.111,-10.162,35.61],[65.146,-12.125,35.61],[53.816,-18.021,35.19],[53.17,-19.39,35.17],61,54],
 [49.2,1,'莱拉举起星盘，对准西沉的太阳。','观星师 · 北崖穹顶',1],
 [53.8,2,'入夜，法里德点亮第一盏玻璃灯。','玻璃匠 · 万花灯市',0],
 [60.,2,'一路灯影，送你回到镜湖。','万花灯市 · 拱廊',
   [-22.351,-18.019,10.1],[-21.881,-24.53,10.1],[-21.21,-26.706,11.997],[-22.331,-31.009,10.647],60,64],
].map((v,i,a)=>({id:'lane_'+i,startSec:i?a[i-1][0]:0,endSec:v[0],caption:v[2],subCaption:v[3],v}))
function streetView(s,w,L){
 const q=s.v
 light=mode=q[1];rise=rain=palette=0;hues=[...tones[light]]
 // Fixed relative timing also makes a single frame reproducible when a review link opens paused.
 t=25.75+movie.position
 const a=mix(w,smooth(0,1,w),.56)
 if(q.length===5){
   const i=q[4],p=meta.cast.residents[i]
   let b=unit(sub(p.eye,p.target)),l=unit(cross(b,[0,0,1]))
   const d=add(p.eye,add(mul(l,.72-a*1.11),mul(b,.114-.761*a)))
   const aim=add(p.target,add([0,0,.09+.221*a],mul(l,-.08+.32*a)))
   view=toCam(d,aim,46.-6.*a)
   Caravan.greet(i,t-w*5.4)
   movie.cameo=[i,smooth(.0,.16,w)*(1.-smooth(.76,1.,w))]
 }else{
   view=toCam(lerp(q[4],q[5],a),lerp(q[6],q[7],a),mix(q[8],q[9],a))
   Caravan.clear()
 }
 return 0
}

function movieBar(){
 const done=movie.position>=movie.len
 $('#moviePlay').textContent=done?'重播':movie.held?'继续':'暂停'
 $('#audio').textContent=movie.sound?'静音':'开启声音'
 $('#audio').setAttribute('aria-pressed',String(movie.sound))
}
function paintMovie(){
 const p=clamp(movie.position,0,movie.len)
 const tales=movie.street===2
 const takes=tales?(movie.chapter?.shots||Snapshots.script):movie.street?streetCuts:tour.modes[movie.len===60?'quick60s':'full90s'].shots
 const s=takes.find(k=>p<k.endSec)||takes.at(-1)
 const L=s.endSec-s.startSec,offset=p-s.startSec
 movie.cameo=null
 const f=(tales?Snapshots.frame:movie.street?streetView:setupCamera)(s,clamp(offset/L),L)
 view.take??=s.id
 if(movie.cue!==s.id){
    movie.cue=s.id
    $('#verse').textContent=s.caption
    $('#spot').textContent=pad(takes.indexOf(s)+1)+'   /   '+s.subCaption
 }
 let dip=1.-smooth(0,.25,Math.min(offset,L-offset))
 if(p>movie.len-.31)dip=0
 $('#dissolve').style.opacity=String(Math.max(.32*dip,.506*f))
 $('#subtitle').style.opacity=String(smooth(.115,.69,offset)*(p>movie.len-1?1.:smooth(.068,.465,L-offset)))
 $('#movieTime').value=p
 $('#movieClock').textContent=hh(p)+' / '+hh(movie.len)
 dirty=true
}
function startMovie(length=90,user=false,at=null,street=false,chapter=null){
 if(movie.active)exitMovie()
 movie.saved={view,t,mode,light,palette,zone,tag,shot,tab,paused,route,seat,stop,personAt,hues,rise,rain,quiet,roaming,saluteUntil}
 unhook()
 tag=zone='ALL';shot=tab=0;paused=false;quiet=false
 Object.assign(movie,{active:true,street,chapter,len:length,sound:user&&!muted,held:at!==null,position:clamp(at||0,0,length),cue:null})
 movie.begin=performance.now()-1000*movie.position
 document.body.classList.add('film')
 $('#movieExit').textContent=chapter&&movie.saved.roaming?'回到原处':'退出'
 $('#movie').hidden=false;$('#audio').hidden=false;$('#movieTime').max=length
 $('#toast').style.opacity=0
 movieBar();paintMovie();score()
 board.focus({preventScroll:true})
}
function holdMovie(){
 if(!movie.active)return
 movie.held=!movie.held
 if(movie.held)silenceTrack()
 else{
   if(movie.position>=movie.len)movie.position=0
   movie.begin=performance.now()-1000*movie.position
   score()
 }
 movieBar();paintMovie()
}
function stepMovie(){
 if(movie.held)return
 movie.position=clamp(.001*(performance.now()-movie.begin),0,movie.len)
 if(movie.position===movie.len){movie.held=true;silenceTrack();movieBar()}
 paintMovie()
}
function exitMovie(takeover=false){
 if(!movie.active)return
 movie.active=false;Caravan.clear();silenceTrack()
 if(!takeover){
   ;({view,t,mode,light,palette,zone,tag,shot,tab,paused,route,seat,stop,personAt,hues,rise,rain,quiet,roaming,saluteUntil}=movie.saved)
 }else{
   delete view.take
   quiet=movie.saved.quiet
   if(rise>.5)mode=3
   paused=idle()
 }
 movie.saved=movie.chapter=null
 document.body.classList.remove('film')
 $('#movie').hidden=true
 if(!view)view=toCam(major[0].eye,major[0].target,major[0].fov)
 announce();board.focus({preventScroll:true})
}
function movieControls(){
 click('#street',()=>startMovie(60,true,null,true))
 click('#lanes',()=>startMovie(90,true,null,2))
 click('#quick',()=>startMovie(60,true))
 click('#full',()=>startMovie(90,true))
 click('#moviePlay',()=>{holdMovie();board.focus({preventScroll:true})})
 click('#movieExit',()=>exitMovie())
 click('#audio',()=>{
    movie.sound=!movie.sound;muted=!movie.sound
    if(movie.sound)contextForOasis()
    movieBar();score();board.focus({preventScroll:true})
 })
 $('#movieTime').oninput=e=>{
    movie.held=true;silenceTrack();movie.position=clamp(+e.target.value,0,movie.len)
    movieBar();paintMovie()
 }
 document.addEventListener('visibilitychange',()=>{
   if(document.hidden&&movie.active&&!movie.held)holdMovie()
 })
}
// Neighbours are declared by the builder. Floors with overlapping XY projections
// but no doorway (stacked landings, terraces above the souk) can never be joined.
function createFootnet(base,sets){
 const {step,empty,zScale}=base,limit=base.maxStep+.00001
 const tiles=[...base.zones],routes=[],links=new Map()
 for(const data of sets)if(data){
   if(data.step!==step||data.empty!==empty||data.zScale!==zScale)throw Error('步道采样不一致')
   tiles.push(...data.zones)
   routes.push(...data.routes)
 }
 const byId=new Map(tiles.map(a=>[a.id,a]))
 if(tiles.length!==byId.size)throw Error('步道重名')
 for(const a of tiles)links.set(a,[])
 function connect(a,b){
   if(!a||!b)throw Error('步道接口缺失')
   if(!links.get(a).includes(b))links.get(a).push(b)
   if(!links.get(b).includes(a))links.get(b).push(a)
 }
 for(const data of sets)for(const [a,b]of data?.junctions||[])connect(byId.get(a),byId.get(b))
 for(const r of routes){
   const sections=[r.from,...r.via,r.to].map(k=>byId.get(k))
   sections.slice(1).forEach((a,i)=>connect(sections[i],a))
 }
 function cell(a,x,y){
   const i=Math.round((x-a.x)/step),j=Math.round((y-a.y)/step)
   if(i<0||i>=a.w||j<0||j>=a.h)return null
   let z=a.z[j*a.w+i]
   return z===empty?null:z*zScale
 }
 function legal(a,x,y,z,u,v){
   const ok=h=>h!==null&&Math.abs(h-z)<=limit
   const h=cell(a,u,v)
   if(!ok(h))return null
   if(x!==u&&y!==v){
     const b=cell(a,u,y),c=cell(a,x,v)
     if(!ok(b)||!ok(c)||Math.abs(b-h)>limit||Math.abs(c-h)>limit)return null
   }
   return h
 }
 function open(a,rise){return !((a.id==='shrine'||a.tidal)&&rise<.9999)}
 function advance(a,x,y,z,u,v,rise=0){
   const h=legal(a,x,y,z,u,v)
   // A stair may have been laid on top of an old level apron. Step onto
   // its first tread before the height delta to the next one grows too large.
   let best=h===null?null:{a,z:h}
   for(const next of links.get(a)||[]){
     if(!open(next,rise))continue
     const level=cell(next,x,y)
     if(level===null||Math.abs(level-z)>limit)continue
     const f=legal(next,x,y,z,u,v)
     if(f===null||Math.abs(level-f)>limit)continue
     if(!best||f>best.z+.053)best={a:next,z:f}
   }
   return best
 }
 return {byId,tiles,links,routes,cell,legal,advance,open}
}
if(typeof module==='object'&&module.exports)module.exports={createFootnet}
// Compact navigation graph over the *same* surveyed cells as the walking controller.
// Tile ids matter. Two switchbacks at the same X,Y never share a node.
function createTrails(net,base,blockers=[],road=null){
 const {step,empty,zScale}=base,depth=Math.round(base.maxStep/zScale)
 const {tiles,links,cell}=net,loc=new Map(),passages=new Map()
 const directions=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]
 let count=0
 for(let a of tiles){
    loc.set(a,{start:count,offsets:directions.map(([x,y])=>x+y*a.w)})
    count+=a.w*a.h
 }
 const id=new Uint8Array(count),mask=new Uint8Array(count),clear=new Uint8Array(count)
 const X=new Float32Array(count),Y=new Float32Array(count),H=new Int16Array(count),toll=new Float32Array(count)
 const num=(a,i,j)=>i<0||i>=a.w||j<0||j>=a.h?-1:loc.get(a).start+i+j*a.w
 const node=(a,x,y)=>num(a,Math.round((x-a.x)/step),Math.round((y-a.y)/step))
 const point=i=>[Math.round(X[i]*1000)/1000,Math.round(Y[i]*1000)/1000,Math.round(H[i]*zScale*1000)/1000]
 function circle(a,x,y,r,f){
    const u=(x-a.x)/step,v=(y-a.y)/step,w=r/step
    if(u+w<0||v+w<0||u-w>=a.w||v-w>=a.h)return
    const i0=Math.max(0,Math.ceil(u-w)),j0=Math.max(0,Math.ceil(v-w))
    for(let j=j0;j<a.h&&j<=v+w;j++)for(let i=i0;i<a.w&&i<=u+w;i++){
       const k=loc.get(a).start+i+j*a.w
       if(H[k]===empty)continue
       let dx=X[k]-x,dy=Y[k]-y,sq=dx*dx+dy*dy
       if(sq<r*r)f(k,sq)
    }
 }
 for(const [t,a]of tiles.entries()){
    let k=loc.get(a).start
    H.set(a.z,k)
    for(let j=0;j<a.h;j++)for(let i=0;i<a.w;i++,k++){
      id[k]=t;X[k]=a.x+i*step;Y[k]=a.y+j*step
    }
    for(let q of blockers){
       const [x,y,z]=q.p,r=(q.r??.261)+.312
       circle(a,x,y,r,k=>{if(Math.abs(z-H[k]*zScale)<1.399)H[k]=empty})
    }
    // Leave the centre of the pack road to the animals. The verge remains
    // a walkable alternative even if the visitor has to come from the other side.
    if(road&&['dune','well','harbour','grove','bridge','quay'].includes(a.id)){
       for(let i=0;i<road.path.length;i+=3){
          const p=road.path[i]
          circle(a,p[0],p[1],1.73,(k,d)=>{toll[k]=Math.max(toll[k],Math.min(4.5,(3-d)*2.1))})
       }
    }
 }
 // Eight connected neighbours, with both side cells tested at a corner.
 for(let a of tiles){
    let k=loc.get(a).start
    for(let j=0;j<a.h;j++)for(let i=0;i<a.w;i++,k++){
       if(H[k]===empty)continue
       for(let h=0;h<8;h++){
          const [dx,dy]=directions[h],n=num(a,i+dx,j+dy)
          if(n<0||H[n]===empty||Math.abs(H[k]-H[n])>depth)continue
          if(h>3){
             const A=H[k+dx],B=H[k+dy*a.w]
             if(Math.abs(H[k]-A)>depth||Math.abs(H[k]-B)>depth||Math.abs(H[n]-A)>depth||Math.abs(H[n]-B)>depth)continue
          }
          mask[k]|=1<<h
       }
       clear[k]=mask[k]===255?4:1
    }
 }
 for(let d=1;d<4;d++)for(let k=0;k<count;k++){
    if(clear[k]<=d+1)continue
    const w=tiles[id[k]].w
    if(clear[k+1]===d||clear[k-1]===d||clear[k+w]===d||clear[k-w]===d)clear[k]=d+1
 }
 for(let k=0;k<count;k++){
    if(!mask[k])continue
    toll[k]+=[0,2.4,.56,.11,0][clear[k]]
    const a=tiles[id[k]]
    for(let b of links.get(a)){
       const n=node(b,X[k],Y[k])
       if(n<0||!mask[n]||Math.abs(H[k]-H[n])>depth)continue
       if(!passages.has(k))passages.set(k,[])
       passages.get(k).push(n)
    }
 }
 const cost=new Float64Array(count),prev=new Int32Array(count),used=new Uint8Array(count)
 const queue=[],score=[]
 function push(k,v){
    let i=queue.length
    while(i>0){
       const j=(i-1)>>1
       if(score[j]<=v)break
       queue[i]=queue[j];score[i]=score[j];i=j
    }
    queue[i]=k;score[i]=v
 }
 function pop(){
    const k=queue[0],last=queue.pop(),v=score.pop()
    if(queue.length){
       let i=0
       while(i*2+1<queue.length){
          let j=2*i+1
          if(score[j+1]<score[j])j++
          if(v<=score[j])break
          queue[i]=queue[j];score[i]=score[j];i=j
       }
       queue[i]=last;score[i]=v
    }
    return k
 }
 function nearby(a,p,avoid=[]){
    let best=-1,value=Infinity
    circle(a,p[0],p[1],1.6,(k,sq)=>{
       let d=sq+4*(p[2]-H[k]*zScale)**2
       if(!mask[k]||d>=value||toll[k]>48)return
       if(avoid.length){
          const dx=X[k]-p[0],dy=Y[k]-p[1]
          for(const [x,y,z,r=.56]of avoid){
             if(Math.abs(z-p[2])>1.42)continue
             const u=x-p[0],v=y-p[1],f=Math.max(0,Math.min(1,(u*dx+v*dy)/Math.max(.0000001,sq)))
             if(Math.hypot(u-dx*f,v-dy*f)<Math.min(r+.004,Math.hypot(u,v))-.0001)return
          }
       }
       value=d;best=k
    })
    return best
 }
 function segment(a,i,j,edges){
    const x=X[i],y=Y[i],dx=X[j]-x,dy=Y[j]-y
    const steps=Math.ceil(Math.hypot(dx,dy)/(.31*step))
    let p=i
    for(let l=1;l<=steps;l++){
       const u=x+dx*l/steps,v=y+dy*l/steps,n=node(a,u,v)
       // An arbitrary frame may step over a pixel corner in both axes.
       // Leave enough room for a 6.5 cm substep on either side of the line.
       for(let ox of [-.056,.056])for(let oy of [-.056,.056]){
          const t=node(a,u+ox,v+oy)
          if(t<0||!mask[t]||Math.abs(H[n]-H[t])>depth)return false
       }
       if(n===p)continue
       if(n<0||!mask[n]||toll[n]>48||clear[n]<edges||Math.abs(H[n]-H[p])>depth)return false
       const dir=loc.get(a).offsets.indexOf(n-p)
       if(dir<0||!(mask[p]&(1<<dir)))return false
       if(toll[n]>Math.max(.71,toll[i]+.18,toll[j]+.18))return false
       p=n
    }
    return true
 }
 function simplify(path,p){
    let result=[[...p]],i=0
    while(i<path.length){
       const k=path[i],a=tiles[id[k]],q=point(k),back=result.at(-1)
       if(Math.hypot(q[0]-back[0],q[1]-back[1],q[2]-back[2])>.002)result.push(q)
       let j=i+1
       // Preserve at least one grid cell on both sides of each real doorway.
       while(j+1<path.length&&id[path[j]]===id[k]&&id[path[j+1]]===id[k]&&j-i<34)j++
       while(j>i+1&&!segment(a,k,path[j],Math.min(2,clear[k],clear[path[j]])))j--
       i=j
    }
    return result
 }
 function find(a,p,b,q=b.start,rise=0,avoid=[]){
   if(!net.open(b,rise))return null
   const temp=new Map()
   if(avoid.length)for(const t of tiles)for(const [x,y,z,r=.56]of avoid){
      circle(t,x,y,r+.27,(i,d)=>{
         if(Math.abs(H[i]*zScale-z)<1.4){
           if(!temp.has(i))temp.set(i,toll[i])
           toll[i]=Math.max(toll[i],d<(r+.054)**2?85:4)
         }
      })
   }
   const start=nearby(a,p,avoid),goal=nearby(b,q)
   if(start<0||goal<0){
      for(const [i,v]of temp)toll[i]=v
      return null
   }
   cost.fill(Infinity);used.fill(0);queue.length=score.length=0
   prev[start]=-1;cost[start]=0;push(start,0)
   let path=null
   while(queue.length){
      let k=pop()
      if(used[k])continue
      if(k===goal){
         let list=[]
         for(let i=k;i>=0;i=prev[i])list.push(i)
         path=simplify(list.reverse(),p)
         break
      }
      used[k]=1
      function relax(j,d){
         if(used[j]||toll[j]>48)return
         const c=cost[k]+d*(1+.5*(toll[k]+toll[j]))
         if(c>=cost[j])return
         cost[j]=c;prev[j]=k
         const x=X[j]-X[goal],y=Y[j]-Y[goal],z=zScale*(H[j]-H[goal])
         push(j,c+Math.sqrt(x*x+y*y+z*z)*1.034)
      }
      const offsets=loc.get(tiles[id[k]]).offsets
      for(let h=0;h<8;h++)if(mask[k]&(1<<h))relax(k+offsets[h],h<4?step:step*1.414214)
      for(let n of passages.get(k)||[])if(net.open(tiles[id[n]],rise))relax(n,.152)
   }
   for(const [i,v]of temp)toll[i]=v
   return path
 }
 return {find,mask,passages}
}
if(typeof module==='object'&&module.exports)module.exports={createTrails}
// Hold the shared clock before a moving body reaches a visitor. The camel gait,
// load, hands, curtain and buyer all use the same clock and resume together.
// Positions come from the original rig and collision code, including the turn
// into the stable. Only a short strip of future footprints is kept per walk.
const QuayYield=(()=>{
 const key=Symbol('quayYield'),hz=10,slots=10
 const {abs,min,max,floor,sqrt}=Math
 function pads(actors){
   const out=Object.create(null)
   for(const q of actors){
      if(q.r>0)out[q.name]=Waylife.actorFootprints({train:[q],z:q.p[2]})
   }
   return out
 }
 function forecast(bank,k){
   const i=k%slots
   let b=bank[i]
   if(!b||b.tick!==k){
      const cast=OasisTrain.stage(Dromeway.frame(k/hz),null)
      b=bank[i]={tick:k,feet:pads(Object.values(cast).flat())}
   }
   return b.feet
 }
 function close(s,feet,margin){
   for(const name in feet)for(const p of feet[name]){
      if(abs(s.z-p[2])>1.55)continue
      const x=p[0]-s.x,y=p[1]-s.y,r=p[3]+margin
      if(x*x+y*y<r*r)return true
   }
   return false
 }
 // First contact along a swept disc, in seconds from the current pose.
 // A bystander may move away at any time, even from a very narrow gap.
 function contact(s,a,b,lo,hi){
   let first=1
   for(const name in a){
      if(!b[name])continue
      for(let j=0;j<a[name].length;j++){
         const p=a[name][j],q=b[name][j]
         if(abs(s.z-p[2])>1.55)continue
         const x=p[0]-s.x,y=p[1]-s.y,u=q[0]-p[0],v=q[1]-p[1]
         const toward=-(x*u+y*v)
         if(toward<=1e-11)continue
         const r=p[3]+.027,d=x*x+y*y-r*r
         if(d>2*toward)continue
         const len=u*u+v*v,disc=toward*toward-d*len
         if(disc<0)continue
         const at=max(0,(toward-sqrt(disc))/len)
         if(at<=1)first=min(first,lo+(hi-lo)*at)
      }
   }
   return first
 }
 // The porter crosses the only wide exit between the counter and the saddle.
 // On the other side of the delivery there is only 4 cm left between the
 // receiver's and camel's collision circles. Leave the south end open until
 // the visitor has stepped back or rounded the corner of the counter.
 function inHandoff(s){
   const r=s.road
   if(r.after<-.16||r.after>6.35)return false
   const p=r.sample(r.L,0)
   const x=(s.x-p[0])*r.side,y=s.y-p[1]
   return abs(s.z-p[2])<1.35&&x>.666&&x<1.677&&y>-.249&&y<1.005
 }
 function brake(seconds,dt){
   // Ease into a finite stop. dt caps the last step even at low frame rates.
   const left=max(0,seconds-.04),u=min(1,left/.45)
   return min(sqrt(u*(2-u)),left/max(.00001,dt))
 }
 function hidden(s){return !!s?.[key]?.hidden}
 function pace(s,dt,wanted,quiet){
   if(!s?.road)return wanted
   const state=s[key]??={bank:[],speed:1}
   if(quiet){
      // Rendering is suspended, so discard all stale visible blockers.
      s.train=[];state.hidden=true;state.overlap=false;state.speed=1
      return 1
   }
   const k=floor(s.clock*hz),aisle=inHandoff(s)
   let feet
   if(state.hidden||!s.train){
      const cast=OasisTrain.stage(s.road,null)
      feet=pads(Object.values(cast).flat())
      // On restoring a crowd, never put a person or saddle around the camera.
      // The party continues behind the scenes; the visitor is free to step out.
      if(close(s,feet,state.overlap?.17:.005)||aisle&&s.road.after>.67){
         s.train=[];state.hidden=true;state.overlap=true;state.speed=1
         return 1
      }
      state.hidden=state.overlap=false
   }else feet=pads(s.train)
   if(aisle&&s.road.after<.845)wanted=min(wanted,brake(.47-s.road.after,dt))
   if(wanted>0&&close(s,feet,1.24)){
      let before=0
      for(let j=1;j<=6;j++){
         const next=forecast(state.bank,k+j),after=(k+j)/hz-s.clock
         const hit=contact(s,feet,next,before,after)
         if(hit<1){
            wanted=min(wanted,brake(hit,dt))
            break
         }
         feet=next;before=after
      }
   }
   state.speed=min(wanted,state.speed+dt*2.52)
   return state.speed
 }
 return {pace,hidden}
})()


// Observed in real time from the walking camera. No dialogue, save, cut or input lock.
const Waylife=(()=>{
 function open(s,t,phase){
    const here=Dromeway.passing(s.x,s.y)
    if(!here)return
    let offset=18.3
    if(here.d<24){
      const closing=here.s>Dromeway.length-24
      offset=max(0,here.time-(closing?7.55:5.17))
    }else if(s.y>-27)offset=Dromeway.arrival-24.
    s.clock=phase??offset
    s.lastLife=t;s.events={};s.cues={};s.hello={}
    s.road=Dromeway.frame(s.clock)
 }
 function distance(s,p){return hypot(s.x-p[0],s.y-p[1])}
 function actorFootprints(s){
    const bodies=[]
    for(const q of s.train||[]){
       if(q.r<=0||abs(q.p[2]-s.z)>1.51)continue
       bodies.push([...q.p,q.r+.268])
       if(q.name.startsWith('trainDrom')){
          const v=[-sin(q.yaw),cos(q.yaw)]
          for(const k of [-.657,.64,1.114]){
             const p=add(q.p,[k*v[0],k*v[1],0])
             bodies.push([...p,k>1?.563:.834])
          }
       }
    }
    return bodies
 }
 function arrival(s,dt){
    let pace=1
    // The guide checks the road. A visitor can walk alongside or move back out of his way.
    if(!quiet&&s.road&&s.train&&s.road.after<-.15){
      for(const q of s.train){
        if(q.r<=0||q.name==='trainReceiver'||Math.abs(q.p[2]-s.z)>1.62)continue
        const dx=s.x-q.p[0],dy=s.y-q.p[1]
        const ahead=-dx*sin(q.yaw)+dy*cos(q.yaw),right=dx*cos(q.yaw)+dy*sin(q.yaw)
        if(ahead<.08||ahead>3.07||abs(right)>1.43)continue
        const beast=q.name.startsWith('trainDrom')
        const verge=smooth(beast?.915:.573,beast?1.28:.896,abs(right))
        const safe=smooth(beast?1.722:.84,beast?2.659:1.798,ahead)
        pace=min(pace,max(verge,safe))
      }
    }
    if(typeof QuayYield!=='undefined')pace=QuayYield.pace(s,dt,pace,quiet)
    s.clock+=dt*pace
    s.road=Dromeway.frame(s.clock)
    if(s.road)s.road.time=t
    if(!quiet&&s.road&&!s.road.hide&&!(typeof QuayYield!=='undefined'&&QuayYield.hidden(s)))s.events.dromStation=s.road.s+s.road.outbound
    else delete s.events.dromStation
    s.awaiting=pace<.35
 }
 function step(s,t){
    if(!s?.events)return
    const elapsedTime=max(0,t-s.lastLife),dt=min(.24,elapsedTime)
    s.lastLife=t
    arrival(s,dt)
    if(typeof Doves!=='undefined')Doves.step(s,t)
    if(typeof Marquetry!=='undefined')Marquetry.step(s,t)
    // Pause an exchange while its people are hidden. Use the whole elapsed
    // interval here, even after a long frame. Leave the city clock, birds and
    // mechanisms alone. Walking away while hidden frees the spot for a replay.
    if(quiet){
       for(const [id,h] of Object.entries(s.cues)){
          const c=RoomPlay.cues[id]
          if(!c||distance(s,c.p)>c.radius+2.7||abs(c.p[2]-(s.z+1.21))>=1.88){
             delete s.cues[id];delete s.events[id]
          }else h.start+=elapsedTime
       }
       return
    }
    for(const [id,c] of Object.entries(RoomPlay.cues)){
       let h=s.cues[id],d=distance(s,c.p)
       const floor=Math.abs(c.p[2]-(s.z+1.21))<1.88
       const room=c.zone===s.a.id||c.zone===s.a.from||c.zone===s.a.to
       if(!h&&room&&floor&&d<=c.radius){
          const b=basis(view),q=sub(c.p,b.eye),depth=dot(q,b.front)
          const facing=(q[0]*b.front[0]+q[1]*b.front[1])/max(d,.15)
          // One-time exchanges must enter the frame before their first
          // gesture. On a tall phone the horizontal field is much narrower.
          const inView=()=>depth>0&&abs(dot(q,b.up))*b.lens<.85*depth&&
                abs(dot(q,b.right))*b.lens<.80*depth*board.clientWidth/max(1,board.clientHeight)
          // When guiding someone specifically to an encounter, the route can
          // round a wall within earshot several seconds before the hands come
          // into view. Preserve the action until that final approach.
          const r=s.trip
          const requested=r?.walk&&r.dest.id===id
          const ready=requested?r.left[r.at]+distance(s,r.points[r.at])<1.72&&inView():
                         c.hold?inView():facing>.40
          if(ready)h=s.cues[id]={start:t}
       }
       if(!h)continue
       const elapsed=max(0,t-h.start)
       s.events[id]=min(elapsed,c.duration)
       const gone=(d>c.radius+2.7||!floor)&&elapsed>=c.duration
       // Keep completed handoffs in their final pose while walking backward.
       // The two hands and the object must leave the frame before resetting.
       if(gone&&c.hold){
          const b=basis(view),q=sub(c.p,b.eye),z=dot(q,b.front),r=1.18
          const y=1/b.lens,x=y*board.clientWidth/max(1,board.clientHeight)
          if(z>-r&&abs(dot(q,b.up))<z*y+r*hypot(1,y)&&
             abs(dot(q,b.right))<z*x+r*hypot(1,x))continue
       }
       // Require a fresh glance for a repeat, so the next pour does not
       // finish behind a visitor's back.
       const repeat=!c.hold&&elapsed>=c.duration+8.5&&room&&d<c.radius
       if(gone||repeat){delete s.cues[id];delete s.events[id]}
    }
    for(const i of Object.keys(s.hello)){
       const p=i==='8'?[1.52,-88.89,1.50]:meta.cast.residents[i].p
       if(distance(s,p)>6.7&&t-s.hello[i]>6.2)delete s.hello[i]
    }
    if(dt>0&&!paused&&t>saluteUntil){
       const i=nearLocal()
       if(i>=0&&s.hello[i]==null){
         s.hello[i]=t
         callLocal(i,true)
       }
    }
 }
 return {open,step,actorFootprints}
})()
// Star Oasis, on foot. Diegetic effects only. A single short-block stereo
// mixer serves the live AudioContext and the frame-locked Node recording.
// Distances are metres. The caravan has its own clock and can stop for you.
const WalkSound=(()=>{
 const rate=24000,TAU=Math.PI*2,bank=new Map()
 const {min,max,sin,cos,exp,sqrt,hypot,floor,round,abs}=Math
 const clamp=(v,a=0,b=1)=>max(a,min(b,v))
 const mix=(a,b,t)=>a+(b-a)*t
 const ease=x=>(x=clamp(x),x*x*(3-2*x))
 const ramp=(a,b,x)=>ease((x-a)/(b-a))
 const random=seed=>()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296}
 const offset=(p,x,y,z)=>[p[0]+x,p[1]+y,p[2]+z]
 const arrival=137.47908/1.29+.55
 // Synthetic, reusable individual objects. Variations change the heel roll,
 // clapper rebound, grit density and the pitch of each bubble independently.
 const brassTones={pawl:.136,stopPin:.241,bearing:.311,brassLeaf:.258,scoop:.227,beads:.294}
 const durations={...brassTones,pad:.314,pave:.299,sandal:.255,sole:.23,deck:.276,mat:.236,
   bell:1.72,rivet:.44,coin:.36,clay:.37,cup:.51,glass:.55,wood:.23,cloth:.56,
   wool:.94,page:.414,nib:.296,leather:.4,groan:.60,rope:.636,drop:.4,feather:.162,
   pour:1.84,stream:2.12,fill:2.19,slosh:.8,rill:1.43,shore:1.94,spring:1.58}
 function sound(name,variant=0){
   variant=variant&7
   if(name==='pour'||name==='stream'||name==='fill')variant&=1
   const code=name+variant
   if(bank.has(code))return bank.get(code)
   let seed=362573+variant*239341
   for(const c of name)seed=Math.imul(seed,439)+c.charCodeAt(0)
   const rand=random(seed),bipolar=()=>rand()*2-1
   const length=durations[name],a=new Float32Array(Math.ceil(rate*length))
   const put=(start,seconds,fn)=>{
     let k=round(start*rate),n=min(round(seconds*rate),a.length-k)
     for(let j=0;j<n;j++)a[k+j]+=fn(j/rate,j/n)
   }
   // A struck object is a set of damped, inharmonic resonances. Each mode
   // is excited once. There is no sequencer or pitched musical material.
   function ring(at,hz,tau,g,parts=[[1,1],[1.68,.41],[2.719,.25],[3.464,.19]],dip=0){
     for(let i=0;i<parts.length;i++){
       const [ratio,amp,life]=parts[i],w=TAU*hz*ratio,f=rand()*.61
       const sustain=tau*(life||1/(1+.56*i)),level=amp*g
       if(dip){
         put(at,sustain*5.6,t=>level*sin(w*t*(1+dip*exp(-t*77))+f)*min(1,t*2220)*exp(-t/sustain))
         continue
       }
       // Recur a damped sinusoid. A cold, many-mode bell should not steal
       // a whole video frame the first time it enters hearing range.
       const h=w/rate,d=exp(-1/(sustain*rate)),b1=2*d*cos(h),b2=d*d
       let x=level*sin(f),y=level*sin(f-h)/d
       const k=round(at*rate),n=min(a.length-k,round(sustain*5.6*rate))
       for(let j=0;j<n;j++){
         a[k+j]+=x*min(1,j*2220/rate)
         const z=x*b1-y*b2;y=x;x=z
       }
     }
   }
   // The rotation increment also rotates as a bubble rises and shrinks.
   function bubble(at,tau,level,freq,sweep,attack){
     const step=TAU*freq/rate,bend=step*sweep/rate
     const c=cos(bend*2),s=sin(bend*2),decay=exp(-1/(tau*rate))
     let x=level,y=0,u=cos(step+bend)*decay,v=sin(step+bend)*decay
     const k=round(at*rate),n=min(a.length-k,round(4.1*tau*rate))
     for(let j=0;j<n;j++){
       a[k+j]+=y*min(1,j*attack/rate)
       const xx=x*u-y*v,uu=u*c-v*s
       y=x*v+y*u;x=xx;v=u*s+v*c;u=uu
     }
   }
   // Difference of two filtered pressures, with a slowly changing grain.
   function friction(at,len,g,fast=.58,slow=.12,attack=.21,decay=1.45){
     let f=0,l=0,grain=0,fall=1,delta=0
     const k=round(at*rate),n=min(a.length-k,round(len*rate))
     for(let j=0;j<n;j++){
       if(!(j&31))delta=(max(0,1-(j+32)/n)**decay-fall)/32
       f+=fast*(bipolar()-f);l+=slow*(f-l);grain+=.008*(bipolar()-grain)
       a[k+j]+=g*(f-l)*min(1,j/(n*attack))*fall*(.73+min(1.23,10*abs(grain)))
       fall+=delta
     }
   }
   function grains(at,len,count,g,fast=.74){
     for(let j=0;j<count;j++){
       const u=rand(),d=.002+rand()*.015
       friction(at+u*len,d,g*(.15+rand()**2)*sin(Math.PI*u),fast,.173,.11,2.3)
     }
   }
   // Excite a broad, lossy mode with random pressure. The same shoe has a
   // deeper, less regular impact on sand than it does on the wooden deck.
   function pressure(at,len,freq,width,level,rise=.065,tail=1.83){
     let last=0,b=0,pulse=0,fall=1,delta=0
     const w=TAU*freq/rate,r=exp(-Math.PI*width/rate),k=2*r*cos(w),r2=r*r
     const g=1.414*sin(w)*sqrt(1-r2)
     const first=round(at*rate),n=min(a.length-first,round(len*rate))
     for(let j=0;j<n;j++){
       if(!(j&31))delta=(max(0,1-(j+32)/n)**tail-fall)/32
       const x=last*k-r2*b+g*bipolar()
       pulse+=.011*(bipolar()-pulse)
       b=last;last=x
       a[first+j]+=x*level*(.82+6*abs(pulse))*min(1,j/(n*rise))*fall
       fall+=delta
     }
   }
   const scale=.93+.14*rand()
   switch(name){
     case 'pawl':case 'stopPin':{
       // A little spring finger rides off a tooth. Its return takes a
       // fraction longer on a loaded stop, where the frame also answers.
       const stop=name==='stopPin',bounce=stop?.019+.016*rand():.008+.009*rand()
       const hz=(stop?633:1343)*(.988+.024*rand())
       const modes=stop?[[1,1],[1.87,.47,.68],[3.32,.53,.43],[5.26,.22,.25]]:
                       [[1,.57],[1.524,1,.65],[2.637,.43,.41],[4.084,.16,.27]]
       friction(0,.013,.72,.67,.192,.067,2.4)
       ring(.0007,hz,stop?.032:.014,.56,modes)
       pressure(.001,stop?.074:.033,stop?354:777,stop?221:452,.33,.041,2.22)
       friction(bounce,.019,.33,.544,.127,.054,2.68)
       ring(bounce,hz*1.013,stop?.018:.007,.16+.12*rand(),modes)
       if(stop)ring(.006,282*scale,.021,.335,[[1,1],[2.379,.34],[4.49,.19]])
       break
     }
     case 'bearing':{
       // Uneven drag at the journal. The table supplies the instant
       // the pin releases. Each scrape then dies away on its own.
       const dur=.224+.066*rand()
       pressure(.001,dur,365*scale,165,.245,.102,1.29)
       friction(0,dur,.61,.304,.058,.143,1.64)
       for(let j=0;j<5;j++){
         const t=dur*(.131*j+.034*rand()+.008*j*j)
         const load=(.53+.56*rand())*(1-.137*j)
         pressure(t,.044,926*scale,639,.327*load,.124)
         ring(t,765*(.95+.115*rand()),.008,.216*load,[[1,1],[1.894,.64],[3.13,.25]])
       }
       break
     }
     case 'brassLeaf':{
       // Thin overlapping leaves brush together. A softened edge briefly
       // flexes in its mount, with almost no weight in the lower modes.
       const t=.021+.035*rand()
       friction(.001,.171,.35,.564,.174,.11,1.72)
       pressure(.002,.189,1145*scale,711,.148,.121)
       ring(t,1487*scale,.031,.24,[[1,.49],[1.229,.84,.65],[2.05,.49,.39],[3.66,.15,.28]],.034)
       friction(t,.052,.38,.712,.19,.073,1.62)
       grains(t+.008,.084,7,.151,.512)
       break
     }
     case 'scoop':{
       // The thin hollow brass bucket rocks on a pin, then rests against
       // its seat. The two short responses are coupled through the rim.
       const hz=762*(.978+.044*rand()),t=.023+.019*rand()
       const modes=[[1,.78],[1.083,.37],[1.89,.72,.65],[3.037,.31,.47],[4.833,.18,.28]]
       friction(.001,.032,.55,.652,.143,.082,2.02)
       pressure(.004,.052,471*scale,234,.263,.052)
       ring(.002,hz,.033,.484,modes)
       ring(t,hz*1.009,.021,.129+.074*rand(),modes)
       break
     }
     case 'beads':{
       // Miniature spray on the blue enamel inlay, just a few beads.
       friction(.002,.213,.201,.568,.238,.249,1.36)
       for(let j=0;j<15;j++){
         const t=.001+(.011*j+.00031*j*j)*(.92+.154*rand())
         bubble(t,.0036+.0082*rand(),(.117+.203*rand())*(1-j/19),841+rand()**2*1558,3.6+4.9*rand(),1573)
       }
       break
     }
     case 'feather':{
       // A short downstroke followed by a quieter, sharper return of the primaries.
       const w=.056+.009*rand()
       pressure(.0,w*1.75,178+47*rand(),117,.26,.25,1.995)
       friction(.004,w*1.45,.895,.274,.121,.23,1.91)
       friction(.058,w,.272,.56,.18,.33,1.56)
       grains(.062,.024,5,.074,.47)
       break
     }
     case 'pad':case 'pave':case 'sandal':case 'sole':case 'deck':case 'mat':{
       const heavy=name==='pad'||name==='pave',sand=name==='pad'||name==='sandal'
       const deck=name==='deck',soft=name==='mat'
       const roll=(heavy?.051:.037)+.036*rand()
       const f=(heavy?104:deck?175:148)*scale
       // A padded foot settles onto its toes. No hard horseshoe transient.
       ring(.006,f,heavy?.028:.016,heavy?.37:.22,[[1,1],[1.86,.43],[2.96,.21]],.24)
       pressure(.002,heavy?.112:.086,f,f*.77,.56)
       pressure(roll,.112,f*1.376,f*.94,.244+rand()*.18,.121,1.59)
       friction(roll,.113,.34,heavy?.108:.145,.024,.13,1.93)
       if(sand){
         pressure(.002,.152,488*scale,344,.148,.17)
         pressure(roll,.128,832*scale,646,.071+rand()*.054,.19)
         friction(.004,.196,heavy?.58:.49,.42,.139,.097+rand()*.194,1.42)
         grains(.012,.146,heavy?32:24,.32)
         friction(.103+.031*rand(),.098,.109+.184*rand(),.39,.13,.216,1.81)
       }else if(soft){
         friction(.011,.193,.71,.285,.084,.2,1.52)
         pressure(.027,.139,352*scale,313,.16,.24)
       }else{
         ring(.001,(deck?367:589)*scale,.009,heavy?.137:.181,undefined,.14)
         ring(roll,(deck?238:452)*scale,.011,.117)
         pressure(.001,.072,562*scale,416,.176,.048)
         pressure(roll,.065,682*scale,483,.111,.081)
         friction(.002,.061,.41,.623,.166,.061,2.09)
         friction(roll,.084,.29,.622,.2,.08,1.8)
         if(deck)ring(.012,232*scale,.056,.24,[[1,1],[1.423,.43],[2.138,.27]])
         else grains(.051,.099,8,.15)
       }
       let lo=0,body=0
       const absorb=sand?.41:soft?.27:.617
       for(let i=0;i<a.length;i++){
         lo+=absorb*(a[i]-lo);body+=absorb*(lo-body)
         a[i]=body*.74+a[i]*.26
       }
       break
     }
     case 'bell':{
       // A small, worn brass neck bell, heard from the side of the road.
       // The split rim modes beat against each other, then a softer rebound.
       const f=(variant<4?917:713)*(.997+.006*rand())
       const modes=[[1,.37,1],[1.006,.22,.88],[1.516,.74,.69],[1.542,.23,.49],
                    [2.339,.66,.56],[3.147,.294,.375],[4.08,.233,.22],[5.17,.111,.18]]
       const tau=.295+.076*rand()
       friction(0,.038,.66,.89,.217,.042,2.73)
       ring(.002,f,tau,.648,modes)
       ring(.018,f*.522,.079,.145,[[1,1],[2.67,.28]])
       ring(.063+.116*rand(),f*1.001,tau*.71,.172+.244*rand(),modes)
       if(rand()<.42)ring(.221+.097*rand(),f*1.002,tau*.54,.166,modes)
       break
     }
     case 'coin':case 'rivet':{
       const f=(name==='coin'?2137:1325)*scale
       for(let j=0;j<(name==='coin'?4:2);j++){
         const at=j*(.022+rand()*.033)
         ring(at,f*(1+.27*rand()),.038,.69/(1+j*.4),[[.83,.5],[1,1],[1.394,.42],[2.836,.21]])
         friction(at,.025,.4,.9,.15,.05)
       }
       break
     }
     case 'wood':
       ring(.001,247*scale,.034,.76,[[1,1],[1.779,.47],[2.608,.26],[4.77,.14]],.071)
       friction(.001,.071,.83,.52,.056,.063,2.7)
       ring(.052,358*scale,.019,.21)
       break
     case 'clay':case 'cup':case 'glass':{
       const f=(name==='glass'?1923:name==='cup'?1156:640)*scale
       const life=(name==='glass'?.103:name==='cup'?.078:.053)*scale
       const modes=[[1,.72],[1.025,.34],[1.64,.62],[2.414,.29],[3.991,.11]]
       ring(.002,f,life,.89,modes)
       ring(.031+rand()*.034,f*1.047,life*.61,.167,modes)
       friction(0,.042,.76,.72,.224,.065,2.74)
       break
     }
     case 'groan':case 'leather':{
       const pivot=name==='groan',dur=length*.894
       const hz=(pivot?221:386)*scale
       // Stick-slip friction flexes an axle or a loaded saddle strap.
       const n=pivot?14:8
       for(let j=0;j<n;j++){
         const u=j/n,at=dur*((.81*u+.13*u*u)+.042*rand())
         const f=hz*(.71+.284*sin(u*4.17)+.206*u+.272*rand())
         const pulse=.16+.36*rand()+.57*sin(Math.PI*u)
         pressure(at,.047+rand()*.079,f,pivot?32:84,pulse*.234,.08)
         ring(at,f,.008+rand()*.017,pulse*.116,[[1,1],[1.79,.34],[3.652,.19]],.08)
         friction(at,.033,pulse*.149,.541,.051,.061)
       }
       friction(0,dur,.78,.214,.039,.27,1.39)
       friction(dur*.39,dur*.544,.33,.31,.117,.222,1.74)
       break
     }
     case 'cloth':case 'wool':case 'page':case 'rope':case 'nib':{
       const f={cloth:.308,wool:.214,page:.658,rope:.341,nib:.681}[name]
       const leg=length*(.54+.34*rand())
       friction(.011,leg,.883,f,f*.255,.193+.25*rand(),1.31)
       friction(.038+leg*.38,length*.591,.592,f*.89,f*.211,.13+.15*rand(),1.52)
       pressure(.018,leg,1576*f,1315*f,.221,.217+.322*rand(),1.22)
       pressure(.011+leg*.41,leg*.674,2121*f,1744*f,.1,.319,1.47)
       if(name==='wool'){
         friction(.36,.35,.49,.108,.013,.093,2.51)
         pressure(leg*.685,.293,148,93,.18,.121,2.33)
       }
       if(name==='rope')for(let j=0;j<7;j++)friction(.079*j+.004*rand(),.117,.663,.19,.058,.23)
       if(name==='page')pressure(leg*.62,.045,418,213,.311)
       if(name==='page'||name==='nib')grains(.017,length*.7,14,.284,.82)
       if(name==='cloth'||name==='wool'){
         let a1=0,a2=0
         const k=name==='cloth'?.481:.31
         for(let i=0;i<a.length;i++){
           a1+=k*(a[i]-a1);a2+=k*(a1-a2);a[i]=a[i]*.321+a2*.679
         }
       }
       break
     }
     case 'spring':case 'rill':case 'shore':{
       // A quiet pool has occasional soft escaping bubbles. At the lake the
       // long wash of a small wave dominates; a falling rill has finer spray.
       const shore=name==='shore',pool=name==='spring',d=length*.948
       const f=shore?168:pool?366:728
       pressure(.007,d,f*scale,f*.93,.246,.36,.83)
       pressure(d*.286,d*.687,f*1.61,f,.133,.397,1.32)
       friction(.006,d,shore?.69:.54,shore?.233:.488,.065,.34,.646)
       friction(.146*d,d*.68,.363,.531,.125,.31,.89)
       if(shore)friction(d*.461,d*.515,.481,.435,.13,.347,.71)
       const n=shore?33:pool?63:136
       for(let i=0;i<n;i++){
         const u=rand(),freq=(pool?319:shore?437:761)+rand()**2*(pool?1464:2336)
         const decay=.0023+rand()**2*(pool?.019:.014)
         const amp=(.061+.33*rand()**2)*sin(Math.PI*u)*(shore?.47:pool?.83:.69)
         const sweep=.54+.65*rand()
         bubble(u*d,decay,amp,freq,sweep,976)
       }
       break
     }
     default:{
       const drop=name==='drop',tea=name==='pour',fill=name==='fill',flow=name==='stream',slosh=name==='slosh'
       const d=length-.064,n=drop?5:round(d*(slosh?71:flow?396:231))
       const p=drop?.18:flow?.77:.49
       friction(0,d,p,.598,.221,.163,.47)
       friction(.036,d,p*.93,.29,.062,.26,.56)
       pressure(.012,d,flow?373:545,410,p*.31,.192,.47)
       for(let j=0;j<n;j++){
         const u=drop?.063+.48*rand():rand(),start=.004+u*d
         const freq=(fill?439+u*264:tea?811+u*227:drop?811:flow?354:502)+rand()**2*2693
         const tau=.0032+rand()**2*.019
         const vol=(.067+.276*rand())*(drop?1.2:min(1,u*9,(1-u)*9))
         const sweep=.361+1.32*rand()
         bubble(start,tau,vol,freq,sweep,1113)
       }
       if(fill||tea){
         let ph=0,motion=0
         put(.018,d,(t,u)=>{
           motion+=.045*(bipolar()-motion)
           ph+=TAU*(fill?322:587)*(1+.65*u**1.45+motion*.22)/rate
           return sin(ph)*motion*.56*sin(Math.PI*u)
         })
       }
     }
   }
   if(brassTones[name]){
     // Keep the small panels out of the low frequencies of footsteps.
     const k=1-exp(-TAU*147/rate)
     let low=0
     for(let i=0;i<a.length;i++){low+=k*(a[i]-low);a[i]-=low}
   }
   let peak=.0001
   for(let i=0;i<a.length;i++)peak=max(peak,abs(a[i]))
   for(let i=0;i<a.length;i++)a[i]*=min(1,i/9,(a.length-i)/126)/peak
   bank.set(code,a)
   return a
 }

 // Node recorder: render({steps,frames,start:6,length:124}) returns raw
 // interleaved s16le. Pass each recorded {phase,basis,zone,way,events} or
 // {phase,eye,right,front}. A camera track without way has no player steps.
 function render({steps=[],frames,start=6,length=124,stop=arrival,dock,windRain=false}){
   if(!frames?.length||!Number.isFinite(length)||length<=0)throw Error('缺少跟随机位或实拍时长无效')
   const pose=frames.map(f=>{
     const b=f.basis||f,eye=b.eye
     if(!Number.isFinite(f.phase)||!eye||eye.length!==3)throw Error('机位需要道路相位和眼睛坐标')
     const a=b.yaw??f.view?.yaw??0
     return {...f,eye,right:b.right||[cos(a),-sin(a),0],front:b.front||[sin(a),cos(a),0]}
   }).sort((a,b)=>a.phase-b.phase)
   const mixAudio=mixer(itinerary(steps,stop,dock))
   const total=round(rate*length),buf=new Uint8Array(total*4),pcm=new DataView(buf.buffer)
   const quantum=rate/60,l=new Float32Array(quantum),r=new Float32Array(quantum)
   let j=0
   function sample(phase){
     while(j<pose.length-1&&pose[j+1].phase<=phase)j++
     const a=pose[j],b=pose[j+1]||a,u=clamp((phase-a.phase)/max(1.e-8,b.phase-a.phase))
     const vector=(p,q)=>[mix(p[0],q[0],u),mix(p[1],q[1],u),mix(p[2]??0,q[2]??0,u)]
     const events={}
     for(const key in a.events||{}){
       const v=a.events[key],w=b.events?.[key]
       // Position keys hold the fixed world centres of moving copper panels.
       events[key]=Number.isFinite(v)&&w>=v?mix(v,w,u):v
     }
     const way=Number.isFinite(a.way)&&b.way>=a.way?mix(a.way,b.way,u):a.way
     return {phase,events,way,eye:vector(a.eye,b.eye),right:vector(a.right,b.right),
         front:vector(a.front,b.front),zone:a.zone,light:a.light,rise:a.rise,quiet:a.quiet,windRain}
   }
   for(let i=0;i<total;i+=quantum){
     const n=min(total-i,quantum)
     l.fill(0);r.fill(0)
     mixAudio(sample(start+(i+n)/rate),l.subarray(0,n),r.subarray(0,n))
     for(let k=0;k<n;k++){
       const h=i+k,fade=ease(min(h/(.19*rate),(total-1-h)/(.49*rate)))
       pcm.setInt16(4*h,round(clamp(l[k]*fade,-1,1)*32767),true)
       pcm.setInt16(4*h+2,round(clamp(r[k]*fade,-1,1)*32767),true)
     }
   }
   return {rate,channels:2,pcm:typeof Buffer==='function'?Buffer.from(buf.buffer):buf}
 }

 let selected=false,button=null,context=null,live=null,events=null,bound=false
 let windRain=false,weatherButton=null
 function label(){
   if(!button)return
   button.textContent=selected?'静音':'听环境'
   button.setAttribute('aria-pressed',String(selected))
   button.title=selected?'关闭漫步环境声':'听脚步、水声和附近的动静'
   if(weatherButton){
     weatherButton.hidden=!selected
     weatherButton.textContent=windRain?'风雨声 · 开':'风雨声 · 关'
     weatherButton.setAttribute('aria-pressed',String(windRain))
     weatherButton.title=windRain?'关闭室外风雨声，保留近处的声音':'加上随天气变化的室外风雨声'
   }
 }
 function hush(){
   const old=live
   if(!old)return
   live=null
   const now=old.ctx.currentTime,gain=old.gain.gain
   if(old.ctx.state!=='running'){
     // A system interruption freezes the audio clock. Do not leave the end
     // of a splash or a footstep waiting to be heard when the tab wakes.
     old.gain.disconnect()
     for(const voice of old.playing){try{voice.stop(now)}catch{}}
     return
   }
   if(gain.cancelAndHoldAtTime)gain.cancelAndHoldAtTime(now)
   else {const volume=gain.value;gain.cancelScheduledValues(now);gain.setValueAtTime(volume,now)}
   gain.linearRampToValueAtTime(0,now+.026)
   for(const voice of old.playing){
     try{voice.stop(now+.027)}catch{}
   }
   if(!old.playing.size)old.gain.disconnect()
 }
 function failed(){
   selected=false;hush();label()
   if(button)button.title='设备暂时无法播放，请再点一次'
 }
 function toggle(){
   if(selected){selected=false;hush();label();return false}
   try{
     context=contextForOasis()
     if(!context||context.state==='closed'){failed();return false}
     if(context.state==='suspended'){
       const active=context
       context.resume().catch(()=>{if(selected&&context===active)failed()})
     }
     selected=true;label()
     return true
   }catch{failed();return false}
 }
 function init(){
   const b=document.querySelector('#walkSound')
   if(b&&b!==button){
      button=b
      button.addEventListener('click',e=>{
         toggle()
         if(e.detail>0&&roaming)board.focus({preventScroll:true})
      })
   }
   const weather=document.querySelector('#windSound')
   if(weather&&weather!==weatherButton){
      weatherButton=weather
      weather.addEventListener('click',e=>{
         windRain=!windRain;label()
         if(e.detail>0&&roaming)board.focus({preventScroll:true})
      })
   }
   label()
   if(bound)return
   bound=true
   document.addEventListener('visibilitychange',()=>{if(document.hidden)hush()})
   document.addEventListener('toggle',e=>{if(e.target?.tagName==='DIALOG'&&e.target.open)hush()},true)
   window.addEventListener('pagehide',hush)
 }
 // Resample across block boundaries ourselves. Separate source nodes would
 // otherwise interpolate each clip against zero at the device's sample rate.
 // Carry the last stereo sample and the exact fractional phase into the next.
 function speakerBlock(bus,n,pose,fade){
   const sr=bus.ctx.sampleRate||rate
   const m=Math.ceil((n*sr-bus.remainder)/rate)
   const clip=bus.ctx.createBuffer(2,m,sr)
   const outL=clip.getChannelData(0),outR=clip.getChannelData(1)
   let L=outL,R=outR
   if(sr!==rate){
     if(!bus.L||bus.L.length<n){
       bus.L=new Float32Array(max(n,6080))
       bus.R=new Float32Array(bus.L.length)
     }
     L=bus.L.subarray(0,n);R=bus.R.subarray(0,n);L.fill(0);R.fill(0)
   }
   bus.block(pose,L,R)
   if(fade)for(let i=0;i<min(n,96);i++){L[i]*=i/96;R[i]*=i/96}
   if(sr!==rate){
     let q=bus.remainder
     for(let i=0;i<m;i++,q+=rate){
       const t=q/sr,j=floor(t),u=t-j
       outL[i]=mix(j?L[j-1]:bus.prevL,L[j],u)
       outR[i]=mix(j?R[j-1]:bus.prevR,R[j],u)
     }
     bus.remainder=q-n*sr;bus.prevL=L[n-1];bus.prevR=R[n-1]
   }
   return {clip,m,sr}
 }
 function frame(s,t,o){
   if(!selected)return
   if(!s||o.paused||document.hidden){hush();return}
   const ctx=context
   if(!ctx||ctx.state==='closed'){failed();return}
   if(ctx.state!=='running'){hush();return}
   const now=ctx.currentTime
   if(live&&(s!==live.observer||o.quiet!==live.quiet||t<live.time||t-live.time>.6||now-live.last>.58))hush()
   if(!live){
     if(!events)events=itinerary(meta.steps||[],Dromeway.arrival,meta.dromeway?.dock)
     const gain=ctx.createGain()
     gain.gain.setValueAtTime(0,now)
     gain.gain.linearRampToValueAtTime(1,now+.087)
     gain.connect(ctx.destination)
     live={observer:s,quiet:o.quiet,ctx,gain,last:now,time:t,playing:new Set(),remainder:0,prevL:0,prevR:0,
           block:mixer(events),next:now+.009,ahead:.123}
   }
   const bus=live
   // Buffer only enough to bridge occasional slow GPU frames. Target times
   // stay on the audio clock, never the video frame count or the sun clock.
   const wall=now-bus.last
   if(wall<.009&&bus.playing.size)return
   bus.ahead=clamp(max(bus.ahead*.978,wall*1.74),.122,.251)
   const at=max(now+.006,bus.next),n=round((now+bus.ahead-at)*rate)
   if(n<120)return
   const phase=s.road&&!s.road.hide&&!(typeof QuayYield!=='undefined'&&QuayYield.hidden(s))?s.road.after+Dromeway.arrival:NaN
   const {clip,m,sr}=speakerBlock(bus,n,{...o.basis,phase,zone:s.a.id,way:s.way,
       events:{...s.events},quiet:o.quiet,light:o.light,rise:o.rise,windRain},at>bus.next+.001)
   const voice=ctx.createBufferSource()
   voice.buffer=clip;voice.connect(bus.gain);bus.playing.add(voice)
   voice.onended=()=>{
     bus.playing.delete(voice);voice.disconnect()
     if(live!==bus&&!bus.playing.size)bus.gain.disconnect()
   }
   const launch=round(max(at,ctx.currentTime+.003)*sr)
   voice.start(launch/sr)
   bus.next=(launch+m)/sr;bus.last=now;bus.time=t
 }
 const waters=[
   [[0,-.13,4.62],.077,16],[[33.7,10.93,36.17],.096,22],[[34.3,6.42,34.29],.083,21],
   [[36.04,22.5,51.97],.097,19],[[59,-14,34.15],.063,14],[[56.71,-15.42,34.14],.052,11],
   [[0,-34,.82],.089,13],[[2,-71,.04],.064,17],[[-19,-77,.23],.052,19],[[-27,-61,.24],.056,18]
 ]
 const enclosed=new Set(['tea','bazaar','study','observatory','kiln','spa'])
 const distance=(p,eye)=>hypot(p[0]-eye[0],p[1]-eye[1],p[2]-eye[2])
 function project(listener,p,reach){
   const {eye,right,front}=listener
   const x=p[0]-eye[0],y=p[1]-eye[1],z=p[2]-eye[2],d=hypot(x,y,z)
   const az=(right[0]*x+right[1]*y)/max(1.,hypot(x,y))
   const behind=clamp(-(front[0]*x+front[1]*y+front[2]*z)/max(.4,d))
   const fall=1-ramp(reach*.63,reach,d)
   const g=fall*(1-.208*behind)/(1+(d/min(reach*.31,4.2))**2)**.61
   const pan=clamp(az*.86,-.87,.87)
   const high=(8180/(1+.095*d))*(1-.58*behind)
   return [g*sqrt(.5-.5*pan),g*sqrt(.5+.5*pan),1-exp(-TAU*high/rate)]
 }
 // A diffuse breeze with independent air and grit on each side. The two
 // corner frequencies drift with the gusts. No recorded ambience is looped.
 function wind(seed){
   const rand=random(seed)
   let a=0,b=0,c=0,m=0,f=0,body=0
   return (gust,rain)=>{
     const n=rand()*2-1
     a+=(.039+.051*gust)*(n-a)
     b+=.015*(a-b);c+=.284*(n-c);m+=.0021*(n-m);f+=.634*(n-f)
     const air=(a-b)*(.019+.021*gust)+(c-a)*(.0013+.082*abs(m))
     body+=.219*(air-body)
     return body+(f-c)*rain*.0064
   }
 }
 function mixer(route){
   const voices=[],sand=random(0x3257683),breeze=wind(73404),left=wind(314588),right=wind(901932)
   const wake=waters.map((_,i)=>i*.078),tapL=new Float32Array(3701),tapR=new Float32Array(4471)
   const timeKeys=Object.keys(scenes),lowPass=1-exp(-TAU*680/rate)
   const panels=timeKeys.filter(key=>Number.isFinite(scenes[key][0]))
   let previous=null,foot=0,next=.262,air=0,weather=0,room=0,draft=0,gust=.5,drift=0,turn=0,elapsed=0
   let iL=0,iR=0,refL=0,refR=0,lpL=0,lpR=0,count=1
   const soft=x=>x/sqrt(1+1.61*x*x)
   let worldL=new Float32Array(0),worldR=worldL
   function block(current,L,R){
     const n=L.length,dt=n/rate
     const prev=previous||current,eye=current.eye,zone=current.zone
     const indoor=enclosed.has(zone)?1:0,wet=current.light===3?1:0
     const reflect=zone==='spa'?.84:indoor?.55:zone==='well'?.075:zone==='harbour'?.13:.23
     // Only wind and rain follow the exposure of the galleries. Keep the
     // reverb and level of each bell, water source and nearby gesture intact.
     // The door and the side passages are shared between two walking zones.
     let airGain=.246
     if(zone==='cp_gate')airGain*=1-ramp(22,25.65,eye[1])
     else if(zone?.startsWith('cp_flight'))airGain=0
     else if(zone==='cp_garden'||zone==='cp_source')airGain*=1-ramp(21,24.95,eye[1])
     else if(zone==='cp_westhall')airGain*=ramp(28.5,33.2,-eye[0])
     else if(indoor)airGain=.043
     // The weather bed is opt-in. Never gate local water or a quiet
     // interaction, and keep the mixer running when the listener toggles it.
     if(!current.windRain)airGain=0
     if(!previous){air=indoor;weather=wet;room=reflect;draft=airGain}
     function play(name,g,p,index,offset,reach=9.5,outside=false,own=0){
       if(offset>=durations[name]||!own&&distance(p,eye)>reach)return
       const clip=sound(name,index)
       if(voices.length<56)voices.push({clip,g,p,outside,reach,own,head:round(offset*rate),low:0})
     }
     // A stopped caravan has no new events, even while local activities and
     // wind continue. A seek only resumes an already audible decay or pour.
     const phase=current.phase
     if(!current.quiet&&Number.isFinite(phase)){
       const before=prev.phase,seek=!previous||!Number.isFinite(before)||phase<before||phase-before>.42
       const start=seek?phase-.873:before
       for(let j=lower(route,start);j<route.length&&route[j].at<=phase;j++){
         const e=route[j],age=phase-e.at
         if(seek&&age>.029&&durations[e.name]<.39)continue
         const offset=seek?age:dt*((before-e.at)/max(1e-6,phase-before))
         play(e.name,e.g,e.p,e.index,offset,e.reach,true)
       }
     }
     // Hiding the people leaves the stair mechanisms in motion.
     for(const key of current.quiet?panels:timeKeys){
       const u=current.events?.[key]
       if(!Number.isFinite(u))continue
       const v=prev.events?.[key],seek=!previous||v==null||u<v||u-v>.42
       if(!seek&&u===v)continue
       const list=scenes[key]
       const brass=Number.isFinite(list[0])
       const origin=brass?current.events[key+'P']:list[0]
       // A held end pose must never re-strike its pin after mute or pause.
       if(brass&&(seek&&u>.09||origin?.length!==3||!Number.isFinite(origin[0]+origin[1]+origin[2])))continue
       // The clock stops at the final pose. If the final pin lands midway
       // through this block, the remainder of the block is already at rest.
       const span=brass&&u===list[0]?max(dt,u-v):u-v
       for(let j=1;j<list.length;j++){
         const [at,name,g,p=origin]=list[j]
         if(at>u||!seek&&at<=v||seek&&u-at>.08&&durations[name]<.5)continue
         const age=seek?u-at:dt*((v-at)/max(1e-6,span))
         play(name,g,p,j+key.length,age,brass?7.4:key==='wellLift'?12.5:8.8)
       }
     }
     // Only the distance actually walked spends a stride. Looking about,
     // leaning against an obstacle or pausing a waypoint creates no steps.
     const way=current.way,was=prev.way
     if(Number.isFinite(way)){
       if(!previous||!Number.isFinite(was)||way<was||way-was>1.72)next=way+.262
       const sprint=clamp(((way-was)/dt-1.54)/1.13)
       while(next<=way){
         const sign=foot%2?-1:1,material=surface(zone,eye)
         const g=(material==='mat'?.025:.035)*(1+.18*sprint)
         play(material,g,eye,foot,dt*((was-next)/max(1e-6,way-was)),4,false,sign)
         next+=.703+.112*sprint+.029*sin(++foot*2.74)
       }
     }
     for(let j=0;j<waters.length;j++){
       if(elapsed<wake[j])continue
       const [p,g,r]=waters[j]
       const lake=j>=7,pool=j===4||j===5
       wake[j]=elapsed+(lake?.714:.523)+.513*sand()
       if(j===6&&!current.rise)continue
       const emitter=offset(p,(sand()-.5)*(lake?4.6:1.7),(sand()-.5)*1.53,0)
       const source=pool?'spring':lake?'shore':'rill'
       play(source,g*(.62+.42*sand()),emitter,count++,0,r,!pool)
     }
     if(worldL.length<n){worldL=new Float32Array(n);worldR=new Float32Array(n)}
     worldL.fill(0,0,n);worldR.fill(0,0,n)
     for(let j=voices.length-1;j>=0;j--){
       const v=voices[j],a=v.clip,start=v.head
       const [tl,tr,coef]=v.own?[v.own===1?.57:.79,v.own===1?.79:.57,.91]:project(current,v.p,v.reach)
       // Ramp the pan and attenuation in sample time as the player turns.
       const l=v.lastL??tl,r=v.lastR??tr,dl=(tl-l)/n,dr=(tr-r)/n
       const outL=v.outside?worldL:L,outR=v.outside?worldR:R
       let z=v.low
       for(let i=max(0,-start),end=min(n,a.length-start);i<end;i++){
         z+=coef*(a[i+start]-z)
         outL[i]+=z*v.g*(l+dl*i);outR[i]+=z*v.g*(r+dr*i)
       }
       v.head+=n;v.lastL=tl;v.lastR=tr;v.low=z
       if(v.head>=a.length)voices.splice(j,1)
     }
     for(let i=0;i<n;i++){
       air+=(indoor-air)*.000204
       weather+=(wet-weather)*.000083
       room+=(reflect-room)*.000204
       if(--turn<=0){drift=.12+.88*sand();turn=floor((.43+2.83*sand())*rate)}
       gust+=(drift-gust)*.000066
       draft+=(airGain-draft)*.000186
       let wL=worldL[i],wR=worldR[i]
       if(draft>1e-8){
         const common=breeze(gust,weather)*draft
         wL+=common+left(gust,weather)*draft
         wR+=common+right(gust,weather)*draft
       }else if(!airGain)draft=0
       lpL+=lowPass*(wL-lpL);lpR+=lowPass*(wR-lpR)
       // Doorways soften the exterior to 680 Hz. Close foley stays clear.
       const dryL=L[i]+mix(wL,lpL*.288,air),dryR=R[i]+mix(wR,lpR*.288,air)
       // Asymmetric wall reflections with damped, cross-coupled returns.
       refL+=.45*(tapL[iL]-refL);refR+=.46*(tapR[iR]-refR)
       const earlyL=tapL[(iL+2932)%3701],earlyR=tapR[(iR+3408)%4471]
       tapL[iL]=dryL*.81+dryR*.21+room*(refR*.451-refL*.184)
       tapR[iR]=dryR*.81+dryL*.21+room*(refL*.419-refR*.178)
       if(++iL===3701)iL=0
       if(++iR===4471)iR=0
       L[i]=soft(2.42*(dryL+room*(.302*earlyR+.224*refL)))
       R[i]=soft(2.42*(dryR+room*(.311*earlyL+.215*refR)))
     }
     elapsed+=dt
     previous=current
   }
   return block
 }

 const drive=[9.936,-131.214,12.079],mouth=[11.918,-130.47,11.809]
 const spout=[13.495,-129.94,11.549],tank=[11.638,-130.565,10.449]
 // [seconds from encounter, object, close peak, optional separate emitter].
 // The two pours follow the moving water column, not the approach prompt.
 function feathers(inbound){
    const bank=[[-4.18,35.30,61.034],[-5.03,35.31,61.034],[-5.87,35.29,61.034]]
    const clip=[bank[0]]
    bank.forEach((p,j)=>{
      const at=(inbound?[0,.34,.67]:[0,.24,.54])[j]
      for(let i=0;i<(inbound?3:6);i++){
        const release=inbound?2-i:i
        const pt=offset(p,-.213*release,-.427*release,.069+release*.135)
        const g=(inbound?.064:.089)*(1.-release*.095)
        clip.push([at+i*(.141+j*.007),'feather',g,pt])
      }
    })
    return clip
 }
 // The wall centre travels with the encounter as brass{floor}P. For these
 // mechanisms the first entry is the time at which the movement stops.
 function waterWheel(){
   const row=[5.4,[.037,'bearing',.028]]
   for(let i=0;i<8;i++){
     const t=(i+.5)*.675
     row.push([t,'scoop',i%3===1?.051:.043],[t+.062,'beads',i%2?.014:.017])
   }
   row.push([5.4,'stopPin',.044])
   return row
 }
 const scenes={
   // Eight spokes pass the axle stop at pi/4 intervals. The 176 mm lift
   // on a 91 mm hub crosses two of them, then the same two on the return.
   brass3:[4.4,[.08,'bearing',.039],[.736,'pawl',.043],[1.164,'pawl',.053],
     [1.58,'stopPin',.071],[2.16,'bearing',.034],[2.664,'pawl',.042],
     [3.185,'pawl',.037],[3.98,'stopPin',.062]],
   // The pivot reverses at the top of each roll, twice in either direction.
   brass4:[4.8,[.051,'bearing',.027],[.65,'scoop',.051],[.69,'bearing',.035],
     [1.75,'pawl',.049],[1.786,'bearing',.028],[3.05,'scoop',.045],
     [3.091,'bearing',.028],[4.15,'pawl',.041],[4.184,'bearing',.026]],
   // Outer and inner petals move separately.
   brass6:[4.6,[.12,'brassLeaf',.051],[.32,'brassLeaf',.039],[1.62,'pawl',.04],
     [1.84,'pawl',.033],[2.68,'brassLeaf',.046],[2.85,'brassLeaf',.039],
     [4.16,'brassLeaf',.031],[4.4,'stopPin',.052]],
   brass9:[4.2,[.10,'bearing',.032],[1.02,'brassLeaf',.028],[1.23,'scoop',.042],
     [1.231,'beads',.027],[1.46,'stopPin',.039],[1.526,'beads',.021],
     [1.821,'beads',.016],[2.032,'beads',.019],[2.254,'beads',.018],
     [2.448,'beads',.021],[2.49,'bearing',.025],[2.649,'beads',.016],[2.76,'brassLeaf',.031],
     [3.72,'scoop',.047]],
   brass12:waterWheel(),
   // Secondary instrument reversals, then the index pin of the main ring.
   brass14:[5.2,[.04,'bearing',.036],[.46,'pawl',.029],[1.30,'stopPin',.047],
     [1.353,'bearing',.025],[2.60,'pawl',.039],[3.90,'stopPin',.044],
     [3.96,'bearing',.023],[4.824,'pawl',.029],[5.2,'stopPin',.062]],
   doveRise:feathers(false),doveLand:feathers(true),
   tassel:[[-19.56,-25.35,9.77],[.42,'cloth',.111],[1.54,'wood',.056],[2.22,'nib',.085],[2.71,'cloth',.065],[4.18,'cloth',.091],[5.61,'wood',.05]],
   unfold:[[-19.37,-11.96,9.64],[.41,'cloth',.11],[.97,'wool',.196],[1.84,'wool',.124],[2.56,'cloth',.087],[3.99,'cloth',.102],[5.37,'wool',.116],[6.12,'cloth',.129]],
   jug:[[-25.61,-20.31,9.78],[.53,'clay',.085],[1.82,'rivet',.061],[2.356,'glass',.078],[2.53,'rivet',.058],[4.24,'cloth',.077],[4.77,'clay',.128]],
   teaPair:[[23.79,12.51,36.93],[.46,'cloth',.064],[.63,'cup',.078],[1.45,'rivet',.056],[1.697,'pour',.211],[3.41,'drop',.063],[3.948,'cup',.081],[4.63,'cloth',.077],[5.03,'slosh',.046],[6.33,'slosh',.049],[7.94,'cup',.102],[8.36,'cup',.083]],
   teaWait:[[28.51,13.48,36.99],[.38,'cup',.079],[1.17,'cloth',.051],[4.46,'cloth',.083],[4.77,'cup',.103]],
   linen:[[57.85,-7.28,35.09],[.49,'wool',.084],[1.57,'cloth',.084],[2.024,'cloth',.133],[2.87,'wool',.104],[4.07,'cloth',.079]],
   brow:[[62.57,-20.1,35.1],[.75,'cloth',.077],[2.07,'cloth',.121],[2.55,'cloth',.071],[3.24,'cloth',.086],[4.35,'cloth',.057]],
   waterJug:[[52.7365,-12.4413,34.7606],[.50,'cloth',.057],[.67,'clay',.082],[1.16,'slosh',.087],
     [1.944,'fill',.197],[3.794,'drop',.086],[4.48,'slosh',.073],[5.23,'clay',.071]],
   chartPass:[[-8.46,30.24,7.61],[.54,'cloth',.068],[1.07,'leather',.075],[2.10,'brassLeaf',.049],[2.88,'cloth',.065],
         [4.06,'wood',.118],[4.082,'stopPin',.051],[4.63,'cloth',.054],[5.05,'nib',.115,[-8.13,30.045,7.42]],
         [5.62,'nib',.101,[-8.13,30.045,7.42]],[6.82,'cloth',.056]],
   chartSky:[[4.69,54.31,63.51],[.61,'cloth',.053],[1.15,'page',.079],[3.14,'page',.095],[4.35,'nib',.101],[4.61,'nib',.08],[4.91,'nib',.093],[5.16,'nib',.066],[6.38,'page',.088]],
   reading:[[19.28,51.17,59.24],[.44,'page',.12],[1.81,'page',.077],[3.59,'page',.084],[4.4,'cloth',.069]],
   oldBook:[[24.68,47.63,59.02],[.64,'page',.122],[1.73,'page',.087],[2.31,'nib',.078],[3.18,'nib',.066],[3.88,'wood',.037],[4.86,'page',.085],[5.65,'cloth',.072]],
   datesCoin:[[3.88,-64.86,1.79],[.42,'wood',.072],[1.14,'leather',.067],[1.56,'coin',.101],[2.906,'coin',.129],[4.26,'cloth',.072]],
   baleLift:[[7.156,-86.246,2.385],[.21,'leather',.061],[.82,'wool',.113],[1.67,'leather',.069],[2.44,'wool',.071],[3.42,'cloth',.068],[4.78,'wool',.11],[5.92,'leather',.076]],
   clayRim:[[-12.94,-85.76,2.73],[.54,'clay',.079],[1.53,'cloth',.056],[2.719,'clay',.099],[3.29,'nib',.053],[3.87,'clay',.069],[5.71,'cloth',.059]],
   glazeBrush:[[5.36,-7.005,5.584],[.42,'cloth',.092],[.91,'glass',.08],[1.96,'clay',.073],[2.75,'nib',.072],[3.25,'nib',.048],[3.672,'nib',.069],[5.261,'glass',.081]],
   wellLift:[drive,[.309,'wood',.113],[.43,'groan',.101],[.681,'rope',.117],[1.03,'slosh',.14,tank],
     [1.277,'groan',.09],[1.597,'rope',.142],[2.29,'leather',.089],[2.722,'rope',.126],
     [3.334,'wood',.173,mouth],[3.43,'rivet',.072,mouth],[3.757,'stream',.235,mouth],
     [4.296,'fill',.173,spout],[5.748,'drop',.066,mouth],[6.287,'drop',.096,spout],
     [6.37,'wood',.134,mouth],[6.55,'rope',.119],[7.219,'groan',.077],[7.624,'rope',.128],
     [8.033,'slosh',.096,spout],[8.341,'groan',.086],[8.731,'rope',.123],[9.013,'slosh',.156,tank],[9.441,'wood',.074]]
 }
 // Real contact phases sampled from the train rig. The clapper strikes
 // off the front-foot plant, and only on an occasional complete stride.
 function itinerary(steps,stop=arrival,dock=[-32.65,-39.45,4.18]){
   const rows=[],randomStep=random(426709),last=[-3,-1,-.89]
   const push=(at,name,g,p,index,reach=17)=>rows.push({at,name,g,p,index,reach})
   let count=0
   for(const [at,x,y,z,yaw,r,id,leg]of steps){
     const camel=id<3,sand=y<-72.64
     const kind=camel?(sand?'pad':'pave'):(sand?'sandal':'sole')
     const amp=(camel?.097:.058)*(.595+.473*randomStep())*(camel?r/.121:1)*(leg<2?1:.83)
     push(at,kind,amp,[x,y,z],count+++(randomStep()*7|0),camel?17.2:11.4)
     if(!camel)continue
     const tack=[x-.3*sin(yaw),y+.3*cos(yaw),z+1.541]
     if(leg===3&&randomStep()<.43)push(at+.062,'leather',.049,tack,count,12.)
     if(leg!==0||at-last[id]<1.49||randomStep()>(id===0?.71:id===1?.21:.23))continue
     const neck=[x-1.13*sin(yaw),y+1.13*cos(yaw),z+1.87]
     const swing=at+.065+randomStep()*.084
     push(swing,id===1?'rivet':'bell',(.115+randomStep()*.066)*(id===0?1:.62),
          neck,(id?4:0)+(randomStep()*4|0),id===1?15:32)
     last[id]=at
   }
   // The two door leaves are independently hinged at the far end of the quay.
   for(const [a,s,key,amp] of [[17.68,1,'rivet',.06],[17.79,1,'groan',.082],[18.14,-1,'wood',.063],
     [29.604,-1,'groan',.095],[29.83,1,'rope',.052],[30.59,-1,'wood',.132],[30.683,1,'wood',.128],[30.77,1,'rivet',.064]])
      push(stop+a,key,amp,[-43.485,-32.19+s*(a<30?1.86:.14),5.43],count++,12.4)
   const rack=offset(dock,.83,-.22,1.77),desk=offset(dock,1.99,1.12,1.01)
   for(const [t,name,g,p]of [
      [1.71,'leather',.132,rack],[2.146,'rivet',.086,rack],[2.25,'wool',.192,rack],
      [3.003,'cloth',.105,rack],[4.21,'wool',.131],[5.31,'cloth',.124],
      [6.74,'cloth',.104],[7.263,'wood',.182],[7.59,'leather',.077],
      [8.084,'coin',.112],[9.827,'leather',.104],[10.52,'coin',.139],[11.098,'coin',.119],
      [12.18,'wood',.12],[12.237,'coin',.103],[12.47,'wool',.138],[13.47,'wood',.081],
      [14.052,'cloth',.129],[14.68,'leather',.09],[15.982,'coin',.089],[16.39,'leather',.074]
   ])push(stop+t,name,g,p||desk,count++,10.1)
   return rows.sort((a,b)=>a.at-b.at)
 }
 function lower(rows,t){
   let a=0,b=rows.length
   while(a<b){const k=(a+b)>>1;if(rows[k].at<=t)a=k+1;else b=k}
   return a
 }
 function surface(zone,p){
   if(zone==='well'||zone==='dune'||p[1]<-76&&p[2]<14)return 'sandal'
   if(zone==='study'||zone==='tea'||zone==='bazaar'&&p[0]>-24&&p[0]<-17&&p[1]<-10)return 'mat'
   if(zone==='harbour'&&p[1]>-72||zone==='pad'||zone==='bridge')return 'deck'
   return 'sole'
 }
 return {init,toggle,frame,hush,get enabled(){return selected},render}
})()
if(typeof module==='object'&&module.exports)module.exports=WalkSound

// Named entries are a small subset of the continuous, stacked pedestrian surfaces.
const pavement=meta.pavement||{zones:[]}
const footnet=createFootnet(pavement,[meta.citypass,meta.quaypass])
const groundCell=footnet.cell,stepLegal=footnet.legal
const entrances=[...pavement.zones,...footnet.tiles.filter(a=>a.entry||a.id==='cp_roof')]
let roaming=null
const movingKeys=new Map()
function nearLocal(){
 if(quiet||!roaming)return -1
 const s=roaming
 let d=3.916,pick=-1
 const b=basis(view)
 for(let i=0;i<9;i++){
   const p=i===8?[1.52,-88.89,1.502]:meta.cast.residents[i].p
   const dx=p[0]-s.x,dy=p[1]-s.y,r=hypot(dx,dy)
   if(abs(p[2]-s.z)>1.06||r>d||r<.04)continue
   if((dx*b.front[0]+dy*b.front[1])<.546*r)continue
   // A few occupied cells around the craftsman's counter are allowed.
   let wall=0
   for(let a=.11;a<r-.55;a+=.09){
     let h=groundCell(s.a,s.x+dx*a/r,s.y+dy*a/r)
     if(h===null||abs(h-s.z)>1.26)wall++
   }
   if(wall>3)continue
   pick=i;d=r
 }
 return pick
}
// Offer a scene only from its own walkable floor. There is no progress state.
function nearbyChapter(){
 if(!roaming)return tag==='MOMENT'?Snapshots.chapter(shot):null
 if(quiet)return null
 const {a,x,y,z}=roaming,eye=[x,y,z+pavement.eye]
 let ch=chapterAt(a.id,eye)
 // An approach may still be owned by the connecting tile on a shared landing.
 if(!ch)for(const id of [a.from,a.to]){
   const b=footnet.byId.get(id)
   if(!b)continue
   const h=groundCell(b,x,y)
   if(h!==null&&abs(h-z)<.23&&(ch=chapterAt(id,eye)))break
 }
 return ch
}
function chapterAt(a,eye){
 let best=5.9,chosen
 for(const story of Snapshots.chapters){
   if(a!==story.zone&&!(a==='study'&&story.key==='star'||a==='well'&&story.key==='caravan'||a==='harbour'&&story.key==='glaze'))continue
   for(const s of story.shots){
     // The pottery buyer stands by the harbour. The final kiln close-up belongs to its own walk.
     if(a==='harbour'&&story.key==='glaze'&&s.pose.id!=='V28')continue
     const {eye:source,target}=s.pose
     if(abs(target[2]-eye[2])>2.12)continue
     const d=min(hypot(...sub(target,eye)),.67+hypot(...sub(source,eye)))
     if(d<best){best=d;chosen=story}
   }
 }
 return chosen
}
function updateChapter(){
 const btn=$('#glimpse'),ch=nearbyChapter()
 if(ch){
   if(btn.dataset.key!==ch.key){
     btn.dataset.key=ch.key
     btn.title='观看《'+ch.title+'》　'+ch.length+' 秒'
     btn.textContent='▷ '+ch.title+' · R'
   }
   btn.hidden=false
 }else btn.hidden=true
}
function walkCaption(){
 if(!roaming)return
 updateChapter()
 const i=nearLocal(),active=roaming.event>=0&&t<=saluteUntil
 if(roaming.neighbor===i&&roaming.showing===active)return
 roaming.showing=active;roaming.neighbor=i
 const b=$('#hail')
 b.hidden=i<0
 if(i>=0)b.textContent=trades[i]+' · E'
 $('#caption').textContent=active?tradeCaptions[roaming.event]:i>=0?world.residents[i].name+'　·　'+trades[i]+'（E）':'拖动环顾，用方向键或 WASD 移动。'
}
function callLocal(i=nearLocal(),ambient=false){
 if(!roaming||i<0||i!==nearLocal())return
 if(paused&&!ambient)paused=false
 if(roaming.hello)roaming.hello[i]=t
 roaming.event=i;roaming.neighbor=null
 Caravan.greet(i,t);if(!ambient)smallNoise(i)
 saluteUntil=t+5.4;walkCaption();fmtTime();dirty=true
}
function layFoot(){
 const s=roaming
 if(!s)return
 const eye=[s.x,s.y,s.zView+pavement.eye]
 view.target=add(eye,mul(basis(view).front,view.dist))
 Waylife.step(s,t)
 Wayfinder.update(s)
 walkCaption()
}
function resetWalk(){
 const begin=roaming?.origin
 if(begin)walkStart(begin.a,begin.from,begin.aim,begin.phase)
 else if(roaming)walkStart(roaming.a)
}
function walkStart(a,from=a?.start,focus=null,phase=null){
 if(!a)return
 if(movie.active)exitMovie()
 unhook();tag=a.site;zone=zoneFor(tag);tab=5;shot=0
 if(a.id==='shrine'||a.tidal){mode=3;light=2;rise=1;rain=0;hues=[...tones[light]]}
 let [x,y,z]=from
 const level=groundCell(a,x,y)
 if(level!==null)z=level
 roaming={a,x,y,z,zView:z,way:0,event:-1,neighbor:null}
 const aim=focus||(from===a.start?a.aim:add(from,sub(a.aim,a.start)))
 roaming.origin={a,from:[x,y,z],aim:[...aim],phase}
 view=toCam([x,y,z+pavement.eye],aim,65.)
 view.pitch=clamp(view.pitch,-1.05,1.072)
 view.dist=2.411
 Waylife.open(roaming,t,phase)
 paused=idle()
 $('#distance').textContent='0.0 m'
 announce();layFoot();board.focus({preventScroll:true})
}
function footBlockers(hidden=quiet){
 const q=[...(meta.life.animals||[])]
 if(!hidden)q.push(...meta.cast.residents,...meta.cast.street,...meta.life.guests)
 return q
}
function occupied(s,blockers=footBlockers()){
 return blockers.some(v=>abs(s[2]-v.p[2])<1.42&&hypot(s[0]-v.p[0],s[1]-v.p[1])<(v.r??.261)+.257)
}
// Keep a valid projection. Otherwise try nearby pavement cells before distant district entrances.
function footLanding(e,areas,blockers,story=null){
 let best=Infinity,current=null
 const k=pavement.step,n=Math.ceil(2.3/k)
 for(const a of areas){
   function offer(x,y){
     const z=groundCell(a,x,y)
     if(z===null)return false
     const d=hypot(e[0]-x,e[1]-y,1.86*(e[2]-z-pavement.eye))
     if(d>=best)return false
     const p=[x,y,z]
     if(occupied(p,blockers)||story&&chapterAt(a.id,[x,y,z+pavement.eye])!==story)return false
     current={a,p,d};best=d
     return true
   }
   const direct=offer(e[0],e[1])
   for(const p of a.starts||[a.start])offer(p[0],p[1])
   if(direct)continue
   const i=Math.round((e[0]-a.x)/k),j=Math.round((e[1]-a.y)/k)
   for(let y=max(0,j-n);y<=min(a.h-1,j+n);y++){
     for(let x=max(0,i-n);x<=min(a.w-1,i+n);x++)offer(a.x+x*k,a.y+y*k)
   }
 }
 return current
}
// The gallery can open a specific exchange rather than the common entrance to a large district.
// Use the filmed sight line, with a standing position on the near bank for the well and mirror pool.
const storyDoors={
 caravan:['V30',2],ferry:['V26'],glaze:['V29'],loom:['V07'],scale:['V10'],
 tea:['V11'],bath:['V15'],star:['V20'],kiln:['V31'],lamps:['V34',2]
}
function walkStory(key,keepScene=false){
 key=String(key).toLowerCase()
 const story=Snapshots.chapters.find(c=>c.key===key)
 if(!story||!storyDoors[key])return false
 const [id,entry]=storyDoors[key]
 const m=story.shots.find(s=>s.pose.id===id)?.pose
 const a=pavement.zones.find(q=>q.id===(key==='caravan'?'well':story.zone))
 if(!a||!m)return false
 const start=a.starts?.[entry],e=start?add(start,[0,0,pavement.eye]):m.eye
 const landing=footLanding(e,[a],footBlockers(false),story)
 if(!landing)return false
 if(movie.active)exitMovie()
 if(!keepScene){
   quiet=false;$('#crowd').setAttribute('aria-pressed','true')
   t=m.time;light=m.light;mode=m.shrine?3:light;rise=m.shrine?1:0;rain=0;hues=[...tones[light]]
 }
 walkStart(a,landing.p,m.target)
 return true
}
function nearbyWalk(){
 const e=basis(view).eye,m=tag==='MOMENT'?Snapshots.list[shot]:null
 // After a manual pan, orbit or zoom, G follows the viewer rather than the old postcard.
 const offset=m?hypot(...sub(e,m.eye)):Infinity,pan=m?hypot(...sub(view.target,m.target)):Infinity
 const framed=max(offset,pan)<.45
 if(offset<2.4&&pan<1.4){
   if(m.id==='V14'&&walkStory('tea',true)){toast('葡萄架上没有步道，已落脚悬园茶亭。');return}
   if(m.id==='V24'&&walkStory('caravan',true)){toast('从沙坡远眺处移到驿井旁。');return}
 }
 const stillWalk=tag==='ALL'&&shot>=walkViews&&major[shot]?.walk?major[shot]:null
 const blockers=footBlockers()
 if(!quiet)Caravan.tracks.forEach((lane,i)=>blockers.push(Caravan.stroll(lane,i,t)))
 const tiles=footnet.tiles.filter(a=>footnet.open(a,rise))
 // The dune and the well are only centimetres apart in projection. Prefer
 // a standing spot that still offers the framed encounter, if available.
 const story=framed&&!quiet?Snapshots.chapter(shot):null
 let current=footLanding(e,tiles,blockers,story)
 if(story&&(!current||current.d>9.6))current=footLanding(e,tiles,blockers)
 if(!current||current.d>9.6){toast('在「漫步」里选一处落脚点。');tab=5;zone='ALL';options();mark('#zones',0);mark('#tabs',5);return}
 const {a,p}=current
 const {yaw,pitch}=view
 walkStart(a,p,framed?m.target:null,stillWalk?t:null)
 if(!framed){view.yaw=yaw;view.pitch=clamp(pitch,-.923,.954);layFoot()}
 if(hypot(...sub(e,add(p,[0,0,pavement.eye])))>2)toast('已移到附近的步道 · '+a.name)
}
// Filter stair tread samples along the shaft before smoothing camera motion.
// Collision and foot contacts stay on the actual treads, even at low frame rates.
function treadEye(s){
 const {a,x,y,z}=s,g=pavement.step
 const main=a.id.startsWith('cp_flight')||a.id==='cp_gate'||a.id==='cp_apron'||a.id==='court'
 if(!main&&!/^(cp_(rill|azure|west[1-4]|bazaar|sunrise|gatehouse|eastbook)|kiln|tea|canal|bazaar)$/.test(a.id))return z
 function axis(vertical){
   const origin=vertical?a.y:a.x,u=((vertical?y:x)-origin)/g,j=Math.floor(u),f=u-j,p=origin+j*g
   const at=v=>vertical?groundCell(a,x,v):groundCell(a,v,y)
   const b=at(p),c=at(p+g),l=at(p-g)??b,r=at(p+2*g)??c
   if(b===null||c===null)return null
   const steep=max(abs(l-b),abs(b-c),abs(c-r))
   if(steep>pavement.maxStep+.00001)return null
   // Only coherent runs over 8 cm. A recessed mat, kerb, pier edge or table is not a flight.
   if(!main&&(steep<.08||abs(b-l)+abs(c-b)+abs(r-c)>abs(r-l)+.045))return null
   return mix(l+2*b+c,b+2*c+r,f)*.25
 }
 return axis(true)??(main?z:axis(false))??z
}
function moveWalk(dt){
 const s=roaming
 if(!s||$('dialog[open]'))return
 const held=(...keys)=>keys.some(k=>movingKeys.has(k))
 const turn=Number(held('ArrowRight'))-Number(held('ArrowLeft'))
 const f=Number(held('KeyW','ArrowUp'))-Number(held('KeyS','ArrowDown'))
 const r=Number(held('KeyD'))-Number(held('KeyA'))
 const guided=Wayfinder.steer(s,dt,f||r||turn)
 let travel=guided?hypot(...guided):dt*(held('ShiftLeft','ShiftRight')?3.36:1.62)
 if(turn){view.yaw+=turn*dt*1.714;dirty=true}
 if((f||r||guided)&&travel>0){
   const dist=travel/(hypot(f,r)||1)
   const sx=sin(view.yaw),sy=cos(view.yaw)
   let n=Math.ceil(travel/(.36*pavement.step))
   let dx=(guided?guided[0]:dist*(f*sx+r*sy))/n,dy=(guided?guided[1]:dist*(f*sy-r*sx))/n
   const blocked=quiet?[]:Waylife.actorFootprints(s)
   const former=s.a
   for(let a of [...(meta.life.animals||[]),...(quiet?[]:meta.life.guests)]){
      if(abs(a.p[2]-s.z)<1.3&&hypot(a.p[0]-s.x,a.p[1]-s.y)<2.21)blocked.push([...a.p,.257+a.r])
   }
   const walkers=[]
   if(!quiet){
      for(let a of [...meta.cast.street,...meta.cast.residents]){
         if(abs(a.p[2]-s.z)<1.1&&hypot(a.p[0]-s.x,a.p[1]-s.y)<1.72)blocked.push(a.p)
      }
      for(const [i,lane] of Caravan.tracks.entries()){
         const v=s.passing?.[i]?.pose||Caravan.stroll(lane,i,t)
         if(abs(v.p[2]-s.z)<1.1){blocked.push(v.p);if(!guided)walkers.push(v.p)}
      }
   }
   function step(ix,iy){
     if(abs(ix)+abs(iy)<.000001)return false
     const x=s.x+ix,y=s.y+iy
     const next=footnet.advance(s.a,s.x,s.y,s.z,x,y,rise)
     if(!next)return false
     for(let p of blocked){
        const d=hypot(x-p[0],y-p[1])
        if(d<(p[3]??.518)&&d<hypot(s.x-p[0],s.y-p[1]))return false
     }
     s.way+=hypot(ix,iy);s.x=x;s.y=y;s.z=next.z;s.a=next.a;return true
   }
   // A glancing shoulder contact should not pin two people in a doorway.
   // Keep only the tangential part of a manual stride and check its floor,
   // edges and all other bodies normally. Head-on meetings still wait.
   function brushPast(){
     for(const p of walkers){
       const u=p[0]-s.x,v=p[1]-s.y,r=p[3]??.518
       if(hypot(u-dx,v-dy)>=r||u*dx+v*dy<=0)continue
       const d=hypot(u,v)
       if(d<.001)continue
       const along=(u*dy-v*dx)/d
       if(abs(along)>.16*hypot(dx,dy)&&step(-v*along/d,u*along/d))return true
     }
     return false
   }
   for(let j=0;j<n;j++){
      if(!step(dx,dy)&&!brushPast()){
         if(abs(dx)>abs(dy)){if(!step(dx,0))step(0,dy)}
         else if(!step(0,dy))step(dx,0)
      }
   }
   if(s.a.id==='bridge'&&s.y> -41.29){
      const place=footnet.byId.get('quay'),h=groundCell(place,s.x,s.y)
      if(h!==null&&abs(h-s.z)<.043){s.a=place;s.z=h}
   }
   if(s.a!==former){
      const before=zone
      tag=s.a.site;zone=zoneFor(tag)
      if(zone!==before){mark('#zones',zones.indexOf(zone));options()}
      rank()
   }
   if(s.follow&&abs(s.z-s.zView)>1.04)Wayfinder.release(s)
   $('#distance').textContent=s.way.toFixed(1)+' m'
   dirty=true
 }
 const level=idle()?s.z:treadEye(s)
 if(abs(level-s.zView)>.00001){
    s.zView=idle()||abs(level-s.zView)<.002?level:mix(s.zView,level,1.-Math.exp(-dt*15.17))
    dirty=true
 }
}

function strollControls(){
 function clear(){movingKeys.clear()}
 window.addEventListener('blur',clear)
 document.addEventListener('visibilitychange',clear)
 window.addEventListener('keyup',e=>movingKeys.delete(e.code),true)
 window.addEventListener('keydown',e=>{
   if(movie.active||$('dialog[open]')||e.target.closest('input,textarea')||e.ctrlKey||e.metaKey||e.altKey)return
   if(e.code==='KeyR'&&!e.repeat){
      const ch=nearbyChapter()
      if(ch){e.preventDefault();e.stopImmediatePropagation();Snapshots.watch(ch)}
      return
   }
   if(!roaming){
      if(e.code==='KeyG'&&!e.repeat)nearbyWalk()
      return
   }
   if(e.code==='KeyE'&&!e.repeat){callLocal();e.preventDefault();e.stopImmediatePropagation()}
   if(!['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight'].includes(e.code))return
   movingKeys.set(e.code,true);e.preventDefault();e.stopImmediatePropagation()
 },true)
 const dir=[['KeyA','←','向左移'],['KeyW','↑','前进'],['KeyS','↓','后退'],['KeyD','→','向右移']]
 for(let [code,arrow,tip]of dir){
   let b=icon(arrow);b.title=tip;b.setAttribute('aria-label',tip)
   b.onpointerdown=e=>{e.preventDefault();movingKeys.set(code,true);b.setPointerCapture(e.pointerId)}
   b.onlostpointercapture=b.onpointercancel=b.onpointerup=()=>movingKeys.delete(code)
   b.oncontextmenu=e=>e.preventDefault()
   $('#pedal').append(b)
 }
 click('#glimpse',()=>Snapshots.watch(nearbyChapter()))
 click('#hail',()=>callLocal())
 click('#exitWalk',()=>visit(zone))
}

// The map plans a walk. It never changes position, time of day or the active encounter.
const Wayfinder=(()=>{
 const stops=[
  ['well','驿井'],['dune','入城驼道'],['harbour','枣林船埠'],['bridge','月弓桥'],
  ['quay','交货台'],['bazaar','万花灯市'],['kiln','陶阶窑坊'],['cp_roof','窑顶釉台'],
  ['court','山门泉庭'],['cp_gate','日轮大厅'],['shrine','星镜殿'],['tea','悬园茶亭'],['spa','岩窟温泉'],
  ['canal','空中水渠'],['pad','气球西坪'],['sundial','西穹日晷'],['study','藏香书室'],['observatory','观象厅']
 ]
 const rooms=[
    ['tassel','挑流苏',7],['unfold','展开花布',8],['jug','秤旁闻香',10],
    ['teaPair','一壶薄荷茶',11],['teaWait','留个座位',13,[27.07,12.04,37.63]],['linen','递毛巾',15],
    ['waterJug','往铜盆添水',0,[53.27,-10.922,35.6]],['brow','拭去水珠',17],
    ['chartSky','同看一颗星',19,[3.91,56.19,63.61]],['oldBook','指尖量图',21],
    ['reading','借一盏灯',0,[18.04,49.93,59.60]],
    ['wellLift','摇辘轳打水',30,[12.1,-128.19,11.12]],['baleLift','合力搬货',27,[5.12,-86.25,2.76],'dune'],
    ['clayRim','验看罐沿',28],['datesCoin','渡口买椰枣',26],['glazeBrush','描釉花',29],
    ['chartPass','递交星图',0,[-5.40,30.25,8.005]]
 ]
 const here=s=>[s.x,s.y,s.z]
 const gap=(p,q)=>hypot(...sub(p,q))
 const near=(p,q)=>hypot(p[0]-q[0],p[1]-q[1])
 const angle=a=>atan2(sin(a),cos(a))
 let graph,lastQuiet,map,preview,page=0,selection=null,places,visits
 function survey(){
    if(!graph||quiet!==lastQuiet){
       lastQuiet=quiet
       const posts=footBlockers()
       if(!quiet)posts.push({p:[-31.32,-38.34,4.18],r:.31})
       graph=createTrails(footnet,pavement,posts,meta.dromeway)
    }
    return graph
 }
 function targets(){
   if(places)return
   places=stops.map(([id,name],n)=>{
      const a=footnet.byId.get(id)
      return {id,name,n:n+1,a,p:a.start,focus:a.aim}
   })
   visits=rooms.flatMap(([id,name,i,marker,landingTile],n)=>{
      const cue=RoomPlay.cues[id]
      if(!cue)return []
      const a=footnet.byId.get(landingTile||cue.zone),film=meta.moments[i-1]
      const landing=footLanding(marker||film.eye,[a],footBlockers(false))
      return landing?[{id,name,a,p:landing.p,n:n+1,focus:cue.p,cue:true}]:[]
   })
 }
 function plan(s,dest,avoid=[]){
    if(!dest)return null
    const a=dest.a,points=survey().find(s.a,here(s),a,dest.p,rise,avoid)
    if(!points)return null
    let length=0
    const left=points.map(()=>0)
    for(let j=points.length-2;j>=0;j--){
       length+=gap(points[j],points[j+1]);left[j]=length
    }
    return {dest,points,left,length,at:1,stuck:0,walk:false,progress:Infinity}
 }
 function bind(s,trip,walk){
    if(!s||!trip)return false
    movingKeys.clear()
    s.follow=null;s.trip=trip;s.arrive=null
    trip.walk=walk
    if(walk&&paused){paused=false;fmtTime()}
    dirty=true;board.focus({preventScroll:true})
    return true
 }
 function find(id,walk=false){
    targets()
    const d=[...places,...visits].find(a=>a.id===id)
    return !!roaming&&bind(roaming,plan(roaming,d),walk)
 }
 function release(s=roaming,forget=false){
    if(!s)return
    if(s.trip)s.trip.walk=false
    if(forget)s.trip=null
    s.follow=null;s.arrive=null
    dirty=true
 }
 function toggle(){
    const s=roaming
    if(!s)return
    if(s.follow||s.trip?.walk){release();return}
    if(!s.trip)return open()
    const next=plan(s,s.trip.dest)
    if(!bind(s,next,true))toast('眼前的路暂时不通。往开阔处走几步再试。')
 }
 function drift(s,p,dt,end=false){
    const x=p[0]-s.x,y=p[1]-s.y,z=p[2]-s.zView-pavement.eye
    const yaw=angle(atan2(x,y)-view.yaw),pitch=clamp(atan2(-z,hypot(x,y)),-.63,.67)-view.pitch
    const k=1-Math.exp(-dt*4.9)
    view.yaw+=clamp(yaw*k,-dt*2.38,dt*2.38)
    view.pitch+=clamp(pitch*k,-dt*1.24,dt*1.24)
    dirty=true
    return abs(yaw)+abs(pitch)<.009
 }
 function approach(s,r){
    const p=here(s),t=r.at
    let best=Infinity,bestAt=t
    for(let j=t;j<min(t+10,r.points.length);j++){
       const a=r.points[j-1],b=r.points[j],d=sub(b,a)
       const f=clamp(dot(sub(p,a),d)/max(.00001,dot(d,d)))
       const h=gap(p,add(a,mul(d,f)))
       if(h<best-.009){best=h;bestAt=j+(f>.989?1:0)}
    }
    r.at=min(r.points.length-1,bestAt)
    return best
 }
 function ahead(s,r,metres){
    let p=here(s)
    for(let j=r.at;j<r.points.length;j++){
       const q=r.points[j],d=near(q,p)
       if(d>=metres)return lerp(p,q,metres/d)
       metres-=d;p=q
    }
    return p
 }
 function steer(s,dt,manual){
    if(manual){release(s);return}
    if(paused||!dt)return
    if(s.follow)return accompany(s,dt)
    const r=s.trip
    if(!r?.walk){
       if(s.arrive&&drift(s,s.arrive,dt,true))s.arrive=null
       return
    }
    // At a doorway the two landing grids can be offset by a few centimetres.
    // A pivot still makes progress. Detect a real stall relative to this waypoint,
    // including collisions where one component slides along a wall.
    const remaining=near(here(s),r.points[r.at])
    if(remaining>.008&&r.progress-remaining<min(.0025,dt*.047))r.stuck+=dt
    else r.stuck=0
    r.progress=remaining
    if(r.stuck>.46){
       const avoid=Waylife.actorFootprints(s)
       for(const p of Object.values(s.passing||{}))if(p.pose)avoid.push(p.pose.p)
       const reach=avoid.filter(p=>abs(p[2]-s.z)<1.45&&near(p,here(s))<3.3)
       const planAround=plan(s,r.dest,reach)
       // A passer-by can step onto the destination while we make a detour.
       // Keep the requested viewing place instead of finishing behind them.
       const next=planAround&&gap(planAround.points.at(-1),r.dest.p)<.40?planAround:null
       if(!next&&(r.tries||0)<5){r.tries=(r.tries||0)+1;r.stuck=0;return}
       if(next){
          next.tries=(r.tries||0)+1
          next.replan=here(s)
          if(next.tries<5){next.walk=true;s.trip=next;return}
       }
       release(s)
       toast('前面有人停留，稍后按 N 继续。')
       return
    }
    let k=r.at,p=here(s)
    while(k<r.points.length&&near(p,r.points[k])<.008)k++
    if(k>=r.points.length){finish(s,r);return}
    if(r.at!==k){
       r.at=k;r.progress=Infinity;r.stuck=0
       if(!r.replan||gap(p,r.replan)>.707)r.tries=0
    }
    let q=r.points[k]
    const d=near(p,q),left=d+r.left[k]
    let a=ahead(s,r,1.38)
    const aim=[a[0],a[1],a[2]+1.461]
    if(left<1.65){
      const focus=r.dest.focus
      if(focus)for(let j=0;j<3;j++)aim[j]=mix(aim[j],focus[j],1.-smooth(.26,1.65,left))
    }
    // Enter at eye level, lift the view into the high apse and slow down
    // over the compass. Release the framing before either return stair.
    let paceInHall=1.
    if((r.gate||r.ascent)&&s.y>19.8&&s.y<40&&s.z<9.58&&abs(s.x)<1.96&&a[1]>s.y+.03){
       const k=smooth(19.82,23.48,s.y)*(1.-smooth(r.gate?24.64:34.62,r.gate?27.56:39.76,s.y))
       const h=smooth(22.8,29.61,s.y)
       const directed=[0,44.34,11.78+2.32*h]
       const f=min(1,k)*min(1.,left/2.1)
       for(let j=0;j<3;j++)aim[j]=mix(aim[j],directed[j],f)
       paceInHall=1.-k*(.19+.26*(1.-smooth(1.019,4.21,abs(s.y-26.85))))
    }
    const factorAtLanding=paceInHall*(r.ascent?Marquetry.glance(s,aim):1)
    drift(s,aim,dt)
    const angleNow=abs(angle(atan2(q[0]-p[0],q[1]-p[1])-view.yaw))
    const stride=dt*1.62*factorAtLanding*(left<1.12?.89:d<.128?.75:1.-.89*smooth(.49,1.91,angleNow))
    const factor=min(1,stride/max(.00001,d))
    return [(q[0]-p[0])*factor,(q[1]-p[1])*factor]
 }
 function finish(s,r){
    if(r.walk)s.arrive=r.dest.focus
    s.trip=null;dirty=true
    toast('已到 · '+r.dest.name)
 }
 function update(s){
    const out=$('#trail')
    if(!s){out.hidden=true;return}
    const r=s.trip
    if(s.follow){
       indicator('随驼入城',s.road.after>=0?'西市交货':s.a.name.split(' · ')[0],0,true,true)
       return
    }
    if(!r){out.hidden=true;return}
    if(!footnet.open(r.dest.a,rise)){
       release(s,true);out.hidden=true;toast('汀桥正在下降，流沙幻境时可前往。');return
    }
    const p=here(s)
    if(r.points.length<2||gap(p,r.points.at(-1))<(r.walk?.067:.49)){
       finish(s,r);out.hidden=true;return
    }
    if(!r.walk&&s.way-(r.check??-1)>.37){
       r.check=s.way
       if(approach(s,r)>1.12){
          const next=plan(s,r.dest)
          if(next){s.trip=next;return update(s)}
       }
    }
    const q=ahead(s,r,1.07)
    const lean=angle(atan2(q[0]-p[0],q[1]-p[1])-view.yaw)
    const d=gap(p,r.points[r.at])+r.left[r.at]
    indicator(r.dest.name,(d<10?d.toFixed(1):Math.round(d))+' m',lean,r.walk)
 }
 function indicator(name,desc,a,auto,follow=false){
    $('#trail').hidden=false
    const show=(sel,t)=>{const el=$(sel);if(t!==el.textContent)el.textContent=t}
    show('#walkTarget',name);show('#walkRemain',desc)
    show('#autoWalk',auto?'接手':'循路走')
    $('#clearTrail').hidden=follow
    $('#trailArrow').style.transform='rotate('+(a/rad).toFixed(2)+'deg)'
 }

 // Inked plans use the measured floor outlines and lake soundings. A slight
 // north-east projection separates the high galleries from the lower souk.
 const w=412,h=508,project=p=>[166+2.06*p[0]+.31*p[2],162-2.06*p[1]-.43*p[2]]
 const ink='#edc787'
 function trace(c,pts,color,line,close=false){
    c.beginPath()
    pts.forEach(([x,y],j)=>j===0?c.moveTo(x,y):c.lineTo(x,y))
    if(close)c.closePath()
    c.strokeStyle=color;c.lineWidth=line;c.stroke()
 }
 function ground(){
    const el=document.createElement('canvas')
    el.width=w*3;el.height=h*3
    let c=el.getContext('2d')
    c.scale(3,3);c.lineJoin=c.lineCap='round'
    const air=c.createLinearGradient(45,0,215,510)
    air.addColorStop(0,'#192f3b');air.addColorStop(.63,'#152c37');air.addColorStop(1,'#2b3238')
    c.fillStyle=air;c.fillRect(0,0,w,h)
    // The lower two-thirds of the plan are open water and desert.
    for(let i=0;i<14;i++){
       const cols=[]
       for(let j=-2;j<=84;j++)cols.push([5*j,308+18*i+13*sin(j*.143+1.6*i*.1)+8*sin(j*.233+i*.4)+16*sin(j*.067-i*.25)])
       trace(c,cols,'#d7ad7023',.63)
    }
    if(renderer.shore){
       const [u,v,Z]=renderer.shore
       for(let j=0;j<v;j+=2)for(let i=0;i<u;i+=2){
          let z=Z[i+j*u]
          if(z>=237)continue
          c.fillStyle=z<125?'#225364':z<205?'#265865':'#326268'
          const [x,y]=project([168*i/u-84,105*j/v-99,0])
          c.fillRect(x,y,346.08*2/u+.28,-216.3*2/v-.32)
       }
    }
    for(let x=1;x<w;x+=41.2)trace(c,[[x,0],[x,h]],'#adcdce16',.55)
    for(let y=38;y<h;y+=41.2)trace(c,[[0,y],[w,y]],'#adcdce16',.55)
    for(const a of [...footnet.tiles].sort((a,b)=>a.start[2]-b.start[2])){
       let k=0
       for(let j=0;j<a.h;j++){
          for(let i=0;i<a.w;i++,k++){
             if(a.z[k]===pavement.empty)continue
             const z=a.z[k]*pavement.zScale
             const [x,y]=project([a.x+i*pavement.step,a.y+j*pavement.step,z])
             c.fillStyle=(a.tidal||a.id==='shrine')&&rise<.9999?'#375360':z>40?'#9e875c':z>15?'#8e7859':'#706359'
             c.fillRect(x,y,.6,.6)
          }
       }
    }
    for(const r of footnet.routes)trace(c,r.points.map(project),r.to==='shrine'&&rise<.9999?'#536e72':'#b89d75',1.03)
    const track=meta.dromeway?.path
    if(track){
       c.setLineDash([1,3.65])
       trace(c,track.filter((q,i)=>i%4===0).map(q=>project([q[0],q[1],q[2+meta.dromeway.half]])),'#e3c17b',1.35)
       c.setLineDash([])
    }
    c.textAlign='center'
    for(const [x,y,k,l] of [[62,42,'西 崖','WEST'],[337,47,'琉 璃 高 渠','AQUEDUCT'],[260,260,'星 月 镜 湖','MIRROR LAKE'],[290,427,'玫 瑰 沙 丘','ROSE DUNES']]){
       c.fillStyle='#dae0cfbc';c.font='13px SimSun,serif';c.fillText(k,x,y)
       c.fillStyle='#c3d6d9a6';c.font='9px Georgia';c.fillText(l.split('').join(' '),x,y+14)
    }
    // Survey marks: the compass rose and true twenty-metre bar.
    c.save();c.translate(51,424);c.strokeStyle=ink;c.lineWidth=.7
    c.beginPath();c.arc(0,0,20,0,PI*2);c.stroke()
    for(let j=0;j<8;j++){
       const v=j%2?12:j===0?25:20
       trace(c,[[0,0],[-2,-3],[0,-v],[2,-3],[0,0]],ink,.8)
       c.rotate(PI/4)
    }
    c.fillStyle=ink;c.font='11px Georgia';c.fillText('N',0,-30)
    c.restore()
    c.fillStyle='#e7d1a8';c.font='11px Georgia';c.textAlign='left';c.fillText('20 m',31,472)
    trace(c,[[31,477],[31,481],[72.2,481],[72.2,477]],ink,1)
    return el
 }
 // A marker follows its destination even if a new stop is inserted in the list.
 const pins={
    well:[31,9], dune:[-35,-5], harbour:[41,4], bridge:[-28,-8],
    quay:[-41,5], bazaar:[-25,-4], kiln:[-32,15], cp_roof:[-25,-8],
    court:[32,2], cp_gate:[28,10], shrine:[11,18], tea:[19,16],
    spa:[28,-6], canal:[35,-14], pad:[-15,14], sundial:[-24,-9],
    study:[21,0], observatory:[-4,-17],
    tassel:[-29,10], unfold:[-15,-24], jug:[-39,-14], teaPair:[0,24],
    teaWait:[11,-28], linen:[19,-17], waterJug:[18,8], brow:[26,13],
    chartSky:[-33,11], oldBook:[24,-8], reading:[-6,-14], wellLift:[31,4],
    baleLift:[23,10], clayRim:[-27,4], datesCoin:[20,-11], glazeBrush:[24,-5],
    chartPass:[29,13],
 }
 let hot=[]
 function paint(){
    let s=roaming,el=$('#townMap'),c=el.getContext('2d')
    c.setTransform(3,0,0,3,0,0);c.drawImage(map,0,0,w,h)
    c.lineJoin=c.lineCap='round';hot=[]
    if(preview){
       const pts=preview.points.map(project)
       trace(c,pts,'#332619ad',5.5);trace(c,pts,'#ffcf77',2.55)
    }
    function dot(x,y,r,border,color){
       c.beginPath();c.arc(x,y,r,0,2*PI);c.fillStyle=color;c.fill()
       c.lineWidth=1;c.strokeStyle=border;c.stroke()
    }
    const point=project(here(s))
    if(s.road&&!s.road.hide&&!quiet){
       const [x,y]=project(s.road.sample(s.road.s+s.road.outbound))
       dot(x,y,4,'#ffc292','#ca7240')
       c.font='11px SimSun,serif';c.textAlign='left';c.fillStyle='#ffd4b3';c.fillText('驼队',x+10,y+3)
    }
    if(selection){
       const [x,y]=project(selection.p)
       dot(x,y,8,ink,'#eac1853a');dot(x,y,3,ink,ink)
    }
    const call=(d,dx,dy)=>{
       let [u,v]=project(d.p),x=u+dx,y=v+dy
       const sel=selection===d,avail=footnet.open(d.a,rise)
       const pale=sel?'#f7d28e':avail?'#dbd6c7':'#779199'
       hot.push({x,y,d})
       trace(c,[[u,v],[x,y]],pale,sel?1.3:.68)
       dot(u,v,1.15,pale,pale)
       dot(x,y,sel?11:9.5,pale,sel?pale:'#162d3b')
       c.fillStyle=sel?'#132b3d':pale;c.font='11px Georgia';c.textAlign='center';c.fillText(String(d.n),x,y+3.6)
    }
    for(const d of page?visits:places)call(d,...(pins[d.id]||[27,12]))
    c.save();c.translate(...point);c.rotate(view.yaw)
    dot(0,0,6,'#153c44','#75f1da')
    trace(c,[[0,-15],[-4,-7],[4,-7],[0,-15]],'#75f1da',.9);c.fill();c.restore()
 }
 function pick(d){
    const s=roaming
    if(!d||!s)return
    selection=d
    const open=footnet.open(d.a,rise)
    preview=open?plan(s,d):null
    paint()
    $$('#routeList button').forEach((b,j)=>b.setAttribute('aria-pressed',String(j===d.n-1)))
    const area=places.find(p=>p.a.id===(RoomPlay.cues[d.id]?.zone||d.a.id))?.name
    $('#tripName').textContent=d.cue?area+' · '+d.name:d.name
    const total=preview?.length
    $('#tripLength').textContent=!open?'切换到「流沙幻境」，等汀桥升起后可通行。':!preview?'附近没有可走的通道，请先走回大路。':
      total<.43?'已在附近，拖动画面看看周围。':'沿路约 '+(total<10?total.toFixed(1):Math.round(total))+' 米　·　'+(d.p[2]-s.z>.85?'上行 '+Math.round(d.p[2]-s.z)+' 米':s.z-d.p[2]>.85?'下行 '+Math.round(s.z-d.p[2])+' 米':'同层漫步')
    if(quiet&&d.cue)$('#tripLength').textContent+='　·　打开「人群」可见人物'
    $('#routeGo').disabled=$('#routeOnly').disabled=!preview||total<.43
 }
 function switchPage(k,pref=null){
    page=k
    const options=page?visits:places
    $('#sights').setAttribute('aria-pressed',String(!page))
    $('#encounters').setAttribute('aria-pressed',String(!!page))
    $('#routeList').replaceChildren(...options.map(d=>{
       const b=icon(d.name),index=document.createElement('span')
       index.textContent=String(d.n).padStart(2,'0')
       b.prepend(index);b.onclick=()=>pick(d)
       b.classList.toggle('off',!footnet.open(d.a,rise))
       return b
    }))
    const s=roaming
    const byDistance=[...options].sort((a,b)=>gap(a.p,here(s))-gap(b.p,here(s)))
    pick(pref||byDistance.find(d=>gap(d.p,here(s))>.7&&footnet.open(d.a,rise))||options[0])
 }
 function open(){
    const s=roaming
    if(!s||movie.active||$('dialog[open]'))return
    targets()
    movingKeys.clear()
    $('#routeFrom').textContent='从 '+s.a.name+' 出发'
    $('#routeBook').showModal()
    $('#encounters').hidden=quiet
    map=ground()
    const dest=s.trip?.dest
    switchPage(dest?.cue&&!quiet?1:0,dest?.cue&&quiet?null:dest)
 }

 function accompany(s,dt){
    const f=s.follow,pts=meta.caravanWalk?.points
    if(!pts?.length||quiet){release(s);return}
    const at=s.clock+Math.max(0,t-s.lastLife)+dt
    while(f.at<pts.length-2&&pts[f.at+1][0]<at)f.at++
    const a=pts[f.at],b=pts[f.at+1]
    const p=lerp(a,b,clamp((at-a[0])/(b[0]-a[0])))
    const d=hypot(p[1]-s.x,p[2]-s.y)
    if(d>1.38){
       release(s);toast('队伍继续前行。按 M 选一处目的地。');return
    }
    const e=[s.x,s.y,s.zView+pavement.eye],v=toCam(e,p.slice(4,7),65)
    view.yaw+=angle(v.yaw-view.yaw)*(1-Math.exp(-dt*12))
    view.pitch=mix(view.pitch,v.pitch,1.-Math.exp(-dt*11))
    dirty=true
    if(at>=pts.at(-1)[0]){release(s);toast('已到西市，往北就能进灯廊。')}
    const q=min(1,dt*3.42/max(d,.00001))
    return [(p[1]-s.x)*q,(p[2]-s.y)*q]
 }
 // Direct entry points start a real walk toward a door, never a camera rail.
 // The gallery's building section and the M map share the same walkable tiles,
 // endpoints and replanning. Once on the ground the visitor has full control.
 function passage(key){
    const lane=meta.inside?.find(l=>l.id===key)
    if(!lane)return false
    if(key==='ASCENT'){launch('ascent');return true}
    const a=footnet.byId.get(lane.from)
    targets()
    const dest=[...places,...visits].find(d=>d.id===lane.to)
    if(!a||!dest)return false
    quiet=false;$('#crowd').setAttribute('aria-pressed','true')
    const [x,y,z]=a.start,origin={a,x,y,z}
    const trip=plan(origin,dest)
    if(!trip)return false
    const q=ahead(origin,trip,1.84)
    mode=light=lane.light;hues=[...tones[light]];rise=rain=0
    walkStart(a,a.start,add(q,[0,0,1.453]))
    trip.ascent=lane.nodes.includes('twelve')
    trip.gate=lane.id==='HALL'
    bind(roaming,trip,true)
    if(window.innerWidth<=860)window.scrollTo(0,0)
    return true
 }
 function toEncounter(name){
    targets()
    const dest=visits.find(d=>d.id.toUpperCase()===name.toUpperCase())
    if(!dest)return false
    if(movie.active)exitMovie()
    quiet=false;$('#crowd').setAttribute('aria-pressed','true')
    const a=dest.a
    let best,score=Infinity
    for(const p of a.starts||[a.start]){
       if(occupied(p)||groundCell(a,p[0],p[1])===null)continue
       const q=plan({a,x:p[0],y:p[1],z:p[2],way:0},dest)
       if(!q||q.length<1.1)continue
       const distance=abs(8.5-q.length)
       if(distance<score){best=q;score=distance}
    }
    if(!best)return false
    const p=best.points[0],u=ahead({x:p[0],y:p[1],z:p[2]},best,1.31)
    walkStart(a,p,[u[0],u[1],u[2]+1.47])
    delete roaming.events[dest.id];delete roaming.cues[dest.id]
    bind(roaming,best,true)
    if(window.innerWidth<=860)window.scrollTo(0,0)
    return true
 }
 function launch(k){
    if(movie.active)exitMovie()
    quiet=false;$('#crowd').setAttribute('aria-pressed','true')
    let q=meta.caravanWalk
    if(k==='follow'&&q){
       const p=q.points[0]
       walkStart(footnet.byId.get(q.start),p.slice(1,4),p.slice(4,7),p[0])
       view.fov=65+13*clamp((1.21-board.clientWidth/max(1,board.clientHeight))/.34)
       roaming.follow={at:0}
       paused=false;fmtTime();dirty=true
    }else if(k==='gate'){
       walkStart(footnet.byId.get('quay'),[-39.42,-34.10,4.18],[-43.93,-32.19,5.93],Dromeway.arrival+16.57)
    }else if(k==='birds'){
       light=mode=0;rise=rain=0;hues=[...tones[0]]
       walkStart(footnet.byId.get('cp_sunrise'),[-2.92,37.53,60],[-5.12,35.19,61.48],24.006)
    }else if(k==='hall'){
       walkStart(footnet.byId.get('cp_gate'),[0,22.05,6.405],[0,44.4,12.767])
    }else if(k==='ascent'){
       const a=footnet.byId.get('court')
       walkStart(a)
       if(!find('observatory',true))open()
       else{
          roaming.trip.ascent=true
          const q=ahead(roaming,roaming.trip,1.85)
          view=toCam([roaming.x,roaming.y,roaming.z+pavement.eye],add(q,[0,0,1.453]),65.)
          view.dist=2.411
          roaming.origin.aim=add(q,[0,0,1.453])
          layFoot()
       }
    }else if(k==='market'){
       const a=footnet.byId.get('quay')
       walkStart(a,[-30.67,-40.25,4.21],[-30.58,-38.38,5.42],Dromeway.arrival-5.3)
    }else walkStart(footnet.byId.get('dune'))
    if(window.innerWidth<=860)window.scrollTo(0,0)
 }
 function init(){
    const modal=$('#routeBook')
    modal.addEventListener('close',()=>{map=null;preview=null;board.focus({preventScroll:true});dirty=true})
    $('#townMap').onclick=e=>{
       const b=e.currentTarget.getBoundingClientRect(),x=(e.clientX-b.left)*w/b.width,y=(e.clientY-b.top)*h/b.height
       let best=24,found
       for(const t of hot){
          const d=hypot(t.x-x,t.y-y)
          if(d<best){best=d;found=t.d}
       }
       if(found)pick(found)
    }
    click('#sights',()=>switchPage(0));click('#encounters',()=>switchPage(1))
    click('#routeOnly',()=>{bind(roaming,preview,false);modal.close()})
    click('#routeGo',()=>{bind(roaming,preview,true);modal.close()})
    click('#openGuide',open);click('#autoWalk',toggle);click('#clearTrail',()=>release(roaming,true))
    click('#seeTrain',()=>launch('follow'));click('#seeQuay',()=>launch('market'))
    click('#seeStairs',()=>launch('ascent'));click('#seeHall',()=>launch('hall'))
    click('#openWalk',()=>{if(roaming)open();else launch('free')})
    window.addEventListener('keydown',e=>{
       if(movie.active||e.repeat||e.ctrlKey||e.metaKey||e.altKey||!roaming||e.target.closest('input,textarea'))return
       if(e.code==='KeyM'&&modal.open){e.preventDefault();modal.close();return}
       if($('dialog[open]'))return
       if(e.code==='KeyM'){e.preventDefault();open()}
       if(e.code==='KeyN'){e.preventDefault();toggle()}
    },true)
 }
 return {init,release,open,update,steer,toggle,find,launch,toEncounter,passage}
})()
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],board=$('#world')
const idle=()=>matchMedia('(prefers-reduced-motion:reduce)').matches
const transit=['H3','BOAT','CAR']
const {places,world,tour}=meta
const labels={
 ALL:['总览','玫瑰峡谷','昼夜变换，镜湖映出青金穹顶。'],
 D0:['镜湖','星月镜湖与南岸','从双灯之间望向北崖。切到流沙幻境，湖心会升起星镜神殿。'],
 D1:['灯市','万花灯市与舍夫蓝巷','向西穿入灯廊，在蓝阶尽头看一窑新烧的釉砖。'],
 D2:['悬园','十六拱渠与空中悬园','从高渠回望湖心，葡萄藤下藏着一方茶席。'],
 D3:['温泉','玫瑰温泉与起飞坪','岩层在水边拐了个弯，洞口正好框住另一侧的天空。'],
 D4:['观象殿','北崖观象殿与书室','仰看星孔投下的日光，铜环绕着星盘缓慢转动。'],
 H3:['热气球','星汐号','日落时坐进编篮，数一数屋顶上方的气球。'],
 PAD:['起飞坪','起飞坪与星纹门','领航气球从西坪的铜星升空。'],
 TEMPLE:['浮殿','沉沙星镜神殿','浮台升至水面，穿过南门走到星镜池边。'],
 BOAT:['花舟','镜湖琉璃花舟','从船尾看两岸灯火和水里的穹顶。'],
 CAR:['缆车','彩蓬滑索缆车','沿着东坡的高索，越过石榴花台。']
}
const zones=['ALL','D0','D1','D2','D3','D4'],zoneFor=k=>({BOAT:'D0',TEMPLE:'D0',PAD:'D3',H3:'D3',CAR:'D2'})[k]||k
const major=[
 {name:'南岸全景',eye:[0,-172,38],target:[0,7,28],fov:46},
 {name:'峡谷鸟瞰',eye:[-132,-196,137],target:[1,-2,23],fov:47},
 {name:'椰荫望北',eye:[0,-88,3.6],target:[0,29,24.3],fov:49},
 {name:'三穹镜影',eye:[11,-68,1.84],target:[1,-11,10.725],fov:53},
 {name:'星镜殿升起',eye:[-21,-77,11.3],target:[0,-32,10.88],fov:40,mirage:true},
 {name:'湖上看灯市',eye:[-30,-54,9.61],target:[-22,-17,11.72],fov:39},
 {name:'十六拱落日',eye:[21,-46,43.3],target:[51,15,37],fov:49},
 {name:'从北崖南望',eye:[6,36,61.1],target:[1,-29,7.33],fov:57},
 {name:'水庭 · 对望山门',eye:[0,-13.31,5.86],target:[0,-4,5.94],fov:56},
 {name:'水庭 · 廊下',eye:[-7.38,-9.88,5.86],target:[-.661,-4.318,5.71],fov:68},
 {name:'水庭 · 八瓣泉',eye:[3.047,-6.719,5.86],target:[-1.251,-4.491,5.621],fov:59},
 {name:'岩门 · 仰望',eye:[-.81,8.236,5.86],target:[0,16.916,11.457],fov:71},
 {name:'湖上 · 凿壁',eye:[-2.756,-42.564,3.64],target:[0,15.31,24.23],fov:52},
 {name:'岩门 · 眺望镜湖',eye:[.773,20.149,7.503],target:[.23,3.89,5.712],fov:64},
 {name:'双阶与花窗',eye:[1.2,-30.,1.874],target:[.5,-8.5,5.267],fov:41.78},
 {name:'踏上水阶',eye:[-4.994,-22.316,2.18],target:[-3.661,-18.13,2.697],fov:55.6},
 {name:'星历山门',eye:[.94,14.188,5.86],target:[0.,22.888,8.33],fov:50.5},
 {name:'门环与木雕',eye:[.165,23.12,7.72],target:[1.785,24.13,7.865],fov:48.0},
 {name:'东廊茶器',eye:[7.13,-3.67,5.63],target:[8.27,-2.01,5.23],fov:41},
 {name:'陶壶与果盘',eye:[6.97,1.83,5.54],target:[8.25,3.06,5.30],fov:44},
 {name:'走过泉庭',eye:[7.243,-10.7,5.86],target:[7.452,-5.716,5.71],fov:61.93},
 {name:'沙脊上看全城',eye:[-1.47,-152.77,27.516],target:[0.,5.716,29.431],fov:47.39},
 {name:'渡口的薄影',eye:[11.382,-69.1,1.84],target:[1.,-10.44,12.632],fov:56.08},
 {name:'内廊雕花',eye:[1.026,-7.028,5.874],target:[4.46,-4.513,6.863],fov:45.71},
 {name:'薄暮石阶',eye:[-22.14,-31.96,7.96],target:[-22.12,-26.77,10.439],fov:59.71},
 {name:'初阳水阶',eye:[-3.42,-24.01,2.027],target:[-1.837,-13.738,4.696],fov:49.33},
 {name:'五重雕廊',eye:[1.825,-10.273,5.796],target:[-1.831,-4.49,5.85],fov:58.5},
 {name:'薄荷与铜壶',eye:[7.63,-2.39,5.346],target:[8.27,-2.10,5.132],fov:46.},
 {name:'廊下的过客',eye:[-7.186,-11.676,5.86],target:[-7.28,-6.282,5.428],fov:58.3},
 {name:'窥见天门',eye:[.16,-13.947,5.718],target:[.036,-3.721,7.21],fov:68.541},
 {name:'上空三穹',eye:[54.,-39.2,87.4],target:[1.,48.,60.22],fov:31.2},
 ...(meta.gardens||[]),...(meta.walking||[])
]
const walkViews=major.length-(meta.walking?.length||0)
const gardenStart=walkViews-(meta.gardens?.length||0)
const cameras=k=>k==='ALL'?major:places[k]?.cameras||[]
const icon=(text,key='')=>{let n=document.createElement('button');n.textContent=text;if(key)n.dataset.key=key;return n}
function list(host,items,fn){
 const el=$(host);el.replaceChildren()
 items.forEach((e,i)=>{let b=typeof e==='string'?icon(e):e;b.onclick=()=>fn(i);el.append(b)})
}
function mark(h,i){$$(h+' button').forEach((e,j)=>e.setAttribute('aria-pressed',String(i===j)))}
function click(h,fn){$(h).addEventListener('click',fn)}
function prefix(btn,name){let s=document.createElement('small');s.textContent=name;btn.prepend(s);return btn}
let renderer,view,t=25.75,mode=1,light=1,palette=0,zone='ALL',tag='ALL',shot=0,tab=0,paused=idle(),route=null,seat=null,stop=null,stamp=0,dirty=true,toastId
let personAt=-1,saluteUntil=-1,quiet=false,pace=1.48
const trades=['请他试灯','请她校盘','听铜铃','接一盏茶','请他观风','看新釉','请他翻书','看她系绳','招招手']
const tradeCaptions=['花灯次第亮起，光斑顺着拱廊落到脚下。','星盘转过一格，地上浮起一圈金色星图。','铜铃轻轻摇了几下，布幔透出藏红花的颜色。','薄荷茶的热气从铜盘上慢慢散开。','领航员抬起望远镜，头顶的气囊亮了。','她把新烧的青金砖转向窗口，釉面掠过一道亮光。','他举起手中的书，指给你看书封上的星纹。','她提起盘绳，水上的四盏船灯依次亮了。','沙丘侧过耳朵，尾巴在沙上轻轻扫过。']
const roleZone=i=>i===8?'D0':world.residents[i].zone
function meet(i,show=false){
 if(movie.active)exitMovie()
 if(i<0||i>8)return
 unhook();personAt=i;tab=4;tag=zone=roleZone(i);shot=0
 const cam=i===8?places.D0.cameras[3]:meta.cast.residents[i]
 view=toCam(cam.eye,cam.target,cam.fov)
 quiet=false;$('#crowd').setAttribute('aria-pressed','true')
 paused=idle();announce()
 if(show)present()
}
function present(){
 if(personAt<0)return
 const i=personAt
 if(paused)paused=false
 Caravan.greet(i,t);saluteUntil=t+5.4;smallNoise(i)
 $('#caption').textContent=tradeCaptions[i]
 fmtTime();dirty=true
}
function gesture(){
 if(movie.active)return movie.cameo||[-1,0]
 const id=roaming?roaming.event:personAt
 if(id<0||t>saluteUntil||t<saluteUntil-5.41)return [-1,0]
 let u=(t-saluteUntil+5.4)/5.4
 return [id,smooth(0,.139,u)*(1.-smooth(.708,1.,u))]
}
function tapPerson(x,y){
 if(quiet||seat||movie.active)return
 const box=board.getBoundingClientRect(),b=basis(view)
 let found=-1,dist=15.4
 for(let i=0;i<9;i++){
   const q=i===8?[1.52,-88.89,1.816]:add(meta.cast.residents[i].p,[0,0,.997])
   const aim=sub(q,b.eye),depth=dot(aim,b.front)
   if(depth<=.04||depth>=dist)continue
   const scale=.5*box.height*b.lens/depth
   const sx=box.left+.5*box.width+scale*dot(aim,b.right)
   const sy=box.top+.5*box.height-scale*dot(aim,b.up)
   if(abs(x-sx)<max(17,.408*scale)&&abs(y-sy)<max(23,(i===8?.35:.909)*scale)){
      found=i;dist=depth
   }
 }
 if(roaming){if(found>=0)callLocal(found);return}
 if(found===personAt&&found>=0)present()
 else if(found>=0)meet(found,true)
}
let hues=[0,1,0,0],rise=0,rain=0
const movie={active:false,position:0,held:false,len:90,saved:null}
const tones=[[1,0,0,0],[0,1,0,0],[0,0,1,0],[.3,.41,.29,0]]
const hh=x=>Math.floor(x/60)+':'+String(Math.floor(x%60)).padStart(2,'0')
const pad=x=>String(x).padStart(2,'0')
const footpaths=Object.entries(places).flatMap(([k,g])=>(g.walks||[]).map((r,i)=>{
 let d=[0]
 for(let j=1;j<r.points.length;j++)d.push(d[j-1]+hypot(...sub(r.points[j],r.points[j-1])))
 return {...r,tag:k,key:k+'W'+i,idx:i,d,total:d.at(-1)}
})).filter(r=>r.total>.01)
const rooftop=world.rooftops.map(q=>{
 const zone=({'RF-08':'TEMPLE','RF-10':'PAD','RF-11':'BOAT','RF-12':'H3','RF-13':'CAR'})[q.id]||q.zone
 return {...q,zone,p:places[zone]?.anchors?.[q.id]||q.position}
})
function toast(msg){clearTimeout(toastId);$('#toast').textContent=msg;$('#toast').style.opacity=1;toastId=setTimeout(()=>$('#toast').style.opacity=0,2400)}
function fmtTime(){
 $('#still').textContent=paused?'继续':'暂停'
 $('#still').title=paused?'继续场景动画':'暂停场景动画'
 $('#play').textContent=paused?'▶':'Ⅱ'
 $('#play').setAttribute('aria-label',paused?'继续':'暂停')
}
function aboard(){return !!roaming&&(roaming.a.id==='shrine'||roaming.a.tidal)}
function selectScene(j,instant=false){
 const insidePool=view&&rise>.64&&((e)=>hypot(e[0],e[1]+34)<8.3&&e[2]<16.5)(basis(view).eye)
 if(j!==3&&aboard())toast('离开汀桥后，星镜殿才会下降。')
 if(j!==3&&!roaming&&(insidePool||tag==='TEMPLE'||tag==='MOMENT'&&Snapshots.list[shot].shrine||shot===4&&tag==='ALL'&&view)){
   visit('D0',1);toast('神殿将沉入湖中，已回到岸边')
 }
 mode=j;light=j===3?2:j
 if(instant||idle()){rise=(mode===3||aboard())?1:0;hues=[...tones[light]];rain=0}
 dirty=true;announce()
}
function rank(){
 updateChapter()
 const L=$('#caption')
 if(tag==='MOMENT'&&!roaming){
    const m=Snapshots.list[shot]
    $('#tag').textContent=m.id+'　/　'+Snapshots.places[+m.site[1]]+'　·　街景'
    $('#title').textContent=m.name
    L.textContent=m.caption
    return
 }
 if(roaming){
   $('#tag').textContent=world.mirages[mode].name+'　/　漫步 · 1.60 m'
   $('#title').textContent=roaming.a.name;roaming.neighbor=null;walkCaption();return
 }
 if(personAt>=0){
   const r=world.residents[personAt]
   $('#tag').textContent=zone+'　/　'+r.role;$('#title').textContent=r.name
   L.textContent=t<=saluteUntil?tradeCaptions[personAt]:'「'+r.greeting+'」'
   return
 }
 $('#tag').textContent=world.mirages[mode].name+'　/　'+(stop?stop.id:zone==='ALL'?'全城 · '+pad(shot):zone+'　'+labels[tag][0])
 $('#title').textContent=route?route.name:stop?stop.name:cameras(tag)[shot]?.name||labels[tag][1]
 const detailText=['上下两级水槽把泉水引入镜湖。','石缝里嵌着铜条，踏鼻被脚步磨圆。','穿过敞开的双扇门，右手是第一折星历阶。','铜环旁，青金与黄铜嵌成一轮星芒。','镂格窗下，一盏薄荷茶还温着。','叶影落在浅釉果盘和陶壶上。','顺着格窗去泉庭，沿途能遇见提壶的行人。','沙脊之后，谷口与城里的灯依次亮起。','椰叶下的码头，可以看见山门和引水渠。','拱肩和柱头的石叶藏在吊灯背后。','穿过石阶，走进一百盏灯下的市街。','水从雕花的石槽里转入镜湖。','透过小拱看池心，水滴从莲心散落。','铜壶、小杯和一把新采的薄荷。','沿西廊往北走，能看到匠人的茶座。','泉池倒映着天光，山门正对池心。','北崖三穹下，暮色渐深。']
 L.textContent=route?'视高 1.60 m　·　拖动环顾，滚轮控制脚步':stop?stop.hint:seat?'随行视角　·　拖动环视，滚轮调整视角':tag==='ALL'&&shot>=14?(detailText[shot-14]||major[shot]?.caption||''):labels[tag][2]
}
function announce(){
 mark('#zones',zones.indexOf(zone));mark('#times',mode);mark('#lights',light);mark('#palettes',palette)
 mark('#tabs',tab)
 $('#transport').hidden=!(route||seat)
 $('#trail').hidden=true
 $('#openWalk').textContent=roaming?'路引 · M':'自由走'
 $('#padWalk').hidden=!roaming;document.body.classList.toggle('roaming',!!roaming)
 $('#seek').max=route?route.total:seat?OasisTransit.roster[seat.kind].period:100
 rank();fmtTime();options();dirty=true
}
function options(){
 const opts=[]
 function item(label,on,key){opts.push({label,on,key})}
 const title=$('#zoneTitle')
 if(!tab){
   title.textContent=labels[zone][1]
   let groups=[zone,...({D0:['TEMPLE'],D3:['PAD']})[zone]||[]]
   for(let k of groups)cameras(k).forEach((c,i)=>item(c.name,()=>visit(k,i),k+'-'+i))
 }else if(tab===1){
   title.textContent=zone==='ALL'?'步行与进屋':'走进'+labels[zone][0]
   for(let r of footpaths)if(!transit.includes(r.tag)&&(zone==='ALL'||zoneFor(r.tag)===zone))item(r.name,()=>walk(r),r.key)
 }else if(tab===2){
   title.textContent='穿越峡谷'
   for(let [k,i,n,label] of [['H3',0,0,'领航气球'],['H3',0,5,'吊篮里看山'],['H3',1,0,'伴飞气球'],['H3',1,1,'升空看湖'],['BOAT',0,0,'琉璃花舟'],['BOAT',0,1,'船尾软垫'],['CAR',0,0,'彩蓬缆车'],['CAR',0,1,'坐进车厢']])
     item(label,()=>ride(k,i,n),k+'-'+i+'-'+n)
 }else if(tab===6){
   title.textContent='绿洲人家'
   Snapshots.list.forEach((m,i)=>{
      if(zone==='ALL'||zone===m.site)item(m.name,()=>scenelet(i),m.id)
   })
 }else if(tab===5){
   title.textContent=zone==='ALL'?'自由漫步':'步行范围'
   for(let a of entrances)if(zone==='ALL'||zoneFor(a.site)===zone)item(a.name,()=>walkStart(a),'WALK-'+a.id)
 }else if(tab===4){
   title.textContent=personAt<0?'在绿洲相遇':world.residents[personAt].role
   world.residents.forEach((r,i)=>item(r.name,()=>meet(i),'NPC-'+i))
 }else{
   title.textContent='可驻足的位置'
   for(let q of rooftop)item(q.name.replace(/（动态）|星盘观象|大巴扎|沉沙|热气球坪|星月湖|三级悬园|高空/gu,''),()=>land(q),q.id)
 }
 $('#ordinal').textContent=pad(opts.length)+' '+['VIEWS','WALKS','RIDES','STOPS','LOCALS','ON FOOT','MOMENTS'][tab]
 const current=tag==='MOMENT'?Snapshots.list[shot].id:roaming?'WALK-'+roaming.a.id:personAt>=0?'NPC-'+personAt:stop?stop.id:route?route.key:seat?[seat.kind,seat.index,shot].join('-'):tag+'-'+shot
 list('#choices',opts.map(({label,key},j)=>{
   const b=prefix(icon(label,key),tab===3||tab===6?key.slice(-2):pad(j+(zone==='ALL'&&!tab?0:1)))
   b.setAttribute('aria-pressed',String(current===key));return b
 }),i=>opts[i].on())
 const extra=[]
 if(tab===6){
   extra.push(['绿洲人家 · 90 秒',()=>startMovie(90,true,null,2)])
   if(tag==='MOMENT'&&Snapshots.chapter(shot))extra.push(['▷ '+Snapshots.chapter(shot).title,()=>Snapshots.watch(Snapshots.chapter(shot))])
   if(tag==='MOMENT'){
     let items=Snapshots.list.map((_,k)=>k).filter(i=>zone==='ALL'||Snapshots.list[i].site===zone)
     extra.push(['下一处 →',()=>scenelet(items[(items.indexOf(shot)+1)%items.length])],['就近落脚',nearbyWalk])
   }
   if(zone!=='ALL')extra.push(['看全城街景',()=>{zone='ALL';options();mark('#zones',0)}])
 }
 if(!tab&&zone==='ALL'&&meta.gardens?.length){
   const inGarden=tag==='ALL'&&shot>=gardenStart&&shot<walkViews
   extra.push([inGarden?'下一处花园 →':'沙地花园',()=>visit('ALL',inGarden?gardenStart+(shot+1-gardenStart)%meta.gardens.length:gardenStart)])
   if(inGarden)extra.push(['走到驿井',()=>walkStory('caravan')],['回到全景',()=>visit()])
 }
 if(tab===5&&roaming)extra.push(['回到起点',resetWalk])
 if(tab===5&&zone!=='ALL')extra.push(['全部地点',()=>{zone='ALL';options();mark('#zones',0)}])
 if(tab===4&&personAt>=0)extra.push([trades[personAt]+' · E',present],['就近落脚',nearbyWalk],['回到街区',()=>visit(roleZone(personAt))])
 if(!tab&&zone!=='ALL')extra.push(['进入步道',()=>{tab=1;options();mark('#tabs',1)}],['自由漫步',()=>{tab=5;options();mark('#tabs',5)}])
 if(tab===1&&zone!=='ALL')extra.push(['全部步道',()=>{zone='ALL';options();mark('#zones',0)}])
 if(tab===2)extra.push(['西坪出发',()=>{t=0;ride('H3',0,0)}],['缆车始发',()=>{t=0;ride('CAR',0,1)}])
 if(!tab&&zone==='D0')extra.push(['登上花舟',()=>ride('BOAT',0,1)])
 if(!tab&&zone==='D3')extra.push(['热气球升空',()=>{t=0;ride('H3',0,0)}])
 if(!tab&&zone==='D2')extra.push(['乘缆车',()=>ride('CAR',0,1)])
 list('#subChoices',extra.map(v=>v[0]),i=>extra[i][1]())
}
function unhook(){WalkSound.hush();movingKeys.clear();roaming=route=seat=stop=null;personAt=-1;saluteUntil=-1;Caravan.clear()}
function scenelet(i,showAll=false){
 if(movie.active)exitMovie()
 const m=Snapshots.list[i]
 if(!m)return
 unhook()
 quiet=false;$('#crowd').setAttribute('aria-pressed','true')
 tag='MOMENT';shot=i;tab=6
 if(showAll||zone!==m.site)zone='ALL'
 t=m.time;view=toCam(m.eye,m.target,m.fov);paused=idle()
 mode=m.shrine?3:m.light;light=m.light;rise=m.shrine?1:0;rain=0;hues=[...tones[light]]
 announce()
}
function visit(k='ALL',i=0){
 if(movie.active)exitMovie()
 unhook()
 if(transit.includes(k)){ride(k,0,i);return}
 const c=cameras(k)[i]
 if(!c)return visit()
 tag=k;zone=zoneFor(k);tab=0;shot=i
 if(k==='ALL'&&i>=gardenStart){t=c.time;light=mode=c.light;rise=rain=0;hues=[...tones[light]]}
 if(k==='ALL'&&i>=walkViews){paused=true;if(c.shrine){mode=3;rise=1}}
 if(k==='TEMPLE'){mode=3;light=2;rise=1;hues=[...tones[2]];rain=0}
 if(c.mirage){mode=3;light=2;if(!idle())rise=0;else rise=1}
 view=toCam(c.eye,c.target,c.fov)
 announce()
}
function ride(k,i=0,j=0){
 unhook();tag=k;zone=zoneFor(tag);tab=2;shot=cameras(tag)[j]?j:0
 seat={kind:k,index:i,yaw:0,pitch:0,zoom:1};paused=idle()
 follow();announce()
}
function land(q){
 if(!q)return
 unhook();tab=3;tag=q.zone;zone=zoneFor(tag);shot=0;stop=q
 if(q.id==='RF-08'){mode=3;light=2;rise=1;hues=[...tones[2]]}
 if(transit.includes(tag)){seat={kind:tag,index:0,yaw:0,pitch:0,zoom:1};paused=idle();follow()}
 else{
   let p=add(q.p,[0,0,1.38]),aim=q.id==='RF-06'?[-22,-16,8.6]:q.id==='RF-08'?[0,-56,1.8]:q.id==='RF-09'?[0,38,46]:[0,-40,1]
   if(q.id==='RF-02')p=add(p,[0,-.23,.3])
   view=toCam(p,aim,63)
 }
 announce()
}
function withLook(e,q,f,ctrl){
 let b=toCam(e,q,f*ctrl.zoom);b.yaw+=ctrl.yaw;b.pitch=clamp(b.pitch+ctrl.pitch,-1.541,1.544)
 b.target=add(e,mul(basis(b).front,b.dist));return b
}
function follow(){
 const s=seat,m=OasisTransit.pose(s.kind,s.index,t),c=cameras(s.kind)[shot]
 if(stop){
   const e=toWorld(m,add(stop.p,[0,0,1.31]))
   const q=stop.id==='RF-12'?[0.,0.,35.]:stop.id==='RF-11'?[0.,-34.,7.3]:add(e,rotation([0,12,-4.2],m.yaw))
   view=withLook(e,q,66,s)
 }else view=withLook(toWorld(m,c.eye),toWorld(m,c.target),c.fov,s)
}
function walk(r){
 if(!r)return
 unhook();tag=r.tag;tab=1;zone=zoneFor(tag);shot=0
 route={...r,x:0,yaw:0,pitch:0,zoom:1};paused=idle()
 if(tag==='TEMPLE'){mode=3;light=2;hues=[...tones[2]];rain=0;rise=1}
 foot();announce()
}
function pointAt(r,x){
 x=clamp(x,0,r.total);let k=1
 while(k<r.d.length-1&&x>r.d[k])k++
 return lerp(r.points[k-1],r.points[k],clamp((x-r.d[k-1])/max(.000001,r.d[k]-r.d[k-1])))
}
function foot(){
 const r=route
 let e=add(pointAt(r,r.x),[0,0,1.6])
 let d=sub(pointAt(r,r.x+1.467),pointAt(r,r.x-.62))
 d[2]=d[2]*.59-.079*hypot(...d)
 let q=unit(d)
 if(r.end)q=unit(lerp(q,unit(sub(r.end,e)),smooth(r.total-2.44,r.total,r.x)))
 let dest=add(e,mul(q,2.51))
 if(transit.includes(tag)){
    const m=OasisTransit.pose(tag,0,t)
    e=toWorld(m,e);dest=toWorld(m,dest)
 }
 view=withLook(e,dest,64,r)
}
function setProgress(x){
 paused=true
 if(route){route.x=clamp(x,0,route.total);foot()}
 else if(seat){t=x;follow()}
 dirty=true;fmtTime()
}
function resume(){
 if(movie.active){holdMovie();return}
 if(route&&route.x>route.total-.001)route.x=0
 paused=!paused;fmtTime();dirty=true
}
function resetView(){
 if(tag==='MOMENT'){scenelet(shot);return}
 if(roaming){resetWalk();return}
 if(personAt>=0){meet(personAt);return}
 if(route){walk(route);return}
 if(stop){land(stop);return}
 if(seat){ride(seat.kind,seat.index,shot);return}
 visit(tag,shot)
}
function draw(){
 if(roaming)layFoot();else if(route)foot();else if(seat)follow()
 const pov={...view}
 const ratio=board.clientWidth/max(1,board.clientHeight)
 if(roaming?.follow)pov.fov=view.fov=65+13*clamp((1.21-ratio)/.34)
 if(ratio<1.35&&!route&&!seat&&!stop&&!roaming){
   const adjust=clamp(1.36/ratio,1,2.18)
   pov.fov=2*Math.atan(tan(rad*.5*pov.fov)*mix(1,adjust,tag==='ALL'?.88:.43))/rad
 }
 window.stats=renderer.draw(pov,t,{state:hues,rise,rain,palette,quiet,event:gesture(),observer:roaming,portrait:tag==='MOMENT'||tag==='ALL'&&shot>=gardenStart||personAt>=0||movie.active&&!!movie.street})
 if(WalkSound.enabled)WalkSound.frame(roaming,t,{quiet,paused:paused||movie.active||!!$('dialog[open]'),view,basis:basis(view),light,rise})
 if(!movie.active){
   if(route||seat){
     const p=route?route.x:t%OasisTransit.roster[seat.kind].period
     $('#seek').value=p;$('#counter').textContent=route?p.toFixed(1)+' m':hh(p)
   }
   $('#needle').style.transformOrigin='center'
   $('#needle').style.transform='rotate('+(-view.yaw/rad)+'deg)'
 }
 dirty=false
}
function frame(at){
 if(document.hidden){stamp=at;requestAnimationFrame(frame);return}
 const delta=at-stamp
 if(dirty||delta>=31.2){
   stamp=at
   let dt=clamp(delta/1000,0,.137)
   if(movie.active)stepMovie()
   else{
     if(roaming)moveWalk(dt)
     if(!paused&&!$('dialog[open]')){
       t+=dt;dirty=true
       if(saluteUntil>0&&t>saluteUntil){saluteUntil=-1;rank()}
       if(route){
         route.x=min(route.total,route.x+dt*pace)
         if(route.x===route.total){paused=true;fmtTime()}
       }
     }
     const toward=(a,b,d)=>abs(a-b)<d||idle()?b:a+Math.sign(b-a)*d
     const to=(mode===3||aboard())?1:0
     if(rise!==to){rise=toward(rise,to,dt/7.4);dirty=true}
     const tar=light===3?1:0
     if(rain!==tar){rain=toward(rain,tar,dt/1.7);dirty=true}
     if(hues.some((n,j)=>n!==tones[light][j])){
       hues=hues.map((n,j)=>abs(n-tones[light][j])<.002||idle()?tones[light][j]:mix(n,tones[light][j],1.-Math.exp(-dt*4.7)))
       dirty=true
     }
   }
   if(dirty)draw()
 }
 requestAnimationFrame(frame)
}
function fold(){
 document.body.classList.toggle('fold')
 let wide=document.body.classList.contains('fold')
 $('#fold').textContent=wide?'面板':'全景';$('#fold').setAttribute('aria-pressed',wide);dirty=true
}
function locationView(){
 if(movie.active)exitMovie()
 const h=location.hash.slice(1).toUpperCase()
 if(/^W[0-9]{1,2}$/.test(h)&&meta.walking?.[Number(h.slice(1))-1]){visit('ALL',walkViews+Number(h.slice(1))-1);return}
 if(h.startsWith('AT-')&&walkStory(h.slice(3)))return
 if(h==='GARDEN'||/^G[0-9]{1,2}$/.test(h)){
    const i=h==='GARDEN'?0:+h.slice(1)-1
    if(meta.gardens?.[i]){visit('ALL',gardenStart+i);return}
 }
 if(h.startsWith('STORY-')){
   const ch=Snapshots.chapters.find(s=>s.key.toUpperCase()===h.slice(6))
   if(ch){scenelet(ch.cuts[0][0]-1,true);Snapshots.watch(ch,false);return}
 }
 if(h==='LIFE'||h==='MOMENTS'||/^V[0-9]{1,2}$/.test(h)){
   const i=h[0]==='V'?+h.slice(1)-1:6
   if(Snapshots.list[i]){scenelet(i,true);return}
 }
 let m=h.match(/^(FILM|TOUR|SHOW|STREET|TALES)(?:-(\d+(?:\.\d+)?))?$/)
 if(m){startMovie(m[1]==='SHOW'||m[1]==='STREET'?60:90,false,m[2]===undefined?null:+m[2],m[1]==='TALES'?2:m[1]==='STREET');return}
 // A deep link can be opened without a user gesture. Respect reduced motion
 // even when the normal route binding would immediately start following.
 function onArrival(){
   if(idle()&&roaming&&!paused){paused=true;fmtTime();dirty=true}
 }
 if(h==='HALL'){Wayfinder.launch('hall');return onArrival()}
 if(h==='ASCENT'){Wayfinder.launch('ascent');return onArrival()}
 if(h.startsWith('PASS-')&&Wayfinder.passage(h.slice(5)))return onArrival()
 if(/^BRASS-\d{1,2}$/.test(h)&&Marquetry.visit(+h.slice(6)))return
 if(h==='DOVES'){Wayfinder.launch('birds');return}
 if(h==='GATE'){Wayfinder.launch('gate');return}
 if(h.startsWith('VISIT-')&&Wayfinder.toEncounter(h.slice(6)))return onArrival()
 if(h==='ROAM'||h==='MARKET'||h==='CARAVAN'){
    Wayfinder.launch(h==='MARKET'?'market':h==='CARAVAN'?'follow':'free');return onArrival()
 }
 if(h==='WALK'||h.startsWith('WALK-')){
   const start=footnet.byId.get(h.slice(5).toLowerCase())||pavement.zones[0]
   if(start){walkStart(start);return}
 }
 const local=h.match(/^NPC-?([0-8])$/)
 if(local){meet(+local[1]);return}
 if(h==='MIRAGE'){visit('ALL',4);return}
 if(h==='NIGHT'){visit();selectScene(3,true);return}
 if(h==='DAY'){visit();selectScene(0,true);return}
 if(h==='GOLD'||h==='SUNSET'){visit();selectScene(1,true);return}
 if(h==='RAIN'){visit('D2',2);light=3;hues=[...tones[3]];rain=1;announce();return}
 let roof=h.match(/^RF-?(\d+)$/)
 if(roof){let q=rooftop.find(x=>x.id==='RF-'+pad(+roof[1]));if(q){land(q);return}}
 let w=footpaths.find(x=>x.key===h)
 if(w){walk(w);return}
 let parts=h.split('-')
 if(labels[parts[0]]){
   const [k,i,season]=parts
   visit(k,Number(i)||0)
   if(season&&/^[0-3]$/.test(season))selectScene(+season,true)
   return
 }
 visit()
}
function controls(){
 list('#zones',zones.map(k=>{let a=icon(labels[k][0],k),r=document.createElement('span');r.textContent=k==='ALL'?'00':k;a.prepend(r);a.title=labels[k][1];return a}),i=>visit(zones[i]))
 list('#times',world.mirages.map((s,i)=>{const b=icon(['烈日金沙','玫瑰黄昏','巴扎星灯夜','流沙幻境'][i]),r=document.createElement('i');r.style.setProperty('--t',s.color);b.title=s.description;b.prepend(r);return b}),i=>selectScene(i))
 list('#lights',world.lights.map(a=>a.name),i=>{light=i;announce()})
 list('#palettes',world.palettes.map(row=>{let b=icon(row.name),i=document.createElement('i');i.style.setProperty('--t','linear-gradient(104deg,'+row.colors.join(',')+')');b.prepend(i);return b}),i=>{palette=i;announce()})
 list('#tabs',['取景','路线','乘游','驻足','居民','漫步','街景'],i=>{tab=i;mark('#tabs',tab);options()})
 click('#appearance',()=>{
   const a=$('#looks');a.hidden=!a.hidden
   $('#appearance').setAttribute('aria-expanded',String(!a.hidden))
   $('#appearance').textContent='光影与釉色　'+(a.hidden?'＋':'−')
 })
 click('#crowd',()=>{
   quiet=!quiet;$('#crowd').setAttribute('aria-pressed',String(!quiet))
   if(quiet&&personAt>=0)visit(zone)
   toast(quiet?'人群已隐藏':'人群已显示');dirty=true
 })
 click('#reset',resetView);click('#fold',fold);click('#help',()=>$('#guide').showModal())
 click('#still',resume);click('#play',resume)
 click('#leave',()=>{const k=zone;visit(k);paused=idle();fmtTime()})
 $('#seek').oninput=e=>setProgress(+e.target.value)
 click('#save',()=>board.toBlob(blob=>{
   let url=URL.createObjectURL(blob),a=document.createElement('a')
   a.download='星沙绿洲_'+$('#title').textContent+'_'+world.mirages[mode].name+'.png';a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)
 }))
 click('#note',()=>{
   const f=a=>'['+a.map(q=>q.toFixed(2)).join(', ')+']'
   $('#coords').textContent='星沙绿洲　'+zone+' ／ '+$('#title').textContent+'\n'+
    world.mirages[mode].name+' · '+world.lights[light].name+' · '+world.palettes[palette].name+'\n'+
    '眼点 '+f(basis(view).eye)+'\n看向 '+f(view.target)+'\n视角 '+view.fov.toFixed(2)+'°　'+t.toFixed(2)+' s'+(route?'　步行 '+route.x.toFixed(2)+' m':'')
   $('#copied').textContent=''
   $('#memo').showModal()
 })
 click('#copy',async()=>{
   let s=$('#coords').textContent+'\n'+$('#memo textarea').value
   try{await navigator.clipboard.writeText(s);$('#copied').textContent='已复制'}catch{let n=$('#memo textarea');n.value=s;n.select();$('#copied').textContent='已选中，请按 Ctrl+C 复制。'}
 })
 window.addEventListener('hashchange',locationView)
 window.addEventListener('resize',()=>{dirty=true})
 board.addEventListener('webglcontextlost',e=>{$('#wait').hidden=false;$('#retryLoad').hidden=false;$('#wait span').textContent='图形设备暂时不可用，请重新载入。'})
}
function input(){
 let p=new Map(),last,pick=null
 const mid=()=>{let a=[...p.values()];return a.length<2?[...a[0],0]:[...lerp(a[0],a[1],.5),hypot(...sub(a[0],a[1]))]}
 function rotate(x,y){
   let q=route||seat||view
   if(roaming||stop&&!seat){
     if(roaming)Wayfinder.release(roaming)
     const e=basis(view).eye
     q.yaw+=x*.006;q.pitch=clamp(q.pitch+y*.0047,-1.48,1.53)
     q.target=add(e,mul(basis(q).front,q.dist))
   }else{
     q.yaw+=x*.0058;q.pitch=clamp(q.pitch+y*.0047,-1.522,1.539)
   }
   dirty=true
 }
 function zoom(k){
   if(roaming){view.fov=clamp(view.fov*k,28,84);dirty=true;return}
   if(route){setProgress(route.x-clamp(Math.log(k),-.26,.26)*4.3);return}
   if(seat)seat.zoom=clamp(seat.zoom*k,.472,1.412)
   else if(stop)view.fov=clamp(view.fov*k,17,89)
   else view.dist=clamp(view.dist*k,.41,468)
   dirty=true
 }
 function check(){
    if(seat||route||stop||roaming)return
    const z=basis(view).eye[2]
    if(z<.19)view.target[2]+=.19-z
 }
 board.oncontextmenu=e=>e.preventDefault()
 board.onpointerdown=e=>{
   pick=!movie.active&&!p.size&&e.button===0?[e.clientX,e.clientY]:null
   if(movie.active)exitMovie(true)
   if(p.size>1)return
   p.set(e.pointerId,[e.clientX,e.clientY]);last=mid();board.setPointerCapture(e.pointerId)
 }
 board.onpointermove=e=>{
   if(!p.has(e.pointerId))return
   p.set(e.pointerId,[e.clientX,e.clientY])
   if(pick&&hypot(e.clientX-pick[0],e.clientY-pick[1])>5)pick=null
   let a=mid(),x=a[0]-last[0],y=a[1]-last[1]
   if((e.buttons&6||e.shiftKey||p.size===2)&&!seat&&!route&&!stop&&!roaming){
     let b=basis(view),m=view.dist*2/(board.clientHeight*b.lens)
     view.target=add(view.target,add(mul(b.right,-x*m),mul(b.up,y*m)))
   }else if(p.size===1)rotate(x,y)
   if(a[2]>2&&last[2]>2)zoom(last[2]/a[2])
   check();last=a;dirty=true
 }
 board.onpointerup=board.onpointercancel=board.onlostpointercapture=e=>{
   if(e.type==='pointerup'&&pick&&p.has(e.pointerId))tapPerson(e.clientX,e.clientY)
   p.delete(e.pointerId);last=p.size?mid():null;pick=null
 }
 board.onwheel=e=>{e.preventDefault();if(movie.active)exitMovie(true);zoom(Math.exp(clamp(e.deltaY,-153,153)*.00135));check()}
 board.ondblclick=resetView
 window.addEventListener('keydown',e=>{
   if($('dialog[open]')||e.metaKey||e.altKey||e.ctrlKey)return
   if(e.key==='Escape'){
     if(movie.active)exitMovie()
     else if(route||stop||seat||roaming||personAt>=0||tag==='MOMENT')visit(zone)
     else if(document.body.classList.contains('fold'))fold()
     return
   }
   if(e.key.toLowerCase()==='e'&&personAt>=0&&!e.repeat){present();return}
   if(e.target.closest('textarea,input,button,a'))return
   let [x,y]=({ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,12],ArrowDown:[0,-12]})[e.key]||[0,0]
   if(e.key===' ')resume()
   else if(e.key==='f'||e.key==='F'){if(!movie.active)fold()}
   else if(x||y||'0-+='.includes(e.key)){
     if(movie.active)exitMovie(true)
     if(route&&y)setProgress(route.x+Math.sign(y)*.267)
     else if(x||y)rotate(x,y)
     else if(e.key==='0')resetView()
     else zoom(e.key==='-'?1.14:.89)
     check()
   }else return
   e.preventDefault()
 })
}
function preview(k,m=1,tm=23,i=0){
 paused=true;t=tm
 const map={SHORE:2,PLAN:1}
 if(k in map)visit('ALL',map[k]);else visit(k,i)
 selectScene(m,true)
 paused=true;document.body.classList.add('fold');draw()
}
async function run(){
 const wait=$('#wait')
 function loading(percent,label){
   wait.style.setProperty('--ready',Math.round(84+16*percent)+'%')
   wait.querySelector('span').textContent=label
 }
 loading(.12,'正在展开玫瑰峡谷')
 await new Promise(requestAnimationFrame)
 renderer=await oasisGraphics(board,meta.meshes,raw,loading);raw=null
 await renderer.warm(tones)
 controls();input();strollControls();Wayfinder.init();WalkSound.init();movieControls();locationView()
 draw();$('#wait').hidden=true;$('#app').inert=false
 document.body.dataset.ready='1'
 requestAnimationFrame(frame)
}
run().catch(e=>{$('#retryLoad').hidden=false;document.body.dataset.error=e.message;$('#wait span').textContent='请使用开启 WebGL 2 的 Chrome 或 Edge。'+e.message;console.error(e.stack)})

