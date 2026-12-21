const config=require('./config.js');
const canvas=wx.createCanvas(),ctx=canvas.getContext('2d');
const W=canvas.width,H=canvas.height,scale=Math.min(W/440,H/760);
const ox=(W-440*scale)/2,oy=(H-760*scale)/2;
let balance=config.startBalance,bet=config.minBet,phase='bet',mult=null,lit=new Set(),ball=null,power=0,charging=false;
let msg='先投入弹珠开局，最低5颗';let powerDir=1,chargeTouch=null,result=null,resultUntil=0;
const pins=[];for(let r=0;r<10;r++)for(let i=0;i<11;i++){const px=46+i*31+(r%2?15:0),py=162+r*39;if(Math.hypot(px-196,py-342)>68&&px<372)pins.push({x:px,y:py})}
const slots=Array.from({length:config.slotCount},(_,i)=>({x:36+i*28.5,w:25}));
const buttons=[
{id:'bet5',label:'+5',x:20,y:650,w:70,h:44},{id:'bet10',label:'+10',x:100,y:650,w:70,h:44},
{id:'bet20',label:'+20',x:180,y:650,w:70,h:44},{id:'bet50',label:'+50',x:260,y:650,w:70,h:44},
{id:'minus',label:'减投5',x:340,y:650,w:80,h:44},{id:'start',label:'开局出倍数',x:20,y:705,w:150,h:48},
{id:'launch',label:'按住蓄力发射',x:180,y:705,w:150,h:48},{id:'ad',label:'广告补50',x:340,y:705,w:80,h:48}];
function minusBet(){if(phase==='fly'||bet<=config.minBet)return;const dec=Math.min(5,bet-config.minBet);bet-=dec;if(phase==='add')balance+=dec;msg='已减投 '+dec+' 颗，当前投入 '+bet+' 颗'}
function addBet(step){const next=Math.min(config.maxBet,bet+step),add=next-bet;
 if(phase==='add'){if(balance<add){msg='弹珠不够加投';return}balance-=add}bet=next}
function startRound(){if(phase!=='bet')return;if(balance<bet){msg='弹珠不够，看广告补珠';return}
 balance-=bet;mult=config.multipliers[Math.floor(Math.random()*config.multipliers.length)];lit=new Set();
 while(lit.size<mult.litSlots)lit.add(Math.floor(Math.random()*config.slotCount));
 phase='add';msg='本局 '+mult.value+'x，金色加投、减投5可退，再发射'}
function fire(){if(phase!=='add')return;phase='fly';chargeTouch=null;
 ball={x:394,y:600,vx:0,vy:-(8.5+Math.pow(power,1.35)*5.5),r:8,mode:'channel'};power=0}
function settle(){const idx=Math.max(0,Math.min(11,Math.floor((ball.x-30)/28.5)));
 if(lit.has(idx)){const win=bet*mult.value;balance+=win;msg='进奖励口！出珠 '+win+' 颗';result={win:true,text:'中奖！',sub:'出珠 '+win+' 颗'}}
 else{msg='没进奖励口，本局投入输掉';result={win:false,text:'没中奖',sub:'投入 '+bet+' 颗输掉'}}
 resultUntil=Date.now()+2200;
 ball=null;phase='bet';bet=config.minBet;mult=null;lit.clear()}
function stepBall(dt){if(!ball)return;dt=Math.min(2,Math.max(.5,dt||1));
 if(ball.mode==='channel'){ball.y+=ball.vy*dt;ball.vy+=0.035*dt;
  if(ball.y<=214){ball.mode='arc';ball.angle=0;ball.speed=Math.max(2.2,Math.abs(ball.vy))}
  else if(ball.vy>=0){ball.mode='exit';ball.vx=-0.6}
  return}
 if(ball.mode==='arc'){
  ball.speed=Math.max(1.8,ball.speed-0.025*dt);
  ball.angle-=(ball.speed/32)*dt;
  if(ball.angle<=-Math.PI/2){ball.x=362;ball.y=182;ball.mode='exit';ball.vx=-Math.max(2.2,ball.speed);ball.vy=0}
  else{ball.x=362+Math.cos(ball.angle)*32;ball.y=214+Math.sin(ball.angle)*32}
  return}
 if(ball.mode==='exit'){ball.x+=ball.vx*dt;ball.vy+=0.14*dt;ball.y+=ball.vy*dt;
  if(ball.x<340)ball.mode='drop';
  return}
 for(let k=0;k<3;k++){ball.vy+=0.22*dt;ball.x+=ball.vx*dt/3;ball.y+=ball.vy*dt/3;
 if(ball.x<40){ball.x=40;ball.vx=Math.abs(ball.vx)*0.82}
 if(ball.x>368&&ball.y>132){ball.x=368;ball.vx=-Math.abs(ball.vx)*0.82}
 if(ball.y<42){ball.y=42;ball.vy=Math.abs(ball.vy)*0.8}
 for(const p of pins){const dx=ball.x-p.x,dy=ball.y-p.y,d=Math.hypot(dx,dy);
  if(d<12&&d>0){const nx=dx/d,ny=dy/d,dot=ball.vx*nx+ball.vy*ny;
   if(dot<0){ball.vx-=1.75*dot*nx;ball.vy-=1.75*dot*ny;ball.vx+=(Math.random()-0.5)*0.35}
   ball.x=p.x+nx*12;ball.y=p.y+ny*12}}}
 ball.still=(Math.hypot(ball.vx,ball.vy)<0.8)?(ball.still||0)+1:0;
 if(ball.still>35){ball.vx+=(ball.x<196?-1.4:1.4);ball.vy=Math.max(ball.vy,1.2);ball.still=0}
 if(ball.y>580)settle()}
