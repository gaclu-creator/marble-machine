const config=require('./config.js');const bgData=require('./bg.js');const bgImg=wx.createImage();let bgReady=false;bgImg.onload=()=>bgReady=true;bgImg.src=bgData;
const canvas=wx.createCanvas(),ctx=canvas.getContext('2d');
const info=wx.getSystemInfoSync(),dpr=info.pixelRatio||1;
canvas.width=(info.screenWidth||info.windowWidth)*dpr;canvas.height=(info.screenHeight||info.windowHeight)*dpr;
const W=canvas.width,H=canvas.height,scale=W/440;
const DH=760,ox=0,oy=0,scaleY=H/760;
let balance=config.startBalance,bet=config.minBet,phase='bet',mult=null,lit=new Set(),ball=null,power=0,charging=false;
let msg='先投入弹珠开局，最低5颗';let powerDir=1,chargeTouch=null,result=null,resultUntil=0,multAt=0;
const pins=[];let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
for(let r=0;r<9;r++)for(let i=0;i<9;i++){const px=68+i*36+(r%2?18:0)+(rnd()-.5)*6,py=202+r*42;
 if(px<360&&py<556)pins.push({x:px,y:py})}
const slots=Array.from({length:config.slotCount},(_,i)=>({x:34+i*35.2,w:32}));
const buttons=[
{id:'bet1',label:'+1',x:20,y:650,w:70,h:44},{id:'bet5',label:'+5',x:100,y:650,w:70,h:44},
{id:'bet10',label:'+10',x:180,y:650,w:70,h:44},{id:'bet20',label:'+20',x:260,y:650,w:70,h:44},
{id:'minus',label:'减投1',x:340,y:650,w:80,h:44},{id:'start',label:'开局出倍数',x:20,y:705,w:150,h:48},
{id:'launch',label:'按住蓄力发射',x:180,y:705,w:150,h:48},{id:'ad',label:'广告补50',x:340,y:705,w:80,h:48}];
function minusBet(){if(phase==='fly'||bet<=config.minBet)return;const dec=Math.min(1,bet-config.minBet);bet-=dec;if(phase==='add')balance+=dec;msg='已减投 '+dec+' 颗，当前投入 '+bet+' 颗'}
function addBet(step){const next=Math.min(config.maxBet,bet+step),add=next-bet;
 if(phase==='add'){if(balance<add){msg='弹珠不够加投';return}balance-=add}bet=next}
function startRound(){if(phase!=='bet')return;if(balance<bet){msg='弹珠不够，看广告补珠';return}
 balance-=bet;mult=config.multipliers[Math.floor(Math.random()*config.multipliers.length)];lit=new Set();
 while(lit.size<mult.litSlots)lit.add(Math.floor(Math.random()*config.slotCount));
 phase='add';multAt=Date.now();msg='倍数滚动中…'}
function fire(){if(phase!=='add')return;phase='fly';chargeTouch=null;
 ball={x:400,y:600,launchPower:power,vx:0,vy:-(8.5+Math.pow(power,1.35)*5.5),r:10,mode:'channel'};power=0}
function settle(){const idx=Math.max(0,Math.min(9,Math.floor((ball.x-34)/35.2)));
 if(lit.has(idx)){const win=bet*mult.value;balance+=win;msg='进奖励口！出珠 '+win+' 颗';result={win:true,text:'中奖！',sub:'出珠 '+win+' 颗'}}
 else{msg='没进奖励口，本局投入输掉';result={win:false,text:'没中奖',sub:'投入 '+bet+' 颗输掉'}}
 resultUntil=Date.now()+2200;
 ball=null;phase='bet';bet=config.minBet;mult=null;lit.clear()}
