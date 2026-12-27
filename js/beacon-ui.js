// Browser UI, 2D canvas renderer, input handling and Web Audio pulses for Beacon practice.
import {
  BeaconDrill,
  FIELD,
  STEPS,
  PROBE_STEP,
  formatClock,
  keepBest,
  parseBest,
  pulseInterval,
  spiralOffset,
} from './beacon.js';
import { bugLink } from './version.js';

const $ = id => document.getElementById(id);
const INK = '#14202e';
const STORE_BEST = 'sidecountry.beacon';
const STORE_MUTE = 'sidecountry.mute';
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

// Synthesised Web Audio cues: mute-safe, zero external audio assets, unlocked on first gesture.
class BeaconAudio {
  constructor() {
    this.muted = store.get(STORE_MUTE) === '1';
    this.ctx = null;
    this.out = null;
    this.noise = null;
  }

  unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!this.ctx) {
      const c = this.ctx = new AC();
      const b = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noise = b;
      this.out = c.createGain();
      this.out.gain.value = this.muted ? 0 : 0.7;
      this.out.connect(c.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  setMuted(m) {
    this.muted = !!m;
    store.set(STORE_MUTE, this.muted ? '1' : '0');
    if (this.ctx && this.out) {
      this.out.gain.setTargetAtTime(this.muted ? 0 : 0.7, this.ctx.currentTime, 0.03);
    }
  }

  _tone(freq, dur, vol, type = 'sine', endFreq = freq, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq !== freq) o.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + dur + 0.01);
  }

  _scrape(fStart, fEnd, dur, vol) {
    if (!this.ctx || !this.noise || this.muted) return;
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const fl = this.ctx.createBiquadFilter();
    fl.type = 'bandpass';
    fl.frequency.setValueAtTime(fStart, t);
    fl.frequency.exponentialRampToValueAtTime(fEnd, t + dur);
    fl.Q.value = 1.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl).connect(g).connect(this.out);
    s.start(t);
    s.stop(t + dur + 0.01);
  }

  pulse(phase, dist) {
    if (phase === 'signal') {
      this._tone(1320, 0.035, 0.03, 'sine');
      return;
    }
    const close = dist != null && dist < 2.2 ? 120 : 0;
    this._tone(2275 + close, 0.068, 0.11, 'sine');
    this._tone(4550 + close * 2, 0.045, 0.025, 'triangle');
  }

  acquire() {
    this._tone(2275, 0.07, 0.13, 'sine', 2275, 0);
    this._tone(2520, 0.08, 0.13, 'sine', 2520, 0.09);
  }

  enterFine() {
    this._tone(1860, 0.07, 0.09, 'triangle', 1860, 0);
    this._tone(2350, 0.09, 0.10, 'triangle', 2350, 0.08);
  }

  probeMiss() {
    this._scrape(1300, 620, 0.075, 0.18);
  }

  probeHit() {
    this._tone(195, 0.14, 0.34, 'triangle', 82);
    this._tone(640, 0.045, 0.12, 'sine', 320);
  }

  scoop() {
    this._scrape(1650, 480, 0.12, 0.24);
  }

  done() {
    this._tone(523.25, 0.16, 0.12, 'triangle', 523.25, 0);
    this._tone(659.25, 0.24, 0.12, 'triangle', 659.25, 0.14);
  }
}

const audio = new BeaconAudio();
const coarsePointer = matchMedia('(pointer: coarse)').matches;

const params = new URLSearchParams(location.search);
const querySeed = params.get('seed');
function nextSeed(prev = 0) {
  const now = Date.now() ^ ((prev * 2654435761) >>> 0);
  return ((now >>> 0) % 999999) + 1;
}
let currentSeed = /^\d{1,9}$/.test(querySeed || '') ? +querySeed : nextSeed(39);
let drill = new BeaconDrill(currentSeed);

// Camera in world metres (cx, cy = view center, spanW = visible width in metres)
const FULL_CAM = { cx: FIELD.w / 2, cy: FIELD.h / 2 + 0.5, spanW: FIELD.w + 5.2 };
const cam = { ...FULL_CAM };

// Input and short visual animation state
const keys = new Set();
let pointerDown = false;
let pointerStart = null;
let pointerMoved = false;
let pointerWorld = null;
let walkTarget = null;
let pulseTimer = 0.25;
let shovelAnim = 0;
let probeAnim = 0;
let bestBanner = '';
const particles = [];

const canvas = $('field');
const ctx = canvas.getContext('2d');
let cssW = 720, cssH = 540, dpr = 1;

// Pre-rendered static background canvas for rock-solid 60 fps on phones.
let bgCanvas = null;
let bgKey = '';

function updateBugLinks() {
  for (const a of document.querySelectorAll('[data-bug]')) a.href = bugLink('Beacon practice');
}

function updateMuteUi() {
  const b = $('bMute');
  b.setAttribute('aria-pressed', String(audio.muted));
  b.textContent = audio.muted ? 'Sound off' : 'Sound on';
}

function updateBestUi() {
  const rec = parseBest(store.get(STORE_BEST));
  $('best').textContent = rec.best != null ? `Best: ${formatClock(rec.best)}` : '';
}

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  cssW = Math.max(200, Math.round(rect.width));
  cssH = Math.max(160, Math.round(rect.height));
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  bgKey = '';
}

function worldScale() {
  return cssW / cam.spanW;
}

function worldToScreen(wx, wy) {
  const s = worldScale();
  return {
    x: (wx - cam.cx) * s + cssW * 0.5,
    y: (wy - cam.cy) * s + cssH * 0.5,
  };
}

function screenToWorld(sx, sy) {
  const s = worldScale();
  return {
    x: (sx - cssW * 0.5) / s + cam.cx,
    y: (sy - cssH * 0.5) / s + cam.cy,
  };
}

function canvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function resetDrill(seed) {
  currentSeed = seed;
  drill = new BeaconDrill(currentSeed);
  walkTarget = null;
  pointerDown = false;
  pointerWorld = null;
  pulseTimer = 0.25;
  shovelAnim = 0;
  probeAnim = 0;
  bestBanner = '';
  particles.length = 0;
  Object.assign(cam, FULL_CAM);
  bgKey = '';
  syncUi(true);
  render();
}

