// CORTEX V19: original vector paths and drawing timeline, adapted to a mounted canvas.
export function createCortexV19(canvas: HTMLCanvasElement) {
  const GLYPHS=[{"path":"M774 -24C1110 -24 1366 184 1416 509H1148C1106 320 966 213 776 213C502 213 338 424 338 744C338 1066 503 1277 776 1277C967 1277 1107 1169 1147 979H1416C1366 1305 1110 1514 774 1514C363 1514 72 1212 72 744C72 279 363 -24 774 -24Z","advance":0.724609375},{"path":"M766 -24C1165 -24 1460 279 1460 744C1460 1211 1165 1514 766 1514C367 1514 72 1211 72 744C72 280 367 -24 766 -24ZM766 213C522 213 338 404 338 744C338 1085 522 1277 766 1277C1009 1277 1193 1085 1193 744C1193 404 1009 213 766 213Z","advance":0.748046875},{"path":"M124 0H388V542H688C691 542 693 542 695 542L975 0H1266L955 590C1132 662 1238 811 1238 1014C1238 1306 1033 1490 705 1490H124ZM388 760V1266H690C868 1266 978 1169 978 1014C978 858 868 760 692 760Z","advance":0.64404296875},{"path":"M46 1261H510V0H775V1261H1237V1490H46Z","advance":0.626953125},{"path":"M124 0H1159V229H388V644H1101V869H388V1261H1159V1490H124Z","advance":0.5986328125},{"path":"M16 0H316L548 338C599 412 648 485 696 559C744 485 792 412 842 338L1070 0H1377L849 770L1338 1490H1044L857 1214C803 1133 751 1052 699 971C648 1052 596 1133 544 1214L360 1490H58L551 762Z","advance":0.68017578125}].map(g=>({...g,shape:new Path2D(g.path)}));
  const c = canvas.getContext('2d', { alpha: false });
  if (!c) return null;
  const context: CanvasRenderingContext2D = c;
  const D=3.00,W=1920,H=1080,U=2048,F=602,G=190,L=43,T=4,S=109,TRACK=5.5,cap=.727*S;
  let vw=W,vh=H;
  const clamp=(x: number)=>Math.max(0,Math.min(1,x)),mix=(a: number,b: number,p: number)=>a+(b-a)*p;
  function smooth(x: number){x=clamp(x);return x*x*x*(x*(6*x-15)+10)}
  function e(t: number,a: number,b: number){return smooth((t-a)/(b-a))}
  function rect(x: number,y: number,w: number,h: number,fg: string){if(w<=0||h<=0)return;context.fillStyle=fg;context.fillRect(x,y,w,h)}
  function clip(x: number,y: number,w: number,h: number,fn: () => void){if(w<=0||h<=0)return;context.save();context.beginPath();context.rect(x,y,w,h);context.clip();fn();context.restore()}
  function word(fg: string,offset=0,spread=0,scale=1){const tracking=TRACK+spread;const total=GLYPHS.reduce((n,g)=>n+g.advance*S,0)+tracking*5;let x=-total/2;context.save();context.translate(0,offset);context.scale(scale,scale);context.fillStyle=fg;for(const g of GLYPHS){context.save();context.translate(x,cap/2);context.scale(S/U,-S/U);context.fill(g.shape);context.restore();x+=g.advance*S+tracking}context.restore()}
  function corners(fg: string,w=F,h=G,leg=L,th=T){for(const sx of [-1,1])for(const sy of [-1,1]){context.save();context.translate(sx*w/2,sy*h/2);context.scale(-sx,-sy);rect(0,0,leg,th,fg);rect(0,0,th,leg,fg);context.restore()}}
  function fit(){const d=Math.min(devicePixelRatio||1,2);canvas.width=Math.max(1, Math.round(canvas.clientWidth*d));canvas.height=Math.max(1, Math.round(canvas.clientHeight*d))}

  // Reversible opposing-plane motion: identical vector wordmark in both mattes.
  function counterform(t: number,fg: string,bg: string){
   const y=G/2, p=e(t,0,.88), shrink=e(t,.60,1.44);
   const half=mix(16,G/2,e(t,.04,.57)), band=mix(half,T,shrink);
   const lead=mix(-vw/2-50,F/2,p), trail=mix(-vw/2-50,-F/2,p);
   const topX=mix(trail,F/2-L,shrink), topEnd=mix(lead,F/2,shrink);
   const botX=-topEnd,botEnd=-topX,topY=mix(-half,-y,shrink),botY=-topY-band;
   // Keep the wordmark fixed. Reveal through symmetric optical mattes instead of moving the glyphs.
   const reveal=mix(0,F/2,e(t,.42,.91));
   clip(-reveal,-y,2*reveal,G,()=>word(fg));
   rect(topX,topY,topEnd-topX,band,fg);rect(botX,botY,botEnd-botX,band,fg);
   clip(topX,topY,topEnd-topX,band,()=>word(bg));
   clip(botX,botY,botEnd-botX,band,()=>word(bg));
   const r=e(t,.65,1.44),v=L*r;
   rect(F/2-T,-y,T,v,fg);rect(-F/2,y-v,T,v,fg);
   rect(-F/2,-y,L*r,T,fg);rect(-F/2,-y,T,v,fg);
   rect(F/2-L*r,y-T,L*r,T,fg);rect(F/2-T,y-v,T,v,fg);
  }
  function planePath(x: number,step: number,side: number){
   // Opposed stepped surfaces share the logo baseline, forming a moving optical seam.
   context.save();context.scale(side,side);context.beginPath();
   context.moveTo(-vw-100,-vh-100);context.lineTo(x-step,-vh-100);
   context.lineTo(x-step,-G/2);context.lineTo(x,-G/2);context.lineTo(x,.35);
   context.lineTo(-vw-100,.35);context.closePath();context.fill();context.restore();
  }
  function inversion(t: number){
   // One color operation, not separate text/background animations. The intact logo stays registered.
   const p=e(t,1.17,1.96), step=G*.58*Math.sin(Math.PI*p);
   const x=mix(-vw/2-120,vw/2+120,p);
   context.fillStyle='#fff';planePath(x,step,1);planePath(x,step,-1);
   context.save();context.globalCompositeOperation='difference';corners('#fff');word('#fff');context.restore();
  }
  function render(t: number){
   t=Math.max(0,Math.min(D,t));context.setTransform(1,0,0,1,0,0);
   context.fillStyle=t>=1.96?'#fff':'#000';context.fillRect(0,0,canvas.width,canvas.height);
   const s=Math.min(canvas.width/W,canvas.height/H)*Math.min(1.55,Math.max(1,1.45/(canvas.width/canvas.height)));
   vw=canvas.width/s;vh=canvas.height/s;context.translate(canvas.width/2,canvas.height/2);context.scale(s,s);
   if(t<1.05)counterform(t/1.05*1.44,'#fff','#000');
   else if(t<1.17){corners('#fff');word('#fff')}
   else if(t<1.96)inversion(t);
   else if(t<2.10){corners('#000');word('#000')}
   else if(t<2.88)counterform(1.44*(1-clamp((t-2.10)/.78)),'#000','#fff');
  }
  return { duration: D, fit, render };
}
