import { inkPointsFromGray, scoreStrokes } from "./scripts/score.js";
const W=200,H=200;
const A=[ [[0,0],[0,1]], [[0,0.25],[0.45,0]], [[0,0.6],[0.45,0.35]], [[-0.3,0.8],[0,1],[0.3,0.8]] ];
const B=[ [[-0.5,0],[0.5,0]], [[0,0],[0,1]], [[-0.5,1],[0.5,1]], [[-0.5,0],[-0.5,1]] , [[0.5,0],[0.5,1]]];
function render(glyph){const g=new Uint8Array(W*H).fill(235);
 for(const st of glyph) for(let i=1;i<st.length;i++){ const [ax,ay]=st[i-1],[bx,by]=st[i];
  for(let k=0;k<=200;k++){const t=k/200,x=40+120*(ax+(bx-ax)*t)+0, y=30+140*(ay+(by-ay)*t);
   for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++) if(dx*dx+dy*dy<=9){const X=Math.round(x+dx+30),Y=Math.round(y+dy);if(X>=0&&Y>=0&&X<W&&Y<H)g[Y*W+X]=25;}}}
 return g;}
const ref=inkPointsFromGray(render(A),W,H);
console.log("ref pts",ref.length);
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
function player(glyph,{scale=300,ox=100,oy=80,amp=0.03,rot=0}={}){
 const ph=[rnd()*6,rnd()*6];
 return glyph.map(st=>{const out=[];for(let i=1;i<st.length;i++){const [ax,ay]=st[i-1],[bx,by]=st[i];const n=Math.ceil(Math.hypot(bx-ax,by-ay)*60);
  for(let k=0;k<=n;k++){const t=k/n;let x=ax+(bx-ax)*t,y=ay+(by-ay)*t;
   x+=amp*(Math.sin(y*5+ph[0])+0.4*Math.sin(y*13+ph[1]))+ (rnd()-.5)*amp*0.4; y+=amp*(Math.sin(x*5+ph[1])) +(rnd()-.5)*amp*0.4;
   const c=Math.cos(rot),s=Math.sin(rot);out.push([Math.round(ox+scale*(x*c-y*s)),Math.round(oy+scale*(x*s+y*c))]);}}return out;});}
const show=(n,st,f=3)=>{const r=scoreStrokes(ref,st,f);console.log(n.padEnd(34),Math.round(r.score*100),"p",r.precision.toFixed(2),"r",r.recall.toFixed(2));};
show("perfect, other size/pos",player(A,{amp:0,scale:150,ox:300,oy:300}));
show("neat hand amp .02",player(A,{amp:0.02}));
show("typical hand amp .04",player(A,{amp:0.04}));
show("shaky hand amp .07",player(A,{amp:0.07}));
show("very shaky amp .10",player(A,{amp:0.10}));
show("typical, strict(1)",player(A,{amp:0.04}),1);
show("typical, loose(5)",player(A,{amp:0.04}),5);
show("missing one stroke",player(A.slice(0,3),{amp:0.03}));
show("rot 10deg",player(A,{amp:0.03,rot:0.17}));
show("wrong glyph",player(B,{amp:0.03}));
show("same glyph mirrored",player(A.map(s=>s.map(([x,y])=>[-x,y])),{amp:0.03}));
const scrib=[Array.from({length:400},()=>[Math.round(rnd()*500),Math.round(rnd()*500)])];
show("scribble",scrib);
show("single line",[[[10,10],[300,300]]]);
show("dot",[[[10,10]]]);