function startDrill() {
  audio.unlock();
  if (drill.start()) {
    pulseTimer = 0.12;
    syncUi(true);
  }
}

function consumeEvents() {
  for (const ev of drill.events) {
    if (ev.type === 'acquire') {
      audio.acquire();
      pulseTimer = 0.45;
    } else if (ev.type === 'enter-fine') {
      audio.enterFine();
      walkTarget = null;
      pulseTimer = 0.3;
    } else if (ev.type === 'pinpoint') {
      walkTarget = null;
    } else if (ev.type === 'probe-miss') {
      audio.probeMiss();
      probeAnim = 1;
    } else if (ev.type === 'probe-hit') {
      audio.probeHit();
      probeAnim = 1;
      navigator.vibrate?.(45);
    } else if (ev.type === 'scoop') {
      audio.scoop();
      shovelAnim = 1;
      spawnSnowBurst();
    } else if (ev.type === 'done') {
      audio.done();
      const updated = keepBest(store.get(STORE_BEST), drill.time);
      store.set(STORE_BEST, JSON.stringify({ best: updated.best, runs: updated.runs }));
      bestBanner = updated.isNew
        ? `New personal best: ${formatClock(updated.best)} (${updated.runs} ${updated.runs === 1 ? 'drill' : 'drills'} completed).`
        : `Personal best: ${formatClock(updated.best)} (${updated.runs} ${updated.runs === 1 ? 'drill' : 'drills'} completed).`;
      updateBestUi();
      renderDebrief();
    }
  }
  drill.events.length = 0;
}

function spawnSnowBurst() {
  if (!drill.strike) return;
  const ox = drill.strike.x;
  const oy = drill.strike.y + 0.55;
  for (let i = 0; i < 12; i++) {
    if (particles.length >= 60) particles.shift();
    const ang = Math.PI * 0.25 + (i / 12) * Math.PI * 0.5 + (i % 3 - 1) * 0.12;
    const spd = 1.4 + (i % 4) * 0.6;
    particles.push({
      x: ox + (i % 5 - 2) * 0.08,
      y: oy,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      life: 0.45 + (i % 3) * 0.1,
      maxLife: 0.55,
      r: 0.07 + (i % 3) * 0.03,
    });
  }
}

function renderDebrief() {
  const info = drill.debrief();
  $('debriefSum').textContent = info.summary;
  $('debriefBest').textContent = bestBanner;
  $('debriefTip').textContent = info.tip;

  const rows = [
    ['Signal', info.splits.signal, ''],
    ['Coarse', info.splits.coarse, ''],
    ['Fine', info.splits.fine, ''],
    ['Probe', info.splits.probe, `${info.probes} ${info.probes === 1 ? 'probe' : 'probes'}`],
    ['Shovel', info.splits.shovel, `${info.scoops} scoops · ${info.depth.toFixed(1)} m`],
  ];
  $('debriefSplits').replaceChildren(...rows.map(([label, secs, extra]) => {
    const wrap = document.createElement('div');
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    dd.textContent = secs != null ? formatClock(secs) : '—';
    if (extra) {
      const sm = document.createElement('small');
      sm.textContent = extra;
      dd.append(sm);
    }
    wrap.append(dt, dd);
    return wrap;
  }));
}

