/* ═══════════════════════════════════════════════════════════════
   game.js — SKY STRIKE 게임 본체
   구조: Input → Entities(Player/Enemy/Bullet/Particle) → Game 루프 → UI
   ═══════════════════════════════════════════════════════════════ */
"use strict";

/* ── 상수 설정 (밸런스는 여기서 조절) ─────────────────────────── */
const CFG = {
  W: 480, H: 640,
  PLAYER_SPEED: 300,          // px/s
  FIRE_INTERVAL: 0.14,        // 연사 간격(초)
  BULLET_SPEED: 560,
  LIVES: 3,
  HIT_INVINCIBLE: 1.5,        // 피격 후 무적(초)
  EMP_COOLDOWN: 15,           // EMP 쿨타임(초)
  EMP_INVINCIBLE: 1.2,        // EMP 사용 시 무적(초)
  // 난이도 곡선: 시간이 지날수록 스폰 간격↓, 적탄 속도↑
  SPAWN_START: 1.4, SPAWN_MIN: 0.35,
  EBULLET_START: 140, EBULLET_MAX: 320,
  DIFF_RAMP: 90,              // 이 시간(초)에 걸쳐 최대 난이도 도달
};

/* ── 캔버스 ── */
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

/* ── 입력 처리 ── */
const keys = {};
addEventListener("keydown", (e) => {
  if (["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"," "].includes(e.key)) e.preventDefault();
  keys[e.key.toLowerCase()] = true;
  if (e.key.toLowerCase() === "z") Game.tryEMP();
});
addEventListener("keyup", (e) => { keys[e.key.toLowerCase()] = false; });

/* ── 유틸 ── */
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const hit = (a, b) =>
  Math.abs(a.x - b.x) < (a.r + b.r) && Math.abs(a.y - b.y) < (a.r + b.r);

