// MARKAZ AT-TA'ALLUM — Head-Only 3D Taalo Robot (Three.js) + Multi-Click Expressions + 3D Chat Stage
// - Faithfully sculpted 3D Head-Only Robot matching the cute 2D Markaz Taalo reference:
//   * Glossy snow-white rounded dome helmet with flush curved sky-blue panel seams
//   * Seamless ellipsoid-projected rounded-pill dark-navy visor (ZERO sharp rectangular edges!)
//   * Vibrant glowing sky-blue oval eyes with specular sparkles, animated talking mouth,
//     curious eye roaming, blinking & 8 distinct cute expressions
//   * Snug sky-blue mechanical ear-pods with dark-navy socket rings & cyan accents
//   * Crisp beveled silver-white Hilal crescent centered on top with guaranteed zero-clipping framing
// - Tapping Taalo cycles expressive reactions, animations, talking mouth & sounds (never forces chat open!)
// - Clicking "Tanya Taalo 3D" opens the WhatsApp-style chat featuring the same real 3D Taalo robot!

import { TAALO_GEMINI_API_KEY, TAALO_GEMINI_MODEL } from './taalo-config.js';

let activeCleanup = null;
let svgUidCounter = 0;
let threeModulesPromise = null;

// ============================================================================
// 1. PROCEDURAL WEB AUDIO ENGINE (Expressive Robot Chirps, Giggles & Quiz Chimes)
// ============================================================================
const SOUND_PREF_KEY = 'markaz:taalo:sound';

class TaaloSoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    try {
      this.muted = localStorage.getItem(SOUND_PREF_KEY) === 'muted';
    } catch {
      this.muted = false;
    }
    this.listeners = new Set();
  }

  ensureContext() {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  isMuted() {
    return this.muted;
  }

  toggleMute() {
    this.muted = !this.muted;
    try {
      localStorage.setItem(SOUND_PREF_KEY, this.muted ? 'muted' : 'on');
    } catch {
      // ignore storage errors
    }
    this.listeners.forEach(fn => {
      try { fn(this.muted); } catch {}
    });
    if (!this.muted) this.pop();
    return this.muted;
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  tone(freqStart, freqEnd, duration, { type = 'sine', gain = 0.085, delay = 0 } = {}) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t0);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + duration);
    }
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.linearRampToValueAtTime(gain, t0 + Math.min(0.02, duration * 0.25));
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  pop() {
    this.tone(520, 790, 0.085, { type: 'sine', gain: 0.075 });
  }

  chirp() {
    this.tone(580, 920, 0.11, { type: 'triangle', gain: 0.08, delay: 0 });
    this.tone(860, 1180, 0.13, { type: 'sine', gain: 0.075, delay: 0.09 });
  }

  giggle() {
    this.tone(660, 880, 0.08, { type: 'sine', gain: 0.075, delay: 0 });
    this.tone(760, 1020, 0.08, { type: 'sine', gain: 0.075, delay: 0.085 });
    this.tone(880, 1240, 0.11, { type: 'triangle', gain: 0.08, delay: 0.17 });
  }

  surprise() {
    this.tone(420, 980, 0.14, { type: 'sine', gain: 0.08, delay: 0 });
    this.tone(980, 760, 0.09, { type: 'triangle', gain: 0.06, delay: 0.12 });
  }

  swoop() {
    this.tone(360, 880, 0.2, { type: 'sine', gain: 0.07, delay: 0 });
    this.tone(1046, 1318, 0.13, { type: 'triangle', gain: 0.055, delay: 0.11 });
  }

  correct() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.tone(n, n * 1.01, 0.17, { type: idx === 3 ? 'triangle' : 'sine', gain: 0.09, delay: idx * 0.068 });
    });
  }

  wrong() {
    this.tone(340, 290, 0.14, { type: 'triangle', gain: 0.07, delay: 0 });
    this.tone(285, 240, 0.19, { type: 'sine', gain: 0.065, delay: 0.12 });
  }

  fanfare() {
    const seq = [
      [523.25, 0.0, 0.13],
      [659.25, 0.1, 0.13],
      [783.99, 0.2, 0.13],
      [1046.5, 0.31, 0.26],
      [783.99, 0.45, 0.12],
      [1046.5, 0.56, 0.36]
    ];
    seq.forEach(([freq, delay, dur]) => {
      this.tone(freq, freq, dur, { type: 'triangle', gain: 0.09, delay });
    });
  }
}

export const taaloAudio = new TaaloSoundEngine();

// ============================================================================
// 2. THREE.JS LOADER & FAITHFUL HEAD-ONLY 3D TAALO + PILL-PROJECTED VISOR FACE
// ============================================================================
function loadThreeModules() {
  if (!threeModulesPromise) {
    threeModulesPromise = Promise.all([
      import('https://esm.sh/three@0.170.0'),
      import('https://esm.sh/three@0.170.0/examples/jsm/environments/RoomEnvironment.js')
    ]).then(([THREE, { RoomEnvironment }]) => ({ THREE, RoomEnvironment }));
  }
  return threeModulesPromise;
}

function isSoftwareWebGL(renderer) {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const name = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    return /SwiftShader|llvmpipe|Software|Mesa/i.test(name);
  } catch {
    return false;
  }
}