let lastPhaseSynced = '';
function syncUi(force = false) {
  const phase = drill.phase;
  document.body.dataset.phase = phase;

  // Stepper
  const activeIdx = STEPS.indexOf(phase);
  const durs = drill.phaseDurations();
  for (const li of $('steps').children) {
    const s = li.dataset.step;
    const idx = STEPS.indexOf(s);
    const st = phase === 'done' || (activeIdx >= 0 && idx < activeIdx)
      ? 'done'
      : idx === activeIdx ? 'active' : 'wait';
    li.dataset.state = st;
    const em = li.querySelector('em');
    em.textContent = st === 'done' && durs[s] != null ? formatClock(durs[s]) : '';
  }

  // Clock & mode badge
  $('clock').textContent = formatClock(drill.time);
  const modeMap = {
    ready: 'READY',
    signal: 'SEARCH · NO SIGNAL',
    coarse: drill.movingAway ? 'DISTANCE RISING' : 'COARSE SEARCH',
    fine: drill.showArrow ? 'RETURN TO 3 M' : 'FINE · BRACKET',
    probe: 'PROBE SPIRAL',
    shovel: 'SHOVEL',
    done: 'UNCOVERED',
  };
  $('modeBadge').textContent = modeMap[phase] || 'SEARCH';

  const dev = $('device');
  if (phase === 'coarse' && drill.movingAway) dev.dataset.alert = 'away';
  else if (phase === 'shovel' || phase === 'done') dev.dataset.alert = 'strike';
  else delete dev.dataset.alert;

  // Main numeric readout & sub-line
  const distEl = $('dist');
  const subEl = $('subRead');
  const indEl = $('indLabel');
  const arrowEl = $('fluxArrow');
  const barTrack = $('barTrack');
  const barFill = $('barFill');

  barTrack.hidden = phase !== 'shovel' && phase !== 'done';

  if (phase === 'ready') {
    distEl.textContent = '---';
    subEl.textContent = 'Practice gear · 457 kHz';
    arrowEl.style.opacity = '0.25';
    arrowEl.style.transform = 'rotate(0deg)';
    indEl.textContent = 'READY';
  } else if (phase === 'signal') {
    distEl.textContent = '---';
    subEl.textContent = 'No signal · sweep field';
    arrowEl.style.opacity = '0.22';
    arrowEl.style.transform = `rotate(${Math.sin(drill.time * 2.4) * 38}deg)`;
    indEl.textContent = 'SWEEP';
  } else if (phase === 'coarse') {
    distEl.textContent = `${drill.signalDist.toFixed(1)} m`;
    subEl.textContent = drill.movingAway ? 'Turn toward the arrow' : 'Follow flux arrow to 3 m';
    arrowEl.style.opacity = '1';
    const deg = (drill.reading.fluxAngle * 180) / Math.PI + 90;
    arrowEl.style.transform = `rotate(${deg.toFixed(1)}deg)`;
    indEl.textContent = drill.movingAway ? 'TURN' : 'FLUX';
  } else if (phase === 'fine') {
    distEl.textContent = `${drill.signalDist.toFixed(1)} m`;
    const lowStr = drill.fineMin ? `${(Math.round(drill.fineMin.dist * 10) / 10).toFixed(1)} m` : '—';
    const trendTxt = { down: '↓ Dropping', up: '↑ Rising', low: '● New low', flat: '· Steady' }[drill.fineTrend];
    subEl.textContent = `Low ${lowStr} · ${trendTxt}`;
    if (drill.showArrow) {
      arrowEl.style.opacity = '1';
      const deg = (drill.reading.fluxAngle * 180) / Math.PI + 90;
      arrowEl.style.transform = `rotate(${deg.toFixed(1)}deg)`;
      indEl.textContent = 'RETURN';
    } else {
      arrowEl.style.opacity = '0.18';
      arrowEl.style.transform = 'rotate(0deg)';
      indEl.textContent = 'LOWEST';
    }
  } else if (phase === 'probe') {
    distEl.textContent = `${drill.probes.length} ${drill.probes.length === 1 ? 'poke' : 'pokes'}`;
    subEl.textContent = 'Beacon stowed · 25 cm spiral';
    arrowEl.style.opacity = '0.2';
    arrowEl.style.transform = 'rotate(0deg)';
    indEl.textContent = 'PROBE';
  } else if (phase === 'shovel') {
    const cleared = Math.min(drill.bag.depth, drill.shovelProgress * drill.bag.depth);
    distEl.textContent = `${cleared.toFixed(1)} m`;
    subEl.textContent = `Of ${drill.bag.depth.toFixed(1)} m · ${drill.scoops}/${drill.scoopsNeeded} scoops`;
    arrowEl.style.opacity = '0.2';
    arrowEl.style.transform = 'rotate(0deg)';
    indEl.textContent = 'DIG';
    barFill.style.width = `${Math.round(drill.shovelProgress * 100)}%`;
  } else if (phase === 'done') {
    distEl.textContent = `${drill.bag.depth.toFixed(1)} m`;
    subEl.textContent = `Bag uncovered · ${drill.probes.length}p · ${drill.scoops}s`;
    arrowEl.style.opacity = '0.2';
    arrowEl.style.transform = 'rotate(0deg)';
    indEl.textContent = 'DONE';
    barFill.style.width = '100%';
  }

  $('msg').textContent = drill.message;

  // Contextual action buttons
  $('bStart').hidden = phase !== 'ready';
  const pinBtn = $('bPinpoint');
  pinBtn.hidden = phase !== 'fine';
  if (phase === 'fine') {
    const readyPin = drill.canPinpoint().ok;
    pinBtn.className = readyPin ? 'btn main' : 'btn';
  }
  $('bProbe').hidden = phase !== 'probe';
  $('bDig').hidden = phase !== 'shovel';
  $('bNew').hidden = phase !== 'done';
  $('bRepeat').hidden = phase !== 'done';

  $('debrief').hidden = phase !== 'done';

  const zoomTag = $('zoomTag');
  if (phase === 'fine') {
    zoomTag.hidden = false;
    zoomTag.textContent = 'Fine search zoom · hold beacon low';
  } else if (phase === 'probe') {
    zoomTag.hidden = false;
    zoomTag.textContent = 'Probe zoom · 25 cm spiral';
  } else if (phase === 'shovel') {
    zoomTag.hidden = false;
    zoomTag.textContent = `Shovel zoom · bag at ${drill.bag.depth.toFixed(1)} m`;
  } else {
    zoomTag.hidden = true;
  }

  if (force || phase !== lastPhaseSynced) {
    lastPhaseSynced = phase;
    $('hint').textContent = coarsePointer
      ? (phase === 'probe' ? 'Tap snow to probe, or tap Probe here.' : phase === 'shovel' ? 'Tap the trench or Dig scoop to shovel.' : 'Drag or tap on the snow field to move.')
      : (phase === 'probe' ? 'Click snow or Arrows + Space to probe.' : phase === 'shovel' ? 'Press Space or click Dig scoop to shovel.' : 'WASD / Arrows or click-drag snow to move · Space to act.');
  }
}

function updateCamera(dt) {
  let target = FULL_CAM;
  if (drill.phase === 'fine') {
    const ax = drill.fineMin ? (drill.player.x * 0.65 + drill.fineMin.x * 0.35) : drill.player.x;
    const ay = drill.fineMin ? (drill.player.y * 0.65 + drill.fineMin.y * 0.35) : drill.player.y;
    target = { cx: ax, cy: ay, spanW: 8.6 };
  } else if (drill.phase === 'probe' && drill.pinpointSpot) {
    target = { cx: drill.pinpointSpot.x, cy: drill.pinpointSpot.y, spanW: 4.8 };
  } else if (drill.phase === 'shovel' && drill.strike) {
    target = { cx: drill.strike.x, cy: drill.strike.y + 0.35, spanW: 4.1 };
  }
  const k = 1 - Math.exp(-Math.min(0.1, dt) * 6.5);
  cam.cx += (target.cx - cam.cx) * k;
  cam.cy += (target.cy - cam.cy) * k;
  cam.spanW += (target.spanW - cam.spanW) * k;
}

// --- Original vector canvas drawing ---

