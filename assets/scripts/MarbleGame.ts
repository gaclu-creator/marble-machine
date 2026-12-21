import { _decorator, Component, Graphics, Label, Node, UITransform, Color, view, ResolutionPolicy, input, Input, EventTouch, profiler, resources, SpriteFrame, Sprite } from 'cc';
const { ccclass } = _decorator;

// 幸运钢珠台 Cocos 版：玩法与数值与微信原生版 game.js/config.js 一致。
// 游戏坐标系沿用原生版 440x760（左上原点），绘制时等比放大到设计分辨率 720x1280，
// 适配交给 Cocos 的 SHOW_ALL，不再手算屏幕留白。
const S = 720 / 440;
const X = (x: number) => (x - 220) * S;
const Y = (y: number) => (380 - y) * S;

const CONFIG = {
  minBet: 5, maxBet: 50, startBalance: 100, adReward: 50, slotCount: 10,
  multipliers: [
    { value: 2, litSlots: 5 }, { value: 4, litSlots: 3 },
    { value: 6, litSlots: 2 }, { value: 8, litSlots: 1 },
    { value: 10, litSlots: 1 },
  ],
};

interface Ball { x: number; y: number; vx: number; vy: number; r: number; mode: string; launchPower: number; angle: number; speed: number; still: number; px: number; py: number; ax: number; ay: number; at: number; }
interface Btn { id: string; label: string; x: number; y: number; w: number; h: number; }

const BUTTONS: Btn[] = [
  { id: 'bet1', label: '+1', x: 20, y: 650, w: 70, h: 44 },
  { id: 'bet5', label: '+5', x: 100, y: 650, w: 70, h: 44 },
  { id: 'bet10', label: '+10', x: 180, y: 650, w: 70, h: 44 },
  { id: 'bet20', label: '+20', x: 260, y: 650, w: 70, h: 44 },
  { id: 'minus', label: '减投1', x: 340, y: 650, w: 80, h: 44 },
  { id: 'start', label: '开局出倍数', x: 20, y: 705, w: 150, h: 48 },
  { id: 'launch', label: '按住蓄力发射', x: 180, y: 705, w: 150, h: 48 },
  { id: 'ad', label: '广告补50', x: 340, y: 705, w: 80, h: 48 },
];

const PIN_COLORS = ['#1e88e5', '#fdd835', '#43a047', '#fb8c00'];
const CANDY = ['#ff5a7a', '#ff9f43', '#ffd23f', '#6bcb77', '#4d96ff', '#9b5de5', '#ff5a7a', '#ff9f43', '#ffd23f', '#6bcb77'];
const C = (hex: string, a = 255) => { const c = new Color(); Color.fromHEX(c, hex); c.a = a; return c; };

@ccclass('MarbleGame')
export class MarbleGame extends Component {
  private g: Graphics = null!;
  private labels: Label[] = [];
  private labelIdx = 0;

  private balance = CONFIG.startBalance;
  private bet = CONFIG.minBet;
  private phase = 'bet'; // bet | add | fly
  private mult: { value: number; litSlots: number } | null = null;
  private lit = new Set<number>();
  private ball: Ball | null = null;
  private power = 0;
  private powerDir = 1;
  private charging = false;
  private chargeTouchId = -1;
  private msg = '先投入弹珠开局，最低5颗';
  private multAt = 0;
  private result: { win: boolean; text: string; sub: string } | null = null;
  private resultUntil = 0;
  private acc = 0;
  private pins: { x: number; y: number }[] = [];

  onLoad() { profiler.hideStats();
    resources.load('bg/spriteFrame', SpriteFrame, (e,f)=>{ if(f){ const n=new Node('bg'); const sp=n.addComponent(Sprite); sp.spriteFrame=f; n.addComponent(UITransform).setContentSize(720,1280); this.node.insertChild(n,0);} });
    view.setDesignResolutionSize(720, 1280, ResolutionPolicy.SHOW_ALL);
    this.g = this.node.addComponent(Graphics);
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let r = 0; r < 9; r++) for (let i = 0; i < 9; i++) {
      const px = 68 + i * 36 + (r % 2 ? 18 : 0) + (rnd() - 0.5) * 6, py = 202 + r * 42;
      if (px < 360 && py < 556) this.pins.push({ x: px, y: py });
    }
    input.on(Input.EventType.TOUCH_START, this.onTouchStart, this);
    input.on(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
    input.on(Input.EventType.TOUCH_END, this.onTouchEnd, this);
    input.on(Input.EventType.TOUCH_CANCEL, this.onTouchCancel, this);
  }