function stepBall(dt){if(!ball)return;dt=Math.min(2,Math.max(.5,dt||1));
 if(ball.mode==='channel'){ball.y+=ball.vy*dt;ball.vy+=0.035*dt;
  if(ball.y<=176){ball.mode='arc';ball.angle=0;ball.speed=Math.max(2.2,Math.abs(ball.vy))}
  else if(ball.vy>=0){ball.mode='exit';ball.vx=-0.6}
  return}
 if(ball.mode==='arc'){
  ball.speed=Math.max(1.8,ball.speed-0.025*dt);
  ball.angle-=(ball.speed/28)*dt;
  if(ball.angle<=-Math.PI/2){ball.x=372;ball.y=148;ball.mode='exit';ball.vx=-(2+(ball.launchPower||0.5)*11);ball.vy=0}
  else{ball.x=372+Math.cos(ball.angle)*28;ball.y=176+Math.sin(ball.angle)*28}
  return}
 if(ball.mode==='exit'){ball.x+=ball.vx*dt;ball.vy+=0.14*dt;ball.y+=ball.vy*dt;
  if(ball.x<352)ball.mode='drop';
  return}
 for(let k=0;k<6;k++){ball.vy+=0.03*dt;ball.vx*=0.9995;ball.vy*=0.9995;ball.x+=ball.vx*dt/6;ball.y+=ball.vy*dt/6;ball.spin=(ball.spin||0)+ball.vx*0.02;
 if(ball.x<52){ball.x=52;ball.vx=Math.abs(ball.vx)*0.35}
 if(ball.x>362&&ball.y>180){ball.x=362;ball.vx=-Math.abs(ball.vx)*0.86}
 if(ball.y<158){ball.y=158;ball.vy=Math.abs(ball.vy)*0.55}
 for(const p of pins){const dx=ball.x-p.x,dy=ball.y-p.y,d=Math.hypot(dx,dy);
  if(d<14&&d>0){const nx=dx/d,ny=dy/d,dot=ball.vx*nx+ball.vy*ny;
   if(dot<0){ball.vx-=1.82*dot*nx;ball.vy-=1.82*dot*ny;const tx=-ny,ty=nx,tan=ball.vx*tx+ball.vy*ty;ball.vx-=tan*0.06*tx;ball.vy-=tan*0.06*ty;ball.vx+=(Math.random()-0.5)*0.3}
   ball.x=p.x+nx*14;ball.y=p.y+ny*14}}}
 if(ball.x<52){ball.x=52;ball.vx=Math.abs(ball.vx)*0.35}
 if(ball.x>362){ball.x=362;ball.vx=-Math.abs(ball.vx)*0.86}
 const moved=Math.hypot(ball.x-(ball.px??ball.x),ball.y-(ball.py??ball.y));
 ball.still=(moved<0.4||Math.hypot(ball.vx,ball.vy)<0.8)?(ball.still||0)+1:0;
 ball.px=ball.x;ball.py=ball.y;
 if(ball.still>25){ball.x+=ball.x<196?6:-6;ball.vx=ball.x<196?2:-2;ball.vy=Math.max(ball.vy,2);ball.still=0}
 const sp=Math.hypot(ball.vx,ball.vy);if(sp>11){ball.vx*=11/sp;ball.vy*=11/sp}
 if(ball.y>580)settle()}
