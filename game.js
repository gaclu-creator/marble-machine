const config=require('./config.js');
const canvas=wx.createCanvas(),ctx=canvas.getContext('2d');
const W=canvas.width,H=canvas.height,scale=Math.min(W/440,H/760);
const ox=(W-440*scale)/2,oy=(H-760*scale)/2;
let balance=config.startBalance,bet=config.minBet,phase='bet',mult=null,lit=new Set(),ball=null,power=0,charging=false;
let msg='先投入弹珠开局，最低5颗';let powerDir=1,chargeTouch=null;
const pins=[];for(let r=0;r<9;r++)for(let i=0;i<9;i++){const px=48+i*38+(r%2?19:0),py=165+r*42;if(Math.hypot(px-205,py-365)>92&&px<382)pins.push({x:px,y:py})}
const slots=Array.from({length:config.slotCount},(_,i)=>({x:24+i*30.5,w:27}));
const buttons=[
{id:'bet5',label:'+5',x:20,y:650,w:70,h:44},{id:'bet10',label:'+10',x:100,y:650,w:70,h:44},
{id:'bet20',label:'+20',x:180,y:650,w:70,h:44},{id:'bet50',label:'+50',x:260,y:650,w:70,h:44},
{id:'reset',label:'重置',x:340,y:650,w:80,h:44},{id:'start',label:'开局出倍数',x:20,y:705,w:150,h:48},
{id:'launch',label:'按住蓄力发射',x:180,y:705,w:150,h:48},{id:'ad',label:'广告补50',x:340,y:705,w:80,h:48}];
function addBet(step){const next=Math.min(config.maxBet,bet+step),add=next-bet;
 if(phase==='add'){if(balance<add){msg='弹珠不够加投';return}balance-=add}bet=next}
function startRound(){if(phase!=='bet')return;if(balance<bet){msg='弹珠不够，看广告补珠';return}
 balance-=bet;mult=config.multipliers[Math.floor(Math.random()*config.multipliers.length)];lit=new Set();
 while(lit.size<mult.litSlots)lit.add(Math.floor(Math.random()*config.slotCount));
 phase='add';msg='本局 '+mult.value+'x，亮口 '+mult.litSlots+' 个，可加投后发射'}
function fire(){if(phase!=='add')return;phase='fly';chargeTouch=null;
 ball={x:405,y:560,vx:0,vy:-(7+power*7),r:10,mode:'channel'};power=0}
function settle(){const idx=Math.max(0,Math.min(11,Math.floor((ball.x-18)/30.5)));
 if(lit.has(idx)){const win=bet*mult.value;balance+=win;msg='进奖励口！出珠 '+win+' 颗'}
 else msg='没进奖励口，本局投入输掉';
 ball=null;phase='bet';bet=config.minBet;mult=null;lit.clear()}
function stepBall(){if(!ball)return;
 if(ball.mode==='channel'){ball.y+=ball.vy;ball.vy+=0.08;
  if(ball.y<=150){ball.y=150;ball.mode='drop';ball.vx=-(1.5+Math.random()*1.5);ball.vy=0}
  else if(ball.vy>=0){ball.mode='drop';ball.vx=-1.2}
  return}
 for(let k=0;k<3;k++){ball.vy+=0.16;ball.x+=ball.vx/3;ball.y+=ball.vy/3;
 if(ball.x<18){ball.x=18;ball.vx=Math.abs(ball.vx)*0.82}
 if(ball.x>382&&ball.y>110){ball.x=382;ball.vx=-Math.abs(ball.vx)*0.82}
 if(ball.y<42){ball.y=42;ball.vy=Math.abs(ball.vy)*0.8}
 for(const p of pins){const dx=ball.x-p.x,dy=ball.y-p.y,d=Math.hypot(dx,dy);
  if(d<15&&d>0){const nx=dx/d,ny=dy/d,dot=ball.vx*nx+ball.vy*ny;
   if(dot<0){ball.vx-=1.75*dot*nx;ball.vy-=1.75*dot*ny;ball.vx+=(Math.random()-0.5)*0.35}
   ball.x=p.x+nx*15;ball.y=p.y+ny*15}}}
 if(ball.y>580)settle()}
