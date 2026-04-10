'use client';

import { useRef, useEffect, useCallback } from 'react';

const STATE_MENU = 0;
const STATE_PLAYING = 1;
const STATE_DEAD = 2;

const BASE_SPEED = 5;
const SEG_WIDTH = 60;
const BASE_HALF_GAP = 120;
const MIN_HALF_GAP = 52;

interface CorridorSeg {
  worldX: number;
  topY: number;
  botY: number;
}

interface Obstacle {
  worldX: number;
  fromTop: boolean;
  spikeH: number;
  width: number;
}

interface BgParticle {
  x: number;
  y: number;
  size: number;
  speedFactor: number;
  alpha: number;
}

interface DeathParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  decay: number;
  r: number;
  g: number;
  b: number;
}

interface TrailPoint {
  worldX: number;
  y: number;
}

interface GameState {
  state: number;
  holding: boolean;
  score: number;
  bestScore: number;
  speed: number;
  frameCount: number;
  shakeX: number;
  shakeY: number;
  shakeTime: number;
  flashAlpha: number;
  canRestart: boolean;
  cameraX: number;
  playerWorldX: number;
  playerY: number;
  corridorCenterY: number;
  corridorDrift: number;
  corridorHalfGap: number;
  nextObstacleWorldX: number;
  W: number;
  H: number;
  playerTrail: TrailPoint[];
  corridorSegs: CorridorSeg[];
  obstacles: Obstacle[];
  bgParticles: BgParticle[];
  deathParticles: DeathParticle[];
}