/* ═══ 게임 본체 ═══ */
const Game = {
  state: "idle", // idle | playing | over
  player: null,
  bullets: [], ebullets: [], enemies: [], particles: [], stars: [],
  score: 0, time: 0,
  fireTimer: 0, spawnTimer: 0, empTimer: 0, empFlash: 0,
  last: 0,

  init() {
    // 배경 별
    this.stars = Array.from({ length: 70 }, () => ({
      x: rand(0, CFG.W), y: rand(0, CFG.H),
      s: rand(20, 90), r: rand(0.5, 1.6),
    }));
    requestAnimationFrame((t) => this.frame(t));
  },

  start() {
    this.player = {
      x: CFG.W / 2, y: CFG.H - 70, r: 14,
      lives: CFG.LIVES, inv: 0,
    };
    this.bullets = []; this.ebullets = []; this.enemies = []; this.particles = [];
    this.score = 0; this.time = 0;
    this.fireTimer = 0; this.spawnTimer = 0.6; this.empTimer = 0; this.empFlash = 0;
    this.state = "playing";
  },

  /* ── 난이도 곡선 ── */
  progress() { return clamp(this.time / CFG.DIFF_RAMP, 0, 1); },
  spawnInterval() { return CFG.SPAWN_START - (CFG.SPAWN_START - CFG.SPAWN_MIN) * this.progress(); },
  ebulletSpeed() { return CFG.EBULLET_START + (CFG.EBULLET_MAX - CFG.EBULLET_START) * this.progress(); },

  tryEMP() {
    if (this.state !== "playing" || this.empTimer > 0) return;
    this.empTimer = CFG.EMP_COOLDOWN;
    this.empFlash = 0.35;
    this.player.inv = Math.max(this.player.inv, CFG.EMP_INVINCIBLE);
    // 화면의 모든 적탄 제거 + 파편 효과
    for (const b of this.ebullets) this.burst(b.x, b.y, "#4dd6ff", 4);
    this.ebullets = [];
  },

  spawnEnemy() {
    const x = rand(30, CFG.W - 30);
    this.enemies.push({
      x, y: -30, r: 16,
      vy: rand(60, 110) + 60 * this.progress(),
      vx: rand(-40, 40),
      fire: rand(0.6, 1.8),
      hp: 1,
    });
  },

  burst(x, y, color, n = 10) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), s = rand(40, 220);
      this.particles.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: rand(0.25, 0.6), color,
      });
    }
  },

  damagePlayer() {
    const p = this.player;
    if (p.inv > 0) return;
    p.lives--;
    p.inv = CFG.HIT_INVINCIBLE;
    this.burst(p.x, p.y, "#ff5570", 16);
    if (p.lives <= 0) this.gameOver();
  },

  gameOver() {
    this.state = "over";
    UI.showGameOver(this.score);
  },

  /* ── 업데이트 ── */
  update(dt) {
    // 배경 별은 항상 흐름
    for (const s of this.stars) {
      s.y += s.s * dt;
      if (s.y > CFG.H) { s.y = -2; s.x = rand(0, CFG.W); }
    }
    if (this.state !== "playing") return;

    this.time += dt;
    this.score += Math.floor(dt * 10); // 생존 점수
    if (this.empTimer > 0) this.empTimer -= dt;
    if (this.empFlash > 0) this.empFlash -= dt;

    /* 플레이어 이동 */
    const p = this.player;
    let dx = (keys["arrowright"] ? 1 : 0) - (keys["arrowleft"] ? 1 : 0);
    let dy = (keys["arrowdown"] ? 1 : 0) - (keys["arrowup"] ? 1 : 0);
    if (dx && dy) { dx *= 0.707; dy *= 0.707; } // 대각선 보정
    p.x = clamp(p.x + dx * CFG.PLAYER_SPEED * dt, p.r, CFG.W - p.r);
    p.y = clamp(p.y + dy * CFG.PLAYER_SPEED * dt, p.r, CFG.H - p.r);
    if (p.inv > 0) p.inv -= dt;

    /* 연사 */
    this.fireTimer -= dt;
    if (keys[" "] && this.fireTimer <= 0) {
      this.fireTimer = CFG.FIRE_INTERVAL;
      this.bullets.push({ x: p.x - 8, y: p.y - 12, r: 4, vy: -CFG.BULLET_SPEED });
      this.bullets.push({ x: p.x + 8, y: p.y - 12, r: 4, vy: -CFG.BULLET_SPEED });
    }

    /* 적 스폰 */
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = this.spawnInterval();
      this.spawnEnemy();
    }

    /* 적 이동 + 발사 */
    for (const e of this.enemies) {
      e.y += e.vy * dt;
      e.x += e.vx * dt;
      if (e.x < e.r || e.x > CFG.W - e.r) e.vx *= -1;
      e.fire -= dt;
      if (e.fire <= 0 && e.y > 0 && e.y < CFG.H - 120) {
        e.fire = rand(1.2, 2.6) - 0.8 * this.progress();
        const ang = Math.atan2(p.y - e.y, p.x - e.x); // 플레이어 조준탄
        const sp = this.ebulletSpeed();
        this.ebullets.push({ x: e.x, y: e.y + 12, r: 5, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp });
      }
    }

    /* 탄 이동 */
    for (const b of this.bullets) b.y += b.vy * dt;
    for (const b of this.ebullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
    for (const pt of this.particles) {
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.life -= dt;
    }

    /* 충돌: 내 탄 → 적 */
    for (const b of this.bullets) {
      for (const e of this.enemies) {
        if (e.hp > 0 && hit(b, e)) {
          e.hp = 0; b.dead = true;
          this.score += 100;
          this.burst(e.x, e.y, "#ffd166", 12);
        }
      }
    }
    /* 충돌: 적/적탄 → 플레이어 */
    for (const e of this.enemies) if (e.hp > 0 && hit(e, p)) { e.hp = 0; this.burst(e.x, e.y, "#ffd166"); this.damagePlayer(); }
    for (const b of this.ebullets) if (hit(b, p)) { b.dead = true; this.damagePlayer(); }

    /* 정리 */
    this.bullets = this.bullets.filter((b) => !b.dead && b.y > -20);
    this.ebullets = this.ebullets.filter((b) => !b.dead && b.y < CFG.H + 20 && b.y > -20 && b.x > -20 && b.x < CFG.W + 20);
    this.enemies = this.enemies.filter((e) => e.hp > 0 && e.y < CFG.H + 40);
    this.particles = this.particles.filter((pt) => pt.life > 0);
  },

  /* ── 렌더 ── */
  draw() {
    ctx.clearRect(0, 0, CFG.W, CFG.H);

    // 별
    ctx.fillStyle = "#3a4a7a";
    for (const s of this.stars) ctx.fillRect(s.x, s.y, s.r, s.r);

    // EMP 섬광
    if (this.empFlash > 0) {
      ctx.fillStyle = `rgba(77,214,255,${this.empFlash * 0.9})`;
      ctx.fillRect(0, 0, CFG.W, CFG.H);
    }

    if (!this.player) return;

    // 내 탄
    ctx.fillStyle = "#8fe9ff";
    for (const b of this.bullets) ctx.fillRect(b.x - 2, b.y - 8, 4, 12);

    // 적탄
    ctx.fillStyle = "#ff5570";
    for (const b of this.ebullets) {
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    }

    // 적기 (역삼각형)
    for (const e of this.enemies) {
      ctx.fillStyle = "#c86bff";
      ctx.beginPath();
      ctx.moveTo(e.x, e.y + e.r);
      ctx.lineTo(e.x - e.r, e.y - e.r * 0.7);
      ctx.lineTo(e.x + e.r, e.y - e.r * 0.7);
      ctx.closePath(); ctx.fill();
    }

    // 플레이어 (무적 시 깜빡임)
    const p = this.player;
    const blink = p.inv > 0 && Math.floor(p.inv * 12) % 2 === 0;
    if (this.state === "playing" && !blink) {
      ctx.fillStyle = "#4dd6ff";
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - p.r);
      ctx.lineTo(p.x - p.r, p.y + p.r * 0.9);
      ctx.lineTo(p.x, p.y + p.r * 0.4);
      ctx.lineTo(p.x + p.r, p.y + p.r * 0.9);
      ctx.closePath(); ctx.fill();
      // 엔진 불꽃
      ctx.fillStyle = "#ffd166";
      ctx.fillRect(p.x - 2, p.y + p.r * 0.5, 4, rand(6, 12));
    }

    // 파티클
    for (const pt of this.particles) {
      ctx.globalAlpha = clamp(pt.life * 2, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - 2, pt.y - 2, 4, 4);
    }
    ctx.globalAlpha = 1;

    /* ── HUD ── */
    if (this.state === "playing") {
      ctx.font = "bold 18px Verdana";
      ctx.fillStyle = "#dfe6ff";
      ctx.textAlign = "left";
      ctx.fillText("SCORE " + this.score, 14, 28);

      // 목숨(하트)
      for (let i = 0; i < CFG.LIVES; i++) {
        ctx.fillStyle = i < p.lives ? "#ff5570" : "#2a3352";
        drawHeart(ctx, CFG.W - 100 + i * 30, 20, 9);
      }

      // EMP 쿨타임 바
      const ratio = 1 - clamp(this.empTimer / CFG.EMP_COOLDOWN, 0, 1);
      ctx.fillStyle = "#2a3352";
      ctx.fillRect(14, CFG.H - 26, 130, 12);
      ctx.fillStyle = ratio >= 1 ? "#4dd6ff" : "#5a6a9a";
      ctx.fillRect(14, CFG.H - 26, 130 * ratio, 12);
      ctx.font = "10px Verdana";
      ctx.fillStyle = "#dfe6ff";
      ctx.fillText(ratio >= 1 ? "EMP READY [Z]" : "EMP " + Math.ceil(this.empTimer) + "s", 16, CFG.H - 32);
    }
  },

  frame(t) {
    const dt = Math.min((t - this.last) / 1000, 0.05);
    this.last = t;
    this.update(dt);
    this.draw();
    requestAnimationFrame((tt) => this.frame(tt));
  },
};

