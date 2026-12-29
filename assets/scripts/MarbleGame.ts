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
  cardPerCard: 48, // 奖励珠子每满 48 颗出一张卡片（按奖励总数算，不扣投入）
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

interface Ball { x: number; y: number; vx: number; vy: number; r: number; mode: string; angle: number; speed: number; slotIdx: number; slotT: number; launchPower: number; rot: number; spin: number; }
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
  { id: 'bet1', label: '+1', x: 20, y: 650, w: 62, h: 44 },
  { id: 'bet5', label: '+5', x: 88, y: 650, w: 62, h: 44 },
  { id: 'bet10', label: '+10', x: 156, y: 650, w: 62, h: 44 },
  { id: 'bet20', label: '+20', x: 224, y: 650, w: 62, h: 44 },
  { id: 'minus', label: '减投1', x: 292, y: 650, w: 60, h: 44 },
  { id: 'start', label: '开局出倍数', x: 20, y: 705, w: 210, h: 48 },
  { id: 'ad', label: '广告补50', x: 242, y: 705, w: 110, h: 48 },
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
  private charging = false;
  private pressedBtn = '';  // 正在按压的按钮 id（按下视觉反馈）
  private pressedId = -1;   // 按压触点 id（防多触点误清）
  private showCardInfo = false; // 集卡规则浮层开关（点击顶栏卡片徽章）
  private chargeTouchId = -1;
  private leverStartY = 0;   // 拉杆按下时的触点 y（游戏坐标）
  private leverTick = 0;     // 蓄力刻度震动档位
  private leverSnapAt = 0;   // 拉杆松手回弹动画起始时刻
  private leverSnapFrom = 0; // 回弹起始拉距（0-1）
  private msg = '先投入弹珠开局，最低5颗';
  private multAt = 0;
  private result: { win: boolean; text: string; sub: string } | null = null;
  private resultUntil = 0;
  private acc = 0;
  private pins: { x: number; y: number; guide?: boolean }[] = [];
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
    // 钉阵：上 6 行错排 8 列，倒数第二行 9 列压低贴墙直达通道，底行 8 列错开半格，无单独导流钉
    for (let r = 0; r < 6; r++) for (let i = 0; i < 8; i++) {
      // 钉阵整体右移8，边缘钉再夹紧：墙与边缘钉的中心距至少18，大于碰撞半径15.5，
      // 球贴墙能严格物理地滑过，不形成墙-钉楔形口袋（旧版左上钉距墙仅13会卡死）
      let px = 68 + i * 40 + (r % 2 ? 16 : 0) + (rnd() - 0.5) * 6;
      if (i === 0) px = Math.max(px, 70);
      if (i === 7) px = Math.min(px, 362);
      const py = 202 + r * 48;
      this.pins.push({ x: px, y: py, guide: r < 2 }); // 上两行导向钉：带12°倾角，打散抛射落点通道
    }
    for (let i = 0; i < 9; i++) this.pins.push({ x: 68 + i * 37, y: 490 }); // 倒数第二行9列：边缘钉68/364距墙钳位16.0，碰撞半径15.5，余量仅0.5——贴墙球物理上不碰撞照样滑过，靠布局压低贴墙直达概率；调钉位/碰撞半径/墙钳前先重跑此点定向验证
    for (let i = 0; i < 8; i++) this.pins.push({ x: 76 + i * 40, y: 538 }); // 底行8列与上一行错开，不成竖列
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
  private sfxPin(impact = 2) { const now = Date.now(); if (now - this.lastPinSound < 45) return; this.lastPinSound = now;
    const v = Math.min(0.16, 0.04 + impact * 0.018); // 金属脆响：双高频短音，音量随撞击力度
    this.tone(2100 + Math.random() * 600, 0.035, 0, v); this.tone(3400 + Math.random() * 800, 0.02, 0, v * 0.6); }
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
    if (this.phase === 'fly') return; // 飞行中不可改投入（界面按钮已禁用，逻辑层再守一道）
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
    // 实际蓄力 = 玩家蓄力 + ±6%连续抖动（模拟弹簧每次释放的微小差异，任意取值非固定档位）
    const effPower = Math.max(0, Math.min(1, this.power + (Math.random() * 2 - 1) * 0.06));
    const vy = -(15 + 3 * effPower); // 弹簧锤初速：预紧加大（A25B5时间缩放后），最轻力出弯也带速度往左走，不贴右墙；统一重力0.234/帧²
    if (waiting) { // 等候中的珠子原地再发射，不消耗新弹珠
      this.ball!.vy = vy; this.ball!.vx = 0; this.ball!.y = 600; this.ball!.mode = 'channel'; this.ball!.launchPower = effPower;
    } else {
      this.phase = 'fly';
      this.ball = { x: 400, y: 600, vx: 0, vy, r: 10, mode: 'channel', angle: 0, speed: 0, slotIdx: 0, slotT: 0, launchPower: effPower, rot: 0, spin: 0 };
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
      const cardGain = Math.floor(win / CONFIG.cardPerCard); // 按奖励总数每满48颗出一张卡：奖励96颗出2张、144颗出3张，以此类推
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
    if (ball.mode === 'channel' || ball.mode === 'arc' || ball.mode === 'exit') {
      // 连贯物理：直道→弯道→横轨同一速度积分，统一重力0.234/帧²全程作用（弯道按切向分量），与钉阵同一重力，
      // 出弯速度由实际速度算，不再公式重置；6子步防高速跳变
      for (let k = 0; k < 12; k++) {
        if (ball.mode === 'channel') {
          ball.vy += 0.234 / 12; ball.y += ball.vy / 12; ball.spin = ball.vy / ball.r; ball.rot += ball.spin / 12;
          if (ball.y <= 176 && ball.vy < 0) { ball.mode = 'arc'; ball.angle = 0; ball.speed = Math.abs(ball.vy); }
          else if (ball.vy >= 0 && ball.y >= 600) { // 力度不足：滑回发射口原地等候（不消耗弹珠）
            ball.x = 400; ball.y = 600; ball.vx = 0; ball.vy = 0; ball.mode = 'wait';
            this.msg = '力量太小滑回来了，拉杆再拉深一点再松手';
            break;
          }
        } else if (ball.mode === 'arc') {
          ball.speed -= (0.234 * Math.cos(ball.angle) + 0.0108) / 12; // 切向重力+轨道摩擦
          ball.angle -= (ball.speed / 28) / 12; ball.spin = -ball.speed / ball.r; ball.rot += ball.spin / 12; // speed可为负：力竭沿弧滑回，不瞬移
          if (ball.angle >= 0 && ball.speed < 0) { ball.mode = 'channel'; ball.x = 400; ball.y = 176; ball.vy = -ball.speed; continue; }
          if (ball.angle <= -Math.PI / 2) { ball.x = 372; ball.y = 148; ball.mode = 'exit'; } // 进入弯曲下降导轨，切向速度连续
          else { ball.x = 372 + Math.cos(ball.angle) * 28; ball.y = 176 + Math.sin(ball.angle) * 28; }
        } else { // exit：弯曲下降导轨（真机台结构），轨道面抛物线下弯 y=148+(372-x)²/1000，球沿切线运动；
          // 速度耗尽处以切向速度朝左下方抛射入钉阵，出口位置与抛射角随力度连续变化
          const slope = (372 - ball.x) / 500;
          const cosA = 1 / Math.hypot(1, slope), sinA = slope * cosA;
          ball.speed -= (0.1152 + 0.0055 * ball.speed * ball.speed - 0.234 * sinA) / 12; // 轨摩擦+阻力-切向重力
          ball.x -= ball.speed * cosA / 12;
          ball.y = 148 + (372 - ball.x) * (372 - ball.x) / 1000;
          ball.spin = -ball.speed / ball.r; ball.rot += ball.spin / 12;
          if (ball.speed <= 1.14 + 0.96 * ball.launchPower || ball.x <= 150) {
            ball.vx = -ball.speed * cosA; ball.vy = ball.speed * sinA; // 切向抛射
            ball.mode = 'drop'; break;
          }
        }
      }
      return;
    }
    if (ball.mode === 'slot') { this.stepSlot(ball); return; }
    // 严格物理：重力积分→接触投影→冲量反弹/摩擦，无脚本轨迹与人为推力
    for (let k = 0; k < 12; k++) {
      const sp0 = Math.hypot(ball.vx, ball.vy);
      ball.vy += 0.234 / 12; const drag = 1 - 0.00025 * sp0; ball.vx *= drag; ball.vy *= drag; // 统一重力0.234/帧² + 二次空气阻力，无人为速度上限，12子步接触判定更细
      ball.x += ball.vx / 12; ball.y += ball.vy / 12; ball.rot += ball.spin / 12; ball.spin *= 0.9995;
      for (let iter = 0; iter < 3; iter++) {
        // 墙恢复系数0.4，低速连续衰减（e随入射速度趋0），无阈值跳变
        if (ball.x < 52) { ball.x = 52; if (ball.vx < 0) ball.vx = -ball.vx * 0.4 * Math.min(1, Math.abs(ball.vx) / 0.72); }
        if (ball.x > 380 && ball.y > 180) { ball.x = 380; if (ball.vx > 0) ball.vx = -ball.vx * 0.4 * Math.min(1, Math.abs(ball.vx) / 0.72); }
        if (ball.y < 158) { ball.y = 158; if (ball.vy < 0) ball.vy = -ball.vy * 0.4 * Math.min(1, Math.abs(ball.vy) / 0.72); }
        for (const p of this.pins) {
          const dx = ball.x - p.x, dy = ball.y - p.y, d = Math.hypot(dx, dy);
          if (d >= 15.5 || d === 0) continue;
          let nx = dx / d, ny = dy / d;
          ball.x = p.x + nx * 15.5; ball.y = p.y + ny * 15.5; // 接触投影推出
          if (p.guide) { // 导向钉倾角12°：接触法线偏转，反弹方向被导向，打散抛射通道
            const ca = 0.9781, sa = -0.2079, tx2 = nx * ca - ny * sa; ny = nx * sa + ny * ca; nx = tx2;
          }
          const dot = ball.vx * nx + ball.vy * ny;
          if (dot < 0) {
            // 恢复系数0.75（钢珠撞固定钉，板面吸能后等效值），低速连续衰减无跳变；库仑摩擦mu=0.18（钢对钢量级）：切向冲量不超过mu×法向冲量，
            // 滑移含自转，摩擦力矩按实心球转动惯量改变自转
            const e = 0.75 * Math.min(1, Math.abs(dot) / 0.72);
            const jn = -(1 + e) * dot;
            ball.vx += jn * nx; ball.vy += jn * ny;
            const tx = -ny, ty = nx;
            const slip = (ball.vx * tx + ball.vy * ty) - ball.spin * ball.r;
            let jt = -(2 / 7) * slip;
            jt = Math.max(-0.18 * jn, Math.min(0.18 * jn, jt));
            ball.vx += jt * tx; ball.vy += jt * ty;
            ball.spin -= jt * 2.5 / ball.r;
            if (iter === 0 && k === 0 && dot < -0.72) this.sfxPin(-dot);
          }
        }
      }
    }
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
    if (p.x >= 360 && p.x <= 428 && p.y >= 640 + pad0 && p.y <= 762 + pad0) { // 右侧拉杆：按住下拉蓄力
      if (this.phase === 'add' || this.ball?.mode === 'wait') {
        this.charging = true; this.leverStartY = 666 + pad0; this.power = Math.max(0, Math.min(1, (p.y - this.leverStartY) / 78)); this.leverTick = Math.floor(this.power * 4); // 按握把绝对位置算力，拉到底必满
        this.chargeTouchId = e.getID() ?? -1; this.pressedBtn = 'lever'; this.pressedId = e.getID() ?? -1;
      } else this.msg = '先开局出倍数，再拉杆发射';
      return;
    }
    const b = this.hit(e);
    if (!b) return;
    this.pressedBtn = b.id;
    this.pressedId = e.getID() ?? -1;
    if (b.id === 'start') this.startRound();
    else if (b.id === 'ad') { this.balance += CONFIG.adReward; this.saveGame(); this.msg = '广告占位，补珠 ' + CONFIG.adReward + ' 颗'; }
    else if (b.id === 'minus') this.minusBet();
    else if (b.id.startsWith('bet') && this.phase !== 'fly') this.addBet(Number(b.id.slice(3)));
  }
  private onTouchMove(e: EventTouch) {
    if (!this.charging || e.getID() !== this.chargeTouchId) return;
    const p = this.toGame(e);
    if (p.x < 318) { this.charging = false; this.power = 0; this.msg = '已取消发射，可重新拉杆'; return; } // 滑离拉杆区取消
    this.power = Math.max(0, Math.min(1, (p.y - this.leverStartY) / 78)); // 握把行程78px=满力，与画面拉距一致，拉到底必达100%
    const tick = Math.floor(this.power * 4);
    if (tick > this.leverTick) { this.leverTick = tick; this.vibrate(15); } // 过刻度轻震
  }
  private onTouchEnd(e: EventTouch) {
    if (this.charging && e.getID() === this.chargeTouchId) {
      this.charging = false; this.leverSnapAt = Date.now(); this.leverSnapFrom = this.power; // 拉杆回弹动画
      if (this.power < 0.05) { this.power = 0; this.msg = '拉杆往下拉，松手发射'; } else this.fire();
    }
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
  private drawPig(x: number, y: number, sc: number, alpha: number, rot = 0) {
    const g = this.g, cs = Math.cos(rot), sn = Math.sin(rot);
    const P = (dx: number, dy: number): [number, number] => [x + (dx * cs - dy * sn) * sc, y + (dx * sn + dy * cs) * sc];
    const circ = (dx: number, dy: number, r: number, fill: Color, stroke?: Color, lw = 1) => { const [px, py] = P(dx, dy); this.circle(px, py, r * sc, fill, stroke, lw); };
    g.fillColor = C('#f48fb1', alpha);
    for (const sd of [-1, 1]) {
      const a = P(sd * 2.5, -7.5), b = P(sd * 8.5, -12), c = P(sd * 8, -3.5);
      g.moveTo(X(a[0]), Y(a[1])); g.lineTo(X(b[0]), Y(b[1])); g.lineTo(X(c[0]), Y(c[1])); g.close(); g.fill();
    }
    circ(0, 0, 10, C('#f9b8d0', alpha), C('#e78fb8', alpha), 1.5);
    circ(-6.5, 3.5, 2, C('#f27ba9', Math.round(alpha * 0.55)));
    circ(6.5, 3.5, 2, C('#f27ba9', Math.round(alpha * 0.55)));
    circ(0, 3.1, 3.1, C('#f48fb1', alpha)); // 鼻吻（圆形随旋转）
    circ(-1.6, 3.1, 0.8, C('#d16b9a', alpha));
    circ(1.6, 3.1, 0.8, C('#d16b9a', alpha));
    circ(-4.2, -2, 1.4, C('#4a2b3a', alpha));
    circ(4.2, -2, 1.4, C('#4a2b3a', alpha));
    circ(-3.7, -2.6, 0.5, C('#ffffff', alpha));
    circ(4.7, -2.6, 0.5, C('#ffffff', alpha));
    circ(-5, -6, 2.2, C('#ffffff', Math.round(alpha * 0.5))); // 钢珠高光（不随脸转偏太多，保留光泽）
  }

  update(dt: number) {
    this.acc += Math.min(0.05, dt);
    while (this.acc >= 1 / 60) { this.stepBall(); this.acc -= 1 / 60; }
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

    this.rr(12, 6 - pad, 416, 52, 18, C('#ff8fab')); // 机台招牌灯牌（粉彩机台B）
    this.rr(16, 10 - pad, 408, 44, 15, C('#fff0f6'), C('#ffffff'), 2);
    for (let i = 0; i < 12; i++) this.circle(42 + i * 32.5, 20 - pad, 4, C(i % 2 ? '#8ecae6' : '#ffd23f'));
    this.text('幸运钢珠台', 220, 40 - pad, 26, C('#c9184a'));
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
    this.text(this.phase === 'add' && revealed ? '本局 ' + this.mult!.value + 'x，金色加投、减投1可退，再发射' : this.msg, 220, 113 - pad, 12, C('#a05a7a'), false);

    // 机台：外框（深粉木框）+ 凹陷盘面 + 内阴影
    this.rr(16, 116, 412, 522, 28, C('#e56b8c', 90)); // 机身投影
    this.rr(12, 120, 412, 522, 28, C('#ff8fab'), C('#ffffff'), 2.5); // 机身外框
    this.rr(18, 126, 400, 510, 24, C('#ffb3c6')); // 框内衬
    this.rr(24, 132, 388, 498, 20, C('#fffafd', 245), C('#ff8fab', 140), 2); // 凹陷盘面
    this.rr(24, 132, 388, 10, 5, C('#e56b8c', 45)); // 盘面顶部内阴影
    this.rr(24, 132, 10, 498, 5, C('#e56b8c', 32)); // 盘面左侧内阴影
    this.rr(402, 132, 10, 498, 5, C('#ffffff', 70)); // 右侧受光边
    // 左侧挡板：糖果拐棍纹立柱（白底 + 粉斜纹 + 金色端帽），对齐物理墙位（球面贴墙 x=42）；右侧以太空轨道收边，不画墙
    for (const wx of [42]) {
      this.rr(wx - 4, 192, 8, 364, 4, C('#ffe5ec', 245), C('#ff8fab'), 1.5);
      this.line(wx, 200, wx, 548, C('#ffffff', 200), 2);
      this.circle(wx, 192, 4.5, C('#ff8fab'), C('#ffffff', 200), 1);
      this.circle(wx, 556, 4.5, C('#ff8fab'), C('#ffffff', 200), 1);
    }
    const PIN_CANDY: [string, string][] = [['#ff8fab', '#ffd9e5'], ['#8ecae6', '#d8f1fb'], ['#ffd23f', '#fff0b3'], ['#95d5b2', '#dcf5e6']];
    this.pins.forEach((p, i) => { // 卡通糖果钉：粗描边+扁平亮色+大高光+腮红点
      const [main, light] = PIN_CANDY[i % 4];
      this.circle(p.x + 1.2, p.y + 2.4, 6, C('#e56b8c', 55)); // 落影
      this.circle(p.x, p.y, 6, C(main), C('#a4133c'), 1.6); // 糖果钉身+粗描边
      this.circle(p.x - 0.8, p.y - 1, 3.6, C(light)); // 亮面
      this.circle(p.x - 2, p.y - 2.6, 1.5, C('#ffffff')); // 大高光
      this.circle(p.x + 2.6, p.y + 2.2, 1.1, C('#ff5d8f', 170)); // 腮红点
      if (p.guide) this.line(p.x - 4, p.y + 5, p.x + 5, p.y - 4, C('#a4133c', 200), 2); // 导向钉倾斜杆，与12°倾角一致
    });

    // 奖励口：奶油台面 + 统一深色口袋 + 糖果立柱
    this.rr(33, 557, 386, 66, 14, C('#e56b8c', 45)); // 台面投影
    this.rr(30, 554, 386, 66, 14, C('#ffe5ec'), C('#ffffff'), 2);
    for (let i = 1; i < CONFIG.slotCount; i++) { // 口袋间糖果立柱
      this.rr(34 + i * 35.2 - 3.1, 558, 3, 52, 1.5, C('#ffb3c6'), C('#ffffff', 140), 1);
    }
    for (let i = 0; i < CONFIG.slotCount; i++) {
      const sx = 34 + i * 35.2, on = this.lit.has(i) && revealed, cx = sx + 16;
      this.rr(sx + 2, 560, 28, 48, 10, on ? C('#ffd23f') : C('#fff0f6'), C('#ffb3c6'), 1.5); // 口袋：亮口金、未亮粉
      this.rr(sx + 4, 600, 24, 6, 3, C('#ffffff', 36)); // 口袋底部反光
      if (on) {
        const pulse = 0.5 + 0.5 * Math.sin(now / 170 + i);
        this.rr(sx + 4, 562, 24, 44, 8, C('#ffffff', Math.round(50 + 50 * pulse))); // 亮口内光
        this.rr(sx + 2, 560, 28, 48, 10, C('#ffffff', 0), C('#ffd23f', Math.round(150 + 90 * pulse)), 3); // 金框呼吸
        this.rr(sx + 4, 576, 24, 16, 8, C('#ffffff'), C('#ffb3c6'), 1.5); // 口内倍数胶囊
        this.text(this.mult!.value + 'x', cx, 584, 11, C('#7a4500'));
      } else {
        this.circle(cx, 592, 3, C('#ff8fab', revealed ? 60 : 130)); // 指示灯：揭晓后熄灭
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
    g.fillColor = C('#ffd9e5'); // 发射轨道粉槽
    g.moveTo(X(390), Y(618));
    g.lineTo(X(390), Y(176));
    for (let a = 0; a >= -Math.PI / 2; a -= Math.PI / 72) g.lineTo(X(372 + Math.cos(a) * 18), Y(176 + Math.sin(a) * 18));
    for (let bx = 372; bx >= 150; bx -= 12) g.lineTo(X(bx), Y(158 + (372 - bx) * (372 - bx) / 1000)); // 弯曲下降导轨下缘
    g.lineTo(X(150), Y(138 + 222 * 222 / 1000));
    for (let bx = 150; bx <= 372; bx += 12) g.lineTo(X(bx), Y(138 + (372 - bx) * (372 - bx) / 1000)); // 导轨上缘
    for (let a = -Math.PI / 2; a <= 0; a += Math.PI / 72) g.lineTo(X(372 + Math.cos(a) * 38), Y(176 + Math.sin(a) * 38));
    g.lineTo(X(410), Y(618));
    g.close(); g.fill();
    g.strokeColor = C('#ff8fab'); g.lineWidth = 2.5 * S; g.stroke(); // 外缘描边：轨道轮廓更清晰
    this.line(394, 612, 394, 192, C('#ffffff', 140), 2); // 内侧柔光轨线，与机身白边呼应
    // 炫酷流光：光点沿直道上行、绕弯、再向左横扫顶部（代替横轨，物理不变）
    const flowCols = ['#ff6d93', '#ffd166', '#7bdff2', '#ffffff'];
    const flowT = (now / 6) % 900; // 全程约900px循环
    for (let i = 0; i < 14; i++) {
      const d = (flowT + i * 64) % 900;
      let fx = 400, fy = 612 - d;
      if (d > 436 && d <= 480) { const a = -((d - 436) / 44) * Math.PI / 2; fx = 372 + Math.cos(a) * 28; fy = 176 + Math.sin(a) * 28; }
      else if (d > 480) { fx = 372 - (d - 480); fy = 148 + (372 - fx) * (372 - fx) / 1000; } // 流光沿弯轨下行
      if (fx < 160) continue; // 流光到导轨末端为止
      const col = flowCols[i % 4];
      this.circle(fx, fy, 5.5, C(col, 55)); // 光晕
      this.circle(fx, fy, 2.6, C(col, 220)); // 光点芯
    }
    // MAX蓄力拖尾：满力出弯时速度线残影，强化一刹那飞出来的感觉
    if (this.ball && this.ball.launchPower > 0.9 && (this.ball.mode === 'channel' || this.ball.mode === 'arc' || this.ball.mode === 'exit' || this.ball.mode === 'drop')) {
      for (let i = 1; i <= 3; i++) this.circle(this.ball.x - this.ball.vx * i * 1.6, this.ball.y - this.ball.vy * i * 1.6, 10 - i * 2, C('#ff6d93', 90 - i * 25));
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
      this.drawPig(b.x, b.y, sc, alpha, b.rot);
    } else {
      // 无球时发射口默认候珠（轻微呼吸浮动，表示已装填等候）
      this.drawPig(400, 600 + Math.sin(now / 500) * 1.5, 1, 255);
    }

    // 玻璃反光：斜光带盖盘面（低透明，不挡钉子与珠子判读）
    g.fillColor = C('#ffffff', 22);
    g.moveTo(X(60), Y(132)); g.lineTo(X(150), Y(132)); g.lineTo(X(60), Y(420)); g.lineTo(X(24), Y(420)); g.lineTo(X(24), Y(300)); g.close(); g.fill();
    g.fillColor = C('#ffffff', 14);
    g.moveTo(X(170), Y(132)); g.lineTo(X(205), Y(132)); g.lineTo(X(90), Y(500)); g.lineTo(X(60), Y(500)); g.close(); g.fill();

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
    this.rr(12, 634 + pad, 416, 126, 20, C('#ffe5ec', 245), C('#ffffff'), 2.5); // 底部控制面板
    // 按钮
    for (const b of BUTTONS) {
      const disabled = (b.id === 'start' && this.phase !== 'bet')
        || (b.id.startsWith('bet') && this.phase === 'fly') || (b.id === 'minus' && (this.phase === 'fly' || this.bet <= CONFIG.minBet));
      let fill = '#ff8fab'; // 粉彩粉：投注类按钮默认色
      if (disabled) fill = '#9aa3ad';
      else if (b.id === 'start') fill = '#ffd23f';
      else if (b.id === 'minus') fill = '#ffb3c6'; // 减投：浅粉
      else if (b.id === 'ad') fill = '#ff8fab';    // 广告补珠：粉
      else if (b.id.startsWith('bet') && this.phase === 'add') fill = '#ff5d8f'; // 加投激活：深粉
      const pressed = !disabled && this.pressedBtn === b.id; // 按压反馈：整体下沉 + 变暗
      const hot = !disabled && b.id.startsWith('bet') && this.phase === 'add'; // 加投激活态：金边呼吸
      this.rr(b.x, b.y + pad + 4, b.w, b.h, 13, C('#e56b8c', 100)); // 立体键底座阴影
      this.rr(b.x, b.y + pad + (pressed ? 3 : 0), b.w, b.h, 13, C(fill), hot ? C('#ffd23f', 170 + Math.round(60 * Math.sin(now / 160))) : C('#ffffff'), hot ? 3 : 2);
      if (!pressed) this.rr(b.x + 4, b.y + pad + 3, b.w - 8, 12, 6, C('#ffffff', 70)); // 键面高光
      if (pressed) this.rr(b.x + 2, b.y + pad + 5, b.w - 4, b.h - 6, 11, C('#000000', 36));
      {
        const label = b.id.startsWith('bet') && this.phase === 'add' ? '加投' + b.label : b.label;
        this.text(label, b.x + b.w / 2, b.y + b.h / 2 + pad + (pressed ? 2 : 0), 16, disabled ? C('#f1f1f1') : b.id === 'start' ? C('#590d22') : C('#ffffff'));
      }
    }

    { // 右侧弹簧拉杆：槽+弹簧+握把，拉距=蓄力；松手回弹
      const pad2 = this.padV(), ready = this.phase === 'add' || this.ball?.mode === 'wait';
      let pull = this.charging ? this.power : 0;
      if (!this.charging && this.leverSnapAt) { const t = (now - this.leverSnapAt) / 180; pull = t >= 1 ? 0 : this.leverSnapFrom * (1 - t) * (1 - t); }
      const lx = 394, top = 652 + pad2, knobY = top + 14 + pull * 78;
      this.rr(364, 640 + pad2, 60, 118, 16, C('#e56b8c', 80));
      this.rr(362, 642 + pad2, 60, 118, 16, ready ? C('#fff0f6') : C('#e9e9e9'), C('#ffffff'), 2);
      this.rr(lx - 5, top, 10, 96, 5, C('#ffb3c6', 220)); // 拉杆槽
      for (let i = 0; i < 7; i++) { const sy = top + 8 + i * 12; this.line(lx - 9, sy, lx + 9, sy + 6, C('#ff8fab', ready ? 220 : 120), 2.5); } // 弹簧
      for (const t of [0.3, 0.6, 1]) this.line(lx + 12, top + 14 + t * 78, lx + 20, top + 14 + t * 78, C('#ffd23f', 220), 2.5); // 刻度
      this.line(lx, top + 6, lx, knobY, C('#e8edf5'), 5); // 拉杆杆身
      this.circle(lx, knobY + 4, 17, C('#7a2b4d', 100));
      this.circle(lx, knobY, 17, ready ? C('#ff5d8f') : C('#b6bec9'), C('#ffffff'), 2.5); // 握把
      this.circle(lx - 5, knobY - 6, 5, C('#ffffff', 160));
      this.text(this.charging ? Math.round(this.power * 100) + '%' : '拉杆', lx, 748 + pad2, 13, C('#c9184a'));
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
      this.text('奖励每满 48 颗出 1 张 · 稀有度 80% / 15% / 5%', 220, 286, 11, C('#a05a7a'), false);
    }

    // 预计奖励徽章：机台面板顶部空白带，徽章底色+描边与普通提示行明确区分，随投入实时更新
    if (this.phase === 'bet' && !this.showCardInfo) {
      this.rr(127, 132, 192, 24, 12, C('#b3547e', 70));
      this.rr(124, 134, 192, 24, 12, C('#ffd9e5', 245), C('#e75480'), 2);
      this.text('预计奖励：' + this.bet * 2 + ' ~ ' + this.bet * 10 + ' 颗', 220, 146, 15, C('#7a1745'), true);
    } else if ((this.phase === 'add' || (this.phase === 'fly' && this.ball?.mode === 'wait')) && this.mult && now - this.multAt >= 1200 && !this.showCardInfo) {
      const win = this.bet * this.mult.value;
      const cards = Math.floor(win / CONFIG.cardPerCard); // 与结算一致：按奖励总数算卡
      this.rr(103, 132, 240, 24, 12, C('#8f2350', 80));
      this.rr(100, 134, 240, 24, 12, C('#ff5d8f', 245), C('#ffd23f'), 2.5);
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