function roundRect(x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath()}
function draw(){ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#120d1f';ctx.fillRect(0,0,W,H);
 ctx.translate(ox,oy);ctx.scale(scale,scale);
 let bg=ctx.createLinearGradient(0,0,0,760);bg.addColorStop(0,'#fff3d6');bg.addColorStop(.38,'#ffd6e7');bg.addColorStop(.72,'#bfe7ff');bg.addColorStop(1,'#7ec8f7');
 ctx.fillStyle=bg;roundRect(4,4,432,752,24);ctx.fill();
 ctx.strokeStyle='#d92323';ctx.lineWidth=7;roundRect(8,8,424,744,20);ctx.stroke();
 for(let i=0;i<18;i++){ctx.beginPath();ctx.arc(28+i*22.5,24,5,0,Math.PI*2);
  ctx.fillStyle=(i+Math.floor(Date.now()/300))%3===0?'#ff2d55':((i+Math.floor(Date.now()/300))%3===1?'#ffd23f':'#00c2ff');ctx.fill()}
 ctx.textAlign='center';ctx.fillStyle='#fff';ctx.font='bold 34px sans-serif';
 ctx.shadowColor='#ff2d55';ctx.fillStyle='#d92323';ctx.shadowBlur=14;ctx.fillText('弹 珠 机',220,66);ctx.shadowBlur=0;
 ctx.fillStyle='rgba(120,0,40,.88)';roundRect(28,78,384,58,14);ctx.fill();ctx.strokeStyle='#ffd23f';ctx.lineWidth=2;roundRect(28,78,384,58,14);ctx.stroke();
 ctx.fillStyle='#ffe08a';ctx.font='bold 19px sans-serif';
 ctx.fillText('弹珠 '+balance+'    投入 '+bet+'    倍数 '+(mult?mult.value+'x':'?'),220,102);
 ctx.fillStyle='#fff';ctx.font='16px sans-serif';ctx.fillText(msg,220,126);
 let board=ctx.createRadialGradient(220,380,40,220,380,360);board.addColorStop(0,'#fffbe8');board.addColorStop(.55,'#ffe3f1');board.addColorStop(1,'#a8dcff');
 ctx.fillStyle=board;roundRect(18,138,404,492,18);ctx.fill();
 ctx.save();ctx.beginPath();roundRect(18,138,404,492,18);ctx.clip();
 for(let i=0;i<24;i++){ctx.save();ctx.translate(205,365);ctx.rotate(i*Math.PI/12+Date.now()/9000);
  ctx.fillStyle=i%2?'rgba(255,45,85,.10)':'rgba(0,194,255,.10)';ctx.fillRect(0,-8,330,16);ctx.restore()}
 ctx.beginPath();ctx.arc(205,365,76,0,Math.PI*2);ctx.fillStyle='rgba(255,255,255,.72)';ctx.fill();
 ctx.lineWidth=8;ctx.strokeStyle='#ff2d55';ctx.stroke();
 ctx.beginPath();ctx.arc(205,365,58,0,Math.PI*2);ctx.strokeStyle='#ffd23f';ctx.lineWidth=6;ctx.stroke();
 ctx.fillStyle='#d92323';ctx.font='bold 42px sans-serif';ctx.fillText(mult?mult.value+'x':'弹',205,380);
 ctx.fillStyle='#7a1745';ctx.font='bold 16px sans-serif';ctx.fillText(mult?'奖励口 '+mult.litSlots+' 个':'幸运转盘',205,406);
 for(let i=0;i<12;i++){let a=i*Math.PI/6+Date.now()/2500;ctx.beginPath();
  ctx.arc(205+Math.cos(a)*90,365+Math.sin(a)*90,6,0,Math.PI*2);
  ctx.fillStyle=i%2?'#ffd23f':'#00c2ff';ctx.fill()}
 ctx.restore();
 ctx.strokeStyle='#d92323';ctx.lineWidth=2;roundRect(18,138,404,492,18);ctx.stroke();
 for(const p of pins){ctx.beginPath();ctx.arc(p.x,p.y,6,0,Math.PI*2);
  let g=ctx.createRadialGradient(p.x-2,p.y-2,1,p.x,p.y,7);g.addColorStop(0,'#fff');g.addColorStop(1,'#5b7fa6');
  ctx.fillStyle=g;ctx.fill()}
 slots.forEach((s,i)=>{let litSlot=lit.has(i);
  ctx.fillStyle=litSlot?'#ff2d55':'#fff7e6';roundRect(s.x,565,s.w,58,7);ctx.fill();
  ctx.strokeStyle=litSlot?'#ffd23f':'#d92323';ctx.lineWidth=2;roundRect(s.x,565,s.w,58,7);ctx.stroke();
  ctx.fillStyle=litSlot?'#fff':'#b08a5a';ctx.font='bold 15px sans-serif';
  ctx.fillText(litSlot?mult.value+'x':'·',s.x+s.w/2,600)});
 ctx.fillStyle='rgba(255,255,255,.45)';roundRect(390,138,30,487,14);ctx.fill();
 ctx.strokeStyle='#d92323';ctx.lineWidth=4;roundRect(390,138,30,487,14);ctx.stroke();
 ctx.strokeStyle='rgba(217,35,35,.45)';ctx.lineWidth=2;roundRect(397,145,16,473,8);ctx.stroke();
 ctx.fillStyle='#d92323';ctx.font='bold 13px sans-serif';ctx.fillText('发',405,132);ctx.fillText('射',405,640);
 if(charging){power+=powerDir*0.016;if(power>=1){power=1;powerDir=-1}if(power<=0){power=0;powerDir=1}
  ctx.fillStyle='rgba(0,0,0,.55)';roundRect(24,150,24,415,10);ctx.fill();
  let pg=ctx.createLinearGradient(0,565,0,150);pg.addColorStop(0,'#37d67a');pg.addColorStop(.6,'#ffd23f');pg.addColorStop(1,'#ff4747');
  ctx.fillStyle=pg;roundRect(28,565-407*power,16,407*power,8);ctx.fill();
  ctx.fillStyle='#fff';ctx.font='bold 14px sans-serif';ctx.fillText(Math.round(power*100)+'%',36,142)}
 if(ball){let g=ctx.createRadialGradient(ball.x-4,ball.y-4,2,ball.x,ball.y,13);
  g.addColorStop(0,'#ffffff');g.addColorStop(.55,'#c7d3df');g.addColorStop(1,'#5f7185');
  ctx.beginPath();ctx.arc(ball.x,ball.y,ball.r,0,Math.PI*2);ctx.fillStyle=g;ctx.fill();
  ctx.strokeStyle='#eaf4ff';ctx.lineWidth=2;ctx.stroke()}
 for(const b of buttons){const disabled=(b.id==='start'&&phase!=='bet')||(b.id==='launch'&&phase!=='add')||(b.id.startsWith('bet')&&phase==='fly');
  let g=ctx.createLinearGradient(0,b.y,0,b.y+b.h);
  if(disabled){g.addColorStop(0,'#5b6472');g.addColorStop(1,'#343b47')}
  else if(b.id==='launch'){g.addColorStop(0,'#ff7a59');g.addColorStop(1,'#d63c2f')}
  else if(b.id==='start'){g.addColorStop(0,'#ffe08a');g.addColorStop(1,'#f2a93b')}
  else{g.addColorStop(0,'#4fc3f7');g.addColorStop(1,'#1976d2')}
  ctx.fillStyle=g;roundRect(b.x,b.y,b.w,b.h,13);ctx.fill();
  ctx.strokeStyle='rgba(255,255,255,.65)';ctx.lineWidth=2;roundRect(b.x,b.y,b.w,b.h,13);ctx.stroke();
  ctx.fillStyle=disabled?'#aab3bf':'#fff';ctx.font='bold 16px sans-serif';
  ctx.fillText(b.label,b.x+b.w/2,b.y+b.h/2+6)}
 if(charging){ctx.fillStyle='#fff';ctx.font='15px sans-serif';ctx.fillText('松开发射，滑出按钮取消',220,640)}
}
function loop(){stepBall();draw();requestAnimationFrame(loop)}
function hit(t){const p={x:(t.clientX-ox)/scale,y:(t.clientY-oy)/scale};
 return buttons.find(b=>p.x>=b.x&&p.x<=b.x+b.w&&p.y>=b.y&&p.y<=b.y+b.h)}
wx.onTouchStart(e=>{const b=hit(e.touches[0]);if(!b)return;
 if(b.id==='launch'&&phase==='add'){charging=true;power=0;powerDir=1;chargeTouch=e.touches[0].identifier}
 else if(b.id==='start')startRound();
 else if(b.id==='ad'){balance+=config.adReward;msg='广告占位，补珠 '+config.adReward+' 颗'}
 else if(b.id==='reset'&&phase==='bet')bet=config.minBet;
 else if(b.id.startsWith('bet')&&phase!=='fly')addBet(Number(b.id.slice(3)))});
wx.onTouchMove(e=>{if(!charging)return;const t=[...e.touches].find(v=>v.identifier===chargeTouch)||e.touches[0];
 const b=hit(t);if(!b||b.id!=='launch'){charging=false;chargeTouch=null;power=0;msg='已取消发射，可重新蓄力'}});
wx.onTouchCancel(()=>{charging=false;chargeTouch=null;power=0});
wx.onTouchEnd(()=>{if(charging){charging=false;fire()}});
loop();