function createVisorFaceController(THREE, maxAnisotropy = 4) {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, maxAnisotropy);

  const state = {
    mood: 'curious', // curious | happy | wink | star | celebrate | surprised | blush | cool | thinking | encourage
    blink: 0,
    lookX: 0,
    lookY: 0,
    talkPhase: 0,
    talking: false,
    lastHash: ''
  };

  function drawPill(x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function drawSparkStar(cx, cy, rOuter, rInner) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 - Math.PI / 2;
      const r = i % 2 === 0 ? rOuter : rInner;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  function drawBlueEye(cx, cy, w, h) {
    const grad = ctx.createRadialGradient(cx - w * 0.14, cy - h * 0.18, 4, cx, cy, Math.max(w, h) * 0.72);
    grad.addColorStop(0, '#d6fbff');
    grad.addColorStop(0.45, '#6ce6ff');
    grad.addColorStop(1, '#2cb9f6');
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 24;
    ctx.fillStyle = grad;
    drawPill(cx - w / 2, cy - h / 2, w, h, Math.min(w, h) / 2);
    ctx.fill();

    if (h > 30) {
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx - w * 0.18, cy - h * 0.2, Math.min(12, w * 0.16), 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx + w * 0.17, cy + h * 0.18, Math.min(5, w * 0.075), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawTalkingOrSmileMouth(cx, cy, { wide = false, openHappy = false, surprised = false, color = '#6ce6ff' } = {}) {
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;

    if (state.talking) {
      // Smooth animated talking mouth synced to speech!
      const wave = 0.5 + 0.5 * Math.sin(state.talkPhase * 13);
      const mw = 54 + wave * 16;
      const mh = 18 + wave * 28;
      ctx.fillStyle = color;
      drawPill(cx - mw / 2, cy - mh / 2 + 4, mw, mh, Math.min(mw, mh) / 2);
      ctx.fill();
      // Cute inner glow line
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#dffbff';
      drawPill(cx - mw * 0.28, cy + mh * 0.08, mw * 0.56, Math.max(5, mh * 0.26), 8);
      ctx.fill();
      return;
    }

    if (surprised) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 4, 18, 22, 0, 0, Math.PI * 2);
      ctx.stroke();
      return;
    }

    if (openHappy) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(cx - 42, cy - 6);
      ctx.lineTo(cx + 42, cy - 6);
      ctx.quadraticCurveTo(cx, cy + 46, cx - 42, cy - 6);
      ctx.closePath();
      ctx.fill();
      return;
    }

    // Faithful cute curved cyan smile matching the 2D Taalo reference!
    ctx.strokeStyle = color;
    ctx.lineWidth = 13;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const span = wide ? 38 : 31;
    const dip = wide ? 28 : 22;
    ctx.moveTo(cx - span, cy - 2);
    ctx.quadraticCurveTo(cx, cy + dip, cx + span, cy - 2);
    ctx.stroke();
  }

  function redraw(force = false) {
    const isCoarse = typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth <= 768);
    const lookSteps = isCoarse ? 8 : 16;
    const blinkSteps = isCoarse ? 8 : 14;
    const hash = `${state.mood}|${Math.round(state.blink * blinkSteps)}|${Math.round(state.lookX * lookSteps)}|${Math.round(state.lookY * lookSteps)}|${state.talking || state.mood === 'thinking' ? Math.round(state.talkPhase * 8) : 0}`;
    if (!force && hash === state.lastHash) return;
    state.lastHash = hash;

    // Deep glossy navy visor screen matching the 2D Taalo reference
    const bg = ctx.createLinearGradient(0, 0, 0, canvas.height);
    bg.addColorStop(0, '#09182e');
    bg.addColorStop(0.5, '#102849');
    bg.addColorStop(1, '#193b66');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Soft glass curvature sheen across top of visor
    const topSheen = ctx.createLinearGradient(0, 12, 0, 120);
    topSheen.addColorStop(0, 'rgba(204, 244, 255, 0.24)');
    topSheen.addColorStop(1, 'rgba(204, 244, 255, 0)');
    ctx.fillStyle = topSheen;
    ctx.beginPath();
    ctx.ellipse(320, 44, 236, 40, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle glass reflection diagonal
    ctx.save();
    ctx.globalAlpha = 0.06;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(118, 0);
    ctx.lineTo(205, 0);
    ctx.lineTo(135, canvas.height);
    ctx.lineTo(48, canvas.height);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    const ox = state.lookX * 36;
    const oy = state.lookY * 22;

    ctx.save();
    ctx.translate(ox, oy);

    const leftX = 224;
    const rightX = 416;
    const eyeY = 178;
    const mouthY = 264;

    // Soft glowing cheeks
    const isWarmCheek = state.mood === 'blush' || state.mood === 'happy' || state.mood === 'celebrate' || state.mood === 'star';
    ctx.fillStyle = state.mood === 'blush'
      ? 'rgba(251, 113, 133, 0.55)'
      : isWarmCheek
        ? 'rgba(251, 191, 36, 0.34)'
        : 'rgba(56, 189, 248, 0.24)';
    ctx.beginPath();
    ctx.ellipse(144, 248, 34, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(496, 248, 34, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    if (state.mood === 'happy') {
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 20;
      ctx.strokeStyle = '#7cecff';
      ctx.lineWidth = 19;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(leftX, eyeY + 18, 38, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(rightX, eyeY + 18, 38, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      drawTalkingOrSmileMouth(320, mouthY, { openHappy: true });
    } else if (state.mood === 'wink') {
      // Left eye cute wink arc, right eye big glowing blue oval
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 20;
      ctx.strokeStyle = '#7cecff';
      ctx.lineWidth = 18;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(leftX - 34, eyeY - 12);
      ctx.quadraticCurveTo(leftX + 12, eyeY + 4, leftX - 30, eyeY + 20);
      ctx.stroke();

      drawBlueEye(rightX, eyeY, 76, 92);
      drawTalkingOrSmileMouth(320, mouthY, { wide: true });
    } else if (state.mood === 'star' || state.mood === 'celebrate') {
      ctx.shadowColor = '#fbbf24';
      ctx.shadowBlur = 24;
      ctx.fillStyle = '#fde047';
      drawSparkStar(leftX, eyeY, 46, 19);
      drawSparkStar(rightX, eyeY, 46, 19);
      drawTalkingOrSmileMouth(320, mouthY, { openHappy: true, color: '#fde047' });
    } else if (state.mood === 'surprised') {
      drawBlueEye(leftX, eyeY - 4, 82, 98);
      drawBlueEye(rightX, eyeY - 4, 82, 98);
      drawTalkingOrSmileMouth(320, mouthY + 2, { surprised: true });
    } else if (state.mood === 'blush') {
      ctx.shadowColor = '#67e8f9';
      ctx.shadowBlur = 18;
      ctx.strokeStyle = '#7cecff';
      ctx.lineWidth = 16;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(leftX, eyeY + 22, 34, Math.PI * 1.18, Math.PI * 1.82);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(rightX, eyeY + 22, 34, Math.PI * 1.18, Math.PI * 1.82);
      ctx.stroke();
      drawTalkingOrSmileMouth(320, mouthY - 2, { wide: false });
    } else if (state.mood === 'cool') {
      // Sleek glowing cyan visor glasses!
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 20;
      ctx.fillStyle = '#38bdf8';
      drawPill(leftX - 46, eyeY - 24, 92, 48, 22);
      ctx.fill();
      drawPill(rightX - 46, eyeY - 24, 92, 48, 22);
      ctx.fill();
      ctx.fillRect(leftX + 42, eyeY - 8, rightX - leftX - 84, 14);
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#e0faff';
      drawPill(leftX - 32, eyeY - 14, 34, 10, 5);
      ctx.fill();
      drawPill(rightX - 32, eyeY - 14, 34, 10, 5);
      ctx.fill();
      drawTalkingOrSmileMouth(320, mouthY, { wide: true });
    } else if (state.mood === 'thinking') {
      const t = state.talkPhase;
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 20;
      ctx.fillStyle = '#74e8ff';
      [-70, 0, 70].forEach((dx, i) => {
        const lift = Math.sin(t * 5.2 + i * 1.15) * 14;
        ctx.beginPath();
        ctx.arc(320 + dx, eyeY + lift, 20, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.strokeStyle = '#7cecff';
      ctx.lineWidth = 12;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(292, mouthY + 4);
      ctx.lineTo(348, mouthY + 4);
      ctx.stroke();
    } else if (state.mood === 'encourage') {
      drawBlueEye(leftX, eyeY, 68, 66);
      drawBlueEye(rightX, eyeY, 68, 66);
      drawTalkingOrSmileMouth(320, mouthY, { wide: false, color: '#fbbf24' });
    } else {
      // Default curious: signature big plump glowing sky-blue oval eyes + cute smile!
      const eyeH = Math.max(12, 92 * (1 - state.blink * 0.88));
      drawBlueEye(leftX, eyeY, 76, eyeH);
      drawBlueEye(rightX, eyeY, 76, eyeH);
      drawTalkingOrSmileMouth(320, mouthY, { wide: false });
    }

    ctx.restore();
    texture.needsUpdate = true;
  }

  redraw(true);
  return {
    texture,
    state,
    redraw,
    dispose() {
      texture.dispose();
    }
  };
}

/**
 * Helper: project a 2D point (x, y) smoothly onto the front surface of the helmet ellipsoid
 * with radii (RX, RY, RZ) plus an optional radial lift offset.
 */
function projectOnEllipsoid(x, y, rx, ry, rz, lift = 0) {
  const nx = x / rx;
  const ny = y / ry;
  const r2 = nx * nx + ny * ny;
  const nz = Math.sqrt(Math.max(0.06, 1 - Math.min(0.94, r2)));
  return {
    x: x * (1 + lift / rx),
    y: y * (1 + lift / ry),
    z: nz * (rz + lift)
  };
}

/**
 * Build a TRUE smooth stadium/pill visor mesh projected flush onto the front of the helmet ellipsoid!
 * ZERO rectangular corners poking out!
 */
function createCurvedPillVisorGeometry(THREE, { halfW, halfH, cornerR, centerY, rx, ry, rz, lift }) {
  const pill = new THREE.Shape();
  const w = halfW;
  const h = halfH;
  const r = Math.min(cornerR, w, h);
  pill.moveTo(-w + r, -h);
  pill.lineTo(w - r, -h);
  pill.absarc(w - r, -h + r, r, -Math.PI / 2, 0, false);
  pill.lineTo(w, h - r);
  pill.absarc(w - r, h - r, r, 0, Math.PI / 2, false);
  pill.lineTo(-w + r, h);
  pill.absarc(-w + r, h - r, r, Math.PI / 2, Math.PI, false);
  pill.lineTo(-w, -h + r);
  pill.absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5, false);
  pill.closePath();

  // Create dense interior grid clipped smoothly to the pill outline so curvature is silky smooth!
  const cols = 28;
  const rows = 18;
  const positions = [];
  const uvs = [];
  const indices = [];

  // Map a unit grid (u, v) in [-1, 1] into a smooth superellipse/stadium interior
  for (let iy = 0; iy <= rows; iy++) {
    const tv = (iy / rows) * 2 - 1; // -1..1
    for (let ix = 0; ix <= cols; ix++) {
      const tu = (ix / cols) * 2 - 1; // -1..1
      // Map square -> rounded pill cleanly by clamping excess radial corners
      let px = tu * w;
      let py = tv * h;
      const innerW = w - r;
      const innerH = h - r;
      const ex = Math.max(0, Math.abs(px) - innerW);
      const ey = Math.max(0, Math.abs(py) - innerH);
      const dist = Math.hypot(ex, ey);
      if (dist > r && dist > 1e-5) {
        const scale = r / dist;
        px = Math.sign(px) * (innerW + ex * scale);
        py = Math.sign(py) * (innerH + ey * scale);
      }

      const worldY = py + centerY;
      const p = projectOnEllipsoid(px, worldY, rx, ry, rz, lift);
      positions.push(p.x, p.y, p.z);
      uvs.push((px + w) / (2 * w), (py + h) / (2 * h));
    }
  }

  for (let iy = 0; iy < rows; iy++) {
    for (let ix = 0; ix < cols; ix++) {
      const a = iy * (cols + 1) + ix;
      const b = a + 1;
      const c = a + (cols + 1);
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Matching continuous 3D bezel curve wrapping the exact pill perimeter on the ellipsoid!
  const borderPts = pill.getSpacedPoints(72).map(pt => {
    const p = projectOnEllipsoid(pt.x, pt.y + centerY, rx, ry, rz, lift + 0.015);
    return new THREE.Vector3(p.x, p.y, p.z);
  });
  const bezelCurve = new THREE.CatmullRomCurve3(borderPts, true);
  const bezelGeo = new THREE.TubeGeometry(bezelCurve, 84, 0.042, 12, true);

  return { screenGeo: geo, bezelGeo };
}

function buildTaalo3DGroup(THREE, faceTex) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Studio high-contrast ceramic white + sky-blue + deep navy materials
  const shellMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.16,
    metalness: 0.03,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xcbe4fa,
    roughness: 0.28,
    metalness: 0.28
  });
  const seamMat = new THREE.MeshStandardMaterial({
    color: 0x9fd0f7,
    roughness: 0.26,
    metalness: 0.34
  });
  const darkNavyMat = new THREE.MeshPhysicalMaterial({
    color: 0x132b4c,
    roughness: 0.24,
    metalness: 0.42,
    clearcoat: 0.8
  });
  const earMat = new THREE.MeshPhysicalMaterial({
    color: 0x269ee9,
    roughness: 0.18,
    metalness: 0.48,
    clearcoat: 0.9,
    clearcoatRoughness: 0.1
  });
  const earAccentMat = new THREE.MeshStandardMaterial({
    color: 0x7de8ff,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.95,
    roughness: 0.16,
    metalness: 0.2
  });
  const hilalMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4faff,
    roughness: 0.12,
    metalness: 0.56,
    clearcoat: 1.0,
    emissive: 0x93c5fd,
    emissiveIntensity: 0.18
  });
  const visorFaceMat = new THREE.MeshPhysicalMaterial({
    map: faceTex,
    emissiveMap: faceTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.9,
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04
  });

  // Ellipsoid dimensions of Taalo's iconic wide cute dome helmet
  const RX = 1.24;
  const RY = 1.0;
  const RZ = 0.95;

  // 1. Main Glossy White Dome Helmet (NO hands — pure crisp iconic robot head!)
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(1.0, 56, 40), shellMat);
  headMesh.scale.set(RX, RY, RZ);
  body.add(headMesh);

  // Subtle curved sky-blue forehead panel seam lines projected flush on the dome!
  [-1, 1].forEach(side => {
    const seamPts = [
      [side * 0.42, 0.88],
      [side * 0.62, 0.68],
      [side * 0.8, 0.4],
      [side * 0.94, 0.1]
    ].map(([x, y]) => {
      const p = projectOnEllipsoid(x, y, RX, RY, RZ, 0.012);
      return new THREE.Vector3(p.x, p.y, p.z);
    });
    const seamTube = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(seamPts), 24, 0.016, 8, false),
      seamMat
    );
    body.add(seamTube);
  });

  // 2. Seamless Ellipsoid-Projected Rounded-Pill Visor + Glossy Dark Navy Bezel (ZERO corner artifacts!)
  const { screenGeo, bezelGeo } = createCurvedPillVisorGeometry(THREE, {
    halfW: 0.86,
    halfH: 0.52,
    cornerR: 0.42,
    centerY: -0.09,
    rx: RX,
    ry: RY,
    rz: RZ,
    lift: 0.018
  });
  const visorScreen = new THREE.Mesh(screenGeo, visorFaceMat);
  const visorBezel = new THREE.Mesh(bezelGeo, darkNavyMat);
  body.add(visorScreen, visorBezel);

  // 3. Snug Sky-Blue Mechanical Ear-Pods with Dark Socket Rings & Cyan LED Strip
  const earPodGeo = new THREE.CapsuleGeometry(0.22, 0.36, 12, 24);
  const earSocketGeo = new THREE.TorusGeometry(0.24, 0.036, 10, 28);
  const earLedGeo = new THREE.CapsuleGeometry(0.03, 0.22, 8, 12);
  [-1, 1].forEach(side => {
    const earGroup = new THREE.Group();
    const pod = new THREE.Mesh(earPodGeo, earMat);
    const socket = new THREE.Mesh(earSocketGeo, darkNavyMat);
    socket.rotation.y = Math.PI / 2;
    socket.position.x = side * -0.065;

    const outerCap = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.155, 0.07, 20), trimMat);
    outerCap.rotation.z = Math.PI / 2;
    outerCap.position.x = side * 0.19;

    const ledStrip = new THREE.Mesh(earLedGeo, earAccentMat);
    ledStrip.position.set(side * 0.225, 0, 0.02);

    earGroup.add(pod, socket, outerCap, ledStrip);
    earGroup.position.set(side * 1.24, -0.08, -0.02);
    earGroup.rotation.z = side * -0.05;
    body.add(earGroup);
  });

  // 4. Crisp Silver-White Hilal Crescent on Top Collar Stem (Compact height so never clipped!)
  const hilalGroup = new THREE.Group();
  hilalGroup.position.set(0, 0.96, 0.02);

  const crownSocket = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.07, 20), darkNavyMat);
  hilalGroup.add(crownSocket);

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.082, 0.18, 16), trimMat);
  stem.position.y = 0.1;
  hilalGroup.add(stem);

  const crescentShape = new THREE.Shape();
  crescentShape.absarc(0, 0, 0.34, 0.42, Math.PI * 1.88, false);
  crescentShape.absarc(0.135, 0.045, 0.25, Math.PI * 1.82, 0.48, true);
  crescentShape.closePath();
  const hilalGeo = new THREE.ExtrudeGeometry(crescentShape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.036,
    bevelSize: 0.028,
    bevelSegments: 5
  });
  hilalGeo.center();
  const hilalMesh = new THREE.Mesh(hilalGeo, hilalMat);
  hilalMesh.position.set(0.03, 0.44, 0);
  hilalMesh.rotation.z = 0.2;
  hilalGroup.add(hilalMesh);
  body.add(hilalGroup);

  // 5. Subtle Ambient Twinkling Stars beside Head (within safe bounding box)
  const sparkles = [];
  const sparkGeo = new THREE.OctahedronGeometry(0.068, 0);
  const sparkMatWhite = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const sparkMatGold = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  const sparkAnchors = [
    { x: -1.62, y: 0.62, z: -0.25 },
    { x: 1.62, y: 0.72, z: -0.2 },
    { x: -1.42, y: 1.15, z: -0.4 },
    { x: 1.48, y: 0.08, z: -0.3 }
  ];
  sparkAnchors.forEach((pos, i) => {
    const sp = new THREE.Mesh(sparkGeo, i % 2 === 0 ? sparkMatWhite : sparkMatGold);
    sp.position.set(pos.x, pos.y, pos.z);
    root.add(sp);
    sparkles.push({ mesh: sp, base: pos, phase: i * 1.45 });
  });

  return {
    root,
    body,
    hilalGroup,
    sparkles,
    dispose() {
      root.traverse(obj => {
        if (obj.isMesh) {
          obj.geometry?.dispose?.();
          if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose?.());
          else obj.material?.dispose?.();
        }
      });
    }
  };
}