export default function WaveDashGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scoreRef = useRef<HTMLDivElement>(null);
  const bestScoreRef = useRef<HTMLDivElement>(null);
  const startScreenRef = useRef<HTMLDivElement>(null);
  const deathScreenRef = useRef<HTMLDivElement>(null);
  const finalScoreRef = useRef<HTMLDivElement>(null);
  const bestLabelRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number>(0);
  const gsRef = useRef<GameState | null>(null);

  const getCorridorAt = useCallback((gs: GameState, wx: number) => {
    const segs = gs.corridorSegs;
    for (let i = 0; i < segs.length - 1; i++) {
      const s = segs[i];
      const sn = segs[i + 1];
      if (wx >= s.worldX && wx < sn.worldX) {
        const t = (wx - s.worldX) / SEG_WIDTH;
        return {
          top: s.topY + (sn.topY - s.topY) * t,
          bot: s.botY + (sn.botY - s.botY) * t,
        };
      }
    }
    if (segs.length > 0) {
      const last = segs[segs.length - 1];
      return { top: last.topY, bot: last.botY };
    }
    return { top: 0, bot: gs.H };
  }, []);

  const generateCorridorTo = useCallback((gs: GameState, worldXEnd: number) => {
    let lastX = gs.corridorSegs.length > 0
      ? gs.corridorSegs[gs.corridorSegs.length - 1].worldX + SEG_WIDTH
      : 0;

    while (lastX < worldXEnd) {
      const diff = Math.min(gs.score / 6000, 1);
      gs.corridorHalfGap = BASE_HALF_GAP - diff * (BASE_HALF_GAP - MIN_HALF_GAP);

      gs.corridorDrift += (Math.random() - 0.5) * 0.8;
      gs.corridorDrift *= 0.98;
      gs.corridorDrift = Math.max(-2, Math.min(2, gs.corridorDrift));
      gs.corridorCenterY += gs.corridorDrift * (SEG_WIDTH / 10);

      const margin = gs.corridorHalfGap + 40;
      if (gs.corridorCenterY < margin) {
        gs.corridorCenterY = margin;
        gs.corridorDrift = Math.abs(gs.corridorDrift);
      }
      if (gs.corridorCenterY > gs.H - margin) {
        gs.corridorCenterY = gs.H - margin;
        gs.corridorDrift = -Math.abs(gs.corridorDrift);
      }

      gs.corridorSegs.push({
        worldX: lastX,
        topY: gs.corridorCenterY - gs.corridorHalfGap,
        botY: gs.corridorCenterY + gs.corridorHalfGap,
      });
      lastX += SEG_WIDTH;
    }
  }, []);

  const initBgParticles = useCallback((gs: GameState) => {
    gs.bgParticles = [];
    for (let i = 0; i < 50; i++) {
      gs.bgParticles.push({
        x: Math.random() * gs.W,
        y: Math.random() * gs.H,
        size: Math.random() * 2 + 0.5,
        speedFactor: Math.random() * 0.3 + 0.1,
        alpha: Math.random() * 0.25 + 0.05,
      });
    }
  }, []);

  const initGame = useCallback((gs: GameState) => {
    gs.cameraX = 0;
    gs.playerWorldX = gs.W * 0.2;
    gs.playerY = gs.H / 2;
    gs.playerTrail = [{ worldX: gs.playerWorldX, y: gs.playerY }];
    gs.score = 0;
    gs.speed = BASE_SPEED;
    gs.frameCount = 0;
    gs.deathParticles = [];
    gs.flashAlpha = 0;
    gs.shakeTime = 0;
    gs.canRestart = false;

    gs.corridorSegs = [];
    gs.corridorCenterY = gs.H / 2;
    gs.corridorDrift = 0;
    gs.corridorHalfGap = BASE_HALF_GAP;
    generateCorridorTo(gs, gs.W + 400);

    gs.obstacles = [];
    gs.nextObstacleWorldX = gs.playerWorldX + gs.W * 0.6;

    initBgParticles(gs);
  }, [generateCorridorTo, initBgParticles]);

  const spawnObstacle = useCallback((gs: GameState, wx: number) => {
    const c = getCorridorAt(gs, wx);
    const gap = c.bot - c.top;
    const fromTop = Math.random() < 0.5;
    const spikeH = gap * (0.2 + Math.random() * 0.3);
    const spikeW = 22 + Math.random() * 18;
    gs.obstacles.push({ worldX: wx, fromTop, spikeH, width: spikeW });
  }, [getCorridorAt]);

  const checkCollision = useCallback((gs: GameState) => {
    const r = 5;
    const c = getCorridorAt(gs, gs.playerWorldX);

    if (gs.playerY - r < c.top || gs.playerY + r > c.bot) return true;

    for (const ob of gs.obstacles) {
      const dx = gs.playerWorldX - ob.worldX;
      if (Math.abs(dx) > ob.width / 2 + r) continue;

      const oc = getCorridorAt(gs, ob.worldX);
      const baseY = ob.fromTop ? oc.top : oc.bot;
      const tipY = ob.fromTop ? oc.top + ob.spikeH : oc.bot - ob.spikeH;

      const t = 1 - Math.abs(dx) / (ob.width / 2 + r);
      const edgeY = baseY + (tipY - baseY) * t;
      if (ob.fromTop && gs.playerY - r < edgeY) return true;
      if (!ob.fromTop && gs.playerY + r > edgeY) return true;
    }

    return false;
  }, [getCorridorAt]);

  const die = useCallback((gs: GameState) => {
    gs.state = STATE_DEAD;
    gs.shakeTime = 20;
    gs.flashAlpha = 0.8;
    gs.holding = false;

    const screenX = gs.playerWorldX - gs.cameraX;
    for (let i = 0; i < 40; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = Math.random() * 8 + 2;
      const cyan = Math.random() < 0.6;
      gs.deathParticles.push({
        x: screenX, y: gs.playerY,
        vx: Math.cos(angle) * spd, vy: Math.sin(angle) * spd,
        size: Math.random() * 4 + 1,
        life: 1, decay: 0.012 + Math.random() * 0.02,
        r: cyan ? 0 : 255, g: cyan ? 255 : 80, b: cyan ? 255 : 80,
      });
    }

    if (gs.score > gs.bestScore) {
      gs.bestScore = gs.score;
      try { localStorage.setItem('wdBest', gs.bestScore.toString()); } catch {}
    }
    if (bestScoreRef.current) bestScoreRef.current.textContent = 'BEST: ' + gs.bestScore;
    if (finalScoreRef.current) finalScoreRef.current.textContent = String(gs.score);
    if (bestLabelRef.current) bestLabelRef.current.textContent = 'BEST: ' + gs.bestScore;

    setTimeout(() => {
      if (deathScreenRef.current) deathScreenRef.current.style.display = 'flex';
      setTimeout(() => { gs.canRestart = true; }, 400);
    }, 500);
  }, []);

  const update = useCallback((gs: GameState) => {
    if (gs.state !== STATE_PLAYING) return;
    gs.frameCount++;

    gs.speed = BASE_SPEED + Math.min(gs.score / 2500, 4);

    const dy = gs.holding ? -gs.speed : gs.speed;
    gs.playerY += dy;
    gs.playerWorldX += gs.speed;
    gs.cameraX = gs.playerWorldX - gs.W * 0.2;

    gs.playerTrail.push({ worldX: gs.playerWorldX, y: gs.playerY });
    if (gs.playerTrail.length > 600) gs.playerTrail.shift();

    generateCorridorTo(gs, gs.playerWorldX + gs.W + 400);

    while (gs.corridorSegs.length > 2 && gs.corridorSegs[1].worldX < gs.cameraX - 200) {
      gs.corridorSegs.shift();
    }

    const diff = Math.min(gs.score / 5000, 1);
    const interval = 300 - diff * 180;
    while (gs.nextObstacleWorldX < gs.playerWorldX + gs.W) {
      spawnObstacle(gs, gs.nextObstacleWorldX);
      gs.nextObstacleWorldX += interval;
    }

    gs.obstacles = gs.obstacles.filter(ob => ob.worldX > gs.cameraX - 100);

    while (gs.playerTrail.length > 1 && gs.playerTrail[0].worldX < gs.cameraX - 50) {
      gs.playerTrail.shift();
    }

    gs.score = Math.floor(gs.playerWorldX * 0.15);
    if (scoreRef.current) scoreRef.current.textContent = String(gs.score);

    if (gs.frameCount > 30 && checkCollision(gs)) {
      die(gs);
    }
  }, [generateCorridorTo, spawnObstacle, checkCollision, die]);

  const worldToScreen = (gs: GameState, wx: number) => wx - gs.cameraX;

  const drawBg = useCallback((ctx: CanvasRenderingContext2D, gs: GameState) => {
    const { W, H } = gs;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#08061a');
    bg.addColorStop(0.5, '#0d0a20');
    bg.addColorStop(1, '#08061a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.globalAlpha = 0.04;
    ctx.strokeStyle = '#a855f7';
    ctx.lineWidth = 1;
    const gridSp = 50;
    const gridOffX = gs.cameraX % gridSp;
    for (let x = -gridOffX; x < W + gridSp; x += gridSp) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 0; y < H; y += gridSp) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    ctx.globalAlpha = 1;

    for (const p of gs.bgParticles) {
      const sx = ((p.x - gs.cameraX * p.speedFactor) % W + W) % W;
      ctx.beginPath();
      ctx.arc(sx, p.y, p.size, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(168, 85, 247, ${p.alpha})`;
      ctx.fill();
    }
  }, []);

  const drawCorridor = useCallback((ctx: CanvasRenderingContext2D, gs: GameState) => {
    const { W, H } = gs;
    if (gs.corridorSegs.length < 2) return;

    const pts: { sx: number; topY: number; botY: number }[] = [];
    for (const seg of gs.corridorSegs) {
      const sx = worldToScreen(gs, seg.worldX);
      if (sx > W + 100) break;
      if (sx < -100) continue;
      pts.push({ sx, topY: seg.topY, botY: seg.botY });
    }
    if (pts.length < 2) return;

    ctx.beginPath();
    ctx.moveTo(pts[0].sx, 0);
    for (const p of pts) ctx.lineTo(p.sx, p.topY);
    ctx.lineTo(pts[pts.length - 1].sx, 0);
    ctx.closePath();
    const tg = ctx.createLinearGradient(0, 0, 0, H * 0.35);
    tg.addColorStop(0, '#1a0a3a');
    tg.addColorStop(1, '#2d1566');
    ctx.fillStyle = tg;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(pts[0].sx, H);
    for (const p of pts) ctx.lineTo(p.sx, p.botY);
    ctx.lineTo(pts[pts.length - 1].sx, H);
    ctx.closePath();
    const bg2 = ctx.createLinearGradient(0, H * 0.65, 0, H);
    bg2.addColorStop(0, '#2d1566');
    bg2.addColorStop(1, '#1a0a3a');
    ctx.fillStyle = bg2;
    ctx.fill();

    ctx.save();
    ctx.globalAlpha = 0.12;
    const patSize = 28;
    const offX = gs.cameraX % (patSize * 2);
    for (let row = 0; row < Math.ceil(H / patSize) + 1; row++) {
      for (let col = -2; col < Math.ceil(W / patSize) + 3; col++) {
        const cx = col * patSize - offX + (row % 2) * patSize / 2;
        const cy = row * patSize;

        const worldXHere = cx + gs.cameraX;
        const c = getCorridorAt(gs, worldXHere);
        const inTop = cy < c.top - 8;
        const inBot = cy > c.bot + 8;
        if (!inTop && !inBot) continue;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#a855f7';
        ctx.fillRect(-patSize * 0.28, -patSize * 0.28, patSize * 0.56, patSize * 0.56);
        ctx.restore();
      }
    }
    ctx.restore();

    ctx.lineWidth = 3;
    ctx.shadowBlur = 15;
    ctx.shadowColor = '#a855f7';
    ctx.strokeStyle = '#fff';

    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) ctx.moveTo(pts[i].sx, pts[i].topY);
      else ctx.lineTo(pts[i].sx, pts[i].topY);
    }
    ctx.stroke();

    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) ctx.moveTo(pts[i].sx, pts[i].botY);
      else ctx.lineTo(pts[i].sx, pts[i].botY);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
  }, [getCorridorAt]);

  const drawObstacles = useCallback((ctx: CanvasRenderingContext2D, gs: GameState) => {
    const { W } = gs;
    for (const ob of gs.obstacles) {
      const sx = worldToScreen(gs, ob.worldX);
      if (sx < -60 || sx > W + 60) continue;

      const c = getCorridorAt(gs, ob.worldX);
      const baseY = ob.fromTop ? c.top : c.bot;
      const tipY = ob.fromTop ? c.top + ob.spikeH : c.bot - ob.spikeH;

      ctx.beginPath();
      ctx.moveTo(sx - ob.width / 2, baseY);
      ctx.lineTo(sx, tipY);
      ctx.lineTo(sx + ob.width / 2, baseY);
      ctx.closePath();

      ctx.fillStyle = 'rgba(255, 50, 80, 0.9)';
      ctx.shadowColor = '#f44';
      ctx.shadowBlur = 16;
      ctx.fill();
      ctx.strokeStyle = '#ff8';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }, [getCorridorAt]);

  const drawWaveTrail = useCallback((ctx: CanvasRenderingContext2D, gs: GameState) => {
    if (gs.playerTrail.length < 2) return;

    const thickness = 16;
    const screenTrail = gs.playerTrail.map(p => ({ x: worldToScreen(gs, p.worldX), y: p.y }));

    ctx.beginPath();
    ctx.moveTo(screenTrail[0].x, screenTrail[0].y - thickness / 2);
    for (let i = 1; i < screenTrail.length; i++) {
      ctx.lineTo(screenTrail[i].x, screenTrail[i].y - thickness / 2);
    }
    for (let i = screenTrail.length - 1; i >= 0; i--) {
      ctx.lineTo(screenTrail[i].x, screenTrail[i].y + thickness / 2);
    }
    ctx.closePath();

    const grd = ctx.createLinearGradient(screenTrail[0].x, 0, screenTrail[screenTrail.length - 1].x, 0);
    grd.addColorStop(0, 'rgba(168, 85, 247, 0)');
    grd.addColorStop(0.2, 'rgba(168, 85, 247, 0.3)');
    grd.addColorStop(0.6, 'rgba(168, 85, 247, 0.6)');
    grd.addColorStop(1, 'rgba(168, 85, 247, 0.85)');
    ctx.fillStyle = grd;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(screenTrail[0].x, screenTrail[0].y);
    for (let i = 1; i < screenTrail.length; i++) ctx.lineTo(screenTrail[i].x, screenTrail[i].y);
    const lg = ctx.createLinearGradient(screenTrail[0].x, 0, screenTrail[screenTrail.length - 1].x, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.3, 'rgba(255,255,255,0.15)');
    lg.addColorStop(1, 'rgba(255,255,255,0.9)');
    ctx.strokeStyle = lg;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(screenTrail[0].x, screenTrail[0].y);
    for (let i = 1; i < screenTrail.length; i++) ctx.lineTo(screenTrail[i].x, screenTrail[i].y);
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.1)';
    ctx.lineWidth = thickness + 14;
    ctx.stroke();
  }, []);

  const drawPlayer = useCallback((ctx: CanvasRenderingContext2D, gs: GameState) => {
    if (gs.state === STATE_DEAD) return;

    const sx = worldToScreen(gs, gs.playerWorldX);
    const py = gs.playerY;
    const size = 15;

    ctx.save();
    ctx.translate(sx, py);
    const angle = gs.holding ? -Math.PI / 4 : Math.PI / 4;
    ctx.rotate(angle);

    ctx.beginPath();
    ctx.moveTo(size, 0);
    ctx.lineTo(-size * 0.65, -size * 0.7);
    ctx.lineTo(-size * 0.25, 0);
    ctx.lineTo(-size * 0.65, size * 0.7);
    ctx.closePath();

    ctx.shadowColor = '#fff';
    ctx.shadowBlur = 20;
    ctx.fillStyle = '#fff';
    ctx.fill();

    ctx.shadowBlur = 30;
    ctx.shadowColor = '#a855f7';
    ctx.strokeStyle = '#a855f7';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.restore();
  }, []);

  const drawDeathParticles = useCallback((ctx: CanvasRenderingContext2D, gs: GameState) => {
    for (const p of gs.deathParticles) {
      const alpha = p.life;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${p.r}, ${p.g}, ${p.b}, ${alpha})`;
      ctx.shadowColor = `rgba(${p.r}, ${p.g}, ${p.b}, ${alpha * 0.5})`;
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }, []);

  const drawProgress = useCallback((ctx: CanvasRenderingContext2D, gs: GameState) => {
    if (gs.state !== STATE_PLAYING) return;
    const { W, H } = gs;
    const diff = Math.min(gs.score / 6000, 1);
    const barW = W * 0.25;
    const barH = 3;
    const barX = (W - barW) / 2;
    const barY = H - 18;

    ctx.fillStyle = 'rgba(168, 85, 247, 0.15)';
    ctx.fillRect(barX, barY, barW, barH);
    const grd = ctx.createLinearGradient(barX, 0, barX + barW * diff, 0);
    grd.addColorStop(0, '#a855f7');
    grd.addColorStop(1, '#f0f');
    ctx.fillStyle = grd;
    ctx.shadowColor = '#a855f7';
    ctx.shadowBlur = 6;
    ctx.fillRect(barX, barY, barW * diff, barH);
    ctx.shadowBlur = 0;
  }, []);

  const updateEffects = useCallback((gs: GameState) => {
    if (gs.shakeTime > 0) {
      gs.shakeTime--;
      const intensity = gs.shakeTime * 0.8;
      gs.shakeX = (Math.random() - 0.5) * intensity;
      gs.shakeY = (Math.random() - 0.5) * intensity;
    } else {
      gs.shakeX = gs.shakeY = 0;
    }

    if (gs.flashAlpha > 0) gs.flashAlpha -= 0.04;

    for (const p of gs.deathParticles) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.1; p.life -= p.decay;
    }
    gs.deathParticles = gs.deathParticles.filter(p => p.life > 0);
  }, []);

  const draw = useCallback((ctx: CanvasRenderingContext2D, gs: GameState) => {
    const { W, H } = gs;
    ctx.save();
    ctx.translate(gs.shakeX, gs.shakeY);

    drawBg(ctx, gs);

    if (gs.state === STATE_PLAYING || gs.state === STATE_DEAD) {
      drawCorridor(ctx, gs);
      drawObstacles(ctx, gs);
      drawWaveTrail(ctx, gs);
      drawPlayer(ctx, gs);
      drawDeathParticles(ctx, gs);
    }

    if (gs.flashAlpha > 0) {
      ctx.fillStyle = `rgba(255, 60, 60, ${gs.flashAlpha})`;
      ctx.fillRect(0, 0, W, H);
    }

    ctx.globalAlpha = 0.025;
    for (let y = 0; y < H; y += 3) { ctx.fillStyle = '#000'; ctx.fillRect(0, y, W, 1); }
    ctx.globalAlpha = 1;

    drawProgress(ctx, gs);
    ctx.restore();
  }, [drawBg, drawCorridor, drawObstacles, drawWaveTrail, drawPlayer, drawDeathParticles, drawProgress]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let bestScore = 0;
    try { bestScore = parseInt(localStorage.getItem('wdBest') || '0'); } catch {}

    const gs: GameState = {
      state: STATE_MENU,
      holding: false,
      score: 0,
      bestScore,
      speed: BASE_SPEED,
      frameCount: 0,
      shakeX: 0,
      shakeY: 0,
      shakeTime: 0,
      flashAlpha: 0,
      canRestart: false,
      cameraX: 0,
      playerWorldX: 0,
      playerY: 0,
      corridorCenterY: 0,
      corridorDrift: 0,
      corridorHalfGap: BASE_HALF_GAP,
      nextObstacleWorldX: 0,
      W: window.innerWidth,
      H: window.innerHeight,
      playerTrail: [],
      corridorSegs: [],
      obstacles: [],
      bgParticles: [],
      deathParticles: [],
    };

    gsRef.current = gs;

    if (bestScoreRef.current) bestScoreRef.current.textContent = 'BEST: ' + gs.bestScore;

    canvas.width = gs.W;
    canvas.height = gs.H;

    initGame(gs);

    const onResize = () => {
      gs.W = window.innerWidth;
      gs.H = window.innerHeight;
      canvas.width = gs.W;
      canvas.height = gs.H;
    };

    const onDown = (e?: Event) => {
      if (e) e.preventDefault();
      if (gs.state === STATE_MENU) {
        gs.state = STATE_PLAYING;
        if (startScreenRef.current) startScreenRef.current.style.display = 'none';
        initGame(gs);
        gs.holding = true;
      } else if (gs.state === STATE_DEAD && gs.canRestart) {
        gs.state = STATE_PLAYING;
        if (deathScreenRef.current) deathScreenRef.current.style.display = 'none';
        initGame(gs);
        gs.holding = true;
      } else if (gs.state === STATE_PLAYING) {
        gs.holding = true;
      }
    };

    const onUp = (e?: Event) => {
      if (e) e.preventDefault();
      gs.holding = false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        onDown();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        onUp();
      }
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchstart', onDown, { passive: false });
    window.addEventListener('touchend', onUp, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const loop = () => {
      update(gs);
      updateEffects(gs);
      draw(ctx, gs);
      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchstart', onDown);
      window.removeEventListener('touchend', onUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [initGame, update, updateEffects, draw]);

  return (
    <>
      <canvas ref={canvasRef} id="game" />
      <div ref={scoreRef} id="score-display">0</div>
      <div ref={bestScoreRef} id="best-score-display">BEST: 0</div>

      <div ref={startScreenRef} className="screen-overlay start-screen">
        <h1>WAVE DASH</h1>
        <div className="subtitle">Endless Wave Mode</div>
        <div className="prompt">Click or press Space to play</div>
        <div className="controls">Hold to go up &middot; Release to go down</div>
      </div>

      <div ref={deathScreenRef} className="screen-overlay death-screen">
        <h2>CRASHED</h2>
        <div ref={finalScoreRef} className="final-score">0</div>
        <div ref={bestLabelRef} className="best-label">BEST: 0</div>
        <div className="prompt">Click or press Space to retry</div>
      </div>
    </>
  );
}
