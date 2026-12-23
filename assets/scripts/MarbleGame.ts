import { _decorator, Component, Graphics, Label, Node, UITransform, Color, view, screen, ResolutionPolicy, input, Input, EventTouch, profiler, resources, SpriteFrame, Sprite, Texture2D, Rect } from 'cc';
const { ccclass } = _decorator;

// 幸运钢珠台 Cocos 版：玩法与数值与微信原生版 game.js/config.js 一致。
// 游戏坐标系沿用原生版 440x760（左上原点），绘制时等比放大到设计分辨率 720x1280，
// 适配交给 Cocos 的 SHOW_ALL，不再手算屏幕留白。
const S = 720 / 440;
const X = (x: number) => (x - 220) * S;
const Y = (y: number) => (380 - y) * S;

const CONFIG = {
  minBet: 5, maxBet: 50, startBalance: 100, adReward: 50, slotCount: 10,
  cardPerCard: 32, // 单局净赢每满 32 颗出一张卡片
  rarities: [ // 卡片稀有度出率（每张独立掷）
    { key: 'common', rate: 0.80 },
    { key: 'rare', rate: 0.15 },
    { key: 'epic', rate: 0.05 },
  ],
  multipliers: [ // weight = 抽取权重：低倍常出、高倍稀有，"经常赢一点、偶尔大赢"的手感
    { value: 2, litSlots: 5, weight: 35 }, { value: 4, litSlots: 3, weight: 25 },
    { value: 6, litSlots: 2, weight: 20 }, { value: 8, litSlots: 1, weight: 12 },
    { value: 10, litSlots: 1, weight: 8 },
  ],
};

interface Ball { x: number; y: number; vx: number; vy: number; r: number; mode: string; angle: number; speed: number; still: number; px: number; py: number; wallT: number; slotIdx: number; slotT: number; sqx: number; sqy: number; sqa0: number; sqa1: number; sqt: number; sqdur: number; }
interface Btn { id: string; label: string; x: number; y: number; w: number; h: number; }