/**
 * Reusable Head-Only 3D Taalo Renderer — GUARANTEED ZERO CLIPPING on every viewport!
 * - mode: 'peek'       -> Hero dashboard interactive Taalo (tap cycles cute expressions & speech!)
 * - mode: 'chat'       -> Real 3D Taalo inside WhatsApp-style Chatbot stage
 * - mode: 'supervisor' -> Interactive 3D Taalo watching & cheering in Quiz Arena
 */
export async function mountTaalo3D(container, { mode = 'peek', mood = 'curious', onTap = null } = {}) {
  if (!container) return null;
  const reduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  let modules;
  try {
    modules = await loadThreeModules();
  } catch (err) {
    console.warn('[Taalo 3D] Fallback ke 2D karena modul Three.js gagal dimuat:', err);
    return null;
  }

  const { THREE, RoomEnvironment } = modules;
  const isMobileDevice = Boolean(window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth <= 768);
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: isMobileDevice ? 'default' : 'high-performance'
    });
  } catch (err) {
    console.warn('[Taalo 3D] WebGL tidak tersedia, fallback ke 2D:', err);
    return null;
  }

  const softwareGl = isSoftwareWebGL(renderer);
  const maxDpr = softwareGl ? 1.15 : (isMobileDevice ? 1.35 : 1.75);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.setClearColor(0x000000, 0);

  const canvas = renderer.domElement;
  canvas.className = mode === 'peek'
    ? 'taalo-3d-sky-canvas'
    : mode === 'chat'
      ? 'taalo-3d-chat-canvas'
      : 'taalo-3d-quiz-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  container.innerHTML = '';
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  // True geometric vertical midpoint of head (-1.00 chin to +1.74 hilal tip) is +0.36
  const CENTER_Y = 0.36;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40);
  camera.position.set(0, CENTER_Y, 6.2);
  camera.lookAt(0, CENTER_Y, 0);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  // Studio 3-point lighting for glossy white ceramic clarity
  const hemi = new THREE.HemisphereLight(0xf0f9ff, 0x184f8c, 1.0);
  scene.add(hemi);
  const keyLight = new THREE.DirectionalLight(0xfffaf0, 1.4);
  keyLight.position.set(4.0, 6.0, 6.5);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x63d0ff, 0.85);
  rimLight.position.set(-5.0, 2.5, -3.0);
  scene.add(rimLight);
  const frontFill = new THREE.DirectionalLight(0xffffff, 0.42);
  frontFill.position.set(0, -0.8, 5.8);
  scene.add(frontFill);

  const face = createVisorFaceController(THREE, renderer.capabilities.getMaxAnisotropy());
  face.state.mood = mood;
  face.redraw(true);

  const taalo = buildTaalo3DGroup(THREE, face.texture);
  scene.add(taalo.root);

  const state = {
    disposed: false,
    paused: false,
    elapsed: 0,
    lastFrame: performance.now(),
    pointerX: 0,
    pointerY: 0,
    pointerFreshUntil: 0,
    autoLookX: 0,
    autoLookY: 0,
    nextLookSwitch: 1.4,
    jumpImpulse: 0,
    spinImpulse: 0,
    wiggleImpulse: 0,
    tiltTarget: 0,
    blinkTimer: 2.2,
    moodResetTimer: null,
    baseMood: mood,
    baseY: 0,
    // Dynamic free-flight physics (left, right, up, down within guaranteed zero-clipping bounds)
    flyBoundX: 0.7,
    flyBoundY: 0.25,
    flyPosX: 0,
    flyPosY: 0,
    flyVelX: 0,
    flyVelY: 0,
    flyTargetX: 0,
    flyTargetY: 0,
    flySwitchTimer: 1.1,
    flyPatternIdx: 0
  };

  function pickNextFlightWaypoint(forceJump = false) {
    if (mode !== 'peek') {
      state.flyTargetX = 0;
      state.flyTargetY = 0;
      return;
    }
    const bx = state.flyBoundX;
    const by = state.flyBoundY;
    // Playful sequence covering left, right, upper-left, lower-right, upper-right, lower-left, center swoop
    const anchors = [
      [0.86, 0.72],
      [-0.84, 0.58],
      [0.72, -0.68],
      [-0.78, -0.58],
      [0.05, 0.82],
      [-0.9, 0.12],
      [0.9, -0.1],
      [-0.35, -0.74]
    ];
    state.flyPatternIdx = (state.flyPatternIdx + 1 + (forceJump ? 1 : 0)) % anchors.length;
    const [ax, ay] = anchors[state.flyPatternIdx];
    const jitterX = (Math.random() - 0.5) * 0.22;
    const jitterY = (Math.random() - 0.5) * 0.24;
    state.flyTargetX = THREE.MathUtils.clamp((ax + jitterX) * bx, -bx, bx);
    state.flyTargetY = THREE.MathUtils.clamp((ay + jitterY) * by, -by, by);
    state.flySwitchTimer = 1.65 + Math.random() * 1.45;
  }

  function resize() {
    if (state.disposed) return;
    const rect = container.getBoundingClientRect();
    const w = Math.max(80, Math.floor(rect.width));
    const h = Math.max(80, Math.floor(rect.height));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);

    // Guaranteed zero-clipping bounding-box fit with generous flight space in hero sky!
    const vFovRad = THREE.MathUtils.degToRad(camera.fov);
    const visH = 2 * Math.tan(vFovRad / 2) * camera.position.z;
    const visW = visH * camera.aspect;
    if (mode === 'peek') {
      // Slightly nimbler scale so Taalo can genuinely fly left, right, up & down without clipping
      const fitScale = Math.min(visW / 4.15, visH / 3.95);
      const s = THREE.MathUtils.clamp(fitScale, 0.56, 1.04);
      taalo.root.scale.setScalar(s);
      state.baseY = CENTER_Y * (1 - s);
      // Exact safe flight corridor derived from visible frustum minus scaled head+ears+hilal bounds
      state.flyBoundX = Math.max(0.24, (visW * 0.5) - (1.62 * s) - 0.12);
      state.flyBoundY = Math.max(0.16, (visH * 0.5) - (1.46 * s) - 0.12);
      state.flyTargetX = THREE.MathUtils.clamp(state.flyTargetX, -state.flyBoundX, state.flyBoundX);
      state.flyTargetY = THREE.MathUtils.clamp(state.flyTargetY, -state.flyBoundY, state.flyBoundY);
    } else {
      const fitScale = Math.min(visW / 3.55, visH / 3.3);
      const s = THREE.MathUtils.clamp(fitScale * 0.96, 0.62, 1.38);
      taalo.root.scale.setScalar(s);
      state.baseY = CENTER_Y * (1 - s);
      state.flyBoundX = 0;
      state.flyBoundY = 0;
    }
  }

  resize();
  if (mode === 'peek' && !reduced) pickNextFlightWaypoint();
  const resizeObserver = 'ResizeObserver' in window ? new ResizeObserver(resize) : null;
  resizeObserver?.observe(container);

  function setMood(nextMood, { jump = false, spin = false, wiggle = false, tilt = 0, talking = false, duration = 0 } = {}) {
    clearTimeout(state.moodResetTimer);
    face.state.mood = nextMood || state.baseMood;
    face.state.talking = talking;
    face.redraw(true);
    if (jump) state.jumpImpulse = Math.max(state.jumpImpulse, 0.95);
    if (spin) state.spinImpulse = Math.max(state.spinImpulse, Math.PI * 2);
    if (wiggle) state.wiggleImpulse = Math.max(state.wiggleImpulse, 1.0);
    state.tiltTarget = tilt;
    if (duration > 0) {
      state.moodResetTimer = setTimeout(() => {
        face.state.mood = state.baseMood;
        face.state.talking = false;
        state.tiltTarget = 0;
        face.redraw(true);
      }, duration);
    }
  }

  function onPointerMove(e) {
    if (state.paused || state.disposed) return;
    const rect = container.getBoundingClientRect();
    if (rect.width < 10) return;
    state.pointerX = THREE.MathUtils.clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    state.pointerY = THREE.MathUtils.clamp(-(((e.clientY - rect.top) / rect.height) * 2 - 1), -1, 1);
    state.pointerFreshUntil = state.elapsed + 2.4;
  }

  function onContainerClick(e) {
    if (mode === 'peek' && !reduced) {
      pickNextFlightWaypoint(true);
    }
    if (onTap) {
      onTap(e);
    } else {
      setMood('happy', { jump: true, duration: 1500 });
      taaloAudio.chirp();
    }
  }

  if (!isMobileDevice) {
    window.addEventListener('pointermove', onPointerMove, { passive: true });
  }
  canvas.addEventListener('click', onContainerClick);

  let rafId = 0;
  let swTimer = 0;
  let isInView = true;
  let isTabVisible = !document.hidden;

  function isRenderActive() {
    return !state.disposed && !state.paused && isInView && isTabVisible;
  }

  function syncLoopState() {
    if (isRenderActive()) {
      if (!rafId && !swTimer) {
        state.lastFrame = performance.now();
        scheduleNext();
      }
    } else {
      cancelAnimationFrame(rafId);
      clearTimeout(swTimer);
      rafId = 0;
      swTimer = 0;
    }
  }

  const viewObserver = 'IntersectionObserver' in window
    ? new IntersectionObserver(entries => {
        isInView = entries.some(entry => entry.isIntersecting);
        syncLoopState();
      }, { threshold: 0.02, rootMargin: '60px 0px' })
    : null;
  viewObserver?.observe(container);

  function onVisibilityChange() {
    isTabVisible = !document.hidden;
    syncLoopState();
  }
  document.addEventListener('visibilitychange', onVisibilityChange);

  function scheduleNext() {
    if (!isRenderActive()) {
      rafId = 0;
      swTimer = 0;
      return;
    }
    if (softwareGl) {
      swTimer = window.setTimeout(tick, 32);
    } else {
      rafId = window.requestAnimationFrame(tick);
    }
  }

  function tick() {
    if (state.disposed || state.paused) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.004, (now - state.lastFrame) / 1000));
    state.lastFrame = now;
    state.elapsed += dt;
    const t = state.elapsed;

    // 1. Natural blinking
    state.blinkTimer -= dt;
    if (state.blinkTimer <= 0) {
      face.state.blink = Math.sin(Math.min(1, (-state.blinkTimer) / 0.16) * Math.PI);
      if (state.blinkTimer < -0.16) {
        face.state.blink = 0;
        state.blinkTimer = 2.4 + Math.random() * 2.8;
      }
    }

    // 2. Curious autonomous eye looking around ("matanya ke sana ke sini")
    state.nextLookSwitch -= dt;
    if (state.nextLookSwitch <= 0) {
      const lookPresets = [
        [-0.85, 0.14],
        [0.85, 0.12],
        [-0.45, 0.36],
        [0.52, -0.22],
        [0.0, 0.06],
        [-0.78, -0.18],
        [0.75, 0.3]
      ];
      const pick = lookPresets[Math.floor(Math.random() * lookPresets.length)];
      state.autoLookX = pick[0];
      state.autoLookY = pick[1];
      state.nextLookSwitch = 1.45 + Math.random() * 1.5;
    }

    const usePointer = t < state.pointerFreshUntil;
    const targetLookX = usePointer ? state.pointerX * 0.85 : state.autoLookX;
    const targetLookY = usePointer ? -state.pointerY * 0.65 : state.autoLookY;

    face.state.lookX = THREE.MathUtils.damp(face.state.lookX, targetLookX, 5.5, dt);
    face.state.lookY = THREE.MathUtils.damp(face.state.lookY, targetLookY, 5.5, dt);
    face.state.talkPhase = t;
    face.redraw();

    // 3. Smooth animation impulses (hop, spin, playful wiggle)
    state.jumpImpulse = THREE.MathUtils.damp(state.jumpImpulse, 0, 5.6, dt);
    state.wiggleImpulse = THREE.MathUtils.damp(state.wiggleImpulse, 0, 3.8, dt);
    const spinStep = state.spinImpulse > 0.02 ? THREE.MathUtils.damp(state.spinImpulse, 0, 6.0, dt) : 0;
    const spinDelta = state.spinImpulse - spinStep;
    state.spinImpulse = spinStep;

    // 4. Lively Free-Flight Engine (flies left, right, up & down with natural banking!)
    if (mode === 'peek' && !reduced) {
      state.flySwitchTimer -= dt;
      if (state.flySwitchTimer <= 0) {
        pickNextFlightWaypoint();
      }
      // Subtle organic floating figure-8 layered on top of waypoint cruising
      const driftX = Math.sin(t * 1.15) * Math.min(0.16, state.flyBoundX * 0.16);
      const driftY = Math.cos(t * 1.85) * Math.min(0.09, state.flyBoundY * 0.28);
      const goalX = THREE.MathUtils.clamp(state.flyTargetX + driftX, -state.flyBoundX, state.flyBoundX);
      const goalY = THREE.MathUtils.clamp(state.flyTargetY + driftY, -state.flyBoundY, state.flyBoundY);

      // Spring-damped acceleration for super smooth, playful flight curves
      const spring = 5.4;
      const damping = 3.5;
      state.flyVelX += ((goalX - state.flyPosX) * spring - state.flyVelX * damping) * dt;
      state.flyVelY += ((goalY - state.flyPosY) * spring - state.flyVelY * damping) * dt;
      state.flyPosX = THREE.MathUtils.clamp(state.flyPosX + state.flyVelX * dt, -state.flyBoundX, state.flyBoundX);
      state.flyPosY = THREE.MathUtils.clamp(state.flyPosY + state.flyVelY * dt, -state.flyBoundY, state.flyBoundY);

      const safeHopY = THREE.MathUtils.clamp(state.flyPosY + state.jumpImpulse * 0.16, -state.flyBoundY, state.flyBoundY);
      taalo.root.position.x = state.flyPosX;
      taalo.root.position.y = state.baseY + safeHopY;
      // Subtle depth swoop as Taalo cruises across the sky
      taalo.root.position.z = Math.sin(t * 1.45) * 0.14;
    } else {
      const breatheY = reduced ? 0 : Math.sin(t * 2.4) * 0.065;
      const swayX = reduced ? 0 : Math.sin(t * 1.35) * 0.07;
      taalo.root.position.x = swayX;
      taalo.root.position.y = THREE.MathUtils.damp(
        taalo.root.position.y,
        state.baseY + breatheY + state.jumpImpulse * 0.2,
        7.5,
        dt
      );
      taalo.root.position.z = 0;
    }

    // Expressive head tilt, flight banking, gaze tracking & playful wiggle!
    const wiggleRoll = state.wiggleImpulse * Math.sin(t * 24) * 0.22;
    const bankRoll = mode === 'peek' ? THREE.MathUtils.clamp(-state.flyVelX * 0.16, -0.26, 0.26) : 0;
    const flightYaw = mode === 'peek' ? THREE.MathUtils.clamp(state.flyVelX * 0.18, -0.34, 0.34) : 0;
    const flightPitch = mode === 'peek' ? THREE.MathUtils.clamp(-state.flyVelY * 0.16, -0.2, 0.2) : 0;

    const headYaw = THREE.MathUtils.clamp(face.state.lookX * 0.32 + flightYaw, -0.52, 0.52);
    const headPitch = THREE.MathUtils.clamp(face.state.lookY * 0.15 + flightPitch - state.jumpImpulse * 0.12, -0.28, 0.28);
    const headRoll = (reduced ? 0 : Math.sin(t * 1.4) * 0.055) - face.state.lookX * 0.05 + bankRoll + state.tiltTarget + wiggleRoll;

    taalo.body.rotation.y = THREE.MathUtils.damp(taalo.body.rotation.y, headYaw, 6.2, dt) + spinDelta;
    taalo.body.rotation.x = THREE.MathUtils.damp(taalo.body.rotation.x, headPitch, 6.2, dt);
    taalo.body.rotation.z = THREE.MathUtils.damp(taalo.body.rotation.z, headRoll, 7.2, dt);

    // Hilal lively springy sway trailing flight turns
    taalo.hilalGroup.rotation.z = Math.sin(t * 3.1) * 0.12 + headRoll * 0.6;

    // Twinkling stars orbiting around flying head
    const celebBoost = (face.state.mood === 'celebrate' || face.state.mood === 'star') ? 1.45 : 0.95;
    taalo.sparkles.forEach((sp, i) => {
      sp.mesh.position.y = sp.base.y + Math.sin(t * 2.5 + sp.phase) * 0.08;
      sp.mesh.position.x = sp.base.x + Math.cos(t * 1.8 + sp.phase) * 0.05;
      sp.mesh.rotation.y = t * 2.2 + i;
      const sc = (0.5 + 0.45 * Math.sin(t * 3.6 + sp.phase)) * celebBoost;
      sp.mesh.scale.setScalar(sc);
    });

    renderer.render(scene, camera);
    scheduleNext();
  }

  tick();

  return {
    setMood,
    setPaused(paused) {
      if (state.paused === paused || state.disposed) return;
      state.paused = paused;
      syncLoopState();
    },
    dispose() {
      state.disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(swTimer);
      clearTimeout(state.moodResetTimer);
      resizeObserver?.disconnect();
      viewObserver?.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (!isMobileDevice) window.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('click', onContainerClick);
      taalo.dispose();
      face.dispose();
      envTex.dispose();
      renderer.dispose();
      canvas.remove();
    }
  };
}