function drawHeart(c, x, y, s) {
  c.beginPath();
  c.moveTo(x, y + s * 0.35);
  c.bezierCurveTo(x, y, x - s, y, x - s, y + s * 0.35);
  c.bezierCurveTo(x - s, y + s * 0.75, x, y + s, x, y + s * 1.25);
  c.bezierCurveTo(x, y + s, x + s, y + s * 0.75, x + s, y + s * 0.35);
  c.bezierCurveTo(x + s, y, x, y, x, y + s * 0.35);
  c.fill();
}

/* ═══ UI (오버레이/리더보드) ═══ */
const UI = {
  el: (id) => document.getElementById(id),

  init() {
    this.el("btn-start").onclick = () => { this.hideAll(); Game.start(); };
    this.el("btn-restart").onclick = () => { this.hideAll(); Game.start(); };
    this.el("btn-board").onclick = () => this.showBoard();
    this.el("btn-board-close").onclick = () => {
      this.el("screen-board").classList.add("hidden");
      if (Game.state !== "playing") this.el(Game.state === "over" ? "screen-over" : "screen-start").classList.remove("hidden");
    };
    this.el("btn-submit").onclick = () => this.submitScore();
    this.el("player-name").addEventListener("keydown", (e) => {
      e.stopPropagation(); // 입력 중 게임 키 차단
      if (e.key === "Enter") this.submitScore();
    });
  },

  hideAll() {
    for (const id of ["screen-start", "screen-over", "screen-board"])
      this.el(id).classList.add("hidden");
  },

  showGameOver(score) {
    this.el("final-score").textContent = score;
    this.el("submit-msg").textContent = "";
    this.el("btn-submit").disabled = false;
    this.el("screen-over").classList.remove("hidden");
    this.el("player-name").focus();
  },

  async submitScore() {
    const name = this.el("player-name").value.trim();
    const msg = this.el("submit-msg");
    if (!name) { msg.textContent = "이름을 입력하세요."; return; }
    this.el("btn-submit").disabled = true;
    msg.textContent = "등록 중…";
    try {
      await Leaderboard.submit(name, Game.score);
      msg.textContent = Leaderboard.isOnline()
        ? "글로벌 랭킹에 등록되었습니다!"
        : "이 기기에 저장되었습니다. (Firebase 미설정)";
    } catch (e) {
      console.error(e);
      msg.textContent = "등록 실패. 잠시 후 다시 시도하세요.";
      this.el("btn-submit").disabled = false;
    }
  },

  async showBoard() {
    this.hideAll();
    const board = this.el("screen-board");
    const list = this.el("board-list");
    board.classList.remove("hidden");
    list.innerHTML = "<li>불러오는 중…</li>";
    try {
      const rows = await Leaderboard.top(10);
      list.innerHTML = rows.length
        ? rows.map((r) => `<li><span>${escapeHtml(r.name)}</span><span class="score">${r.score}</span></li>`).join("")
        : "<li>아직 기록이 없습니다.</li>";
    } catch (e) {
      console.error(e);
      list.innerHTML = "<li>불러오기 실패</li>";
    }
  },
};

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* ── 시작 ── */
UI.init();
Game.init();
