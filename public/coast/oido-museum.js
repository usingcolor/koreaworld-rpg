// Siheung Oido Museum. The address point (national museums dataset, 37.33518527,126.6912532)
// is in the parking approach. Estimated roof centre and dimensions from the coast, Haenglim's
// exterior photos and the service road. +u follows the drive, +v faces the parking entrance.
import { shapes } from '../places/shapes.js';

const yaw = Math.atan2(13.3,45.4), bend = Math.atan2(19.8,69);
const { sin,cos,max,min,PI } = Math;
const xy = (x,z,u,v,a=yaw) => [x+u*cos(a)+v*sin(a),z-u*sin(a)+v*cos(a)];
const pier = (u,v) => xy(19.8,5.1,u,v,bend);
const points = (x,z) => [[-9,11],[-1,11],[-8,8],[-2,8],[-24,-13],[-16,7],[13,-13],[25,5],
  ...[6,31,43,53,59,66,73].flatMap(u => [-3,3].map(v => pier(u,v)))].map(p => xy(x,z,...p));
export function samples({xz}) { return points(...xz(37.33553,126.69096)); }

export function build({THREE,x,z,height}) {
  const S=shapes(THREE), solids=[];
  const elevations=points(x,z).map(p=>height(...p)), floor=max(...elevations.slice(0,4))+.055;
  const foot=min(...elevations)-floor-.2;
  function prism(poly, bottom, top, walkableRoof=false) {
    const pts=poly.map(p=>xy(x,z,...p)), X=pts.map(p=>p[0]), Z=pts.map(p=>p[1]);
    solids.push({pts,x0:min(...X),x1:max(...X),z0:min(...Z),z1:max(...Z),bottom:floor+bottom,top:floor+top,walkableRoof});
  }
  S.move(0,0,0,yaw);
  museum(S,prism,foot,elevations.slice(4,8).map(y=>y-floor));
  S.move(...to3(xy(0,0,19.8,5.1),0),yaw+bend);
  const clearance=max(...elevations.slice(10,18))-floor;
  bridge(THREE,S,prism,max(11.65,clearance+8.26),elevations.slice(18).map(v=>v-floor));
  const mesh=S.mesh(undefined,'oido-museum');
  mesh.position.set(x,floor,z);
  mesh.geometry.deleteAttribute('uv');
  mesh.castShadow=false;
  return {mesh,solids};
}

const to3 = ([u,v],h) => [u,h,v];
const rect = (l,r,a,b) => [[l,a],[r,a],[r,b],[l,b]];
const shell=0xe9e2d7, edge=0xf6eee4, shade=0xbaad98, metal=0xacb6b8, glass=0x254258;
// 계단실의 낮은 금속 글자와 반대편 상단 글자. 각 면에서 왼쪽부터 읽는 획의 중심선이다.
function lettering(S) {
  const letters={
    S:[[[7,8],[5,9],[2,9],[0,7],[1,5],[6,4],[7,2],[5,0],[2,0],[0,1]]],
    I:[[[3.5,9],[3.5,0]]],
    H:[[[0,9],[0,0]],[[7,9],[7,0]],[[0,4.5],[7,4.5]]],
    E:[[[7,9],[0,9],[0,0],[7,0]],[[0,4.5],[6,4.5]]],
    U:[[[0,9],[0,2],[2,0],[5,0],[7,2],[7,9]]],
    N:[[[0,0],[0,9]],[[0,8.6],[7,.4]],[[7,0],[7,9]]],
    G:[[[7,7],[5,9],[2,9],[0,7],[0,2],[2,0],[5,0],[7,2],[7,4],[4,4]]],
    O:[[[2,9],[0,7],[0,2],[2,0],[5,0],[7,2],[7,7],[5,9],[2,9]]],
    D:[[[0,9],[0,0],[4,0],[7,3],[7,6],[4,9],[0,9]]],
    M:[[[0,0],[0,9]],[[0,8.6],[3.5,4],[7,8.6]],[[7,0],[7,9]]],
  };
  const words=['SIHEUNG','OIDO','MUSEUM'];
  for (let i=0;i<words.length;i++) {
    // 원통의 20각형 중 연속한 세 면에 단어를 하나씩 붙인다.
    const a=(i-2.5)*PI/10, word=words[i], narrow=word.indexOf('I');
    function write(step,point,color) {
      for (let j=0;j<word.length;j++) for (const path of letters[word[j]]) {
        const origin=(j-(word.length-1)/2)*11-3.5+(narrow<0?0:3*Math.sign(narrow-j));
        const last=path.length-1, closed=path[0][0]===path[last][0] && path[0][1]===path[last][1];
        let prev;
        for (let k=0;k<path.length;k++) {
          const [x,y]=path[k];
          const [l,b]=path[k-1] ?? path[closed?last-1:0];
          const [r,t]=path[k+1] ?? path[closed?1:last];
          const len=Math.hypot(x-l,y-b)||1, next=Math.hypot(r-x,t-y)||1;
          const dx=(x-l)/len,dy=(y-b)/len,nx=(r-x)/next,ny=(t-y)/next;
          // 꺾인 획은 한 이음선을 공유해 모서리에 빈틈을 남기지 않는다.
          const f=.82/max(.42,1+dx*nx+dy*ny);
          const p=d=>point((origin+x+d*(dy+ny))*step,(y-d*(dx+nx))*step);
          const pair=[p(f),p(-f)];
          if (prev) S.quad(prev[0],pair[0],pair[1],prev[1],color);
          prev=pair;
        }
      }
    }
    write(.0112,(u,v)=>{
      const y=1.58+v,r=(2.41+.75*y/8.7)*cos(PI/20)+.018;
      return [1.96+r*sin(a)+u*cos(a),y,10.03+r*cos(a)-u*sin(a)];
    },0x4c3931);
    write(.053,(u,v)=>[-4.7-i*3.29-u,14.45+v,-17.546],0x3c3938);
  }
}