// ============================================================================
// 3. MULTI-CLICK EXPRESSIONS, FALLBACK SVG & 3D WHATSAPP CHATBOT CONTROLLER
// ============================================================================
const TAP_EXPRESSIONS = [
  {
    mood: 'happy',
    anim: { jump: true, talking: true },
    sound: 'chirp',
    text: 'Hehe! Halo! Senang banget disapa, semoga ilmumu berkah hari ini!'
  },
  {
    mood: 'wink',
    anim: { tilt: 0.16, talking: true },
    sound: 'pop',
    text: 'Psst… jangan lupa cek Kuis Interaktif dan jaga api istiqomahmu ya!'
  },
  {
    mood: 'star',
    anim: { jump: true, spin: true, talking: true },
    sound: 'giggle',
    text: 'MasyaAllah! Diklik lagi nih! Taalo jadi makin semangat menemanimu!'
  },
  {
    mood: 'surprised',
    anim: { wiggle: true, talking: true },
    sound: 'surprise',
    text: 'Eh?! Kaget aku! Hehe, klik tombol Tanya Taalo 3D kalau mau ngobrol ya!'
  },
  {
    mood: 'blush',
    anim: { tilt: -0.14, talking: true },
    sound: 'chirp',
    text: 'Aww makasih sudah menyapa Taalo! Bismillah, ayo lanjut belajar bareng!'
  },
  {
    mood: 'cool',
    anim: { jump: true, talking: true },
    sound: 'swoop',
    text: 'Mode fokus aktif! Siap bantu Nahwu, Tajwid, dan Kuis kapan saja!'
  }
];