function roundRect(x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath()}
function draw(){ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#ffd9e8';ctx.fillRect(0,0,W,H);
 ctx.translate(ox,oy);ctx.scale(scale,scaleY);
 let bg=ctx.createLinearGradient(0,0,0,760);bg.addColorStop(0,'#ffe3ee');bg.addColorStop(1,'#d8f3e8');
 ctx.fillStyle=bg;ctx.fillRect(0,0,440,760);if(bgReady)ctx.drawImage(bgImg,0,0,440,760);
 ctx.textAlign='center';ctx.fillStyle='#e75480';ctx.font='bold 34px sans-serif';
 ctx.fillText('幸运钢珠台',220,52);
 ctx.fillStyle='rgba(255,255,255,.85)';roundRect(28,66,384,52,16);ctx.fill();
 ctx.strokeStyle='#ffb3c1';ctx.lineWidth=1.5;roundRect(28,66,384,52,16);ctx.stroke();
 ctx.fillStyle='#7a1745';ctx.font='bold 18px sans-serif';
 ctx.fillText('弹珠 '+balance+'    投入 '+bet+'    倍数 '+(mult&&Date.now()-multAt>=1200?mult.value+'x':'?'),220,90);
 ctx.fillStyle='#a05a7a';ctx.font='14px sans-serif';ctx.fillText(phase==='add'&&mult&&Date.now()-multAt>=1200?'本局 '+mult.value+'x，金色加投、减投1可退，再发射':msg,220,110);
 let board=ctx.createLinearGradient(0,128,0,632);board.addColorStop(0,'rgba(255,255,255,.55)');board.addColorStop(1,'rgba(255,240,245,.62)');
 ctx.fillStyle=board;roundRect(24,128,392,504,24);ctx.fill();
 ctx.strokeStyle='#ffb3c1';ctx.lineWidth=3;roundRect(24,128,392,504,24);ctx.stroke();
 // 中央小转盘
 // 彩色钉子（同图标）
 // 钉板两侧挡板
 ctx.strokeStyle='#e75480';ctx.lineWidth=5;ctx.lineCap='round';
 ctx.beginPath();ctx.moveTo(34,190);ctx.lineTo(34,560);ctx.stroke();
 ctx.strokeStyle='rgba(231,84,128,.35)';ctx.lineWidth=2;
 ctx.beginPath();ctx.moveTo(40,190);ctx.lineTo(40,560);ctx.stroke();
 const pinColors=['#1e88e5','#fdd835','#43a047','#fb8c00'];
 pins.forEach((p,i)=>{ctx.beginPath();ctx.arc(p.x,p.y,5.5,0,Math.PI*2);
  ctx.fillStyle=pinColors[i%4];ctx.fill();ctx.strokeStyle='rgba(255,255,255,.85)';ctx.lineWidth=1;ctx.stroke();
  ctx.beginPath();ctx.arc(p.x-1,p.y-1,1.5,0,Math.PI*2);ctx.fillStyle='rgba(255,255,255,.9)';ctx.fill()});
 const candy=['#ff5a7a','#ff9f43','#ffd23f','#6bcb77','#4d96ff','#9b5de5','#ff5a7a','#ff9f43','#ffd23f','#6bcb77'];
 slots.forEach((s,i)=>{let on=lit.has(i)&&Date.now()-multAt>=1200,cx=s.x+s.w/2;
  if(on){ctx.shadowColor=candy[i];ctx.shadowBlur=18}
  const g=ctx.createLinearGradient(cx,566,cx,612);g.addColorStop(0,'#ffffff');g.addColorStop(.25,candy[i]);g.addColorStop(1,candy[i]);
  ctx.fillStyle=g;ctx.strokeStyle=on?'#ffffff':'rgba(255,255,255,.9)';ctx.lineWidth=on?4:2;
  roundRect(s.x+(on?-1:1),on?560:566,s.w+(on?2:-2),on?52:44,12);ctx.fill();ctx.stroke();ctx.shadowBlur=0;
  ctx.beginPath();ctx.ellipse(cx-6,578,7,4,-.5,0,Math.PI*2);ctx.fillStyle='rgba(255,255,255,.75)';ctx.fill();
  ctx.fillStyle='#fff';ctx.font='bold 13px sans-serif';ctx.fillText(on?mult.value+'x':'★',cx,600);
  if(!on){ctx.fillStyle='rgba(90,40,70,.28)';roundRect(s.x+1,566,s.w-2,44,12);ctx.fill()}});
 // 外圈发射轨道：双金属轨沿盘面右缘上行，顶部圆弧转向
 function railPath(r){ctx.beginPath();ctx.moveTo(372+r,618);ctx.lineTo(372+r,176);ctx.arc(372,176,r,0,-Math.PI/2,true);ctx.lineTo(356,176-r)}
 ctx.lineCap='round';
 ctx.beginPath();ctx.moveTo(400,618);ctx.lineTo(400,176);ctx.arc(372,176,28,0,-Math.PI/2,true);ctx.lineTo(356,148);
 ctx.strokeStyle='#ffe3ee';ctx.lineWidth=30;ctx.stroke();
 for(const r of[14,42]){railPath(r);ctx.strokeStyle='#e75480';ctx.lineWidth=3.5;ctx.stroke()}
 if(charging){power+=powerDir*0.016;if(power>=1){power=1;powerDir=-1}if(power<=0){power=0;powerDir=1}
  ctx.fillStyle='rgba(122,12,46,.85)';roundRect(34,150,20,400,9);ctx.fill();
  let pg=ctx.createLinearGradient(0,550,0,150);pg.addColorStop(0,'#37d67a');pg.addColorStop(.6,'#ffd23f');pg.addColorStop(1,'#ff4747');
  ctx.fillStyle=pg;roundRect(37,550-394*power,14,394*power,7);ctx.fill();
  ctx.fillStyle='#c8102e';ctx.font='bold 14px sans-serif';ctx.fillText(Math.round(power*100)+'%',44,144)}
 if(ball){let g=ctx.createRadialGradient(ball.x-4,ball.y-4,2,ball.x,ball.y,13);
  g.addColorStop(0,'#ffffff');g.addColorStop(.55,'#c7d3df');g.addColorStop(1,'#5f7185');
  ctx.beginPath();ctx.arc(ball.x,ball.y,ball.r,0,Math.PI*2);ctx.fillStyle=g;ctx.fill();
  ctx.strokeStyle='#eaf4ff';ctx.lineWidth=2;ctx.stroke()}
 if(phase==='add'&&mult&&Date.now()-multAt<2200){const t=Math.min(1,(Date.now()-multAt)/350),sc=0.6+0.4*(1-Math.pow(1-t,3))+(t<1?Math.sin(t*Math.PI)*0.12:0);
  ctx.save();ctx.translate(220,346);ctx.scale(sc,sc);ctx.translate(-220,-346);
  ctx.fillStyle='rgba(231,84,128,.94)';roundRect(130,300,180,92,20);ctx.fill();
  ctx.strokeStyle='#ffd23f';ctx.lineWidth=4;roundRect(130,300,180,92,20);ctx.stroke();
  ctx.fillStyle='#fff';ctx.font='bold 42px sans-serif';const rollVals=[2,4,6,8,10],showVal=Date.now()-multAt<1200?rollVals[Math.floor((Date.now()-multAt)/90)%5]:mult.value;
  ctx.fillText(showVal+'x',220,345);
  ctx.fillStyle='#ffe08a';ctx.font='bold 17px sans-serif';ctx.fillText(Date.now()-multAt<1200?'倍数滚动中…':'奖励口 '+mult.litSlots+' 个',220,374);ctx.restore()}
 if(result&&Date.now()<resultUntil){ctx.fillStyle=result.win?'rgba(200,16,46,.92)':'rgba(40,45,60,.92)';
  roundRect(70,286,300,118,20);ctx.fill();ctx.strokeStyle='#ffd23f';ctx.lineWidth=4;roundRect(70,286,300,118,20);ctx.stroke();
  ctx.fillStyle='#fff';ctx.font='bold 44px sans-serif';ctx.fillText(result.text,220,340);
  ctx.fillStyle='#ffe08a';ctx.font='bold 24px sans-serif';ctx.fillText(result.sub,220,378)}
  for(const b of buttons){const disabled=(b.id==='start'&&phase!=='bet')||(b.id==='launch'&&phase!=='add')||(b.id.startsWith('bet')&&phase==='fly')||(b.id==='minus'&&(phase==='fly'||bet<=config.minBet));
  let g=ctx.createLinearGradient(0,b.y,0,b.y+b.h);
  if(disabled){g.addColorStop(0,'#9aa3ad');g.addColorStop(1,'#6b7280')}
  else if(b.id==='launch'){g.addColorStop(0,'#ff5a4e');g.addColorStop(1,'#c8102e')}
  else if(b.id==='start'){g.addColorStop(0,'#ffe08a');g.addColorStop(1,'#f2a93b')}
  else if(b.id.startsWith('bet')&&phase==='add'){g.addColorStop(0,'#ffe082');g.addColorStop(1,'#fb8c00')}
  else{g.addColorStop(0,'#42a5f5');g.addColorStop(1,'#1565c0')}
  ctx.fillStyle=g;roundRect(b.x,b.y,b.w,b.h,13);ctx.fill();
  ctx.strokeStyle='#fff';ctx.lineWidth=2;roundRect(b.x,b.y,b.w,b.h,13);ctx.stroke();
  ctx.fillStyle=disabled?'#e5e7eb':'#fff';ctx.font='bold 16px sans-serif';
  ctx.fillText(b.id.startsWith('bet')&&phase==='add'?'加投'+b.label:b.label,b.x+b.w/2,b.y+b.h/2+6)}
 if(charging){ctx.fillStyle='#c8102e';ctx.font='bold 14px sans-serif';ctx.fillText('松开发射，滑出按钮取消',220,642)}
}
let lastTs=0,acc=0;function loop(ts){if(lastTs)acc+=Math.min(50,ts-lastTs);lastTs=ts||0;while(acc>=16.667){stepBall(1);acc-=16.667}draw();requestAnimationFrame(loop)}
function hit(t){const p={x:(t.clientX*dpr-ox)/scale,y:(t.clientY*dpr-oy)/scaleY};
 return buttons.find(b=>p.x>=b.x&&p.x<=b.x+b.w&&p.y>=b.y&&p.y<=b.y+b.h)}
wx.onTouchStart(e=>{const b=hit(e.touches[0]);if(!b)return;
 if(b.id==='launch'&&phase==='add'){charging=true;power=0;powerDir=1;chargeTouch=e.touches[0].identifier}
 else if(b.id==='start')startRound();
 else if(b.id==='ad'){balance+=config.adReward;msg='广告占位，补珠 '+config.adReward+' 颗'}
 else if(b.id==='minus')minusBet();
 else if(b.id.startsWith('bet')&&phase!=='fly')addBet(Number(b.id.slice(3)))});
wx.onTouchMove(e=>{if(!charging)return;const t=[...e.touches].find(v=>v.identifier===chargeTouch)||e.touches[0];
 const b=hit(t);if(!b||b.id!=='launch'){charging=false;chargeTouch=null;power=0;msg='已取消发射，可重新蓄力'}});
wx.onTouchCancel(()=>{charging=false;chargeTouch=null;power=0});
wx.onTouchEnd(()=>{if(charging){charging=false;fire()}});
loop();
