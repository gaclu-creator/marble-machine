const config=require('./config.js');
const canvas=wx.createCanvas(),ctx=canvas.getContext('2d');
const W=canvas.width,H=canvas.height,scale=Math.min(W/440,H/760);
const ox=(W-440*scale)/2,oy=(H-760*scale)/2;
let balance=config.startBalance,bet=config.minBet,phase='bet',mult=null,lit=new Set(),ball=null,power=0,charging=false;
let msg='先投入弹珠开局，最低5颗';
const pins=[];for(let r=0;r<9;r++)for(let i=0;i<9;i++)pins.push({x:55+i*41+(r%2?20:0),y:150+r*43});
const slots=Array.from({length:config.slotCount},(_,i)=>({x:28+i*34.5,w:31}));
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
function fire(){if(phase!=='add')return;phase='fly';
 ball={x:405,y:560,vx:-(2+power*4),vy:-(11+power*9),r:10};power=0}
function settle(){const idx=Math.max(0,Math.min(11,Math.floor((ball.x-20)/34.5)));
 if(lit.has(idx)){const win=bet*mult.value;balance+=win;msg='进奖励口！出珠 '+win+' 颗'}
 else msg='没进奖励口，本局投入输掉';
 ball=null;phase='bet';bet=config.minBet;mult=null;lit.clear()}
function stepBall(){if(!ball)return;for(let k=0;k<3;k++){ball.vy+=0.16;ball.x+=ball.vx/3;ball.y+=ball.vy/3;
 if(ball.x<18){ball.x=18;ball.vx=Math.abs(ball.vx)*0.82}
 if(ball.x>382&&ball.y>110){ball.x=382;ball.vx=-Math.abs(ball.vx)*0.82}
 if(ball.y<42){ball.y=42;ball.vy=Math.abs(ball.vy)*0.8}
 for(const p of pins){const dx=ball.x-p.x,dy=ball.y-p.y,d=Math.hypot(dx,dy);
  if(d<15&&d>0){const nx=dx/d,ny=dy/d,dot=ball.vx*nx+ball.vy*ny;
   if(dot<0){ball.vx-=1.75*dot*nx;ball.vy-=1.75*dot*ny;ball.vx+=(Math.random()-0.5)*0.35}
   ball.x=p.x+nx*15;ball.y=p.y+ny*15}}}
 if(ball.y>580)settle()}
function draw(){ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#17202b';ctx.fillRect(0,0,W,H);
 ctx.translate(ox,oy);ctx.scale(scale,scale);
 ctx.fillStyle='#1d3a5f';ctx.fillRect(8,8,424,744);
 ctx.strokeStyle='#d8a84e';ctx.lineWidth=4;ctx.strokeRect(8,8,424,744);
 ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font='bold 34px sans-serif';ctx.fillText('弹珠机',220,48);
 ctx.font='18px sans-serif';ctx.fillText('弹珠 '+balance+'   投入 '+bet+'   倍数 '+(mult?mult.value+'x':'?'),220,80);
 ctx.fillStyle='#ffe08a';ctx.font='17px sans-serif';ctx.fillText(msg,220,108);
 for(const p of pins){ctx.beginPath();ctx.arc(p.x,p.y,5,0,Math.PI*2);ctx.fillStyle='#d9e6f2';ctx.fill()}
 slots.forEach((s,i)=>{ctx.fillStyle=lit.has(i)?'#ffd23f':'#3b5878';ctx.fillRect(s.x,565,s.w,58);
  if(lit.has(i)){ctx.fillStyle='#222';ctx.font='bold 15px sans-serif';ctx.fillText(mult.value+'x',s.x+s.w/2,600)}});
 ctx.fillStyle='#8a5a2b';ctx.fillRect(392,110,18,455);
 if(charging){power=Math.min(1,power+0.018);ctx.fillStyle='#ff7043';ctx.fillRect(20,120,18,430*power)}
 if(ball){ctx.beginPath();ctx.arc(ball.x,ball.y,ball.r,0,Math.PI*2);ctx.fillStyle='#e8eef5';ctx.fill();
  ctx.strokeStyle='#7d8a99';ctx.stroke()}
 for(const b of buttons){const disabled=(b.id==='start'&&phase!=='bet')||(b.id==='launch'&&phase!=='add')||(b.id.startsWith('bet')&&phase==='fly');
  ctx.fillStyle=disabled?'#6b7280':'#f2b84b';ctx.fillRect(b.x,b.y,b.w,b.h);
  ctx.fillStyle='#222';ctx.font='bold 16px sans-serif';ctx.fillText(b.label,b.x+b.w/2,b.y+b.h/2+6)}}
function loop(){stepBall();draw();requestAnimationFrame(loop)}
function hit(t){const p={x:(t.clientX-ox)/scale,y:(t.clientY-oy)/scale};
 return buttons.find(b=>p.x>=b.x&&p.x<=b.x+b.w&&p.y>=b.y&&p.y<=b.y+b.h)}
wx.onTouchStart(e=>{const b=hit(e.touches[0]);if(!b)return;
 if(b.id==='launch'&&phase==='add'){charging=true;power=0}
 else if(b.id==='start')startRound();
 else if(b.id==='ad'){balance+=config.adReward;msg='广告占位，补珠 '+config.adReward+' 颗'}
 else if(b.id==='reset'&&phase==='bet')bet=config.minBet;
 else if(b.id.startsWith('bet')&&phase!=='fly')addBet(Number(b.id.slice(3)))});
wx.onTouchEnd(()=>{if(charging){charging=false;fire()}});
loop();