const TAALO_CHATTER = {
  student: [
    'Assalamu’alaikum! Sentuh aku untuk melihat ekspresi lucuku!',
    'Jaga kehadiran di hari berjadwal agar api streak istiqomahmu berubah warna!',
    'Bismillah, satu langkah kecil yang istiqomah jauh lebih bermakna.',
    'Cek menu Kuis untuk latihan soal terbaru dari ustadz & ustadzahmu!'
  ],
  teacher: [
    'Assalamu’alaikum Ustadz/Ustadzah! Yuk buat kuis baru di menu Kuis.',
    'Sentuh aku berkali-kali untuk melihat ekspresi baruku!',
    'Jangan lupa isi absensi kelas agar api streak istiqomah murid terus menyala.'
  ],
  admin: [
    'Assalamu’alaikum Admin! Antrean verifikasi dan kuis kini makin rapi.',
    'Cek antrean verifikasi pendaftaran program dan pembayaran secara berkala ya.',
    'Setiap persetujuan program otomatis menerbitkan NIA resmi murid.'
  ],
  executive: [
    'Assalamu’alaikum Eksekutif! Program, guru, keuangan, dan kuis terhubung rapi.',
    'Pantau perkembangan nilai, kehadiran, dan skor kuis murid dari satu ruang kerja.',
    'Klik tombol Tanya Taalo 3D kapan saja untuk membuka asisten obrolan.'
  ]
};

const STARTER_PROMPTS = {
  student: [
    'Bantu buat jadwal murajaah harian',
    'Jelaskan dasar I’rab dalam Nahwu',
    'Apa saja tingkatan warna api streak?',
    'Cara efektif menghafal mufrodat Arab'
  ],
  teacher: [
    'Buatkan 3 ide soal kuis Tajwid',
    'Draft catatan mutabaah yang memotivasi',
    'Tips kelas Nahwu agar lebih interaktif'
  ],
  admin: [
    'Susun pengumuman pembukaan program baru',
    'Template pesan ramah pengingat pembayaran',
    'Panduan singkat registrasi murid baru'
  ],
  executive: [
    'Ide meningkatkan keaktifan belajar santri',
    'Format ringkasan laporan bulanan Markaz',
    'Strategi evaluasi kualitas program'
  ]
};

function nextUid(prefix = 't') {
  svgUidCounter += 1;
  return `${prefix}${svgUidCounter}`;
}

export function taaloSvgMarkup(mood = 'curious') {
  const id = nextUid('hero');
  const moodClass = mood === 'happy' ? 'is-happy' : mood === 'thinking' ? 'is-thinking' : '';
  return `<div class="taalo-2d-wrap" data-taalo-2d-host>
    <svg class="taalo-live-svg ${moodClass}" viewBox="0 0 320 182" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Maskot Taalo Markaz At-Ta'allum">
      <defs>
        <linearGradient id="${id}Shell" x1="160" y1="54" x2="160" y2="174" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#ffffff"/>
          <stop offset="62%" stop-color="#eef6ff"/>
          <stop offset="100%" stop-color="#cfe4f8"/>
        </linearGradient>
        <linearGradient id="${id}Visor" x1="160" y1="86" x2="160" y2="162" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#0b1a33"/>
          <stop offset="60%" stop-color="#132b4d"/>
          <stop offset="100%" stop-color="#1b3d68"/>
        </linearGradient>
        <linearGradient id="${id}Ear" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#60c8ff"/>
          <stop offset="100%" stop-color="#1677c8"/>
        </linearGradient>
      </defs>
      <g class="taalo-head-group">
        <g class="taalo-hilal">
          <rect x="156" y="45" width="8" height="14" rx="4" fill="#d3e8fb" stroke="#183454" stroke-width="3"/>
          <path d="M164 13C150 15 142 29 149 41C154 50 168 53 177 45C167 45 159 38 159 29C159 21 162 16 164 13Z" fill="#eef6ff" stroke="#183454" stroke-width="3.2" stroke-linejoin="round"/>
        </g>
        <rect x="76" y="102" width="24" height="44" rx="12" fill="url(#${id}Ear)" stroke="#183454" stroke-width="3.4"/>
        <rect x="220" y="102" width="24" height="44" rx="12" fill="url(#${id}Ear)" stroke="#183454" stroke-width="3.4"/>
        <rect x="88" y="56" width="144" height="118" rx="56" fill="url(#${id}Shell)" stroke="#183454" stroke-width="3.8"/>
        <rect x="103" y="84" width="114" height="78" rx="34" fill="url(#${id}Visor)" stroke="#183454" stroke-width="3.4"/>
        <g class="taalo-face-track" data-taalo-face>
          <g class="taalo-eyes-normal">
            <rect x="124" y="106" width="22" height="26" rx="11" fill="#5ce1ff"/>
            <rect x="174" y="106" width="22" height="26" rx="11" fill="#5ce1ff"/>
          </g>
          <g class="taalo-eyes-happy">
            <path d="M122 122C127 109 143 109 148 122" stroke="#63e5ff" stroke-width="6.5" stroke-linecap="round"/>
            <path d="M172 122C177 109 193 109 198 122" stroke="#63e5ff" stroke-width="6.5" stroke-linecap="round"/>
          </g>
          <path class="taalo-mouth-smile" d="M149 140C154 147 166 147 171 140" stroke="#63e5ff" stroke-width="4.4" stroke-linecap="round"/>
          <path class="taalo-mouth-open" d="M148 138H172C170 150 150 150 148 138Z" fill="#63e5ff"/>
        </g>
      </g>
    </svg>
  </div>`;
}