function drawTree(c, x, y, r) {
  c.save();
  c.translate(x, y);
  // Subtle snow shadow
  c.fillStyle = '#a7bee0';
  c.beginPath();
  c.ellipse(r * 0.25, r * 0.25, r * 0.95, r * 0.72, 0.2, 0, Math.PI * 2);
  c.fill();
  // Outer evergreen crown
  c.fillStyle = '#2f6b5c';
  c.strokeStyle = INK;
  c.lineWidth = Math.max(1.2, r * 0.14);
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const rad = i % 2 === 0 ? r : r * 0.66;
    const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
    if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
  }
  c.closePath();
  c.fill();
  c.stroke();
  // Snow cap on crown
  c.fillStyle = '#eef5ff';
  c.beginPath();
  c.arc(-r * 0.12, -r * 0.12, r * 0.36, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

function drawParkedCar(c, x, y, w, h, color) {
  c.save();
  c.translate(x, y);
  c.fillStyle = '#14202e44';
  c.beginPath();
  c.roundRect(-w / 2 + 2, -h / 2 + 2, w, h, 5);
  c.fill();
  c.fillStyle = color;
  c.strokeStyle = INK;
  c.lineWidth = 1.6;
  c.beginPath();
  c.roundRect(-w / 2, -h / 2, w, h, 5);
  c.fill();
  c.stroke();
  // Windshield & roof rack bars
  c.fillStyle = '#b9d1ee';
  c.fillRect(-w * 0.34, -h * 0.32, w * 0.68, h * 0.24);
  c.fillStyle = '#eef5ff';
  c.fillRect(-w * 0.32, -h * 0.04, w * 0.64, h * 0.36);
  c.restore();
}

function drawStaticField(c, toScreen, s) {
  // Base surrounding snow forest
  c.fillStyle = '#cfe0f5';
  c.fillRect(0, 0, cssW, cssH);

  // Parking lot asphalt along bottom edge (y > FIELD.h + 0.7)
  const lotTop = toScreen(0, FIELD.h + 0.75).y;
  if (lotTop < cssH) {
    c.fillStyle = '#526176';
    c.fillRect(0, lotTop, cssW, cssH - lotTop);
    // Parking stall lines
    c.strokeStyle = '#dce6f566';
    c.lineWidth = Math.max(1.2, s * 0.08);
    for (let gx = 4; gx <= FIELD.w - 4; gx += 4.5) {
      const p = toScreen(gx, FIELD.h + 0.9);
      c.beginPath();
      c.moveTo(p.x, p.y);
      c.lineTo(p.x, p.y + s * 2.1);
      c.stroke();
    }
    // Two muted parked vehicles near the trailhead
    const car1 = toScreen(6.2, FIELD.h + 1.9);
    const car2 = toScreen(29.8, FIELD.h + 1.9);
    drawParkedCar(c, car1.x, car1.y, s * 2.1, s * 3.7, '#34507a');
    drawParkedCar(c, car2.x, car2.y, s * 2.1, s * 3.7, '#7c4c42');

    // Plowed snowbank berm separating lot and training field
    const b0 = toScreen(-3, FIELD.h + 0.05);
    const b1 = toScreen(FIELD.w + 3, FIELD.h + 0.9);
    c.fillStyle = '#dce8f9';
    c.fillRect(b0.x, b0.y, b1.x - b0.x, b1.y - b0.y);
    c.strokeStyle = '#9db5d8';
    c.lineWidth = Math.max(1.5, s * 0.1);
    c.beginPath();
    c.moveTo(b0.x, b1.y);
    c.lineTo(b1.x, b1.y);
    c.stroke();

    // Subtle "PARKING LOT" caption
    if (s < 38) {
      c.fillStyle = '#eef5ff';
      c.font = `700 ${Math.max(11, Math.round(s * 0.7))}px "Barlow Condensed", sans-serif`;
      c.textAlign = 'center';
      c.fillText('TRAILHEAD PARKING LOT', toScreen(FIELD.w / 2, FIELD.h + 2.15).x, toScreen(FIELD.w / 2, FIELD.h + 2.15).y);
    }
  }

  // Snow training field surface
  const f0 = toScreen(0, 0);
  const f1 = toScreen(FIELD.w, FIELD.h);
  c.fillStyle = '#f4f8ff';
  c.beginPath();
  c.roundRect(f0.x, f0.y, f1.x - f0.x, f1.y - f0.y, Math.max(4, s * 0.45));
  c.fill();

  // Gentle wind-drift snow ripples
  c.strokeStyle = '#dde9fa';
  c.lineWidth = Math.max(1.2, s * 0.12);
  c.lineCap = 'round';
  for (const dr of drill.field.drifts) {
    const p0 = toScreen(dr.x, dr.y);
    const p1 = toScreen(dr.x + dr.len, dr.y + dr.curve);
    const pm = toScreen(dr.x + dr.len * 0.5, dr.y - dr.curve * 0.7);
    c.beginPath();
    c.moveTo(p0.x, p0.y);
    c.quadraticCurveTo(pm.x, pm.y, p1.x, p1.y);
    c.stroke();
  }

  // Rope boundary fence with gate gap at the parking lot entry
  const gateL = toScreen(FIELD.startX - 2.0, FIELD.h);
  const gateR = toScreen(FIELD.startX + 2.0, FIELD.h);
  c.strokeStyle = '#d4a010';
  c.lineWidth = Math.max(2, s * 0.12);
  c.beginPath();
  c.moveTo(gateL.x, gateL.y);
  c.lineTo(f0.x, f1.y);
  c.lineTo(f0.x, f0.y);
  c.lineTo(f1.x, f0.y);
  c.lineTo(f1.x, f1.y);
  c.lineTo(gateR.x, gateR.y);
  c.stroke();

  // Fence stakes every 6 m
  c.fillStyle = INK;
  const stakeR = Math.max(2, s * 0.16);
  for (let gx = 0; gx <= FIELD.w; gx += 6) {
    for (const gy of [0, FIELD.h]) {
      if (gy === FIELD.h && Math.abs(gx - FIELD.startX) < 1.9) continue;
      const p = toScreen(gx, gy);
      c.beginPath();
      c.arc(p.x, p.y, stakeR, 0, Math.PI * 2);
      c.fill();
    }
  }
  for (let gy = 6; gy < FIELD.h; gy += 6) {
    for (const gx of [0, FIELD.w]) {
      const p = toScreen(gx, gy);
      c.beginPath();
      c.arc(p.x, p.y, stakeR, 0, Math.PI * 2);
      c.fill();
    }
  }

  // Gate posts & "BEACON PARK" trailhead sign
  for (const gx of [FIELD.startX - 2.0, FIELD.startX + 2.0]) {
    const p = toScreen(gx, FIELD.h);
    c.fillStyle = '#f4c430';
    c.strokeStyle = INK;
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(p.x, p.y, Math.max(3.5, s * 0.25), 0, Math.PI * 2);
    c.fill();
    c.stroke();
  }
  if (s < 38) {
    const signP = toScreen(FIELD.startX + 4.8, FIELD.h - 0.55);
    c.fillStyle = INK;
    c.font = `700 ${Math.max(10, Math.round(s * 0.55))}px "Barlow Condensed", sans-serif`;
    c.textAlign = 'left';
    c.fillText('BEACON PARK · 36 × 26 m', signP.x, signP.y);
  }

  // Perimeter trees
  for (const tr of drill.field.trees) {
    const p = toScreen(tr.x, tr.y);
    drawTree(c, p.x, p.y, tr.r * s);
  }
}

function ensureBgCache() {
  const full = Math.abs(cam.spanW - FULL_CAM.spanW) < 0.05 && Math.abs(cam.cx - FULL_CAM.cx) < 0.05 && Math.abs(cam.cy - FULL_CAM.cy) < 0.05;
  if (!full) return false;
  const key = `${drill.seed}:${cssW}x${cssH}@${dpr}`;
  if (bgKey !== key) {
    if (!bgCanvas) bgCanvas = document.createElement('canvas');
    bgCanvas.width = canvas.width;
    bgCanvas.height = canvas.height;
    const bctx = bgCanvas.getContext('2d');
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawStaticField(bctx, worldToScreen, worldScale());
    bgKey = key;
  }
  ctx.drawImage(bgCanvas, 0, 0, cssW, cssH);
  return true;
}

function drawZoomGrid(s) {
  if (cam.spanW > 14) return;
  const step = cam.spanW < 6 ? PROBE_STEP : 0.5;
  const tl = screenToWorld(0, 0);
  const br = screenToWorld(cssW, cssH);
  const x0 = Math.max(0, Math.floor(tl.x / step) * step);
  const x1 = Math.min(FIELD.w, Math.ceil(br.x / step) * step);
  const y0 = Math.max(0, Math.floor(tl.y / step) * step);
  const y1 = Math.min(FIELD.h, Math.ceil(br.y / step) * step);

  ctx.save();
  for (let gx = x0; gx <= x1 + 1e-6; gx += step) {
    const major = Math.abs(Math.round(gx) - gx) < 0.01;
    ctx.strokeStyle = major ? '#b7cce8' : '#d5e4f6';
    ctx.lineWidth = major ? 1.2 : 0.8;
    const a = worldToScreen(gx, y0), b = worldToScreen(gx, y1);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  for (let gy = y0; gy <= y1 + 1e-6; gy += step) {
    const major = Math.abs(Math.round(gy) - gy) < 0.01;
    ctx.strokeStyle = major ? '#b7cce8' : '#d5e4f6';
    ctx.lineWidth = major ? 1.2 : 0.8;
    const a = worldToScreen(x0, gy), b = worldToScreen(x1, gy);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  ctx.restore();
}

function drawDipoleOverlay(s) {
  // Mathematical magnetic dipole field lines r(phi) = L * sin^2(phi) around the buried practice bag.
  const { bag } = drill;
  const c = worldToScreen(bag.x, bag.y);
  ctx.save();
  ctx.strokeStyle = '#2f5fc440';
  ctx.lineWidth = 1.6;
  for (const L of [4.5, 8.5, 13.5, 19]) {
    for (const side of [1, -1]) {
      ctx.beginPath();
      for (let i = 0; i <= 48; i++) {
        const phi = (i / 48) * Math.PI;
        const rad = L * Math.sin(phi) * Math.sin(phi);
        const a = bag.angle + side * phi;
        const wx = bag.x + Math.cos(a) * rad;
        const wy = bag.y + Math.sin(a) * rad;
        const p = worldToScreen(wx, wy);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
  }
  // Axis line showing orientation of the practice beacon inside the bag
  const ax = Math.cos(bag.angle) * 1.4;
  const ay = Math.sin(bag.angle) * 1.4;
  const p0 = worldToScreen(bag.x - ax, bag.y - ay);
  const p1 = worldToScreen(bag.x + ax, bag.y + ay);
  ctx.strokeStyle = '#2f5fc488';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
  ctx.setLineDash([]);
  // Label with crisp halo over flux lines
  ctx.font = '700 15px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#f4f8ff';
  const bagLabel = `Practice bag (${bag.depth.toFixed(1)} m)`;
  const ly = c.y - Math.max(16, s * 0.68);
  ctx.strokeText(bagLabel, c.x, ly);
  ctx.fillStyle = INK;
  ctx.fillText(bagLabel, c.x, ly);
  ctx.restore();
}

function drawTrack(s) {
  if (drill.track.length < 2) return;
  ctx.save();
  if (drill.phase === 'done') {
    const style = {
      signal: { color: '#34507a', dash: [6, 5], w: 3 },
      coarse: { color: '#d4a010', dash: [], w: 4 },
      fine: { color: '#d8432a', dash: [], w: 4 },
    };
    for (let i = 1; i < drill.track.length; i++) {
      const a = drill.track[i - 1], b = drill.track[i];
      const st = style[b.phase] || style.signal;
      const pa = worldToScreen(a.x, a.y), pb = worldToScreen(b.x, b.y);
      ctx.strokeStyle = st.color;
      ctx.lineWidth = st.w;
      ctx.lineCap = 'round';
      ctx.setLineDash(st.dash);
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  } else {
    // Soft footprints in the snow during active drill
    ctx.fillStyle = '#b4c9e6';
    const r = Math.max(1.8, Math.min(4.5, s * 0.1));
    for (let i = 0; i < drill.track.length; i++) {
      const p = worldToScreen(drill.track[i].x, drill.track[i].y);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawPracticeBag(cx, cy, s, alpha = 1) {
  // Original vector drawing of a practice gear pack/duffel with a yellow practice beacon strapped on top.
  const w = Math.max(18, s * 0.68);
  const h = Math.max(14, s * 0.48);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.rotate(drill.bag.angle);

  // Soft shadow inside pit
  ctx.fillStyle = '#14202e44';
  ctx.beginPath();
  ctx.roundRect(-w / 2 + 2, -h / 2 + 2, w, h, h * 0.28);
  ctx.fill();

  // Orange-patrol practice gear pack body
  ctx.fillStyle = '#e0632c';
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1.8, s * 0.045);
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, h * 0.28);
  ctx.fill();
  ctx.stroke();

  // Slate webbing compression straps
  ctx.fillStyle = '#2b3e56';
  ctx.fillRect(-w * 0.28, -h / 2, w * 0.12, h);
  ctx.fillRect(w * 0.16, -h / 2, w * 0.12, h);

  // Yellow practice beacon clipped inside/on the gear bag
  const bw = w * 0.34, bh = h * 0.46;
  ctx.fillStyle = '#f4c430';
  ctx.beginPath();
  ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 3);
  ctx.fill();
  ctx.stroke();

  // Tiny dark LCD window on the practice beacon
  ctx.fillStyle = INK;
  ctx.fillRect(-bw * 0.28, -bh * 0.22, bw * 0.56, bh * 0.44);
  ctx.restore();
}

function drawShovelTrench(s) {
  if (!drill.strike) return;
  const p = drill.shovelProgress;
  const st = worldToScreen(drill.strike.x, drill.strike.y);
  const bagP = worldToScreen(drill.bag.x, drill.bag.y);

  ctx.save();
  // Shovel pit grows progressively downhill from the planted probe as scoops clear snow
  if (p > 0) {
    const pitW = s * (0.55 + p * 0.85);
    const pitH = s * (0.5 + p * 0.95);
    const pitY = st.y + s * 0.28;

    // Outer excavated snow berm piled downhill
    ctx.fillStyle = '#dde9fa';
    ctx.strokeStyle = '#9bb4d8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(st.x, pitY + pitH * 0.52, pitW * 0.72, pitH * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Recessed snow trench walls
    ctx.fillStyle = '#b9d0ec';
    ctx.strokeStyle = '#6f8eb8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(st.x, pitY, pitW * 0.58, pitH * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Deeper shaded pit floor
    if (p > 0.3) {
      ctx.fillStyle = '#95b2d9';
      ctx.beginPath();
      ctx.ellipse(st.x, st.y + s * 0.14, pitW * 0.42, pitH * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Practice gear bag becomes visible as you dig close to burial depth
  if (p >= 0.55 || drill.phase === 'done') {
    const reveal = drill.phase === 'done' ? 1 : Math.min(1, (p - 0.5) / 0.45);
    drawPracticeBag(bagP.x, bagP.y, s, reveal);
  }

  // Planted probe left in place (per companion rescue protocol)
  if (drill.phase === 'shovel') {
    ctx.fillStyle = '#f4c430';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(st.x, st.y, Math.max(5, s * 0.08), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Vertical probe pole angled slightly for 2.5D clarity
    ctx.strokeStyle = '#d8432a';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(st.x, st.y);
    ctx.lineTo(st.x + 12, st.y - 46);
    ctx.stroke();

    const pText = `Probe · ${drill.bag.depth.toFixed(1)} m`;
    ctx.font = '700 14px "Barlow Condensed", sans-serif';
    const tw = ctx.measureText(pText).width;
    const bx = st.x + 16, by = st.y - 56;
    ctx.fillStyle = '#14202ee6';
    ctx.beginPath();
    ctx.roundRect(bx, by, tw + 14, 22, 11);
    ctx.fill();
    ctx.fillStyle = '#f3f7ff';
    ctx.textAlign = 'left';
    ctx.fillText(pText, bx + 7, by + 16);
  }
  ctx.restore();
}

function drawProbeLayer(s) {
  if (drill.phase !== 'probe' && drill.phase !== 'shovel' && drill.phase !== 'done') return;

  // Concentric 25 cm spiral guide around the pinpoint spot during probe phase
  if (drill.phase === 'probe' && drill.pinpointSpot) {
    const c = worldToScreen(drill.pinpointSpot.x, drill.pinpointSpot.y);
    ctx.save();
    ctx.strokeStyle = '#2f5fc433';
    ctx.lineWidth = 1.3;
    for (let r = PROBE_STEP; r <= 1.25; r += PROBE_STEP) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, r * s, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Subtle spiral dots showing the next few 25 cm grid points
    ctx.fillStyle = '#2f5fc444';
    for (let i = 0; i < 16; i++) {
      const off = spiralOffset(i, PROBE_STEP);
      const sp = worldToScreen(drill.pinpointSpot.x + off.dx, drill.pinpointSpot.y + off.dy);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Pinpoint glove / center cross
    ctx.strokeStyle = '#2f5fc4';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(c.x - 7, c.y); ctx.lineTo(c.x + 7, c.y);
    ctx.moveTo(c.x, c.y - 7); ctx.lineTo(c.x, c.y + 7);
    ctx.stroke();
    ctx.restore();
  }

  // Recorded probe holes
  for (const pr of drill.probes) {
    const p = worldToScreen(pr.x, pr.y);
    ctx.save();
    if (pr.hit) {
      ctx.fillStyle = '#24654c';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(5.5, s * 0.08), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = '#eef5ff';
      ctx.strokeStyle = '#536f96';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(3.5, Math.min(7, s * 0.06)), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Live probe aim reticle
  if (drill.phase === 'probe') {
    const cur = worldToScreen(drill.probeCursor.x, drill.probeCursor.y);
    const pulse = probeAnim > 0 ? 1 + probeAnim * 0.35 : 1;
    const rad = Math.max(10, s * 0.13) * pulse;
    ctx.save();
    ctx.strokeStyle = '#d8432a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cur.x, cur.y, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cur.x - rad - 4, cur.y); ctx.lineTo(cur.x - rad * 0.45, cur.y);
    ctx.moveTo(cur.x + rad * 0.45, cur.y); ctx.lineTo(cur.x + rad + 4, cur.y);
    ctx.moveTo(cur.x, cur.y - rad - 4); ctx.lineTo(cur.x, cur.y - rad * 0.45);
    ctx.moveTo(cur.x, cur.y + rad * 0.45); ctx.lineTo(cur.x, cur.y + rad + 4);
    ctx.stroke();
    ctx.restore();
  }
}

function drawFineLowMark(s) {
  if (drill.phase !== 'fine' || !drill.fineMin) return;
  const p = worldToScreen(drill.fineMin.x, drill.fineMin.y);
  const nearPlayer = Math.hypot(drill.fineMin.x - drill.player.x, drill.fineMin.y - drill.player.y) < 0.65;
  ctx.save();
  // Dropped glove / low-reading marker on the snow
  ctx.fillStyle = '#f4c430';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(p.x - 8, p.y - 6, 16, 12, 4);
  ctx.fill();
  ctx.stroke();

  const lowVal = (Math.round(drill.fineMin.dist * 10) / 10).toFixed(1);
  const label = `Low ${lowVal} m`;
  const ly = p.y - (nearPlayer ? 34 : 14);
  ctx.font = '700 15px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#f4f8ff';
  ctx.strokeText(label, p.x, ly);
  ctx.fillStyle = INK;
  ctx.fillText(label, p.x, ly);
  ctx.restore();
}

function drawSearcher(s) {
  let sx, sy, ang = drill.player.heading;
  if (drill.phase === 'shovel' && drill.strike) {
    // Stand slightly downhill of the planted probe while shoveling
    const p = worldToScreen(drill.strike.x, drill.strike.y + 0.95 - shovelAnim * 0.16);
    sx = p.x; sy = p.y; ang = -Math.PI / 2;
  } else if (drill.phase === 'probe') {
    const p = worldToScreen(drill.probeCursor.x, drill.probeCursor.y + 0.58);
    sx = p.x; sy = p.y; ang = -Math.PI / 2;
  } else {
    const p = worldToScreen(drill.player.x, drill.player.y);
    sx = p.x; sy = p.y;
  }

  const size = Math.max(10, Math.min(24, s * 0.46));

  // World-space flux guidance chevron around searcher during coarse search (or return-to-3m)
  if (drill.showArrow) {
    const fa = drill.reading.fluxAngle;
    const rad = size + 12;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(fa);
    ctx.fillStyle = drill.movingAway ? '#d8432a' : '#f4c430';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(rad + 11, 0);
    ctx.lineTo(rad - 3, -8);
    ctx.lineTo(rad, 0);
    ctx.lineTo(rad - 3, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(ang);

  // Soft snow shadow under searcher
  ctx.fillStyle = '#14202e28';
  ctx.beginPath();
  ctx.ellipse(-2, 3, size * 0.9, size * 0.72, 0, 0, Math.PI * 2);
  ctx.fill();

  // Active tool held in front (+x is forward in rotated frame)
  if (drill.phase === 'shovel') {
    const reach = size * (0.95 + shovelAnim * 0.4);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(size * 0.2, 0);
    ctx.lineTo(reach, 0);
    ctx.stroke();
    ctx.fillStyle = '#d8432a';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(reach - 2, -size * 0.42, size * 0.55, size * 0.84, 3);
    ctx.fill();
    ctx.stroke();
  } else if (drill.phase === 'probe') {
    ctx.strokeStyle = '#d8432a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(size * 0.3, 0);
    ctx.lineTo(size * 1.55, 0);
    ctx.stroke();
  } else if (drill.phase !== 'done') {
    // Handheld yellow beacon out in front
    ctx.fillStyle = '#f4c430';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(size * 0.58, -size * 0.24, size * 0.52, size * 0.48, 3);
    ctx.fill();
    ctx.stroke();
  }

  // Parka shoulders
  ctx.fillStyle = '#2f5fc4';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 0.52, size * 0.78, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Knit hat / head
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(size * 0.08, 0, size * 0.38, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f4c430';
  ctx.beginPath();
  ctx.arc(size * 0.02, 0, size * 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawParticles(s) {
  if (!particles.length) return;
  ctx.save();
  for (const pt of particles) {
    const p = worldToScreen(pt.x, pt.y);
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#9db7dc';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(2, pt.r * s), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function render() {
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const s = worldScale();

  if (!ensureBgCache()) {
    drawStaticField(ctx, worldToScreen, s);
  }
  drawZoomGrid(s);
  if (drill.phase === 'done') drawDipoleOverlay(s);
  drawTrack(s);
  drawFineLowMark(s);

  // Subtle walk waypoint indicator
  if (walkTarget && (drill.phase === 'signal' || drill.phase === 'coarse' || drill.phase === 'fine')) {
    const wp = worldToScreen(walkTarget.x, walkTarget.y);
    ctx.save();
    ctx.strokeStyle = '#2f5fc466';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(wp.x, wp.y, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawShovelTrench(s);
  drawProbeLayer(s);
  drawSearcher(s);
  drawParticles(s);
}

// --- Step loop ---
function currentInput() {
  let mx = 0, my = 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) mx -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) mx += 1;
  if (keys.has('ArrowUp') || keys.has('KeyW')) my -= 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) my += 1;
  if (mx !== 0 || my !== 0) {
    walkTarget = null;
    return { mx, my };
  }
  if (pointerDown && pointerWorld && (drill.phase === 'signal' || drill.phase === 'coarse' || drill.phase === 'fine')) {
    return { target: pointerWorld };
  }
  if (walkTarget && (drill.phase === 'signal' || drill.phase === 'coarse' || drill.phase === 'fine')) {
    if (Math.hypot(walkTarget.x - drill.player.x, walkTarget.y - drill.player.y) < 0.12) {
      walkTarget = null;
      return {};
    }
    return { target: walkTarget };
  }
  return {};
}

function stepFrame(dt, forcedInput = null) {
  const d = Math.min(0.1, Math.max(0, dt));
  drill.step(d, forcedInput || currentInput());
  consumeEvents();

  // Beacon pulse cadence
  const interval = pulseInterval(drill.phase, drill.reading.displayDist);
  if (interval != null) {
    pulseTimer -= d;
    if (pulseTimer <= 0) {
      audio.pulse(drill.phase, drill.reading.displayDist);
      pulseTimer = interval;
    }
  }

  // Animations & particles
  if (shovelAnim > 0) shovelAnim = Math.max(0, shovelAnim - d * 5.2);
  if (probeAnim > 0) probeAnim = Math.max(0, probeAnim - d * 4.5);
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.x += pt.vx * d;
    pt.y += pt.vy * d;
    pt.life -= d;
    if (pt.life <= 0) particles.splice(i, 1);
  }

  updateCamera(d);
  syncUi(false);
  render();
}

// --- Event wiring ---
$('bStart').onclick = startDrill;
$('bPinpoint').onclick = () => {
  audio.unlock();
  drill.pinpoint();
  consumeEvents();
  syncUi(true);
  render();
};
$('bProbe').onclick = () => {
  audio.unlock();
  drill.probeAt();
  consumeEvents();
  syncUi(true);
  render();
};
$('bDig').onclick = () => {
  audio.unlock();
  drill.dig();
  consumeEvents();
  syncUi(true);
  render();
};
$('bNew').onclick = $('bReset').onclick = () => {
  audio.unlock();
  resetDrill(nextSeed(currentSeed));
};
$('bRepeat').onclick = () => {
  audio.unlock();
  resetDrill(currentSeed);
  startDrill();
};
$('bMute').onclick = () => {
  audio.unlock();
  audio.setMuted(!audio.muted);
  updateMuteUi();
};

// Pointer / Touch on the snow field canvas
canvas.addEventListener('pointerdown', e => {
  if (e.button && e.button !== 0) return;
  e.preventDefault();
  audio.unlock();
  canvas.setPointerCapture?.(e.pointerId);
  const pt = canvasPoint(e);
  const w = screenToWorld(pt.x, pt.y);

  if (drill.phase === 'ready') {
    startDrill();
    walkTarget = w;
    pointerDown = true;
    pointerStart = pt;
    pointerMoved = false;
    pointerWorld = w;
    return;
  }
  if (drill.phase === 'probe') {
    drill.probeAt(w.x, w.y);
    consumeEvents();
    syncUi(true);
    render();
    return;
  }
  if (drill.phase === 'shovel') {
    drill.dig();
    consumeEvents();
    syncUi(true);
    render();
    return;
  }
  if (drill.phase === 'signal' || drill.phase === 'coarse' || drill.phase === 'fine') {
    pointerDown = true;
    pointerStart = pt;
    pointerMoved = false;
    pointerWorld = w;
    walkTarget = null;
  }
});

canvas.addEventListener('pointermove', e => {
  const pt = canvasPoint(e);
  const w = screenToWorld(pt.x, pt.y);
  if (drill.phase === 'probe') {
    drill.aimProbe(w.x, w.y);
    render();
    return;
  }
  if (!pointerDown) return;
  pointerWorld = w;
  if (pointerStart && Math.hypot(pt.x - pointerStart.x, pt.y - pointerStart.y) > 10) {
    pointerMoved = true;
  }
});

function releasePointer(e) {
  if (!pointerDown) return;
  const pt = e ? canvasPoint(e) : pointerStart;
  if (!pointerMoved && pt && (drill.phase === 'signal' || drill.phase === 'coarse' || drill.phase === 'fine')) {
    walkTarget = screenToWorld(pt.x, pt.y);
  }
  pointerDown = false;
  pointerWorld = null;
}
canvas.addEventListener('pointerup', releasePointer);
canvas.addEventListener('pointercancel', () => { pointerDown = false; pointerWorld = null; });
canvas.addEventListener('contextmenu', e => e.preventDefault());

// Keyboard controls
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

  const moveKey = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code);
  if (moveKey) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && drill.phase !== 'done') {
      e.preventDefault();
    }
    audio.unlock();
    if (drill.phase === 'ready') startDrill();
    keys.add(e.code);
    return;
  }
  if (e.code === 'Space' && tag !== 'BUTTON' && tag !== 'A') {
    if (drill.phase !== 'done') e.preventDefault();
    if (e.repeat) return;
    audio.unlock();
    if (drill.phase === 'ready') startDrill();
    else if (drill.phase === 'fine') drill.pinpoint();
    else if (drill.phase === 'probe') drill.probeAt();
    else if (drill.phase === 'shovel') drill.dig();
    consumeEvents();
    syncUi(true);
    render();
    return;
  }
  if (e.repeat) return;
  if (e.code === 'KeyM') {
    audio.unlock();
    audio.setMuted(!audio.muted);
    updateMuteUi();
  } else if (e.code === 'KeyR') {
    resetDrill(nextSeed(currentSeed));
  }
});

addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); pointerDown = false; });
addEventListener('resize', () => { resizeCanvas(); render(); });

// Boot
updateBugLinks();
updateMuteUi();
updateBestUi();
resizeCanvas();
syncUi(true);
render();
document.body.dataset.ready = '1';

let lastTime = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  if (window.__hold) return;
  const dt = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;
  stepFrame(dt);
}
requestAnimationFrame(loop);

// Deterministic test handle for browser walkthroughs.
window.__beacon = {
  get drill() { return drill; },
  step: (dt, inp) => stepFrame(dt, inp),
  reset: seed => resetDrill(seed),
  start: () => startDrill(),
  pinpoint: () => { const r = drill.pinpoint(); consumeEvents(); syncUi(true); render(); return r; },
  probeAt: (x, y) => { const r = drill.probeAt(x, y); consumeEvents(); syncUi(true); render(); return r; },
  dig: () => { const r = drill.dig(); consumeEvents(); syncUi(true); render(); return r; },
  render,
};