function roundRect(x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath()}
function draw(){ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#8f0f1d';ctx.fillRect(0,0,W,H);
 ctx.translate(ox,oy);ctx.scale(scale,scale);
 // 机台外框：与图标一致的红金奶油配色
 let frame=ctx.createLinearGradient(0,0,0,760);frame.addColorStop(0,'#e5232e');frame.addColorStop(.75,'#b80f22');frame.addColorStop(1,'#f7d98b');
 ctx.fillStyle=frame;roundRect(2,2,436,756,28);ctx.fill();
 ctx.fillStyle='#fff3d6';roundRect(16,16,408,728,22);ctx.fill();
 ctx.strokeStyle='#d9a441';ctx.lineWidth=4;roundRect(16,16,408,728,22);ctx.stroke();
 for(let i=0;i<16;i++){ctx.beginPath();ctx.arc(34+i*25,28,5,0,Math.PI*2);
  ctx.fillStyle=(i+Math.floor(Date.now()/300))%2?'#ffd23f':'#ff5d8f';ctx.fill()}
 ctx.textAlign='center';ctx.fillStyle='#c8102e';ctx.font='bold 36px sans-serif';
 ctx.fillText('幸运钢珠台',220,58);
 ctx.fillStyle='#7a0c2e';roundRect(34,70,372,54,14);ctx.fill();
 ctx.strokeStyle='#ffd23f';ctx.lineWidth=2;roundRect(34,70,372,54,14);ctx.stroke();
 ctx.fillStyle='#ffe08a';ctx.font='bold 19px sans-serif';
 ctx.fillText('弹珠 '+balance+'    投入 '+bet+'    倍数 '+(mult?mult.value+'x':'?'),220,94);
 ctx.fillStyle='#fff';ctx.font='15px sans-serif';ctx.fillText(msg,220,116);
 // 盘面
 let board=ctx.createLinearGradient(0,132,0,632);board.addColorStop(0,'#fff8e7');board.addColorStop(1,'#ffe9c9');
 ctx.fillStyle=board;roundRect(28,132,384,500,18);ctx.fill();
 ctx.strokeStyle='#d9a441';ctx.lineWidth=3;roundRect(28,132,384,500,18);ctx.stroke();
 // 中央小转盘
 const wheelColors=['#e5232e','#ffb300','#ec407a','#43a047','#fb8c00','#1e88e5'];
 for(let i=0;i<6;i++){ctx.beginPath();ctx.moveTo(196,342);
  ctx.arc(196,342,54,i*Math.PI/3+Date.now()/6000,(i+1)*Math.PI/3+Date.now()/6000);ctx.closePath();
  ctx.fillStyle=wheelColors[i];ctx.fill()}
 ctx.beginPath();ctx.arc(196,342,54,0,Math.PI*2);ctx.lineWidth=7;ctx.strokeStyle='#d9a441';ctx.stroke();
 ctx.beginPath();ctx.arc(196,342,34,0,Math.PI*2);ctx.fillStyle='#fff8e7';ctx.fill();
 ctx.strokeStyle='#e5232e';ctx.lineWidth=4;ctx.stroke();
 ctx.fillStyle='#c8102e';ctx.font='bold 26px sans-serif';ctx.fillText(mult?mult.value+'x':'弹',196,352);
 ctx.fillStyle='#7a1745';ctx.font='bold 13px sans-serif';ctx.fillText(mult?'奖励口 '+mult.litSlots+' 个':'幸运转盘',196,372);
 // 彩色钉子（同图标）
 const pinColors=['#1e88e5','#fdd835','#43a047','#fb8c00'];
 pins.forEach((p,i)=>{ctx.beginPath();ctx.arc(p.x,p.y,7,0,Math.PI*2);
  ctx.fillStyle=pinColors[i%4];ctx.fill();ctx.strokeStyle='rgba(255,255,255,.85)';ctx.lineWidth=2;ctx.stroke();
  ctx.beginPath();ctx.arc(p.x-2,p.y-2,2,0,Math.PI*2);ctx.fillStyle='rgba(255,255,255,.9)';ctx.fill()});
 // 奖励口：全部收在盘面内，避开右侧导管
 slots.forEach((s,i)=>{let on=lit.has(i),cx=s.x+s.w/2;
  ctx.fillStyle='#43a047';ctx.beginPath();ctx.ellipse(cx-7,612,7,4,-.6,0,Math.PI*2);ctx.fill();
  ctx.beginPath();ctx.ellipse(cx+7,612,7,4,.6,0,Math.PI*2);ctx.fill();
  ctx.fillStyle=on?'#e5232e':'#f8bbd0';
  for(const dx of[-8,0,8]){ctx.beginPath();ctx.ellipse(cx+dx,586,7,15,dx*.025,0,Math.PI*2);ctx.fill()}
  ctx.fillStyle=on?'#c8102e':'#f48fb1';roundRect(s.x+1,592,s.w-2,24,7);ctx.fill();
  ctx.strokeStyle=on?'#ffd23f':'#c8102e';ctx.lineWidth=on?3:2;roundRect(s.x+1,592,s.w-2,24,7);ctx.stroke();
  ctx.fillStyle=on?'#fff':'#ad1457';ctx.font='bold 13px sans-serif';
  ctx.fillText(on?mult.value+'x':'★',cx,608)});
 // 右侧发射导管（盘面内）
 // 一条完整导管：右侧直管 + 顶部四分之一圆弧弯头，同一路径描边
 function tubePath(){ctx.beginPath();ctx.moveTo(394,618);ctx.lineTo(394,214);ctx.arc(362,214,32,0,-Math.PI/2,true);ctx.lineTo(338,182)}
 ctx.lineCap='round';tubePath();ctx.strokeStyle='#c8102e';ctx.lineWidth=30;ctx.stroke();
 tubePath();ctx.strokeStyle='rgba(255,255,255,.75)';ctx.lineWidth=24;ctx.stroke();
 tubePath();ctx.strokeStyle='rgba(200,16,46,.35)';ctx.lineWidth=2;ctx.setLineDash([6,7]);ctx.stroke();ctx.setLineDash([]);
 ctx.fillStyle='#c8102e';ctx.font='bold 12px sans-serif';ctx.fillText('发',394,260);ctx.fillText('射',394,606);
 if(charging){power+=powerDir*0.016;if(power>=1){power=1;powerDir=-1}if(power<=0){power=0;powerDir=1}
  ctx.fillStyle='rgba(122,12,46,.85)';roundRect(34,150,20,400,9);ctx.fill();
  let pg=ctx.createLinearGradient(0,550,0,150);pg.addColorStop(0,'#37d67a');pg.addColorStop(.6,'#ffd23f');pg.addColorStop(1,'#ff4747');
  ctx.fillStyle=pg;roundRect(37,550-394*power,14,394*power,7);ctx.fill();
  ctx.fillStyle='#c8102e';ctx.font='bold 14px sans-serif';ctx.fillText(Math.round(power*100)+'%',44,144)}
 if(ball){let g=ctx.createRadialGradient(ball.x-4,ball.y-4,2,ball.x,ball.y,13);
  g.addColorStop(0,'#ffffff');g.addColorStop(.55,'#c7d3df');g.addColorStop(1,'#5f7185');
  ctx.beginPath();ctx.arc(ball.x,ball.y,ball.r,0,Math.PI*2);ctx.fillStyle=g;ctx.fill();
  ctx.strokeStyle='#eaf4ff';ctx.lineWidth=2;ctx.stroke()}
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
let lastTs=0;function loop(ts){const dt=lastTs?(ts-lastTs)/16.667:1;lastTs=ts||0;stepBall(dt);draw();requestAnimationFrame(loop)}
function hit(t){const p={x:(t.clientX-ox)/scale,y:(t.clientY-oy)/scale};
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