export function taaloAvatarSvg(mood = 'curious') {
  const id = nextUid('av');
  const moodClass = mood === 'happy' ? 'is-happy' : mood === 'thinking' ? 'is-thinking' : '';
  return `<svg class="taalo-live-svg ${moodClass}" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="${id}Shell" x1="60" y1="24" x2="60" y2="106" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="65%" stop-color="#edf6ff"/>
        <stop offset="100%" stop-color="#c9e1f7"/>
      </linearGradient>
      <linearGradient id="${id}Visor" x1="60" y1="45" x2="60" y2="96" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#0b1a33"/>
        <stop offset="100%" stop-color="#193961"/>
      </linearGradient>
    </defs>
    <g class="taalo-head-group" style="transform-origin:60px 68px">
      <g class="taalo-hilal" style="transform-origin:60px 26px">
        <rect x="57.5" y="21" width="5" height="9" rx="2.5" fill="#d3e8fb" stroke="#183454" stroke-width="2"/>
        <path d="M62.5 5C54 6.5 49.5 14.5 53.5 21.5C56.8 26.8 65 28.2 70.2 23.6C64.2 23.6 59.5 19.6 59.5 14.4C59.5 9.8 61.2 6.8 62.5 5Z" fill="#eef6ff" stroke="#183454" stroke-width="2.2" stroke-linejoin="round"/>
      </g>
      <rect x="11" y="54" width="14" height="28" rx="7" fill="#2ea8f0" stroke="#183454" stroke-width="2.4"/>
      <rect x="95" y="54" width="14" height="28" rx="7" fill="#2ea8f0" stroke="#183454" stroke-width="2.4"/>
      <rect x="19" y="29" width="82" height="72" rx="34" fill="url(#${id}Shell)" stroke="#183454" stroke-width="2.8"/>
      <rect x="28" y="45" width="64" height="46" rx="21" fill="url(#${id}Visor)" stroke="#183454" stroke-width="2.4"/>
      <g class="taalo-face-track" data-taalo-face>
        <g class="taalo-eyes-normal">
          <g class="taalo-eye-lid"><rect x="39" y="57" width="13" height="16" rx="6.5" fill="#5ce1ff"/><circle cx="43.5" cy="61.5" r="2.2" fill="#e6fcff"/></g>
          <g class="taalo-eye-lid"><rect x="68" y="57" width="13" height="16" rx="6.5" fill="#5ce1ff"/><circle cx="72.5" cy="61.5" r="2.2" fill="#e6fcff"/></g>
        </g>
        <g class="taalo-eyes-happy">
          <path d="M38 67C41 59 50 59 53 67" stroke="#63e5ff" stroke-width="4.2" stroke-linecap="round"/>
          <path d="M67 67C70 59 79 59 82 67" stroke="#63e5ff" stroke-width="4.2" stroke-linecap="round"/>
        </g>
        <path class="taalo-mouth-smile" d="M53 79C56.5 83.5 63.5 83.5 67 79" stroke="#63e5ff" stroke-width="3.2" stroke-linecap="round"/>
      </g>
    </g>
  </svg>`;
}

function soundIconSvg(muted) {
  return muted
    ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>'
    : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
}

function formatClock(date = new Date()) {
  try {
    return date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return 'Baru saja';
  }
}

function renderSafeMessageText(container, text) {
  container.textContent = '';
  const lines = String(text || '').split('\n');
  lines.forEach((line, lineIdx) => {
    if (lineIdx > 0) container.appendChild(document.createElement('br'));
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    parts.forEach(part => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        const strong = document.createElement('strong');
        strong.textContent = part.slice(2, -2);
        container.appendChild(strong);
      } else if (part) {
        container.appendChild(document.createTextNode(part));
      }
    });
  });
}

function createDoubleCheckSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '15');
  svg.setAttribute('height', '15');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', '#1677c8');
  svg.setAttribute('stroke-width', '2.4');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const p1 = document.createElementNS(ns, 'path');
  p1.setAttribute('d', 'M2 13l4 4L15 8');
  const p2 = document.createElementNS(ns, 'path');
  p2.setAttribute('d', 'M9 13l4 4L22 8');
  svg.append(p1, p2);
  return svg;
}

function getClientGeminiKey() {
  const winKey = typeof window !== 'undefined' ? String(window.MARKAZ_GEMINI_API_KEY || '').trim() : '';
  const cfgKey = String(TAALO_GEMINI_API_KEY || '').trim();
  return winKey || cfgKey;
}

async function callDirectGemini(apiKey, { message, history, role, userName }) {
  const roleLabel = {
    student: 'Murid / Santri',
    teacher: 'Guru / Asatidzah',
    admin: 'Admin Operasional',
    executive: 'Eksekutif'
  }[role] || 'Pengguna';

  const systemText = [
    `Kamu adalah Taalo, maskot robot 3D resmi dan asisten belajar pintar dari Markaz At-Ta'allum (Hayy Sabik, Kairo, Mesir).`,
    `Pengguna saat ini: ${userName || 'Sahabat'} (Peran: ${roleLabel}).`,
    `Jawab dalam Bahasa Indonesia yang ramah, santun, ringkas, dan jelas. Gunakan sapaan Islami secukupnya.`,
    `Bantu seputar Bahasa Arab (Nahwu, Sharaf, Mufrodat), Tajwid, program Markaz, kuis interaktif, jadwal, dan api streak istiqomah.`
  ].join(' ');

  const contents = [];
  for (const turn of (history || []).slice(-10)) {
    contents.push({
      role: turn.role === 'model' ? 'model' : 'user',
      parts: [{ text: String(turn.text || '').slice(0, 1500) }]
    });
  }
  contents.push({ role: 'user', parts: [{ text: message }] });

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(TAALO_GEMINI_MODEL || 'gemini-2.5-flash')}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemText }] },
      contents,
      generationConfig: { temperature: 0.7, maxOutputTokens: 700 }
    })
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = await res.json();
  const text = (data?.candidates?.[0]?.content?.parts || [])
    .map(p => p.text || '')
    .join('')
    .trim();
  if (!text) throw new Error('Empty Gemini reply');
  return text;
}

