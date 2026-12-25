// Ponds of Gyeongbokgung. One plan for the soil (scripts/paint-palace-grounds.mjs), the stone (ponds.js) and the feet (src/landmarks/palace-grounds.js).
// Known: the pond of Gyeonghoeru is about 128 m by 113 m, the four bridges stand where
// OpenStreetMap has them, and so does the bank of the pond of Hyangwonjeong in the north and east. Estimates: the exact lines of the
// banks, all heights, the sizes of the islands, the round corners.
// Frame of a pond: x, z of the pavilion, turned by `turn`, u to the east and v to the south. `line` holds corners [u, v, radius].
const box=(a,b,c,d,r=0)=>[[a,c,r],[b,c,r],[b,d,r],[a,d,r]];
const disc=(u,v,r,n=28)=>Array.from({length:n},(_,i)=>[u+r*Math.cos(i*2*Math.PI/n),v+r*Math.sin(i*2*Math.PI/n),0]);
export const PONDS=[
  {id:'gyeonghoeru',x:-179.45,z:-1470.1,turn:-.034,bank:41.1,water:39.5,line:box(-100,28,-52,61),
    islands:[{line:box(-20.5,18.5,-21.5,28.5),top:41.1,rail:[-13.7,5.3,24.3]},{line:box(-67,-53,-26,-9),top:40.35,pines:7},{line:box(-67,-53,9,26),top:40.35,pines:7}],
    bridges:[[-13.7,3.2],[5.3,3.2],[24.3,4.2]].map(([v,w])=>({a:[18.4,v],b:[28.5,v],w,rise:.12,stone:1}))},
  {id:'hyangwonjeong',x:-84,z:-1761,turn:0,bank:50.8,water:49.7,line:[[-35,-36,9],[14,-30,0],[23,-26,0],[28,-20,0],[33,-11,0],[39,13,0],[44,39,14],[-35,39,14]],
    islands:[{line:disc(0,0,12.5),top:51}],
    bridges:[{a:[4.2,-10.4],b:[10.7,-33.4],w:1.65,rise:1.4}]}, // Chwihyanggyo, back on the north side since 2021: 1.65 m wide, white
];
export const world=(p,[u,v])=>{const c=Math.cos(p.turn),s=Math.sin(p.turn);return [p.x+u*c+v*s,p.z-u*s+v*c];};
export function inside(pts,x,z){
  let r=false;
  for(let i=0,j=pts.length-1;i<pts.length;j=i++){const [a,b]=pts[i],[c,d]=pts[j];if(b>z!==d>z&&x<(c-a)*(z-b)/(d-b)+a)r=!r;}
  return r;
}
// A line with its corners rounded, in the frame of the pond, same turning sense as given
export function round(line){
  const out=[];
  line.forEach(([u,v,r],i)=>{
    if(!r)return out.push([u,v]);
    const [a,b]=line.at(i-1),[c,d]=line[(i+1)%line.length],p=Math.hypot(a-u,b-v),q=Math.hypot(c-u,d-v);
    const e=[(a-u)/p,(b-v)/p],f=[(c-u)/q,(d-v)/q],n=Math.max(3,Math.ceil(r*1.571/2.2));
    for(let k=0;k<=n;k++){const t=k/n*Math.PI/2,s=1-Math.sin(t),w=1-Math.cos(t);out.push([u+(e[0]*s+f[0]*w)*r,v+(e[1]*s+f[1]*w)*r]);}
  });
  return out;
}
// The soil lies on points STEP apart. Every point in the pond, islands as well, is water: [x, z, height]. The cells between water and land are covered by a strip of
// level earth, `rim` is the outer edge of these cells. All its points lie at the height of the bank.
export const STEP=10;
const SINK=2.8; // metres under water at the points beside land. The others lie .3 m under it, which sets the level of the water (extractSeoulLakes in src/streamer.js)
export function soil(p){
  const pts=round(p.line).map(q=>world(p,q)),wet=new Set(),cells=new Set(),key=(i,j)=>i+','+j,X=pts.map(q=>q[0]),Z=pts.map(q=>q[1]);
  for(let i=Math.ceil(Math.min(...X)/STEP);i*STEP<=Math.max(...X);i++)for(let j=Math.ceil(Math.min(...Z)/STEP);j*STEP<=Math.max(...Z);j++)if(inside(pts,i*STEP,j*STEP))wet.add(key(i,j));
  // All along the bank the soil has to lie under water, whichever way a cell is cut in two. Where it does not, the nearest dry point gets wet as well.
  const under=(i,j)=>wet.has(key(i,j))?p.water-p.bank-SINK:0;
  for(let more=true;more;){
    more=false;
    pts.forEach(([a,b],n)=>{
      const [c,d]=pts[(n+1)%pts.length],m=Math.ceil(Math.hypot(c-a,d-b)/.5);
      for(let k=0;k<m;k++){
        const x=(a+(c-a)*k/m)/STEP,z=(b+(d-b)*k/m)/STEP,i=Math.floor(x),j=Math.floor(z),u=x-i,v=z-j,h=[under(i,j),under(i+1,j),under(i,j+1),under(i+1,j+1)];
        const one=u+v<1?h[0]+(h[1]-h[0])*u+(h[2]-h[0])*v:h[3]+(h[2]-h[3])*(1-u)+(h[1]-h[3])*(1-v),two=u>v?h[0]+(h[1]-h[0])*u+(h[3]-h[1])*v:h[0]+(h[2]-h[0])*v+(h[3]-h[2])*u;
        if(Math.max(one,two)<p.water-p.bank-.2)continue;
        const near=([q,s])=>(q-x)**2+(s-z)**2,dry=[[i,j],[i+1,j],[i,j+1],[i+1,j+1]].filter(q=>!wet.has(key(...q))).sort((q,s)=>near(q)-near(s))[0];
        wet.add(key(...dry));more=true;
      }
    });
  }
  for(const k of wet){const [i,j]=k.split(',').map(Number);for(const a of [-1,0])for(const b of [-1,0])cells.add(key(i+a,j+b));}
  const next=new Map(),edge=(a,b)=>next.set(key(...a),b);
  for(const k of cells){
    const [i,j]=k.split(',').map(Number);
    if(!cells.has(key(i,j-1)))edge([i,j],[i+1,j]);
    if(!cells.has(key(i+1,j)))edge([i+1,j],[i+1,j+1]);
    if(!cells.has(key(i,j+1)))edge([i+1,j+1],[i,j+1]);
    if(!cells.has(key(i-1,j)))edge([i,j+1],[i,j]);
  }
  const first=[...next.keys()][0],rim=[];
  for(let k=first;rim.length<=next.size;){const q=next.get(k);rim.push([q[0]*STEP,q[1]*STEP]);k=key(...q);if(k===first)break;}
  const shore=(i,j)=>[-1,0,1].some(a=>[-1,0,1].some(b=>!wet.has(key(i+a,j+b))));
  return {pts,rim,wet:[...wet].map(k=>{const [i,j]=k.split(',').map(Number);return [i*STEP,j*STEP,p.water-(shore(i,j)?SINK:.3)];})};
}
// Height of the deck of a bridge at a share t of its length
export const deck=(p,b,t)=>{
  const from=p.islands[0].top,to=p.bank;
  return from+(to-from)*t+b.rise*4*t*(1-t)+(b.stone?.06:.12);
};
// What can be walked on, seen from the anchor of the palace model at x, y, z: rows for `plat` of a landmark
export function floors(x,y,z){
  const out=[];
  for(const p of PONDS){
    const at=q=>{const [a,b]=world(p,q);return [a-x,b-z];},{pts,rim}=soil(p),flat=(line,h)=>({pts:line,slope:[h-y,0,0]});
    // Earth between bank and soil: the rim and back along the edge of the pond
    const hole=pts.map(([a,b])=>[a-x,b-z]),out1=rim.map(([a,b])=>[a-x,b-z]);
    out.push(flat([...out1,out1[0],...[hole[0],...hole.slice().reverse()],out1[0]],p.bank+.03));
    for(const i of p.islands)out.push(flat(round(i.line).map(at),i.top));
    for(const b of p.bridges){
      const n=b.stone?2:12,[ax,az]=at(b.a),[bx,bz]=at(b.b),l=Math.hypot(bx-ax,bz-az),dx=(bx-ax)/l,dz=(bz-az)/l,w=b.w/2,put=(t,k)=>[ax+dx*l*t-dz*w*k,az+dz*l*t+dx*w*k];
      for(let i=0;i<n;i++){
        const h=deck(p,b,i/n),g=(deck(p,b,(i+1)/n)-h)/(l/n),[sx,sz]=[ax+dx*l*i/n,az+dz*l*i/n];
        out.push({pts:[put(i/n,-1),put((i+1)/n,-1),put((i+1)/n,1),put(i/n,1)],slope:[h-y,g*dz,-sz,g*dx,-sx]});
      }
    }
  }
  return out;
}