// 猪猪卡全集：8 张一套，出卡时在对应稀有度内随机抽取
const CARD_DEFS: { name: string; rarity: 'common' | 'rare' | 'epic'; hue: string }[] = [
  { name: '粉粉猪', rarity: 'common', hue: '#f9b8d0' },
  { name: '团团猪', rarity: 'common', hue: '#f48fb1' },
  { name: '豆豆猪', rarity: 'common', hue: '#f8a5c2' },
  { name: '嘟嘟猪', rarity: 'common', hue: '#ef9bb8' },
  { name: '胖胖猪', rarity: 'common', hue: '#fbb1cb' },
  { name: '金冠猪', rarity: 'rare', hue: '#f9b8d0' },
  { name: '贵族猪', rarity: 'rare', hue: '#f8a5c2' },
  { name: '星光猪', rarity: 'epic', hue: '#f9b8d0' },
];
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
  private mult: { value: number; litSlots: number; weight: number } | null = null;
  private lit = new Set<number>();
  private ball: Ball | null = null;
  private power = 0;
  private powerDir = 1;
  private charging = false;
  private pressedBtn = '';  // 正在按压的按钮 id（按下视觉反馈）
  private pressedId = -1;   // 按压触点 id（防多触点误清）
  private showCardInfo = false; // 集卡规则浮层开关（点击顶栏卡片徽章）
  private chargeTouchId = -1;
  private msg = '先投入弹珠开局，最低5颗';
  private multAt = 0;
  private result: { win: boolean; text: string; sub: string } | null = null;
  private resultUntil = 0;
  private acc = 0;
  private pins: { x: number; y: number }[] = [];
  private bgLoaded = false;
  private flashSlot = -1;   // 钢珠落入的奖励口
  private flashAt = 0;      // 落口时刻
  private flashWin = false;
  private cards = 0;        // 累计卡片数
  private cardGain = 0;     // 本局获得卡片数
  private cardAt = 0;       // 抽卡演出开始时刻（结算框结束之后）
  private cardFromX = 0;    // 卡片飞出起点 x（奖励口中心）
  private cardsR = { common: 0, rare: 0, epic: 0 };         // 图鉴：按稀有度累计
  private cardInv: number[] = new Array(CARD_DEFS.length).fill(0); // 全集图鉴：每张卡拥有数
  private cardShowId = 0;                                    // 本局演出展示的卡 id（最高稀有度那张）
  private cardGainR = { common: 0, rare: 0, epic: 0 };      // 本局各稀有度张数
  private cardShowR: 'common' | 'rare' | 'epic' = 'common'; // 本局最高稀有度（决定演出规格）
  private audioCtx: any = null; private lastPinSound = 0;

  // ---------- 本地存档（弹珠余额 + 卡片图鉴，刷新/重进不丢） ----------
  private saveKey = 'lucky-marble-save-v1';
  private loadSave() {
    try {
      const wx = (globalThis as any).wx;
      const raw = wx?.getStorageSync ? wx.getStorageSync(this.saveKey) : (globalThis as any).localStorage?.getItem(this.saveKey);
      if (!raw) return;
      const d = typeof raw === 'string' ? JSON.parse(raw) : raw;
      const num = (v: any) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : null);
      const bal = num(d?.balance); if (bal !== null) this.balance = bal;
      const cards = num(d?.cards); if (cards !== null) this.cards = cards;
      if (d?.cardsR) for (const k of ['common', 'rare', 'epic'] as const) { const v = num(d.cardsR[k]); if (v !== null) this.cardsR[k] = v; }
      if (Array.isArray(d?.cardInv)) this.cardInv = CARD_DEFS.map((_, i) => num(d.cardInv[i]) ?? 0);
    } catch (e) { /* 存档损坏时按新档开局，不挡游戏 */ }
  }
  private saveGame() {
    try {
      const data = JSON.stringify({ balance: this.balance, cards: this.cards, cardsR: this.cardsR, cardInv: this.cardInv });
      const wx = (globalThis as any).wx;
      if (wx?.setStorageSync) wx.setStorageSync(this.saveKey, data);
      else (globalThis as any).localStorage?.setItem(this.saveKey, data);
    } catch (e) { /* 存档失败不影响本局 */ }
  }

  // FIXED_WIDTH 下可视宽度恒为 720 设计像素、高度随屏幕比例变化；pad 为上下超出 1280 的部分（游戏坐标单位）
  private visH() { return view.getVisibleSize().height; }
  private padV() { return Math.max(0, (this.visH() - 1280) / S / 2); }

  onLoad() { profiler.hideStats(); this.loadSave();
    // bg.jpg 的导入类型是 texture（没有 spriteFrame 子资源），所以加载 texture 后运行时构造 SpriteFrame
    resources.load('bg/texture', Texture2D, (e, tex) => {
      if (!tex) { console.warn('背景图加载失败', e); return; }
      const sf = new SpriteFrame();
      sf.texture = tex;
      sf.rect = new Rect(0, 0, tex.width, tex.height);
      const n = new Node('bg');
      n.addComponent(UITransform).setContentSize(720, 1280);
      const vs = view.getVisibleSize(), cover = Math.max(vs.width / 720, vs.height / 1280); // 等比 cover 铺满可视区，裁掉超出部分
      n.setScale(cover, cover, 1);
      const sp = n.addComponent(Sprite);
      sp.sizeMode = Sprite.SizeMode.CUSTOM;
      sp.spriteFrame = sf;
      this.node.insertChild(n, 0);
      this.bgLoaded = true;
    });
    // 按屏幕比例选适配策略：竖屏（比例高于 720:1280）适配宽度、横屏/宽屏适配高度，任何比例都不裁切不留黑边
    const ws = screen.windowSize;
    const policy = ws.width / ws.height >= 720 / 1280 ? ResolutionPolicy.FIXED_HEIGHT : ResolutionPolicy.FIXED_WIDTH;
    view.setDesignResolutionSize(720, 1280, policy);
    const gn=new Node('gfx'); gn.addComponent(UITransform); this.node.addChild(gn); this.g = gn.addComponent(Graphics);
    let seed = 7; // 固定种子：每局钉阵布局完全一致（标准钉阵）
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    // 钉阵：规整错排 8 行 × 8 列，顶行 y=202 / 底行 y=538 作为高度边界
    for (let r = 0; r < 8; r++) for (let i = 0; i < 8; i++) {
      const px = 60 + i * 40 + (r % 2 ? 16 : 0) + (rnd() - 0.5) * 6, py = 202 + r * 48;
      this.pins.push({ x: px, y: py });
    }
    const wxAny = (globalThis as any).wx;
    if (wxAny?.onShow) wxAny.onShow(() => this.ensureAudio()); // 切回前台自愈音频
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

  // ---------- 音效与震动（合成音，无音频资源依赖） ----------
  private ensureAudio(): boolean {
    // 中断自愈：closed 直接重建；suspended/interrupted（切后台、来电、锁屏后常见）尝试 resume，失败则重建
    try {
      if (this.audioCtx && this.audioCtx.state === 'closed') this.audioCtx = null;
      if (!this.audioCtx) {
        const wx = (globalThis as any).wx;
        if (wx?.createWebAudioContext) this.audioCtx = wx.createWebAudioContext(); // 微信小游戏
        else { const AC = (globalThis as any).AudioContext || (globalThis as any).webkitAudioContext; if (!AC) return false; this.audioCtx = new AC(); }
        const ctx = this.audioCtx;
        if (ctx.addEventListener) ctx.addEventListener('statechange', () => { if (ctx.state === 'interrupted' || ctx.state === 'suspended') ctx.resume?.().catch?.(() => {}); });
      }
      if (this.audioCtx.state === 'suspended' || this.audioCtx.state === 'interrupted') {
        const r = this.audioCtx.resume?.();
        if (r?.catch) r.catch(() => { this.audioCtx = null; }); // resume 失败：丢弃，下次发声重建
      }
      return !!this.audioCtx;
    } catch (e) { this.audioCtx = null; return false; }
  }
  private tone(freq: number, dur = 0.08, delay = 0, vol = 0.12) {
    try {
      if (!this.ensureAudio()) return;
      const t0 = this.audioCtx.currentTime + delay;
      const o = this.audioCtx.createOscillator(), g = this.audioCtx.createGain();
      o.type = 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      o.connect(g); g.connect(this.audioCtx.destination); o.start(t0); o.stop(t0 + dur);
    } catch (e) { /* 无音频环境时静默 */ }
  }
  private vibrate(ms = 30) { try { const wx = (globalThis as any).wx; if (wx?.vibrateShort) wx.vibrateShort({ type: ms > 50 ? 'heavy' : 'light' }); else if ((globalThis as any).navigator?.vibrate) (globalThis as any).navigator.vibrate(ms); } catch (e) {} }
  private sfxLaunch() { this.tone(520, 0.12); this.tone(780, 0.12, 0.07); this.vibrate(30); }
  private sfxPin() { const now = Date.now(); if (now - this.lastPinSound < 70) return; this.lastPinSound = now; this.tone(900 + Math.random() * 500, 0.04, 0, 0.05); }
  private sfxWin() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.16, i * 0.09, 0.14)); this.vibrate(80); }
  private sfxLose() { this.tone(320, 0.18); this.tone(220, 0.24, 0.12); this.vibrate(50); }
  private sfxCard() { [784, 988, 1318].forEach((f, i) => this.tone(f, 0.18, i * 0.1, 0.13)); this.vibrate(60); }

  // ---------- 玩法（与原生版一致） ----------
  private minusBet() {
    if (this.phase === 'fly' || this.bet <= CONFIG.minBet) return;
    const dec = Math.min(1, this.bet - CONFIG.minBet);
    this.bet -= dec;
    if (this.phase === 'add') { this.balance += dec; this.saveGame(); }
    this.msg = '已减投 ' + dec + ' 颗，当前投入 ' + this.bet + ' 颗';
  }
  private addBet(step: number) {
    const next = Math.min(CONFIG.maxBet, this.bet + step), add = next - this.bet;
    if (this.phase === 'add') {
      if (this.balance < add) { this.msg = '弹珠不够加投'; return; }
      this.balance -= add; this.saveGame();
    }
    this.bet = next;
  }
  private startRound() {
    if (this.phase !== 'bet') return;
    if (this.balance < this.bet) { this.msg = '弹珠不够，看广告补珠'; return; }
    this.balance -= this.bet; this.saveGame(); this.cardGain = 0; // 新局先清上一局卡片数，防残留演出
    let roll = Math.random() * CONFIG.multipliers.reduce((s, m) => s + m.weight, 0); // 按权重抽倍数
    this.mult = CONFIG.multipliers[CONFIG.multipliers.length - 1];
    for (const m of CONFIG.multipliers) { roll -= m.weight; if (roll < 0) { this.mult = m; break; } }
    this.lit = new Set();
    while (this.lit.size < this.mult.litSlots) this.lit.add(Math.floor(Math.random() * CONFIG.slotCount));
    this.phase = 'add';
    this.multAt = Date.now();
    this.msg = '倍数滚动中…';
  }
  private fire() {
    const waiting = this.ball && this.ball.mode === 'wait';
    if (!waiting && this.phase !== 'add') return;
    const vy = -(5.5 + Math.pow(this.power, 1.2) * 12.5);
    if (waiting) { // 等候中的珠子原地再发射，不消耗新弹珠
      this.ball!.vy = vy; this.ball!.vx = 0; this.ball!.y = 600; this.ball!.mode = 'channel';
    } else {
      this.phase = 'fly';
      this.ball = { x: 400, y: 600, vx: 0, vy, r: 10, mode: 'channel', angle: 0, speed: 0, still: 0, px: 400, py: 600, wallT: 0, slotIdx: 0, slotT: 0, sqx: 0, sqy: 0, sqa0: 0, sqa1: 0, sqt: 0, sqdur: 0 };
    }
    this.power = 0;
    this.sfxLaunch();
  }
  private settle() {
    const ball = this.ball!, mult = this.mult!;
    const idx = Math.max(0, Math.min(9, Math.floor((ball.x - 34) / 35.2)));
    if (this.lit.has(idx)) {
      const win = this.bet * mult.value;
      this.balance += win;
      const cardGain = Math.floor((win - this.bet) / CONFIG.cardPerCard); // 按净赢（奖励−投入）每满32颗出一张卡：卡片是大赢专属，小中不出
      this.cards += cardGain;
      this.cardGain = cardGain;
      this.cardGainR = { common: 0, rare: 0, epic: 0 };
      let best: 'common' | 'rare' | 'epic' = 'common';
      const R = CONFIG.rarities;
      for (let i = 0; i < cardGain; i++) { // 每张独立掷稀有度，再在该稀有度内随机挑一张具体卡
        const roll = Math.random();
        let rar: 'common' | 'rare' | 'epic';
        if (roll < R[2].rate) { rar = 'epic'; this.cardGainR.epic++; this.cardsR.epic++; best = 'epic'; }
        else if (roll < R[2].rate + R[1].rate) { rar = 'rare'; this.cardGainR.rare++; this.cardsR.rare++; if (best !== 'epic') best = 'rare'; }
        else { rar = 'common'; this.cardGainR.common++; this.cardsR.common++; }
        const pool: number[] = [];
        CARD_DEFS.forEach((d, ci) => { if (d.rarity === rar) pool.push(ci); });
        const cid = pool[Math.floor(Math.random() * pool.length)];
        this.cardInv[cid]++;
        if (rar === best) this.cardShowId = cid; // 演出展示最高稀有度那张
      }
      this.cardShowR = best;
      this.cardFromX = 34 + idx * 35.2 + 16;
      this.msg = '进奖励口！出珠 ' + win + ' 颗' + (cardGain > 0 ? '，卡片 +' + cardGain : '');
      this.sfxWin(); if (cardGain > 0) setTimeout(() => this.sfxCard(), 2300);
      this.result = { win: true, text: '中奖！', sub: '出珠 ' + win + ' 颗' + (cardGain > 0 ? ' · 卡片 +' + cardGain : '') };
    } else {
      this.cardGain = 0; this.cardGainR = { common: 0, rare: 0, epic: 0 }; // 输局清本局卡片数，防上一局抽卡演出残留重播
      this.sfxLose();
      this.msg = '没进奖励口，本局投入输掉';
      this.result = { win: false, text: '没中奖', sub: '投入 ' + this.bet + ' 颗输掉' };
    }
    this.resultUntil = Math.max(Date.now(), this.multAt + 2600) + 2200; // 排在倍数弹窗完全消失之后，保留完整展示窗口
    if (this.cardGain > 0) this.cardAt = this.resultUntil; // 抽卡演出排在结算框完全结束之后
    this.ball = null; this.phase = 'bet'; this.bet = CONFIG.minBet; this.mult = null; this.lit.clear(); this.saveGame();
  }
  private stepBall() {
    const ball = this.ball;
    if (!ball) return;
    const dt = 1;
    if (ball.mode === 'wait') return; // 原地等候：不参与物理
    if (ball.mode === 'channel') {
      ball.y += ball.vy * dt; ball.vy += 0.08 * dt;
      if (ball.vy > 6) ball.vy = 6; // 滑回时受轨道摩擦限制，缓慢下滑而非自由落体
      if (ball.y <= 176) { ball.mode = 'arc'; ball.angle = 0; ball.speed = Math.max(2.2, Math.abs(ball.vy)); }
      else if (ball.vy >= 0 && ball.y >= 600) { // 力度不足：滑回发射口原地等候，待玩家再次发射（不消耗弹珠）
        ball.x = 400; ball.y = 600; ball.vx = 0; ball.vy = 0; ball.still = 0; ball.mode = 'wait';
        this.msg = '力量太小滑回来了，蓄到 30% 以上再松手'; // 临界约 28%，提示留余量；不扣弹珠可原地重发
      }
      return;
    }
    if (ball.mode === 'arc') {
      ball.speed = Math.max(1.8, ball.speed - 0.025 * dt);
      ball.angle -= Math.min(0.14, ball.speed / 28) * dt; // 弯道限速：强力珠也从容滑过弯道（≥11帧），出弯恢复原速不损能量
      if (ball.angle <= -Math.PI / 2) { ball.x = 372; ball.y = 148; ball.mode = 'exit'; ball.vx = -Math.min(11, Math.max(2.6, ball.speed)); ball.vy = 0; } // 出弯限速11防加速感；横速下限2.6离开右缘窄带
      else { ball.x = 372 + Math.cos(ball.angle) * 28; ball.y = 176 + Math.sin(ball.angle) * 28; }
      return;
    }
    if (ball.mode === 'exit') {
      ball.x += ball.vx * dt; ball.vy += 0.18 * dt; ball.y += ball.vy * dt;
      if (ball.x < 352) ball.mode = 'drop';
      else if (ball.y > 578) this.enterSlot(ball); // 弱力发射沿右缘下滑：按落口结算，不再漏出屏幕
      return;
    }
    if (ball.mode === 'slot') { this.stepSlot(ball); return; }
    if (ball.mode === 'squeeze') {
      // 沿钉面圆弧滑出夹缝：位置连续，不瞬移
      ball.sqt++;
      const t = Math.min(1, ball.sqt / ball.sqdur), e = t * t * (3 - 2 * t);
      const a = ball.sqa0 + (ball.sqa1 - ball.sqa0) * e;
      ball.x = ball.sqx + Math.cos(a) * 15.5; ball.y = ball.sqy + Math.sin(a) * 15.5;
      if (t >= 1) { ball.mode = 'drop'; ball.vx = ball.sqx < 200 ? 1.8 : -1.8; ball.vy = Math.max(ball.vy, 1.2); }
      return;
    }
    for (let k = 0; k < 6; k++) {
      // 子步限速11：每子步最多走1.83，远小于碰撞半径15.5，不会跳过钉子
      const sp0 = Math.hypot(ball.vx, ball.vy);
      if (sp0 > 11) { ball.vx *= 11 / sp0; ball.vy *= 11 / sp0; }
      ball.vy += 0.03 * dt; ball.vx *= 0.9995; ball.vy *= 0.9995;
      ball.x += ball.vx * dt / 6; ball.y += ball.vy * dt / 6;
      if (ball.x >= 379 && ball.y > 180) { ball.vx = Math.min(ball.vx, -1.5); } // 右墙引导防垂直直落进10号口
      // 统一碰撞：所有钉都位置推出+反弹，墙与钉迭代求解，防贴墙穿钉/夹死
      for (let iter = 0; iter < 3; iter++) {
        if (ball.x < 52) { ball.x = 52; if (ball.vx < 0) ball.vx = -ball.vx * 0.5; }
        if (ball.x > 380 && ball.y > 180) { ball.x = 380; if (ball.vx > 0) ball.vx = -ball.vx * 0.5; }
        if (ball.y < 158) { ball.y = 158; if (ball.vy < 0) ball.vy = -ball.vy * 0.55; }
        for (const p of this.pins) {
          let dx = ball.x - p.x, dy = ball.y - p.y;
          let d = Math.hypot(dx, dy);
          if (d >= 15.5) continue;
          if (d === 0) { dx = 0; dy = -1; d = 1; }
          const nx = dx / d, ny = dy / d;
          ball.x = p.x + nx * 15.5; ball.y = p.y + ny * 15.5; // 推出到碰撞环
          // 推出后贴墙（阈值比墙线放宽2px：环缘蹭踏带的推出点常差零点几px不满足墙线，会形成墙+钉环悬停搁浅）
          if (ball.x < 54 || ball.x > 378) {
            // 墙钉夹缝过不去：沿钉面圆弧滑到台内侧（连续运动防瞬移跳变），防楔死/穿钉
            const left = ball.x < 54; // 与放宽阈值一致，否则52~54会被误判右墙瞬移
            ball.sqx = p.x; ball.sqy = p.y;
            const wx = left ? 52 : 380;
            const wy = p.y + (dy >= 0 ? 1 : -1) * Math.sqrt(Math.max(0, 15.5 * 15.5 - (wx - p.x) * (wx - p.x)));
            ball.x = wx; ball.y = wy; // 起点取贴墙环上最近点，跳变最小
            ball.sqa0 = Math.atan2(wy - p.y, wx - p.x);
            // 终点为台内侧环面，绕行方向选来侧（上方来绕顶，下方来绕底）
            let end = left ? 0 : Math.PI;
            if (dy < 0) { while (end > ball.sqa0) end -= Math.PI * 2; }
            else { while (end < ball.sqa0) end += Math.PI * 2; }
            ball.sqa1 = end; ball.sqt = 0;
            ball.sqdur = Math.max(6, Math.round(Math.abs(end - ball.sqa0) * 15.5 / 3));
            ball.mode = 'squeeze';
          }
          const dot = ball.vx * nx + ball.vy * ny;
          if (dot < 0) {
            ball.vx -= 1.5 * dot * nx; ball.vy -= 1.5 * dot * ny;
            const tx = -ny, ty = nx, tan = ball.vx * tx + ball.vy * ty;
            ball.vx -= tan * 0.06 * tx; ball.vy -= tan * 0.06 * ty;
            if (iter === 0) { ball.vx += (Math.random() - 0.5) * 0.3; this.sfxPin(); }
          }
          if (Math.abs(ball.vx) < 0.6 && ball.y < p.y - 6) ball.vx += (ball.x <= p.x ? -1 : 1) * 0.12; // 骑钉顶滚落
        }
      }
    }
    if (ball.mode === 'squeeze') { ball.px = ball.x; ball.py = ball.y; return; }
    if (ball.x < 52) { ball.x = 52; ball.vx = Math.abs(ball.vx) * 0.5; }
    if (ball.x > 380) { ball.x = 380; ball.vx = -Math.abs(ball.vx) * 0.5; }
    const moved = Math.hypot(ball.x - ball.px, ball.y - ball.py);
    ball.still = (moved < 0.4 || Math.hypot(ball.vx, ball.vy) < 0.8) ? ball.still + 1 : 0;
    ball.px = ball.x; ball.py = ball.y;
    if (ball.still > 25) { ball.vx = ball.x < 196 ? 1.2 : -1.2; ball.vy = Math.max(ball.vy, 1.5); ball.still = 0; }
    // 兜底：贴墙且真的几乎不动（moved 排除正常下滑/蹭行）时，渐进向台内推离并保底下落速度
    if ((ball.x > 355 || ball.x < 59) && moved < 0.5) {
      if (ball.wallT < 99) ball.wallT++;
      if (ball.wallT > 14) { ball.vx += (ball.x > 355 ? -1 : 1) * 0.4; ball.vy = Math.max(ball.vy, 1.4); }
    } else ball.wallT = 0;
    const sp = Math.hypot(ball.vx, ball.vy);
    if (sp > 11) { ball.vx *= 11 / sp; ball.vy *= 11 / sp; }
    if (ball.y > 578) this.enterSlot(ball);
  }

  // ---------- 落口动画：钢珠吸附滚进口子、下沉淡出，口子高亮后再弹结果 ----------
  private enterSlot(ball: Ball) {
    const idx = Math.max(0, Math.min(9, Math.floor((ball.x - 34) / 35.2)));
    ball.mode = 'slot'; ball.slotIdx = idx; ball.slotT = 0;
    this.flashSlot = idx; this.flashAt = Date.now(); this.flashWin = this.lit.has(idx);
  }
  private stepSlot(ball: Ball) {
    ball.slotT++;
    const cx = 34 + ball.slotIdx * 35.2 + 16;
    ball.x += (cx - ball.x) * 0.18; // 吸附到口子中心
    if (ball.y < 596) { ball.vy += 0.12; ball.y = Math.min(ball.y + ball.vy, 596); }
    if (ball.slotT > 27) this.settle(); // 下沉约 0.45s 后再弹结果
  }

  // ---------- 触摸 ----------
  private toGame(e: EventTouch) {
    const loc = e.getUILocation(); // 屏幕坐标，原点左下
    const vs = view.getVisibleSize(); // 可视区随屏幕比例变化，不能写死 720x1280
    return { x: 220 + (loc.x - vs.width / 2) / S, y: 380 - (loc.y - vs.height / 2) / S };
  }
  private hit(e: EventTouch): Btn | undefined {
    const p = this.toGame(e), pad = this.padV();
    return BUTTONS.find(b => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y + pad && p.y <= b.y + b.h + pad);
  }
  private onTouchStart(e: EventTouch) {
    const p = this.toGame(e), pad0 = this.padV();
    const now = Date.now();
    const showDur = this.cardShowR === 'epic' ? 2800 : this.cardShowR === 'rare' ? 2200 : 900;
    if (this.cardGain > 0 && now >= this.cardAt - 2200 && now < this.cardAt + showDur) return; // 结算框（cardAt 前 2.2s）+ 抽卡演出全程模态：吞掉一切点击
    if (this.showCardInfo) { // 图鉴为模态：点面板内保持浏览（吞掉点击）；点面板外或徽章关闭
      if (p.x >= 48 && p.x <= 392 && p.y >= 280 - pad0 && p.y <= 570 - pad0) { this.pressedBtn = ''; this.pressedId = -1; return; }
      this.showCardInfo = false;
      this.pressedBtn = ''; this.pressedId = -1;
      return;
    }
    if (p.x >= 314 && p.x <= 398 && p.y >= 69 - pad0 && p.y <= 99 - pad0) { // 卡片徽章：开关集卡规则浮层
      this.showCardInfo = !this.showCardInfo;
      this.pressedBtn = ''; this.pressedId = -1;
      return;
    }
    const b = this.hit(e);
    if (!b) return;
    this.pressedBtn = b.id;
    this.pressedId = e.getID() ?? -1;
    if (b.id === 'launch' && (this.phase === 'add' || this.ball?.mode === 'wait')) { this.charging = true; this.power = 0; this.powerDir = 1; this.chargeTouchId = e.getID() ?? -1; }
    else if (b.id === 'start') this.startRound();
    else if (b.id === 'ad') { this.balance += CONFIG.adReward; this.saveGame(); this.msg = '广告占位，补珠 ' + CONFIG.adReward + ' 颗'; }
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
    if (e.getID() === this.pressedId) this.pressedBtn = '';
  }
  private onTouchCancel(e: EventTouch) {
    this.charging = false; this.power = 0;
    if (!e || e.getID() === this.pressedId) this.pressedBtn = '';
  }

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
    g.circle(X(x), Y(y), r * S);    g.fill();
    if (stroke) { g.strokeColor = stroke; g.lineWidth = lineWidth * S; g.circle(X(x), Y(y), r * S); g.stroke(); }
  }
  // 奖励卡片：普通(白底粉边)/稀有(金底金边+金冠)/史诗(紫底紫金边+金冠+星光)，n>0 时显示 ×n
  private drawCard(x: number, y: number, sc: number, alpha: number, rarity: 'common' | 'rare' | 'epic', n: number, cid = -1) {
    const g = this.g;
    const w = 46 * sc, h = 62 * sc;
    const base = rarity === 'common' ? '#fff8f0' : rarity === 'rare' ? '#fff3cf' : '#f6ecff';
    const edge = rarity === 'common' ? '#f5aec9' : rarity === 'rare' ? '#ffb300' : '#c95fd0';
    const hue = cid >= 0 ? CARD_DEFS[cid].hue : '#f9b8d0'; // 有卡 id 时用该卡专属色
    if (rarity === 'epic') this.rr(x - w / 2 - 4 * sc, y - h / 2 - 4 * sc, w + 8 * sc, h + 8 * sc, 11 * sc, C('#ffd23f', 0), C('#ffd23f', alpha), 3); // 史诗外光环
    this.rr(x - w / 2, y - h / 2, w, h, 8 * sc, C(base, alpha), C(edge, alpha), 3);
    this.circle(x, y + 12 * sc, 9.5 * sc, C(hue, alpha), C('#c76b95', alpha), 1.5); // 猪鼻
    for (const s of [-1, 1]) {
      this.circle(x + s * 3.2 * sc, y + 12 * sc, 1.6 * sc, C('#c76b95', alpha));           // 鼻孔
      this.circle(x + s * 8.5 * sc, y + 21 * sc, 2.1 * sc, C('#3a2430', alpha));           // 眼睛
      this.circle(x + s * 14 * sc, y + 13 * sc, 3 * sc, C(hue, alpha * 0.45));             // 腮红
    }
    if (rarity !== 'common') { // 稀有/史诗：金冠
      const cy = y + 28 * sc;
      g.fillColor = C('#ffb300', alpha);
      g.moveTo(X(x - 9 * sc), Y(cy)); g.lineTo(X(x - 9 * sc), Y(cy - 7 * sc)); g.lineTo(X(x - 4.5 * sc), Y(cy - 3 * sc)); g.lineTo(X(x), Y(cy - 9 * sc)); g.lineTo(X(x + 4.5 * sc), Y(cy - 3 * sc)); g.lineTo(X(x + 9 * sc), Y(cy - 7 * sc)); g.lineTo(X(x + 9 * sc), Y(cy)); g.close();
      g.fill();
      if (rarity === 'epic') { // 史诗：卡顶星光点缀
        this.circle(x, y - 24 * sc, 3.2 * sc, C('#ffd23f', alpha));
        this.circle(x - 13 * sc, y - 20 * sc, 1.8 * sc, C('#e75480', alpha));
        this.circle(x + 13 * sc, y - 20 * sc, 1.8 * sc, C('#9b6ef3', alpha));
      }
    }
    if (n > 0) this.text('×' + n, x, y - 13 * sc, 20 * sc, C(rarity === 'common' ? '#c8102e' : rarity === 'rare' ? '#b8860b' : '#8e24aa', alpha));
  }
  private line(x1: number, y1: number, x2: number, y2: number, color: Color, w: number) {
    const g = this.g;
    g.strokeColor = color; g.lineWidth = w * S;
    g.moveTo(X(x1), Y(y1)); g.lineTo(X(x2), Y(y2)); g.stroke();
  }
  // 小猪珠：耳朵 → 头 → 腮红 → 鼻吻 → 眼睛，全部随落口缩放/淡出
  private drawPig(x: number, y: number, sc: number, alpha: number) {
    const g = this.g;
    g.fillColor = C('#f48fb1', alpha);
    for (const s of [-1, 1]) {
      g.moveTo(X(x + s * 2.5 * sc), Y(y - 7.5 * sc));
      g.lineTo(X(x + s * 8.5 * sc), Y(y - 12 * sc));
      g.lineTo(X(x + s * 8 * sc), Y(y - 3.5 * sc));
      g.close();
      g.fill();
    }
    this.circle(x, y, 10 * sc, C('#f9b8d0', alpha), C('#e78fb8', alpha), 1.5);
    this.circle(x - 6.5 * sc, y + 3.5 * sc, 2 * sc, C('#f27ba9', Math.round(alpha * 0.55)));
    this.circle(x + 6.5 * sc, y + 3.5 * sc, 2 * sc, C('#f27ba9', Math.round(alpha * 0.55)));
    this.rr(x - 3 * sc, y + 0.8 * sc, 6 * sc, 4.6 * sc, 2.3 * sc, C('#f48fb1', alpha));
    this.circle(x - 1.6 * sc, y + 3.1 * sc, 0.8 * sc, C('#d16b9a', alpha));
    this.circle(x + 1.6 * sc, y + 3.1 * sc, 0.8 * sc, C('#d16b9a', alpha));
    this.circle(x - 4.2 * sc, y - 2 * sc, 1.4 * sc, C('#4a2b3a', alpha));
    this.circle(x + 4.2 * sc, y - 2 * sc, 1.4 * sc, C('#4a2b3a', alpha));
    this.circle(x - 3.7 * sc, y - 2.6 * sc, 0.5 * sc, C('#ffffff', alpha));
    this.circle(x + 4.7 * sc, y - 2.6 * sc, 0.5 * sc, C('#ffffff', alpha));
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

    const pad = this.padV(); // 全面屏上下多出的区域：顶部 HUD 上移、底部按钮下移
    // 背景/底板铺满可视区；加载成功后底板半透明，让 bg.jpg 透出，失败则保持纯色兜底
    const vs = view.getVisibleSize();
    g.fillColor = this.bgLoaded ? C('#ffd9e8', 0) : C('#ffd9e8');
    g.rect(-vs.width / 2, -vs.height / 2, vs.width, vs.height); g.fill();
    // 背景：有插画背景图时完全透出（渐变/光斑只作为无图兜底，叠在图上会发脏）
    if (!this.bgLoaded) {
      const bN = 12, bH = 810 / bN;
      for (let i = 0; i < bN; i++) {
        const p = i / (bN - 1), from = p < 0.5 ? '#ffd3e6' : '#ffe9f2', to = p < 0.5 ? '#ffe9f2' : '#fff6ea', q = p < 0.5 ? p * 2 : (p - 0.5) * 2;
        const c = C(from), c2 = C(to);
        c.r = Math.round(c.r + (c2.r - c.r) * q); c.g = Math.round(c.g + (c2.g - c.g) * q); c.b = Math.round(c.b + (c2.b - c.b) * q);
        this.rr(0, -30 + bH * i, 440, bH + 1, 0, c);
      }
      const boke: [number, number, number, number][] = [[70, 620, 60, 26], [350, 118, 46, 20], [30, 300, 34, 16], [410, 480, 40, 18], [220, 706, 70, 14]];
      for (const [bx, by, br, baa] of boke) this.circle(bx, by, br, C('#ffffff', baa));
      [[90, 90], [330, 100], [60, 640], [390, 630]].forEach(c => this.text('✦', c[0], c[1], 20, C('#ffd23f', 200)));
    }

    this.text('幸运钢珠台', 222, 36 - pad, 34, C('#c9477a', 110)); // 标题投影
    this.text('幸运钢珠台', 220, 38 - pad, 34, C('#e75480'));
    this.rr(31, 59 - pad, 384, 44, 16, C('#b3547e', 60)); // HUD 条投影
    this.rr(28, 62 - pad, 384, 44, 16, C('#ffffff', 235), C('#f5aec9'), 2);
    const stats: [string, string, string][] = [ // 顶栏信息徽章化：标签 / 值 / 底色
      ['弹珠', String(this.balance), '#fce4ec'],
      ['投入', String(this.bet), '#fff3e0'],
      ['倍数', revealed ? this.mult!.value + 'x' : '?', '#e8f5e9'],
      ['卡片', String(this.cards), '#fff8e1'],
    ];
    stats.forEach((s, i) => {
      const bx = 38 + i * 92, cy = 84 - pad;
      this.rr(bx, cy - 15, 84, 30, 9, C(s[2]));
      this.text(s[0], bx + 42, cy + 6, 10, C('#a05a7a'), false);
      this.text(s[1], bx + 42, cy - 7, 15, C('#7a1745'));
      if (i === 3) { // 卡片徽章右上角 ? 提示可点击
        this.circle(bx + 76, cy + 8, 7, C('#ffb300'), C('#ffffff'), 1.5);
        this.text('?', bx + 76, cy + 8, 10, C('#ffffff'));
      }
    });
    this.text(this.phase === 'add' && revealed ? '本局 ' + this.mult!.value + 'x，金色加投、减投1可退，再发射' : this.msg, 220, 115 - pad, 14, C('#a05a7a'), false);

    // 钉板
    this.rr(28, 124, 392, 504, 24, C('#b3547e', 55)); // 面板投影
    this.rr(24, 128, 392, 504, 24, C('#ffffff', 205), C('#f5aec9'), 2.5);
    // 左侧挡板：糖果拐棍纹立柱（白底 + 粉斜纹 + 金色端帽），对齐物理墙位（球面贴墙 x=42）；右侧以太空轨道收边，不画墙
    for (const wx of [42]) {
      this.rr(wx - 4, 192, 8, 364, 4, C('#ffffff', 240), C('#f5aec9'), 1.5);
      for (let y = 200; y < 552; y += 13) this.line(wx - 3.5, y + 5, wx + 3.5, y - 5, C('#ff8fb3'), 3);
      this.circle(wx, 192, 4.5, C('#ffd23f'), C('#ffffff', 200), 1);
      this.circle(wx, 556, 4.5, C('#ffd23f'), C('#ffffff', 200), 1);
    }
    this.pins.forEach((p, i) => {
      this.circle(p.x, p.y, 5.5, C(PIN_COLORS[i % 4]), C('#ffffff', 217), 1);
      this.circle(p.x - 1, p.y - 1, 1.5, C('#ffffff', 230));
    });

    // 奖励口：奶油台面 + 统一深色口袋 + 糖果立柱
    this.rr(33, 557, 386, 66, 14, C('#b3547e', 40)); // 台面投影
    this.rr(30, 554, 386, 66, 14, C('#fff0f5'), C('#f5aec9'), 2);
    for (let i = 1; i < CONFIG.slotCount; i++) { // 口袋间糖果立柱
      this.rr(34 + i * 35.2 - 3.1, 558, 3, 52, 1.5, C('#f5aec9'), C('#ffffff', 110), 1);
    }
    for (let i = 0; i < CONFIG.slotCount; i++) {
      const sx = 34 + i * 35.2, on = this.lit.has(i) && revealed, cx = sx + 16;
      this.rr(sx + 2, 560, 28, 48, 10, C('#3d1830', 235), C('#ffffff', 70), 1.5); // 统一口袋内芯
      this.rr(sx + 4, 600, 24, 6, 3, C('#ffffff', 36)); // 口袋底部反光
      if (on) {
        const pulse = 0.5 + 0.5 * Math.sin(now / 170 + i);
        this.rr(sx + 4, 562, 24, 44, 8, C(CANDY[i], Math.round(120 + 60 * pulse))); // 糖果内芯光
        this.rr(sx + 2, 560, 28, 48, 10, C('#ffffff', 0), C('#ffd23f', Math.round(150 + 90 * pulse)), 3); // 金框呼吸
        this.rr(sx + 4, 576, 24, 16, 8, C('#ffd23f'), C('#ffffff', 200), 1.5); // 口内倍数胶囊
        this.text(this.mult!.value + 'x', cx, 584, 11, C('#7a4500'));
      } else {
        this.circle(cx, 592, 3, C('#ffffff', revealed ? 50 : 80)); // 指示灯：揭晓后熄灭
      }
    }

    // 落口特效：落入的口子高亮 + 扩散波纹（中奖金色+星光，未中灰白）
    if (this.flashSlot >= 0) {
      const life = this.flashWin ? 1100 : 700; // 未中奖更短促，手感差异更明显
      const ft = now - this.flashAt;
      if (ft > life) this.flashSlot = -1;
      else {
        const sx = 34 + this.flashSlot * 35.2, cx = sx + 16, t = ft / life;
        if (this.flashWin) {
          const ringR = 10 + 30 * t, ringA = Math.round(200 * (1 - t));
          this.rr(sx - 2, 554, 36, 62, 14, C('#ffd23f', Math.round(130 * (1 - t))), C('#ffffff', ringA), 3);
          this.circle(cx, 588, ringR, C('#ffd23f', 0), C('#ffd23f', ringA), 3);
          for (let k = 0; k < 5; k++) {
            const a = Math.round(255 * Math.max(0, 1 - t * 1.2));
            this.circle(cx - 12 + k * 6, 570 - t * 90 - (k % 2) * 14, 2.5, k % 2 ? C('#ffd23f', a) : C('#ffffff', a));
          }
        } else {
          // 未中奖：冷灰调"落空"——口子蒙灰、波纹向内收缩、灰点下坠，与金色庆祝完全区分
          this.rr(sx - 2, 554, 36, 62, 14, C('#8d99ae', Math.round(150 * (1 - t))));
          this.circle(cx, 588, 34 - 22 * t, C('#8d99ae', 0), C('#8d99ae', Math.round(170 * (1 - t))), 2);
          const da = Math.round(180 * Math.max(0, 1 - t * 1.4));
          this.circle(cx - 7, 574 + t * 46, 2, C('#8d99ae', da));
          this.circle(cx + 8, 566 + t * 60, 1.5, C('#a5afc2', da));
        }
      }
    }

    // 外圈发射轨道：底带连直道与弯轨一体（全程等宽），轨线连续，风格上下一致
    g.fillColor = C('#ffffff'); // 糖果白底
    g.moveTo(X(390), Y(618));
    g.lineTo(X(390), Y(176));
    for (let a = 0; a >= -Math.PI / 2; a -= Math.PI / 72) g.lineTo(X(372 + Math.cos(a) * 18), Y(176 + Math.sin(a) * 18));
    g.lineTo(X(372), Y(138)); // 弯轨末端平头封口
    for (let a = -Math.PI / 2; a <= 0; a += Math.PI / 72) g.lineTo(X(372 + Math.cos(a) * 38), Y(176 + Math.sin(a) * 38));
    g.lineTo(X(410), Y(618));
    g.close(); g.fill();
    g.strokeColor = C('#f0a0bf'); g.lineWidth = 2.5 * S; g.stroke(); // 外缘描边：轨道轮廓更清晰
    // 直道拐棍糖斜纹（与左立柱同款）+ 弯轨粉白旋转扇纹 + 轨道末端金色端帽
    g.strokeColor = C('#ff8fb3'); g.lineWidth = 3 * S;
    for (let y = 614; y > 212; y -= 13) { g.moveTo(X(390), Y(y + 5)); g.lineTo(X(410), Y(y - 5)); g.stroke(); }
    const wedge = (a0: number, a1: number, col: string) => {
      g.fillColor = C(col);
      g.moveTo(X(372 + Math.cos(a0) * 38), Y(176 + Math.sin(a0) * 38));
      for (let a = a0; a >= a1; a -= Math.PI / 72) g.lineTo(X(372 + Math.cos(a) * 38), Y(176 + Math.sin(a) * 38));
      for (let a = a1; a <= a0; a += Math.PI / 72) g.lineTo(X(372 + Math.cos(a) * 18), Y(176 + Math.sin(a) * 18));
      g.close(); g.fill();
    };
    for (let k = 0; k < 8; k++) wedge(-k * Math.PI / 16, -(k + 1) * Math.PI / 16, k % 2 ? '#ffffff' : '#ff8fb3');
    g.strokeColor = C('#ffffff', 170); g.lineWidth = 1.2 * S; // 扇面分界径向白线：细密风车格纹
    for (let k = 0; k <= 8; k++) { const a = -k * Math.PI / 16; g.moveTo(X(372 + Math.cos(a) * 18), Y(176 + Math.sin(a) * 18)); g.lineTo(X(372 + Math.cos(a) * 38), Y(176 + Math.sin(a) * 38)); g.stroke(); }
    // 弯轨末端自然收尾：白描边勾勒封口，不再加任何金色元素（避免在弯轨口形成歧义色块）
    // 中央虚线全程导视（直道 + 弯轨）
    g.strokeColor = C('#ff8fb3', 140); g.lineWidth = 1.5 * S;
    for (let y = 600; y > 186; y -= 15) { g.moveTo(X(400), Y(y)); g.lineTo(X(400), Y(y - 7)); }
    for (let a = 0; a >= -Math.PI / 2 + Math.PI / 36; a -= Math.PI / 12) {
      const a1 = Math.max(a - Math.PI / 24, -Math.PI / 2);
      g.moveTo(X(372 + Math.cos(a) * 28), Y(176 + Math.sin(a) * 28));
      g.lineTo(X(372 + Math.cos(a1) * 28), Y(176 + Math.sin(a1) * 28));
    }
    g.stroke();
    // 出口指示：带杆实心箭头指向左（球出弯飞行方向）
    g.fillColor = C('#e75480');
    g.moveTo(X(340), Y(143)); g.lineTo(X(352), Y(136)); g.lineTo(X(350.5), Y(140.5)); g.lineTo(X(364), Y(140.5)); g.lineTo(X(364), Y(145.5)); g.lineTo(X(350.5), Y(145.5)); g.lineTo(X(352), Y(150)); g.close();
    g.fill();
    g.strokeColor = C('#ffffff', 210); g.lineWidth = 1.2 * S;
    g.moveTo(X(340), Y(143)); g.lineTo(X(352), Y(136)); g.lineTo(X(350.5), Y(140.5)); g.lineTo(X(364), Y(140.5)); g.lineTo(X(364), Y(145.5)); g.lineTo(X(350.5), Y(145.5)); g.lineTo(X(352), Y(150)); g.close();
    g.stroke();

    // 蓄力条：糖果温度计（奶油白轨 + 粉色能量梯度 + 百分比徽章 + 提示胶囊）
    if (this.charging) {
      const col = this.power < 0.6 ? '#ffb3c1' : this.power < 0.85 ? '#ff6d93' : '#e4396f';
      this.rr(34, 150, 20, 400, 10, C('#fff0f5'), C('#f5aec9'), 2);
      for (const t of [0.25, 0.5, 0.75]) this.line(36, 156 + 394 * t, 52, 156 + 394 * t, C('#f5aec9', 120), 1);
      this.rr(37, 550 - 394 * this.power, 14, 394 * this.power, 7, C(col), C('#ffffff', 190), 1.5);
      this.circle(44, 550 - 394 * this.power, 8, C(col, 90)); // 顶端光晕
      this.rr(58, 138, 44, 22, 11, C('#ffffff', 245), C('#f5aec9'), 2);
      this.text(Math.round(this.power * 100) + '%', 80, 149, 13, C('#c2185b'));
      this.line(34, 550 - 394 * 0.3, 54, 550 - 394 * 0.3, C('#e4396f'), 2.5); // 30% 临界线：低于此线大概率滑回
      this.rr(118, 629, 204, 19, 9, C('#ffffff', 235), C('#f5aec9'), 1.5);
      this.text(this.power < 0.3 ? '力量不够，会滑回来' : '松开发射，滑出按钮取消', 220, 640, 12, C('#c2185b'), false);
    }

    // 小猪珠（落口时下沉并淡出）
    if (this.ball) {
      const b = this.ball;
      let alpha = 255, sc = 1;
      if (b.mode === 'slot') {
        const t = Math.min(1, Math.max(0, (b.slotT - 8) / 19));
        alpha = Math.round(255 * (1 - t));
        sc = 1 - 0.5 * t;
      }
      this.drawPig(b.x, b.y, sc, alpha);
    } else {
      // 无球时发射口默认候珠（轻微呼吸浮动，表示已装填等候）
      this.drawPig(400, 600 + Math.sin(now / 500) * 1.5, 1, 255);
    }

    // 倍数弹窗：弹入回弹 → 竖向滚轮 → 揭晓金光+彩点礼花 → 淡出（奶油白糖果卡片）
    if (this.phase === 'add' && this.mult) {
      const t = now - this.multAt, T_ROLL = 1200, T_OUT = 2600;
      if (t < T_OUT) {
        let sc = 1, al = 255;
        if (t < 280) { const p = t / 280; sc = 0.55 + 0.45 * (1 - Math.pow(1 - p, 3)) + 0.12 * Math.sin(p * Math.PI); }
        else if (t > T_OUT - 300) { const p = (t - (T_OUT - 300)) / 300; sc = 1 - 0.25 * p; al = Math.round(255 * (1 - p)); }
        const cx0 = 220, cy0 = 346, bw = 300 * sc, bh = 112 * sc;
        const rt = t - T_ROLL, reveal = rt >= 0, flash = reveal ? Math.max(0, 1 - rt / 220) : 0;

        // 揭晓瞬间：扩散金环 + 八向放射线
        if (reveal && rt < 480) {
          const p = rt / 480, a1 = Math.round(180 * (1 - p));
          this.circle(cx0, cy0, 24 + 150 * p, C('#ffd23f', 0), C('#ffd23f', a1), 3);
          for (let k = 0; k < 8; k++) {
            const ang = k * Math.PI / 4 + Math.PI / 8, r0 = 34, r1 = 68 + 60 * p;
            this.line(cx0 + Math.cos(ang) * r0, cy0 + Math.sin(ang) * r0, cx0 + Math.cos(ang) * r1, cy0 + Math.sin(ang) * r1, C('#ffd23f', Math.round(160 * (1 - p))), 2);
          }
        }
        // 彩点礼花：12 颗糖果色圆点炸开带下坠
        if (reveal && rt < 700) {
          const p = rt / 700, e = 1 - Math.pow(1 - p, 2);
          const cols = ['#ff6d93', '#ffd23f', '#6bcb77', '#9b5de5', '#ffb3c1'];
          for (let k = 0; k < 12; k++) {
            const ang = k * Math.PI / 6 + 0.3, r = 26 + 95 * e;
            this.circle(cx0 + Math.cos(ang) * r, cy0 + Math.sin(ang) * r - 55 * p * p, 4.5 - 2 * p, C(cols[k % 5], Math.round(255 * (1 - p))));
          }
        }

        // 卡片本体（奶油白 + 滚动粉边/揭晓金边 + 白闪）
        this.rr(cx0 - bw / 2 + 5, cy0 - bh / 2 - 5, bw, bh, 24 * sc, C('#8f2350', 70));
        this.rr(cx0 - bw / 2, cy0 - bh / 2, bw, bh, 24 * sc, C('#fffdf5', al), flash > 0 ? C('#ffffff', al) : reveal ? C('#ffd23f', al) : C('#f5aec9', al), reveal ? 3.5 : 2.5);
        if (flash > 0) this.rr(cx0 - bw / 2 + 3, cy0 - bh / 2 + 3, bw - 6, bh - 6, 21 * sc, C('#ffd23f', Math.round(90 * flash)));

        const numY = cy0 + 6;
        if (!reveal) {
          // 竖向滚轮：数字连续上移循环，居中清晰、上下渐隐
          const iv = 80 + 220 * Math.min(1, t / T_ROLL);
          const tick = Math.floor(t / iv), frac = (t % iv) / iv;
          const rollVals = [2, 4, 6, 8, 10];
          const cells: [number, number][] = [[rollVals[(tick + 4) % 5], -1], [rollVals[tick % 5], 0], [rollVals[(tick + 1) % 5], 1]];
          cells.forEach(([v, s]) => {
            const dy = s * 36 - frac * 36; // 0 = 居中位
            const a = Math.round(al * Math.max(0.12, 1 - Math.abs(dy) / 36 * 0.85));
            this.text(v + 'x', cx0, numY + dy + 2, 36 * sc, C('#ffffff', a));
            this.text(v + 'x', cx0, numY + dy, 36 * sc, C('#e4396f', a));
          });
          this.rr(cx0 - bw * 0.42, numY - 40, bw * 0.84, 12, 6, C('#fffdf5', Math.round(150 * al / 255))); // 滚窗上下渐隐条
          this.rr(cx0 - bw * 0.42, numY + 28, bw * 0.84, 12, 6, C('#fffdf5', Math.round(150 * al / 255)));
          this.text('倍数抽取中' + '…'.repeat(1 + tick % 3), cx0, cy0 - 32, 15 * sc, C('#a05a7a', al), false);
        } else {
          const p = Math.min(1, rt / 320);
          const ns = 1 + 0.45 * Math.pow(1 - p, 2); // 揭晓数字放大回落
          this.text(this.mult.value + 'x', cx0, numY + 2, 46 * sc * ns, C('#ffffff', al));
          this.text(this.mult.value + 'x', cx0, numY, 46 * sc * ns, flash > 0.4 ? C('#d99000', al) : C('#e4396f', al));
          this.text('奖励口 ' + this.mult.litSlots + ' 个', cx0, cy0 + 40, 15 * sc, C('#a05a7a', Math.round(Math.min(1, rt / 250) * al)), false);
          this.text('本局倍数！', cx0, cy0 - 32, 15 * sc, C('#c2185b', al));
        }
      }
    }
    if (this.result && now < this.resultUntil && now >= this.multAt + 2600) { // 倍数弹窗播完才显示结算框，避免重叠
      this.rr(74, 282, 300, 118, 20, C('#4a0a1e', 90));
      this.rr(70, 286, 300, 118, 20, this.result.win ? C('#c8102e', 235) : C('#282d3c', 235), C('#ffd23f'), 4);
      this.text(this.result.text, 220, 328, 44, C('#ffffff'));
      this.text(this.result.sub, 220, 368, 24, C('#ffe08a'));
    }

    // 开局前中央引导气泡 + 集卡规则浮层（画在钉板/轨道之后，保证盖住钉子）
    if (this.phase === 'bet' && !(this.result && now < this.resultUntil) && !this.showCardInfo) { // 结算框展示期间先让位；图鉴打开时也让位避免透出叠影
      const bob = Math.sin(now / 450) * 4, gy = 348 + bob;
      this.rr(96, gy - 26, 248, 52, 16, C('#ffffff', 250), C('#f5aec9'), 2);
      this.text('点「开局出倍数」开始游戏', 220, gy - 6, 17, C('#c2185b'));
      this.text('选好投入，祝好运 ✦', 220, gy + 14, 13, C('#a05a7a'), false);
    }
    // 按钮
    for (const b of BUTTONS) {
      const disabled = (b.id === 'start' && this.phase !== 'bet') || (b.id === 'launch' && this.phase !== 'add' && this.ball?.mode !== 'wait')
        || (b.id.startsWith('bet') && this.phase === 'fly') || (b.id === 'minus' && (this.phase === 'fly' || this.bet <= CONFIG.minBet));
      let fill = '#f06292'; // 糖果粉：投注类按钮默认色
      if (disabled) fill = '#9aa3ad';
      else if (b.id === 'launch') fill = '#ff5a4e';
      else if (b.id === 'start') fill = '#f2a93b';
      else if (b.id === 'minus') fill = '#9b5de5'; // 减投：糖果紫
      else if (b.id === 'ad') fill = '#6bcb77';    // 广告补珠：糖果绿
      else if (b.id.startsWith('bet') && this.phase === 'add') fill = '#e4396f'; // 加投激活：深玫瑰
      const pressed = !disabled && this.pressedBtn === b.id; // 按压反馈：整体下沉 + 变暗
      const hot = !disabled && b.id.startsWith('bet') && this.phase === 'add'; // 加投激活态：金边呼吸
      this.rr(b.x, b.y + pad + (pressed ? 2 : 0), b.w, b.h, 13, C(fill), hot ? C('#ffd23f', 170 + Math.round(60 * Math.sin(now / 160))) : C('#ffffff'), hot ? 3 : 2);
      if (pressed) this.rr(b.x + 2, b.y + pad + 4, b.w - 4, b.h - 6, 11, C('#000000', 36));
      if (b.id === 'launch' && this.charging) { // 蓄力：键面底部向上填充能量色 + 实时百分比
        const pcol = this.power < 0.6 ? '#ffb3c1' : this.power < 0.85 ? '#ff6d93' : '#e4396f'; // 与蓄力条同色系
        this.rr(b.x + 3, b.y + pad + 3, b.w - 6, (b.h - 6) * this.power, 10, C(pcol, 130));
        this.text(Math.round(this.power * 100) + '%', b.x + b.w / 2, b.y + b.h / 2 + pad + (pressed ? 2 : 0), 18, C('#ffffff'));
      } else {
        const label = b.id.startsWith('bet') && this.phase === 'add' ? '加投' + b.label : b.label;
        this.text(label, b.x + b.w / 2, b.y + b.h / 2 + pad + (pressed ? 2 : 0), 16, disabled ? C('#e5e7eb') : C('#ffffff'));
      }
    }

    if (this.showCardInfo) { // 卡片图鉴：8 张猪猪卡全集 4×2 收集册 + 进度（画在按钮之上，完整遮盖）
      const pad = this.padV();
      this.rr(0, -pad, 440, 1280 + 2 * pad, 0, C('#2b0f1e', 210));
      this.rr(40, 268, 360, 302, 18, C('#fff8f0', 252), C('#f5aec9'), 3);
      this.text('猪猪卡片图鉴', 220, 546, 20, C('#c2185b'));
      const got = this.cardInv.filter(c => c > 0).length;
      this.text('已收集 ' + got + ' / ' + CARD_DEFS.length, 220, 512, 15, C('#7a1745'), true);
      for (let i = 0; i < CARD_DEFS.length; i++) {
        const d = CARD_DEFS[i], col = i % 4, row = Math.floor(i / 4);
        const bx = 88 + col * 82, by = 452 - row * 92;
        const own = this.cardInv[i] > 0;
        this.drawCard(bx, by, 0.92, own ? 255 : 60, d.rarity, own ? this.cardInv[i] : 0, i);
        this.text(own ? d.name : '？？？', bx, by - 36, 12, own ? C('#7a1745') : C('#a05a7a', 150), false);
      }
      this.text('单局净赢每满 32 颗出 1 张 · 稀有度 80% / 15% / 5%', 220, 286, 11, C('#a05a7a'), false);
    }

    // 预计奖励徽章：机台面板顶部空白带，徽章底色+描边与普通提示行明确区分，随投入实时更新
    if (this.phase === 'bet' && !this.showCardInfo) {
      this.rr(127, 132, 192, 24, 12, C('#b3547e', 70));
      this.rr(124, 134, 192, 24, 12, C('#ffd9e5', 245), C('#e75480'), 2);
      this.text('预计奖励：' + this.bet * 2 + ' ~ ' + this.bet * 10 + ' 颗', 220, 146, 15, C('#7a1745'), true);
    } else if ((this.phase === 'add' || (this.phase === 'fly' && this.ball?.mode === 'wait')) && this.mult && now - this.multAt >= 1200 && !this.showCardInfo) {
      const win = this.bet * this.mult.value;
      const cards = Math.floor((win - this.bet) / CONFIG.cardPerCard); // 与结算一致：按净赢算卡
      this.rr(103, 132, 240, 24, 12, C('#8f2350', 80));
      this.rr(100, 134, 240, 24, 12, C('#c8102e', 245), C('#ffd23f'), 2.5);
      this.text('预计奖励：' + win + ' 颗' + (cards > 0 ? ' · 卡片 ' + cards + ' 张' : ''), 220, 146, 15, C('#ffffff'), true);
    }

    for (let i = this.labelIdx; i < this.labels.length; i++) this.labels[i].node.active = false;

    // 抽卡演出（最顶层，盖住按钮/徽章）：结算框结束后接管全屏——卡片飞至中央定格（特效随稀有度升级），再缩回顶栏
    if (this.cardGain > 0) {
      const t = now - this.cardAt;
      const dur = this.cardShowR === 'epic' ? 2800 : this.cardShowR === 'rare' ? 2200 : 900;
      if (t >= 0 && t < dur) {
        const pad = this.padV(), cx = 220, cy = 430;
        const dim = t < 250 ? Math.round(175 * t / 250) : t > dur - 350 ? Math.max(0, Math.round(175 * (dur - t) / 350)) : 175;
        this.rr(0, -pad, 440, 1280 + 2 * pad, 0, C('#2b0f1e', dim)); // 全屏暗幕
        const flight = Math.min(1, t / 500), e = 1 - Math.pow(1 - flight, 3);
        const back = Math.max(0, (t - (dur - 350)) / 350), be = 1 - Math.pow(1 - back, 2);
        const target = this.cardShowR === 'common' ? 1.5 : this.cardShowR === 'rare' ? 2.2 : 2.6;
        let x = this.cardFromX + (cx - this.cardFromX) * e, y = 600 + (cy - 600) * e, sc = 0.6 + (target - 0.6) * e;
        if (back > 0) { x = cx + (430 - cx) * be; y = cy + (84 - pad - cy) * be; sc = target + (1 - target) * be; }
        else sc *= 1 + 0.03 * Math.sin(t / 120); // 定格呼吸
        if (this.cardShowR !== 'common' && flight >= 1 && back === 0) { // 放射线：稀有金色单向旋转 / 史诗紫金双向
          const nRays = this.cardShowR === 'epic' ? 16 : 12;
          const rot = (this.cardShowR === 'epic' ? -1 : 1) * t / 900 * Math.PI / 6;
          for (let i = 0; i < nRays; i++) {
            const a = rot + i * Math.PI * 2 / nRays;
            const r1 = 95 * sc, r2 = (this.cardShowR === 'epic' ? 200 : 155) + 14 * Math.sin(t / 300 + i * 1.7);
            this.line(cx + Math.cos(a) * r1, cy - Math.sin(a) * r1, cx + Math.cos(a) * r2, cy - Math.sin(a) * r2, C(this.cardShowR === 'epic' ? (i % 2 ? '#ffd23f' : '#c95fd0') : '#ffb300', 100), 7);
          }
        }
        if (t > 550 && t < 850 && back === 0) { const sp = (t - 550) / 300; this.line(cx - 45 + 90 * sp, cy + 70 - 140 * sp, cx + 45 + 90 * sp, cy + 90 - 140 * sp, C('#ffffff', 150), 9); } // 扫光
        if (this.cardShowR !== 'common' && t > dur - 450 && t < dur - 50) { // 尾段礼花：稀有金 / 史诗彩虹
          const pt = (t - (dur - 450)) / 400, nP = this.cardShowR === 'epic' ? 18 : 12;
          const cols = this.cardShowR === 'epic' ? ['#e75480', '#ffb300', '#7ed957', '#9b6ef3', '#ffd23f'] : ['#ffb300', '#ffd23f', '#fff3cf'];
          for (let i = 0; i < nP; i++) {
            const a = i * Math.PI * 2 / nP + 0.4, r = 60 + 180 * pt + 8 * Math.sin(i * 2.1);
            this.circle(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.72 + 110 * pt * pt, 5 * (1 - pt), C(cols[i % cols.length], Math.round(230 * (1 - pt))));
          }
        }
        if (this.cardGain > 1 && back === 0) { // 多张：主卡背后错位两张
          this.drawCard(x + 10 * sc, y + 9 * sc, sc * 0.9, 150, this.cardShowR, 0);
          this.drawCard(x - 9 * sc, y + 7 * sc, sc * 0.95, 200, this.cardShowR, 0);
        }
        this.drawCard(x, y, sc, 255, this.cardShowR, this.cardGain, this.cardShowId);
      }
    }
  }
}