function buildSmartLocalReply(message, role, firstName) {
  const q = String(message || '').toLowerCase();
  if (/kuis|quiz|soal|latihan/.test(q)) {
    return role === 'teacher' || role === 'admin' || role === 'executive'
      ? `Ustadz/Ustadzah ${firstName} bisa langsung buka menu **Kuis** di dashboard untuk membuat atau memperbarui soal pilihan ganda.`
      : `Ayo buka menu **Kuis** di dashboardmu, ${firstName}! Aku dalam versi 3D akan menemanimu dan bersorak setiap jawabanmu benar!`;
  }
  if (/api|streak|warna|istiqomah|absen|hadir/.test(q)) {
    return `**Tingkatan Warna Api Streak Istiqomah**:\n• **1–4 hari**: Api Oranye\n• **5–9 hari**: Api Merah Membara\n• **10–19 hari**: Api Biru\n• **20–29 hari**: Api Ungu\n• **30+ hari**: Api Hijau Zamrud\n\nHari Jumat & Sabtu dibekukan aman sehingga streakmu tidak putus!`;
  }
  if (/foto|profil|avatar/.test(q)) {
    return `Untuk mengganti **foto profil**, klik bulatan avatar di pojok kanan atas dashboard. Foto akan otomatis terpotong kotak rapi.`;
  }
  if (/nahwu|i['’]?rab|sharaf|arab|mufrodat/.test(q)) {
    return `Tips cepat **Bahasa Arab & Nahwu**:\n1. Pahami 3 pembagian kata dulu (**Isim, Fi’il, Harf**).\n2. Hafalkan 5 mufrodat baru setiap habis Subuh lalu pakai dalam 1 kalimat.\n3. Kerjakan latihan di menu **Kuis** untuk menguji ingatanmu!`;
  }
  return `Terima kasih sudah menyapaku, ${firstName}! Tempelkan Gemini API Key di **taalo-config.js** untuk mode AI penuh. Saat ini aku tetap siap membantumu seputar **Kuis Interaktif, Warna Api Streak, Foto Profil, dan tips Bahasa Arab**!`;
}

function createTaaloChatController({ role = 'student', userName = '', onOpenStart, onCloseDone }) {
  const firstName = userName.trim().split(/\s+/)[0] || 'Sahabat';
  const prompts = STARTER_PROMPTS[role] || STARTER_PROMPTS.student;
  const appShell = document.getElementById('app');

  document.getElementById('taalo-chat-backdrop')?.remove();
  const chatBackdrop = document.createElement('div');
  chatBackdrop.id = 'taalo-chat-backdrop';
  chatBackdrop.className = 'taalo-chat-backdrop';
  chatBackdrop.setAttribute('role', 'dialog');
  chatBackdrop.setAttribute('aria-modal', 'true');
  chatBackdrop.setAttribute('aria-label', 'Obrolan 3D dengan Taalo');
  chatBackdrop.hidden = true;
  chatBackdrop.innerHTML = `
    <div class="taalo-chat-shell" data-chat-shell>
      <header class="taalo-chat-header">
        <button type="button" class="taalo-chat-back" data-chat-close aria-label="Kembali">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/></svg>
        </button>
        <div class="taalo-chat-head-info">
          <strong>Taalo 3D · Asisten Markaz</strong>
          <span class="taalo-chat-status" data-chat-status><span class="taalo-chat-status-dot"></span><span>Online · Siap membantu</span></span>
        </div>
        <button type="button" class="taalo-chat-head-btn" data-chat-clear aria-label="Mulai obrolan baru" title="Mulai obrolan baru">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>
        </button>
        <button type="button" class="taalo-chat-head-btn" data-chat-close aria-label="Tutup obrolan" title="Tutup">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6L6 18"/><path d="M6 6l12 12"/></svg>
        </button>
      </header>
      <div class="taalo-chat-3d-banner">
        <div class="taalo-chat-3d-stage" data-chat-3d-stage></div>
        <div class="taalo-chat-3d-caption" data-chat-3d-caption>Sentuh Taalo 3D atau tulis pertanyaanmu di bawah!</div>
      </div>
      <div class="taalo-chat-body" data-chat-body aria-live="polite"></div>
      <div class="taalo-chat-prompts" data-chat-prompts></div>
      <form class="taalo-chat-composer" data-chat-form>
        <textarea class="taalo-chat-input" data-chat-input rows="1" maxlength="2000" placeholder="Tulis pertanyaan untuk Taalo..." aria-label="Ketik pesan untuk Taalo"></textarea>
        <button type="submit" class="taalo-chat-send" data-chat-send aria-label="Kirim pesan">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/></svg>
        </button>
      </form>
    </div>
  `;
  document.body.appendChild(chatBackdrop);

  const chat3dStage = chatBackdrop.querySelector('[data-chat-3d-stage]');
  const chat3dCaption = chatBackdrop.querySelector('[data-chat-3d-caption]');
  const chatStatus = chatBackdrop.querySelector('[data-chat-status]');
  const chatBody = chatBackdrop.querySelector('[data-chat-body]');
  const chatPromptsEl = chatBackdrop.querySelector('[data-chat-prompts]');
  const chatForm = chatBackdrop.querySelector('[data-chat-form]');
  const chatInput = chatBackdrop.querySelector('[data-chat-input]');
  const chatSendBtn = chatBackdrop.querySelector('[data-chat-send]');
  const chatClearBtn = chatBackdrop.querySelector('[data-chat-clear]');
  const chatCloseBtns = chatBackdrop.querySelectorAll('[data-chat-close]');

  let chatOpen = false;
  let isTransitioning = false;
  let isSending = false;
  let chat3dCtrl = null;
  let chatTapCount = 0;
  const conversationHistory = [];

  function setChat3dMood(mood, opts = {}) {
    chat3dCtrl?.setMood(mood, opts);
    if (chat3dCaption) {
      if (mood === 'thinking') chat3dCaption.textContent = 'Taalo 3D sedang berpikir…';
      else if (mood === 'happy') chat3dCaption.textContent = 'Taalo 3D menjawab pertanyaanmu!';
      else chat3dCaption.textContent = 'Sentuh Taalo 3D untuk ekspresi lucu!';
    }
  }

  function setStatusText(text, isTyping = false) {
    if (!chatStatus) return;
    chatStatus.textContent = '';
    const dot = document.createElement('span');
    dot.className = 'taalo-chat-status-dot';
    dot.style.background = isTyping ? '#fbbf24' : '#4ade80';
    const span = document.createElement('span');
    span.textContent = text;
    chatStatus.append(dot, span);
  }

  function scrollChatToBottom() {
    requestAnimationFrame(() => {
      chatBody.scrollTop = chatBody.scrollHeight;
    });
  }

  function appendMessage({ sender, text }) {
    const row = document.createElement('div');
    row.className = `taalo-msg-row ${sender === 'user' ? 'is-user' : 'is-ai'}`;
    const bubbleEl = document.createElement('div');
    bubbleEl.className = 'taalo-msg-bubble';
    const contentEl = document.createElement('div');
    renderSafeMessageText(contentEl, text);
    bubbleEl.appendChild(contentEl);

    const metaEl = document.createElement('div');
    metaEl.className = 'taalo-msg-meta';
    const timeSpan = document.createElement('span');
    timeSpan.textContent = formatClock();
    metaEl.appendChild(timeSpan);
    if (sender === 'user') metaEl.appendChild(createDoubleCheckSvg());
    bubbleEl.appendChild(metaEl);

    row.appendChild(bubbleEl);
    chatBody.appendChild(row);
    scrollChatToBottom();
    return row;
  }

  function appendTypingIndicator() {
    const row = document.createElement('div');
    row.className = 'taalo-msg-row is-ai';
    row.innerHTML = `
      <div class="taalo-typing-bubble" role="status" aria-label="Taalo sedang berpikir">
        <span class="taalo-typing-dots"><span></span><span></span><span></span></span>
        <span class="taalo-typing-label">Taalo sedang mengetik…</span>
      </div>
    `;
    chatBody.appendChild(row);
    scrollChatToBottom();
    return row;
  }

  function seedWelcomeChat() {
    chatBody.innerHTML = '';
    const dayChip = document.createElement('div');
    dayChip.className = 'taalo-chat-day-chip';
    dayChip.textContent = 'Hari Ini';
    chatBody.appendChild(dayChip);
    appendMessage({
      sender: 'ai',
      text: `Assalamu’alaikum, ${firstName}! Aku Taalo 3D, sahabat belajarmu di Markaz At-Ta’allum.\n\nTanya apa saja seputar **Kuis Interaktif**, pelajaran Nahwu/Tajwid, atau tingkatan warna **Api Streak** ya!`
    });
  }

  function renderPromptChips() {
    chatPromptsEl.innerHTML = '';
    prompts.forEach(promptText => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'taalo-prompt-chip';
      chip.textContent = promptText;
      chip.addEventListener('click', () => {
        if (!isSending) sendChatMessage(promptText);
      });
      chatPromptsEl.appendChild(chip);
    });
  }

  seedWelcomeChat();
  renderPromptChips();

  async function sendChatMessage(rawText) {
    const text = String(rawText || '').trim();
    if (!text || isSending) return;

    isSending = true;
    chatSendBtn.disabled = true;
    chatInput.value = '';
    chatInput.style.height = 'auto';

    taaloAudio.pop();
    appendMessage({ sender: 'user', text });
    const typingRow = appendTypingIndicator();
    setStatusText('sedang mengetik…', true);
    setChat3dMood('thinking');

    const historySnapshot = conversationHistory.slice(-12);
    let reply = '';

    try {
      const clientKey = getClientGeminiKey();
      if (clientKey) {
        reply = await callDirectGemini(clientKey, { message: text, history: historySnapshot, role, userName });
      } else {
        const response = await fetch('/api/taalo-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: text, history: historySnapshot, role, userName })
        });
        const payload = await response.json().catch(() => ({}));
        if (response.ok && payload.reply) reply = payload.reply;
      }
    } catch {
      reply = '';
    }

    typingRow.remove();
    if (!reply) reply = buildSmartLocalReply(text, role, firstName);

    conversationHistory.push({ role: 'user', text });
    conversationHistory.push({ role: 'model', text: reply });
    if (conversationHistory.length > 16) conversationHistory.splice(0, conversationHistory.length - 16);

    setStatusText('Online · Siap membantu', false);
    setChat3dMood('happy', { jump: true, talking: true, duration: 2400 });
    taaloAudio.chirp();
    appendMessage({ sender: 'ai', text: reply });

    isSending = false;
    chatSendBtn.disabled = false;
    chatInput.focus();
  }

  async function open() {
    if (chatOpen || isTransitioning) return;
    isTransitioning = true;
    taaloAudio.swoop();
    onOpenStart?.();

    document.body.style.overflow = 'hidden';
    appShell?.classList.add('taalo-scene-zoomed-out');

    chatBackdrop.hidden = false;
    void chatBackdrop.offsetWidth;
    chatBackdrop.classList.add('is-open');

    if (chat3dStage) {
      chat3dCtrl?.dispose();
      chat3dCtrl = null;
      mountTaalo3D(chat3dStage, {
        mode: 'chat',
        mood: 'happy',
        onTap() {
          const expr = TAP_EXPRESSIONS[chatTapCount % TAP_EXPRESSIONS.length];
          chatTapCount += 1;
          taaloAudio[expr.sound]?.();
          chat3dCtrl?.setMood(expr.mood, { ...expr.anim, duration: 2200 });
          if (chat3dCaption) chat3dCaption.textContent = expr.text;
        }
      }).then(ctrl => {
        if (!chatOpen && !isTransitioning) {
          ctrl?.dispose();
          return;
        }
        chat3dCtrl = ctrl;
        chat3dCtrl?.setMood('happy', { jump: true, talking: true, duration: 1600 });
      });
    }

    await new Promise(r => setTimeout(r, 260));
    chatOpen = true;
    isTransitioning = false;
    scrollChatToBottom();
    setTimeout(() => { if (chatOpen) chatInput?.focus(); }, 60);
  }

  async function close() {
    if (!chatOpen || isTransitioning) return;
    isTransitioning = true;
    taaloAudio.swoop();

    chatBackdrop.classList.remove('is-open');
    appShell?.classList.remove('taalo-scene-zoomed-out');

    await new Promise(r => setTimeout(r, 280));
    chat3dCtrl?.dispose();
    chat3dCtrl = null;
    chatBackdrop.hidden = true;
    document.body.style.overflow = '';

    chatOpen = false;
    isTransitioning = false;
    onCloseDone?.();
  }

  chatCloseBtns.forEach(btn => btn.addEventListener('click', close));
  chatBackdrop.addEventListener('click', e => {
    if (e.target === chatBackdrop) close();
  });
  chatClearBtn?.addEventListener('click', () => {
    conversationHistory.length = 0;
    seedWelcomeChat();
    taaloAudio.pop();
    chatInput?.focus();
  });
  chatForm?.addEventListener('submit', e => {
    e.preventDefault();
    sendChatMessage(chatInput.value);
  });
  chatInput?.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendChatMessage(chatInput.value);
    }
  });
  chatInput?.addEventListener('input', () => {
    chatInput.style.height = 'auto';
    chatInput.style.height = `${Math.min(112, chatInput.scrollHeight)}px`;
  });

  return {
    open,
    close,
    isOpen: () => chatOpen,
    destroy() {
      chat3dCtrl?.dispose();
      chat3dCtrl = null;
      appShell?.classList.remove('taalo-scene-zoomed-out');
      document.body.style.overflow = '';
      chatBackdrop.remove();
    }
  };
}