  onDestroy() {
    input.off(Input.EventType.TOUCH_START, this.onTouchStart, this);
    input.off(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
    input.off(Input.EventType.TOUCH_END, this.onTouchEnd, this);
    input.off(Input.EventType.TOUCH_CANCEL, this.onTouchCancel, this);
  }

  // ---------- 玩法（与原生版一致） ----------
  private minusBet() {
    if (this.phase === 'fly' || this.bet <= CONFIG.minBet) return;
    const dec = Math.min(1, this.bet - CONFIG.minBet);
    this.bet -= dec;
    if (this.phase === 'add') this.balance += dec;
    this.msg = '已减投 ' + dec + ' 颗，当前投入 ' + this.bet + ' 颗';
  }
  private addBet(step: number) {
    const next = Math.min(CONFIG.maxBet, this.bet + step), add = next - this.bet;
    if (this.phase === 'add') {
      if (this.balance < add) { this.msg = '弹珠不够加投'; return; }
      this.balance -= add;
    }
    this.bet = next;
  }
  private startRound() {
    if (this.phase !== 'bet') return;
    if (this.balance < this.bet) { this.msg = '弹珠不够，看广告补珠'; return; }
    this.balance -= this.bet;
    this.mult = CONFIG.multipliers[Math.floor(Math.random() * CONFIG.multipliers.length)];
    this.lit = new Set();
    while (this.lit.size < this.mult.litSlots) this.lit.add(Math.floor(Math.random() * CONFIG.slotCount));
    this.phase = 'add';
    this.multAt = Date.now();
    this.msg = '倍数滚动中…';
  }
  private fire() {
    if (this.phase !== 'add') return;
    this.phase = 'fly';
    this.ball = { x: 400, y: 600, launchPower: this.power, vx: 0, vy: -(8.5 + Math.pow(this.power, 1.35) * 5.5), r: 10, mode: 'channel', angle: 0, speed: 0, still: 0, px: 400, py: 600, ax: 400, ay: 600, at: 0 };
    this.power = 0;
  }
  private settle() {
    const ball = this.ball!, mult = this.mult!;
    const idx = Math.max(0, Math.min(9, Math.floor((ball.x - 34) / 35.2)));
    if (this.lit.has(idx)) {
      const win = this.bet * mult.value;
      this.balance += win;
      this.msg = '进奖励口！出珠 ' + win + ' 颗';
      this.result = { win: true, text: '中奖！', sub: '出珠 ' + win + ' 颗' };
    } else {
      this.msg = '没进奖励口，本局投入输掉';
      this.result = { win: false, text: '没中奖', sub: '投入 ' + this.bet + ' 颗输掉' };
    }
    this.resultUntil = Date.now() + 2200;
    this.ball = null; this.phase = 'bet'; this.bet = CONFIG.minBet; this.mult = null; this.lit.clear();
  }
  private stepBall() {
    const ball = this.ball;
    if (!ball) return;
    const dt = 1;
    if (ball.mode === 'channel') {
      ball.y += ball.vy * dt; ball.vy += 0.035 * dt;
      if (ball.y <= 176) { ball.mode = 'arc'; ball.angle = 0; ball.speed = Math.max(2.2, Math.abs(ball.vy)); }
      else if (ball.vy >= 0) { ball.mode = 'exit'; ball.vx = -0.6; }
      return;
    }
    if (ball.mode === 'arc') {
      ball.speed = Math.max(1.8, ball.speed - 0.025 * dt);
      ball.angle -= (ball.speed / 28) * dt;
      if (ball.angle <= -Math.PI / 2) { ball.x = 372; ball.y = 148; ball.mode = 'exit'; ball.vx = -(2 + (ball.launchPower || 0.5) * 11); ball.vy = 0; }
      else { ball.x = 372 + Math.cos(ball.angle) * 28; ball.y = 176 + Math.sin(ball.angle) * 28; }
      return;
    }
    if (ball.mode === 'exit') {
      ball.x += ball.vx * dt; ball.vy += 0.14 * dt; ball.y += ball.vy * dt;
      if (ball.x < 352) ball.mode = 'drop';
      return;
    }
    for (let k = 0; k < 6; k++) {
      ball.vy += 0.03 * dt; ball.vx *= 0.9995; ball.vy *= 0.9995;
      ball.x += ball.vx * dt / 6; ball.y += ball.vy * dt / 6;
      if (ball.x < 52) { ball.x = 52; ball.vx = Math.abs(ball.vx) * 0.35; }
      if (ball.x > 362 && ball.y > 180) { ball.x = 362; ball.vx = -Math.abs(ball.vx) * 0.86; }
      if (ball.y < 158) { ball.y = 158; ball.vy = Math.abs(ball.vy) * 0.55; }
      for (const p of this.pins) {
        const dx = ball.x - p.x, dy = ball.y - p.y, d = Math.hypot(dx, dy);
        if (d < 14 && d > 0) {
          const nx = dx / d, ny = dy / d, dot = ball.vx * nx + ball.vy * ny;
          if (dot < 0) {
            ball.vx -= 1.82 * dot * nx; ball.vy -= 1.82 * dot * ny;
            const tx = -ny, ty = nx, tan = ball.vx * tx + ball.vy * ty;
            ball.vx -= tan * 0.06 * tx; ball.vy -= tan * 0.06 * ty;
            ball.vx += (Math.random() - 0.5) * 0.3;
          }
          ball.x = p.x + nx * 14; ball.y = p.y + ny * 14;
        }
      }
    }
    if (ball.x < 52) { ball.x = 52; ball.vx = Math.abs(ball.vx) * 0.35; }
    if (ball.x > 362) { ball.x = 362; ball.vx = -Math.abs(ball.vx) * 0.86; }
    const moved = Math.hypot(ball.x - ball.px, ball.y - ball.py);
    ball.still = (moved < 0.4 || Math.hypot(ball.vx, ball.vy) < 0.8) ? ball.still + 1 : 0;
    ball.px = ball.x; ball.py = ball.y;
    if (ball.still > 25) { ball.x += ball.x < 196 ? 6 : -6; ball.vx = ball.x < 196 ? 2 : -2; ball.vy = Math.max(ball.vy, 2); ball.still = 0; }
    // 区域防卡：满力时钢珠会楔在左上墙与钉子之间来回弹（原生版同有此问题），
    // 90 帧内离不开 20px 范围就向内下方推出。
    if (Math.hypot(ball.x - ball.ax, ball.y - ball.ay) > 20) { ball.ax = ball.x; ball.ay = ball.y; ball.at = 0; }
    else if (++ball.at > 90) { ball.x += ball.x < 220 ? 14 : -14; ball.y += 10; ball.vx = ball.x < 220 ? 2.5 : -2.5; ball.vy = 3; ball.ax = ball.x; ball.ay = ball.y; ball.at = 0; }
    const sp = Math.hypot(ball.vx, ball.vy);
    if (sp > 11) { ball.vx *= 11 / sp; ball.vy *= 11 / sp; }
    if (ball.y > 580) this.settle();
  }

  // ---------- 触摸 ----------
  private toGame(e: EventTouch) {
    const loc = e.getUILocation(); // 设计分辨率坐标，原点左下
    return { x: 220 + (loc.x - 360) / S, y: 380 - (loc.y - 640) / S };
  }
  private hit(e: EventTouch): Btn | undefined {
    const p = this.toGame(e);
    return BUTTONS.find(b => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
  }
  private onTouchStart(e: EventTouch) {
    const b = this.hit(e);
    if (!b) return;
    if (b.id === 'launch' && this.phase === 'add') { this.charging = true; this.power = 0; this.powerDir = 1; this.chargeTouchId = e.getID() ?? -1; }
    else if (b.id === 'start') this.startRound();
    else if (b.id === 'ad') { this.balance += CONFIG.adReward; this.msg = '广告占位，补珠 ' + CONFIG.adReward + ' 颗'; }
    else if (b.id === 'minus') this.minusBet();
    else if (b.id.startsWith('bet') && this.phase !== 'fly') this.addBet(Number(b.id.slice(3)));
  }
  private onTouchMove(e: EventTouch) {
    if (!this.charging || e.getID() !== this.chargeTouchId) return;
    const b = this.hit(e);
    if (!b || b.id !== 'launch') { this.charging = false; this.power = 0; this.msg = '已取消发射，可重新蓄力'; }
  }
  private onTouchEnd(e: EventTouch) {
    if (this.charging && e.getID() === this.chargeTouchId) { this.charging = false; this.fire(); }
  }
  private onTouchCancel() { this.charging = false; this.power = 0; }

  // ---------- 绘制 ----------
  private text(str: string, x: number, y: number, size: number, color: Color, bold = true) {
    let label = this.labels[this.labelIdx];
    if (!label) {
      const n = new Node('L' + this.labelIdx);
      n.addComponent(UITransform);
      label = n.addComponent(Label);
      label.horizontalAlign = Label.HorizontalAlign.CENTER;
      label.verticalAlign = Label.VerticalAlign.CENTER;
      this.node.addChild(n);
      this.labels.push(label);
    }
    this.labelIdx++;
    label.node.active = true;
    label.string = str;
    label.fontSize = size * S;
    label.lineHeight = size * S;
    label.isBold = bold;
    label.color = color;
    label.node.setPosition(X(x), Y(y), 0);
  }
  private rr(x: number, y: number, w: number, h: number, r: number, fill: Color, stroke?: Color, lineWidth = 2) {
    const g = this.g;
    g.fillColor = fill;
    g.roundRect(X(x), Y(y + h), w * S, h * S, r * S);
    g.fill();
    if (stroke) { g.strokeColor = stroke; g.lineWidth = lineWidth * S; g.roundRect(X(x), Y(y + h), w * S, h * S, r * S); g.stroke(); }
  }
  private circle(x: number, y: number, r: number, fill: Color, stroke?: Color, lineWidth = 1) {
    const g = this.g;
    g.fillColor = fill;
    g.circle(X(x), Y(y), r * S);
    g.fill();
    if (stroke) { g.strokeColor = stroke; g.lineWidth = lineWidth * S; g.circle(X(x), Y(y), r * S); g.stroke(); }
  }
  private line(x1: number, y1: number, x2: number, y2: number, color: Color, w: number) {
    const g = this.g;
    g.strokeColor = color; g.lineWidth = w * S;
    g.moveTo(X(x1), Y(y1)); g.lineTo(X(x2), Y(y2)); g.stroke();
  }

  update(dt: number) {
    this.acc += Math.min(0.05, dt);
    while (this.acc >= 1 / 60) { this.stepBall(); this.acc -= 1 / 60; }
    if (this.charging) {
      this.power += this.powerDir * 0.016;
      if (this.power >= 1) { this.power = 1; this.powerDir = -1; }
      if (this.power <= 0) { this.power = 0; this.powerDir = 1; }
    }
    this.draw();
  }

  private draw() {
    const g = this.g;
    g.clear();
    this.labelIdx = 0;
    const now = Date.now();
    const revealed = this.mult !== null && now - this.multAt >= 1200;

    // 背景铺满设计分辨率（SHOW_ALL 下任何屏幕等比不变形）
    g.fillColor = C('#ffd9e8',0);
    g.rect(-360, -640, 720, 1280); g.fill();
    this.rr(0, 0, 440, 760, 0, C('#ffe9f2',0));
    [[60,40,38],[120,24,28],[360,36,42],[410,70,30],[40,720,44],[400,730,48],[220,750,36]].forEach(c=>this.circle(c[0],c[1],c[2],C('#ffffff',120)));
    [[90,90],[330,100],[60,640],[390,630]].forEach(c=>this.text('✦',c[0],c[1],20,C('#ffd23f')));

    this.text('幸运钢珠台', 220, 38, 34, C('#e75480'));
    this.rr(28, 66, 384, 52, 16, C('#ffffff', 217), C('#ffb3c1'), 1.5);
    this.text('弹珠 ' + this.balance + '    投入 ' + this.bet + '    倍数 ' + (revealed ? this.mult!.value + 'x' : '?'), 220, 84, 18, C('#7a1745'));
    this.text(this.phase === 'add' && revealed ? '本局 ' + this.mult!.value + 'x，金色加投、减投1可退，再发射' : this.msg, 220, 106, 14, C('#a05a7a'), false);

    // 钉板
    this.rr(24, 128, 392, 504, 24, C('#ffffff', 150), C('#ffb3c1'), 3);
    this.line(34, 190, 34, 560, C('#e75480'), 5);
    this.line(40, 190, 40, 560, C('#e75480', 90), 2);
    this.pins.forEach((p, i) => {
      this.circle(p.x, p.y, 5.5, C(PIN_COLORS[i % 4]), C('#ffffff', 217), 1);
      this.circle(p.x - 1, p.y - 1, 1.5, C('#ffffff', 230));
    });

    // 奖励口
    for (let i = 0; i < CONFIG.slotCount; i++) {
      const sx = 34 + i * 35.2, on = this.lit.has(i) && revealed, cx = sx + 16;
      this.rr(sx + (on ? -1 : 1), on ? 560 : 566, 32 + (on ? 2 : -2), on ? 52 : 44, 12, C(CANDY[i]), on ? C('#ffffff') : C('#ffffff', 230), on ? 4 : 2);
      if (!on) this.rr(sx + 1, 566, 30, 44, 12, C('#5a2846', 150));
      this.text(on ? this.mult!.value + 'x' : '★', cx, 592, 13, C('#ffffff'));
    }

    // 外圈发射轨道（双轨 + 顶部圆弧，弧线用折线近似）
    const rail = (r: number, color: Color, w: number) => {
      g.strokeColor = color; g.lineWidth = w * S;
      g.moveTo(X(372 + r), Y(618));
      g.lineTo(X(372 + r), Y(176));
      for (let a = 0; a >= -Math.PI / 2; a -= Math.PI / 24) {
        g.lineTo(X(372 + Math.cos(a) * r), Y(176 + Math.sin(a) * r));
      }
      g.stroke();
    };
    rail(20, C('#ffe3ee'), 18);
    rail(11, C('#e75480'), 2);
    rail(29, C('#e75480'), 2);

    // 蓄力条
    if (this.charging) {
      this.rr(34, 150, 20, 400, 9, C('#7a0c2e', 217));
      const col = this.power < 0.6 ? '#37d67a' : this.power < 0.85 ? '#ffd23f' : '#ff4747';
      this.rr(37, 550 - 394 * this.power, 14, 394 * this.power, 7, C(col));
      this.text(Math.round(this.power * 100) + '%', 44, 140, 14, C('#c8102e'));
      this.text('松开发射，滑出按钮取消', 220, 640, 14, C('#c8102e'));
    }

    // 钢珠
    if (this.ball) {
      this.circle(this.ball.x, this.ball.y, this.ball.r, C('#c7d3df'), C('#eaf4ff'), 2);
      this.circle(this.ball.x - 3, this.ball.y - 3, 3.5, C('#ffffff'));
    }

    // 倍数滚动/揭晓弹窗（滚动期间不提前显示倍数与奖励口）
    if (this.phase === 'add' && this.mult && now - this.multAt < 2200) {
      this.rr(130, 300, 180, 92, 20, C('#e75480', 240), C('#ffd23f'), 4);
      const rollVals = [2, 4, 6, 8, 10];
      const showVal = now - this.multAt < 1200 ? rollVals[Math.floor((now - this.multAt) / 90) % 5] : this.mult.value;
      this.text(showVal + 'x', 220, 332, 42, C('#ffffff'));
      this.text(now - this.multAt < 1200 ? '倍数滚动中…' : '奖励口 ' + this.mult.litSlots + ' 个', 220, 368, 17, C('#ffe08a'));
    }
    if (this.result && now < this.resultUntil) {
      this.rr(70, 286, 300, 118, 20, this.result.win ? C('#c8102e', 235) : C('#282d3c', 235), C('#ffd23f'), 4);
      this.text(this.result.text, 220, 328, 44, C('#ffffff'));
      this.text(this.result.sub, 220, 368, 24, C('#ffe08a'));
    }

    // 按钮
    for (const b of BUTTONS) {
      const disabled = (b.id === 'start' && this.phase !== 'bet') || (b.id === 'launch' && this.phase !== 'add')
        || (b.id.startsWith('bet') && this.phase === 'fly') || (b.id === 'minus' && (this.phase === 'fly' || this.bet <= CONFIG.minBet));
      let fill = '#42a5f5';
      if (disabled) fill = '#9aa3ad';
      else if (b.id === 'launch') fill = '#ff5a4e';
      else if (b.id === 'start') fill = '#f2a93b';
      else if (b.id.startsWith('bet') && this.phase === 'add') fill = '#fb8c00';
      this.rr(b.x, b.y, b.w, b.h, 13, C(fill), C('#ffffff'), 2);
      const label = b.id.startsWith('bet') && this.phase === 'add' ? '加投' + b.label : b.label;
      this.text(label, b.x + b.w / 2, b.y + b.h / 2, 16, disabled ? C('#e5e7eb') : C('#ffffff'));
    }

    for (let i = this.labelIdx; i < this.labels.length; i++) this.labels[i].node.active = false;
  }
}