function museum(S,prism,foot,[NW,SW,NE,SE]) {
  // Rounded shell, inclined glazing and a continuous inset across the seaward face.
  const P=[[-13,11.1],[-15.5,10.7],[-17.8,9.48],[-19.3,7.4],[-26.1,-11.7],[-26.3,-13.75],
    [-25.7,-15.5],[-24.25,-16.85],[-22,-17.5],[6,-17.5],[8.8,-17.15],[11.3,-16.1],
    [19.2,-11.05],[20.9,-9.55],[22.1,-7.5],[26,3.25],[26.28,5.7],[25.65,7.96],
    [24.18,9.71],[22,10.78],[20.95,11.01],[19.8,11.1]];
  const low=P.map(([x,z])=>[.89*x,.88*z]);
  const cut=P.map(([x,z],i)=> i>0 && i<8 ? [.93*x,.94*z] : [x,z]);
  function walls(a,h,b,k,color,start=0,end=a.length-1) {
    for(let i=start;i<end;i++) S.quad(to3(a[i+1],h),to3(a[i],h),to3(b[i],k),to3(b[i+1],k),color);
  }
  walls(low,foot,low,0,shade);
  walls(low,0,P,8.7,shell);
  walls(P,8.7,P,9.99,shell);
  walls(P,9.99,cut,10.035,shade,0,8);
  walls(cut,10.035,cut,12.52,shade,0,8);
  walls(P,9.99,P,12.56,shell,8);
  walls(cut,12.52,P,12.56,0x786754,0,8);
  walls(P,12.56,P,16.5,shell);
  // The front is split around the tall, recessed doorway.
  const front=11.1, f=.88*front, L=-9.55, R=-1.22, door=7.48;
  for(const [a,b,A,B] of [[low[0][0],L,P[0][0],L],[R,low.at(-1)[0],R,P.at(-1)[0]]]){
    S.quad([a,foot,f],[b,foot,f],[b,0,f],[a,0,f],shade);
    S.quad([a,0,f],[b,0,f],[B,8.7,front],[A,8.7,front],shell);
  }
  S.quad([P[0][0],8.7,front],[P.at(-1)[0],8.7,front],[P.at(-1)[0],16.5,front],[P[0][0],16.5,front],shell);
  S.quad([L,foot,f],[L,foot,door],[L,8.7,door],[L,8.7,front],shade);
  S.quad([R,foot,door],[R,foot,f],[R,8.7,front],[R,8.7,door],shade);
  S.quad([L,8.7,front],[L,2.91,door],[R,2.91,door],[R,8.7,front],0xcac0af);
  S.box((L+R)/2,0,door-.1,R-L,3.01,.2,shade);
  S.box((L+R)/2,.03,door+.04,6,2.65,.16,0x465357);
  for(let j=0;j<4;j++) S.face(L+1.97+j*1.46,.13,door+.135,1.36,2.44,0,null,j%2?0x284555:0x436673);
  for(const u of [-5.54,-5.23]) S.box(u,.76,door+.17,.043,.88,.08,edge);
  S.face(-5.385,2.35,door+.15,5.92,.1,0,null,metal);
  S.face(-5.385,2.45,door+.15,5.92,.24,0,null,0x192831);
  for(const u of [-6.86,-5.385,-3.91]) S.face(u,.04,door+.15,.035,2.32,0,null,metal);
  S.box(-5.38,foot,10.41,9.1,.02-foot,5.72,0xbdb9ac);
  S.box(-5.38,.019,10.56,.36,.009,5.37,0xccab50);
  prism(rect(-9.93,-.83,7.55,13.27),foot,.02,true);
  prism(rect(L,R,door,8.87),2.91,8.7);
  prism(rect(L,R,8.87,front),5.13,8.7);
  // Clip the closed body to the back of the doorway, then add both projecting jambs.
  // A walker's face would cross the flared shell if stopped at its foot. Fit the
  // contact outline to head height on each side of the sloping terrain.
  const level = y => min(1,max(0,(y+1.83)/8.7));
  const onFoot=P.map(([u,v])=>[
    u*(.89+.11*level(u<0?max(NW,SW):max(NE,SE))),
    v*(.88+.12*level(v<0?max(NW,NE):max(0,SE))),
  ]);
  const edgeZ=onFoot[0][1];
  function across([x,v],[u,w]) { return [x+(u-x)*(door-v)/(w-v),door]; }
  const left=across(onFoot[2],onFoot[3]), right=across(onFoot[17],onFoot[18]);
  prism([...onFoot.slice(0,3),left,[L,door],[L,edgeZ]],foot,8.7);
  prism([[R,door],right,...onFoot.slice(18),[R,edgeZ]],foot,8.7);
  prism([left,...onFoot.slice(3,18),right],foot,8.7);
  prism(P,8.7,16.5,true);
  // Two adjacent roof triangles per quad, reversing the footprint winding to face up.
  for(let j=1;j<P.length-2;j+=2) S.quad(to3(P[0],16.5),to3(P[j+2],16.5),to3(P[j+1],16.5),to3(P[j],16.5),0xc7bda9);

  function windowStrip(A,B,h,C,D,k,count) {
    const point=([x,z],[u,v],q,y)=>[x+(u-x)*q-.055,y,z+(v-z)*q+.02];
    for(let i=0;i<count;i++){
      for (const [a,b,color] of [[0,.94,i%3 ? glass : 0x34546d],[.94,1,metal]]) {
        S.quad(point(A,B,(i+b)/count,h),point(A,B,(i+a)/count,h),
          point(C,D,(i+a)/count,k),point(C,D,(i+b)/count,k),color);
      }
    }
  }
  const mix=(a,b,t)=>a.map((n,i)=>n+(b[i]-n)*t);
  windowStrip(mix(low[3],low[4],.31),low[4],.13,
    mix(mix(low[3],low[4],.31),mix(P[3],P[4],.31),.79),mix(low[4],P[4],.79),6.88,12);
  windowStrip(cut[3],cut[4],10.085,cut[3],cut[4],12.44,19);
  // Small projecting frames punctuate both the curved corner and the inclined wall.
  function aperture(x,y,z,w,a=0) {
    S.box(x,y,z,w+.26,w+.26,.55,edge,a);
    S.face(x+.289*sin(a),y+.065,z+.289*cos(a),w+.13,w+.13,a,null,0x9e9383);
    S.face(x+.304*sin(a),y+.13,z+.304*cos(a),w,w,a,null,glass);
  }
  for(const [i,t,y,w] of [[3,.09,1.14,.52],[3,.15,4.17,.92],[3,.25,5.56,.53],
    [3,.36,8.61,.34],[2,.48,7.86,.44],[2,.11,1.28,.45]]){
    const p=mix(low[i],P[i],y/8.7),q=mix(low[i+1],P[i+1],y/8.7);
    const [x,z]=mix(p,q,t), a=Math.atan2(q[1]-p[1],p[0]-q[0]);
    aperture(x+.12*sin(a),y,z+.12*cos(a),w,a);
  }
  for(const [x,y,z,w] of [[-12.2,4.65,10.55,.82],[-11.15,11.85,11.1,.95],[-5.3,11.85,11.1,.95],
    [-7.42,14.3,11.1,.47],[6.6,11.85,11.1,.76],[14.9,11.85,11.1,.76],[17.4,5.2,10.62,.63]]){
    aperture(x,y,z,w);
  }
  for (const [x,y] of [[-18,10],[-15,8.5],[-11,5.9],[-8,5.5],[-4,6.3],[1,6.55],[3.2,6.55]])
    aperture(x,y,-15.56-2.1*min(1,y/8.7),.67,PI);
  // 수평 줄눈은 돌출창 뒤와 꺾인 서쪽 모서리를 따라간다.
  const joint=0xd4cabe;
  const lower=[1.04,2.2,3.36,4.52,5.68,6.84,8], upper=[9.47,10.63,11.79,12.95,14.11,15.27,16.34];
  const top=[17.5,18.66,19.82,20.98];
  const line=P.slice(0,9).map(([u,v])=>[u*1.0015,v*1.0019]);
  for (const h of upper) {
    S.face(3.4,h,front+.02,32.8,.046,0,null,joint);
    S.face(-8,h,-17.52,28,.046,PI,null,joint);
    if (h>12.56 || h<9.99) {
      walls(line,h,line,h+.046,joint);
    }
  }
  for (const h of lower) {
    const z=f+(front-f)*h/8.7+.019;
    const width=.89+.11*h/8.7;
    const l=P[0][0]*width, r=P.at(-1)[0]*width;
    S.face((l+L)/2,h,z,L-l,.042,0,null,joint);
    S.face((R+r)/2,h,z,r-R,.042,0,null,joint);
    S.face(-8*width,h,-17.5*(.88+.12*h/8.7)-.025,28*width,.042,PI,null,joint);
  }
  lettering(S);
  // The rounded stair tower projects above the parapet at the right jamb.
  // 겹치는 원통 내부 마개와 벽 뒤에 숨는 하부 반원은 생략한다.
  S.unseen=(_,z,ny)=>Math.abs(ny)>.99 || z<f;
  S.tube(1.96,foot,10.03,2.41,2.41,-foot,shell,20);
  S.tube(1.96,0,10.03,2.41,3.16,8.7,shell,20);
  S.unseen=(_,z,ny)=>ny<-.99 || z<10.031;
  S.tube(1.96,8.7,10.03,3.16,3.16,13.1,shell,20);
  S.unseen=null;
  const joints=[...lower,...upper,...top];
  for (let i=-5;i<5;i++) {
    const a=i*PI/10,b=a+PI/10;
    const p=(t,h)=>{
      const r=2.428+.75*min(1,h/8.7);
      return [1.96+r*sin(t),h,10.03+r*cos(t)];
    };
    for (const h of joints)
      S.quad(p(a,h),p(b,h),p(b,h+.041),p(a,h+.041),joint);
  }
  S.box(1.96,16.49,4.7,6.32,5.31,10.68,shell);
  for (const h of top) {
    S.face(1.96,h,-.66,6.32,.041,PI,null,joint);
    for (const k of [-1,1]) S.face(1.96+k*3.178,h,4.7,10.68,.041,k*PI/2,null,joint);
  }
  const round=r=>Array.from({length:20},(_,j)=>[1.96+r*cos(j*PI/10),10.03+r*sin(j*PI/10)]);
  prism(round(2.55),foot,5);
  prism(round(3.16),5,21.8,true);
  prism(rect(-1.2,5.12,-.64,10.04),16.5,21.8,true);
}