// ============================================================================
// 4. DASHBOARD HEAD-ONLY 3D TAALO CONTROLLER (TAP = EXPRESSIONS, BUTTON = CHAT)
// ============================================================================
export function initTaaloInteractions(root = document) {
  if (activeCleanup) { activeCleanup(); activeCleanup = null; }

  const stage = root.querySelector('[data-taalo-stage]');
  const skyHost = root.querySelector('[data-taalo-3d-sky]');
  const trigger = root.querySelector('[data-taalo-trigger]');
  const bubble = root.querySelector('[data-taalo-bubble]');
  const soundBtn = root.querySelector('[data-taalo-sound-toggle]');
  if (!stage || (!skyHost && !trigger)) return;

  const role = stage.dataset.taaloRole || 'student';
  const userName = stage.dataset.taaloUser || '';
  const baseMood = stage.dataset.taaloMood || 'curious';
  const messages = TAALO_CHATTER[role] || TAALO_CHATTER.student;

  document.getElementById('taalo-floating-dock')?.remove();
  document.getElementById('taalo-action-popover')?.remove();

  // Floating Companion Dock when scrolled past hero
  const dock = document.createElement('div');
  dock.id = 'taalo-floating-dock';
  dock.className = 'taalo-float-dock';
  dock.setAttribute('aria-live', 'polite');
  dock.innerHTML = `
    <div class="taalo-float-bubble" data-taalo-float-bubble></div>
    <div class="taalo-float-shell">
      <button type="button" class="taalo-float-close" data-taalo-float-close aria-label="Sembunyikan Taalo">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M18 6L6 18"/><path d="M6 6l12 12"/></svg>
      </button>
      <button type="button" class="taalo-float-btn" data-taalo-float-btn aria-label="Klik Taalo untuk membuka obrolan 3D">
        <div class="taalo-float-host" data-taalo-float-host>${taaloAvatarSvg(baseMood)}</div>
      </button>
    </div>
  `;
  document.body.appendChild(dock);

  const floatBtn = dock.querySelector('[data-taalo-float-btn]');
  const floatBubble = dock.querySelector('[data-taalo-float-bubble]');
  const floatClose = dock.querySelector('[data-taalo-float-close]');

  let isFloating = false;
  let dismissedFloat = false;
  let msgIndex = 0;
  let tapCount = 0;
  let moodTimer = null;
  let chatterTimer = null;
  let hero3d = null;
  let mounted = true;

  function syncSoundButton() {
    if (!soundBtn) return;
    const muted = taaloAudio.isMuted();
    soundBtn.innerHTML = `${soundIconSvg(muted)}<span class="taalo-sound-label">${muted ? 'Mati' : 'Suara'}</span>`;
    soundBtn.setAttribute('aria-pressed', String(!muted));
    soundBtn.title = muted ? 'Nyalakan suara Taalo' : 'Matikan suara Taalo';
  }
  syncSoundButton();
  const unsubSound = taaloAudio.onChange(syncSoundButton);
  const onSoundToggle = e => {
    e.stopPropagation();
    taaloAudio.toggleMute();
  };
  soundBtn?.addEventListener('click', onSoundToggle);

  function setMood(mood, { jump = false, spin = false, wiggle = false, tilt = 0, talking = false } = {}) {
    hero3d?.setMood(mood, { jump, spin, wiggle, tilt, talking });
    const dockSvg = dock.querySelector('.taalo-live-svg');
    if (dockSvg) {
      dockSvg.classList.toggle('is-happy', ['happy', 'celebrate', 'star', 'blush'].includes(mood));
      dockSvg.classList.toggle('is-thinking', mood === 'thinking');
      dockSvg.classList.toggle('is-talking', talking);
      if (jump) {
        dockSvg.classList.remove('is-bounce');
        void dockSvg.getBoundingClientRect();
        dockSvg.classList.add('is-bounce');
        setTimeout(() => dockSvg.classList.remove('is-bounce'), 620);
      }
    }
  }

  function speak(text, { mood = null, jump = false, spin = false, wiggle = false, tilt = 0, makeHappy = false, playSound = false } = {}) {
    if (chatCtrl.isOpen()) return;
    const nextMood = mood || (makeHappy ? 'happy' : baseMood);
    setMood(nextMood, { jump, spin, wiggle, tilt, talking: Boolean(text) });
    if (playSound) taaloAudio.chirp();
    if (text) {
      if (isFloating && floatBubble) {
        floatBubble.textContent = text;
        floatBubble.classList.add('is-active');
      } else if (bubble) {
        bubble.textContent = text;
        bubble.classList.add('is-active');
      }
    }
    clearTimeout(moodTimer);
    moodTimer = setTimeout(() => {
      setMood(baseMood, { talking: false });
      bubble?.classList.remove('is-active');
      floatBubble?.classList.remove('is-active');
    }, 3200);
  }

  const chatCtrl = createTaaloChatController({
    role,
    userName,
    onOpenStart() {
      hero3d?.setPaused(true);
      skyHost?.closest('.taalo-3d-sky-wrap')?.classList.add('is-departed');
      dock.classList.add('is-departed');
    },
    onCloseDone() {
      skyHost?.closest('.taalo-3d-sky-wrap')?.classList.remove('is-departed');
      dock.classList.remove('is-departed');
      hero3d?.setPaused(isFloating);
      setMood('happy', { jump: true });
      setTimeout(() => setMood(baseMood), 1500);
    }
  });

  // Mount Head-Only 3D Taalo: clicking cycles fun expressions & talking lines (does NOT auto-open chat!)
  if (skyHost) {
    mountTaalo3D(skyHost, {
      mode: 'peek',
      mood: baseMood,
      onTap() {
        const expr = TAP_EXPRESSIONS[tapCount % TAP_EXPRESSIONS.length];
        tapCount += 1;
        taaloAudio[expr.sound]?.();
        speak(expr.text, { mood: expr.mood, ...expr.anim });
      }
    }).then(ctrl => {
      if (!mounted) {
        ctrl?.dispose();
        return;
      }
      hero3d = ctrl;
      if (hero3d) {
        skyHost.classList.add('is-3d-ready');
      }
    });
  }

  const onQuizPause = e => {
    const pause = Boolean(e?.detail?.active);
    hero3d?.setPaused(pause || isFloating || chatCtrl.isOpen());
  };
  window.addEventListener('markaz:quiz-stage-toggle', onQuizPause);

  const heroObserver = 'IntersectionObserver' in window
    ? new IntersectionObserver(entries => {
        const heroVisible = entries[0]?.isIntersecting !== false;
        const nextFloat = !heroVisible;
        if (isFloating === nextFloat) return;
        isFloating = nextFloat;
        hero3d?.setPaused(nextFloat || chatCtrl.isOpen());
        if (!dismissedFloat) {
          dock.classList.toggle('is-visible', nextFloat);
          if (nextFloat && !chatCtrl.isOpen()) {
            speak(messages[msgIndex], { jump: true, makeHappy: true });
          }
        }
      }, { threshold: 0.1 })
    : null;
  heroObserver?.observe(stage);

  function scheduleChatter() {
    clearTimeout(chatterTimer);
    chatterTimer = setTimeout(() => {
      if (!document.hidden && !chatCtrl.isOpen()) {
        msgIndex = (msgIndex + 1) % messages.length;
        speak(messages[msgIndex], { jump: false, makeHappy: false });
      }
      scheduleChatter();
    }, 13500 + Math.random() * 4500);
  }
  scheduleChatter();

  // Explicit "Tanya Taalo 3D" button opens 3D Chatbot cleanly
  const onTriggerClick = e => {
    e.stopPropagation();
    taaloAudio.chirp();
    chatCtrl.open();
  };
  const onFloatClick = e => {
    e.stopPropagation();
    taaloAudio.chirp();
    chatCtrl.open();
  };
  const onFloatClose = e => {
    e.stopPropagation();
    taaloAudio.pop();
    dismissedFloat = true;
    dock.classList.remove('is-visible');
  };
  const onKeyDown = e => {
    if (e.key === 'Escape' && chatCtrl.isOpen()) chatCtrl.close();
  };
  const onGlobalReact = e => {
    const detail = e.detail || {};
    speak(detail.text || 'MasyaAllah! Teruskan semangat belajarmu.', { jump: true, makeHappy: true, playSound: true });
  };

  trigger?.addEventListener('click', onTriggerClick);
  floatBtn?.addEventListener('click', onFloatClick);
  floatClose?.addEventListener('click', onFloatClose);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('markaz:taalo-react', onGlobalReact);

  activeCleanup = () => {
    mounted = false;
    unsubSound();
    heroObserver?.disconnect();
    hero3d?.dispose();
    soundBtn?.removeEventListener('click', onSoundToggle);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('markaz:taalo-react', onGlobalReact);
    window.removeEventListener('markaz:quiz-stage-toggle', onQuizPause);
    clearTimeout(moodTimer);
    clearTimeout(chatterTimer);
    chatCtrl.destroy();
    dock.remove();
  };
  window.addEventListener('pagehide', () => { activeCleanup?.(); activeCleanup = null; }, { once: true });
}