// Covered pedestrian link to the stair enclosure on the far side of the highway.
// The lower chords rise away from the two end frames, leaving all traffic lanes open.
function bridge(THREE,S,prism,deck,ground) {
  const put=(a,b,l,r,lo,hi,walk)=>prism(rect(a,b,l,r).map(p=>pier(...p)),lo,hi,walk);
  const frame=0xc3c7ca, rib=0x909b9d, east=min(...ground)-.22;
  const roof=deck+3.12;
  S.box(33.7,deck-.42,0,67.4,.42,4.7,metal);
  S.box(33.7,roof-.56,0,67.4,.56,4.82,frame);
  put(0,67.4,-2.4,2.4,deck-.42,roof,true);
  // 아치 아래쪽 주부재는 원래 단면을 지키고 가는 연결재만 삼각 단면으로 줄인다.
  const section=new THREE.CylinderGeometry(1,1,1,3,1,true);
  const chord=new THREE.CylinderGeometry(1,1,1,4,1,true);
  const M=new THREE.Matrix4(), q=new THREE.Quaternion(), up=new THREE.Vector3(0,1,0);
  const d=new THREE.Vector3(), scale=new THREE.Vector3(), p=new THREE.Vector3();
  function strut(a,b,r,color,shape=section){
    d.set(...b).sub(p.set(...a));
    p.addScaledVector(d,.5);
    scale.set(r,d.length(),r);
    S.geo(shape,color,M.compose(p,q.setFromUnitVectors(up,d.normalize()),scale));
  }
  S.box(33.7,roof-.6,0,67.4,.05,4.58,0x94745c);
  for(const side of [-1,1]){
    const z=side*2.23;
    S.box(33.7,deck,z,67.4,1.16,.19,0xb3babe);
    for(const h of [.1,.36,.61,2.66,2.94])
      S.face(33.7,deck+h,side*(h<1?2.339:2.426),67.4,.044,side<0?PI:0,null,0x78858c);
    S.box(33.7,deck+1.13,z,67.4,.078,.25,rib);
    S.face(33.7,deck+.86,side*2.348,67.4,.048,side<0?PI:0,null,rib);
    for(let j=0;j<25;j++) {
      const x=.24+2.78*j;
      for(const face of [-1,1]) S.face(x,deck-.2,z+face*.123,.127,2.8,face<0?PI:0,null,edge);
    }
  }
  const span=[4,7,10,13,16,19,22,25,28,31,34,37,40,43,46,49,52,55,58,61,63,65,67.4];
  function under(a) {
    const left=max(0,1-(a-4)/35),right=max(0,1-(67.4-a)/19);
    return deck-1.61-(deck-1.19)*left**2.8-(deck-1.65-east)*right**4;
  }
  for(let i=1;i<span.length;i++){
    const a=span[i-1], b=span[i], f=under(a), g=under(b);
    for(const side of [-1,1]){
      const z=side*2.07;
      strut([a,f,z],[b,g,z],.163,frame,chord);
      strut([a,f,z],[a,deck-.38,z],.077,rib);
      strut([a,i%2?f:deck-.38,z],[b,i%2?deck-.38:g,z],.103,frame);
    }
    if(i%2) strut([a,f,-2.1],[a,f,2.1],.097,metal);
    put(a,b,-2.18,2.18,min(f,g)-.15,deck-.4);
  }
  section.dispose();
  chord.dispose();
  S.box(6.8,-1,0,4.8,deck+.62,4.33,0xb9b6ac);
  put(4.4,9.2,-2.17,2.17,-1,deck);
  S.box(71.5,east,0,8.3,roof+.48-east,5.9,shell);
  put(67.35,75.65,-2.95,2.95,east,roof+.48,true);
  for(const side of [-1,1]){
    const angle=side<0?PI:0;
    for(let i=0;i<3;i++){
      const y=east+.77+(roof-east)*i/3;
      S.face(71.1,y,side*2.987,1.53,(roof-east)/3-.86,angle,null,glass);
      S.face(71.1,y+.57,side*3.015,1.56,.09,angle,null,edge);
    }
    S.face(74.32,east,side*2.986,1.72,2.45,angle,null,0x544d4a);
  }
}
