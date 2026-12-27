// Beacon practice: pure dipole physics, field generation and strict five-step search logic.
// Practice gear in a bag under the snow only. Deterministic (no Math.random), so every drill is testable.
import { rng, clamp } from './terrain.js';

export const PHASES = ['ready', 'signal', 'coarse', 'fine', 'probe', 'shovel', 'done'];
export const STEPS = ['signal', 'coarse', 'fine', 'probe', 'shovel'];
export const STEP_LABELS = {
  signal: 'Signal',
  coarse: 'Coarse',
  fine: 'Fine',
  probe: 'Probe',
  shovel: 'Shovel',
};

export const FIELD = {
  w: 36,         // metres wide (east-west)
  h: 26,         // metres uphill from the parking lot edge (y = h is the parking lot berm)
  startX: 18,
  startY: 24.4,
  margin: 0.9,
};

export const ACQUIRE_DIST = 12.0;    // displayed distance threshold (m) for first signal lock
export const FINE_DIST = 3.0;        // displayed distance threshold (m) to enter fine search
export const RECOARSE_DIST = 3.8;    // above this during fine search, directional guidance returns
export const PINPOINT_RADIUS = 0.9;  // max horizontal offset (m) allowed to lock fine pinpoint & probe
export const BAG_RADIUS = 0.34;      // physical strike radius (m) of the buried practice gear bag
export const PROBE_STEP = 0.25;      // 25 cm spiral probe spacing
export const PROBE_REACH = 2.6;      // max reach around the pinpoint mark (m)
export const PROBE_COOLDOWN = 0.26;  // seconds between probe pokes
export const SHOVEL_COOLDOWN = 0.16; // seconds between shovel scoops
export const HEIGHT_COARSE = 0.85;   // beacon held at waist/chest height (m)
export const HEIGHT_FINE = 0.10;     // beacon held close to the snow surface (m)
export const SPEED = { signal: 4.6, coarse: 3.6, fine: 1.35 };

export const DISCLAIMER = 'Practice drill, not rescue training.';
export const CLASSES = [
  {
    name: 'NWAC Avalanche Education',
    url: 'https://nwac.us/avalanche-awareness-classes/',
    note: 'Northwest Avalanche Center classes and workshops in Washington and Oregon.',
  },
  {
    name: 'AIARE Courses',
    url: 'https://avtraining.org/',
    note: 'AIARE 1 and Companion Rescue courses with certified instructors.',
  },
  {
    name: 'Avalanche Canada AST',
    url: 'https://avalanche.ca/training',
    note: 'Avalanche Skills Training courses and companion rescue skills.',
  },
  {
    name: 'Know Before You Go',
    url: 'https://kbyg.org/',
    note: 'Free backcountry avalanche awareness program.',
  },
];

// Magnetic dipole field of a horizontal 457 kHz practice beacon buried at (bag.x, bag.y, -bag.depth).
// Receiver is at (px, py, beaconHeight). Returns displayed distance and flux-line unit vector toward the bag.
export function dipoleReading(px, py, beaconHeight, bag, heading = -Math.PI / 2) {
  const dx = px - bag.x;
  const dy = py - bag.y;
  const dz = bag.depth + beaconHeight;
  const horizDist = Math.hypot(dx, dy);
  const r = Math.hypot(dx, dy, dz);
  const rx = dx / r, ry = dy / r, rz = dz / r;
  const mx = Math.cos(bag.angle), my = Math.sin(bag.angle);
  const mdotr = mx * rx + my * ry;
  const r3 = r * r * r;

  // B proportional to (3 (m·r̂) r̂ - m) / r³
  const rawBx = (3 * mdotr * rx - mx) / r3;
  const rawBy = (3 * mdotr * ry - my) / r3;
  const rawBz = (3 * mdotr * rz) / r3;
  const strength = Math.sqrt(1 + 3 * mdotr * mdotr) / r3;

  // Calibrated so directly overhead (mdotr = 0) displayed distance equals true vertical distance dz.
  // Because (1 + 3u²/(u²+z²)) / (u²+z²)³ is strictly maximized at u = 0, displayDist has its unique
  // global minimum directly over the buried practice bag.
  const displayDist = Math.cbrt(1 / strength);
  const acquired = displayDist <= ACQUIRE_DIST;

  // Horizontal flux tangent directed along the field line toward the buried beacon.
  const bxy = Math.hypot(rawBx, rawBy);
  let fluxX = 0, fluxY = -1;
  if (bxy > 1e-12) {
    let sign;
    if (mdotr > 1e-4) sign = -1;
    else if (mdotr < -1e-4) sign = 1;
    else {
      // Right on the perpendicular bisector: continue smoothly with searcher heading or toward field center
      const hx = Number.isFinite(heading) ? Math.cos(heading) : 0;
      const hy = Number.isFinite(heading) ? Math.sin(heading) : -1;
      const dotH = rawBx * hx + rawBy * hy;
      if (Math.abs(dotH) > 1e-5) sign = dotH > 0 ? 1 : -1;
      else {
        const cx = FIELD.w * 0.5 - px, cy = FIELD.h * 0.45 - py;
        sign = (rawBx * cx + rawBy * cy) >= 0 ? 1 : -1;
      }
    }
    fluxX = (rawBx / bxy) * sign;
    fluxY = (rawBy / bxy) * sign;
  }

  return {
    trueDist: r,
    horizDist,
    displayDist,
    strength,
    acquired,
    fluxX,
    fluxY,
    fluxAngle: Math.atan2(fluxY, fluxX),
    rawBx,
    rawBy,
    rawBz,
  };
}

// Concentric square-grid spiral offsets (25 cm spacing) starting at (0, 0).
export function spiralOffset(index, step = PROBE_STEP) {
  const n = Math.max(0, Math.floor(index));
  if (n === 0) return { dx: 0, dy: 0 };
  let x = 0, y = 0, dx = 1, dy = 0, seg = 1, passed = 0, turns = 0;
  for (let i = 0; i < n; i++) {
    x += dx;
    y += dy;
    passed++;
    if (passed === seg) {
      passed = 0;
      const nx = -dy;
      dy = dx;
      dx = nx;
      turns++;
      if (turns % 2 === 0) seg++;
    }
  }
  return { dx: x * step, dy: y * step };
}

// Deterministic training field layout near the parking lot.
export function makeField(seed = 1) {
  const s = (Math.floor(Number(seed)) >>> 0) || 1;
  const r = rng(s);

  // Place buried practice bag well inside the field and guaranteed out of signal range from the entry gate.
  let bag = null;
  for (let tries = 0; tries < 48; tries++) {
    const x = 5.0 + r() * (FIELD.w - 10.0);
    const y = 3.6 + r() * 11.4;
    const depth = Math.round((0.7 + r() * 0.7) * 10) / 10;
    const angle = r() * Math.PI;
    const cand = { x, y, depth, angle, radius: BAG_RADIUS };
    const atStart = dipoleReading(FIELD.startX, FIELD.startY, HEIGHT_COARSE, cand);
    if (!atStart.acquired && atStart.displayDist >= ACQUIRE_DIST + 1.8) {
      bag = cand;
      break;
    }
  }
  if (!bag) {
    bag = { x: 11.5, y: 5.5, depth: 1.0, angle: 0.4, radius: BAG_RADIUS };
  }

  // Deterministic perimeter trees and subtle snow wind-ripple texture (visual context only).
  const trees = [];
  for (let i = 0; i < 16; i++) {
    const side = i < 8 ? 'top' : i < 12 ? 'left' : 'right';
    if (side === 'top') {
      trees.push({ x: 1.5 + i * 4.6 + (r() - 0.5) * 1.4, y: -1.4 - r() * 1.6, r: 0.9 + r() * 0.65 });
    } else if (side === 'left') {
      trees.push({ x: -1.5 - r() * 1.5, y: 2 + (i - 8) * 5.8 + (r() - 0.5) * 1.4, r: 0.85 + r() * 0.6 });
    } else {
      trees.push({ x: FIELD.w + 1.5 + r() * 1.5, y: 2 + (i - 12) * 5.8 + (r() - 0.5) * 1.4, r: 0.85 + r() * 0.6 });
    }
  }

  const drifts = [];
  for (let i = 0; i < 18; i++) {
    drifts.push({
      x: 2 + r() * (FIELD.w - 4),
      y: 2 + r() * (FIELD.h - 4),
      len: 2.2 + r() * 3.8,
      curve: (r() - 0.5) * 0.7,
    });
  }

  // Deeper burials require proportionally more shovel scoops.
  const scoopsNeeded = Math.max(7, Math.round(bag.depth * 10));

  return {
    seed: s,
    w: FIELD.w,
    h: FIELD.h,
    bag,
    trees,
    drifts,
    scoopsNeeded,
  };
}

// Beacon pulse cadence (seconds between chirps) matching real transceiver feedback.
export function pulseInterval(phase, displayDist) {
  if (phase === 'signal') return 1.25;
  if (phase !== 'coarse' && phase !== 'fine') return null;
  if (displayDist == null || !Number.isFinite(displayDist)) return 1.25;
  const t = clamp((displayDist - 0.8) / (ACQUIRE_DIST - 0.8), 0, 1);
  return 0.22 + t * 0.72;
}

export function formatClock(secs) {
  const s = Math.max(0, Number.isFinite(secs) ? secs : 0);
  const tenthsTotal = Math.round(s * 10);
  const m = Math.floor(tenthsTotal / 600);
  const whole = Math.floor((tenthsTotal % 600) / 10);
  const tenths = tenthsTotal % 10;
  return `${m}:${String(whole).padStart(2, '0')}.${tenths}`;
}

export function parseBest(raw) {
  try {
    const o = JSON.parse(raw);
    if (!o || typeof o !== 'object') return { best: null, runs: 0 };
    const best = typeof o.best === 'number' && Number.isFinite(o.best) && o.best > 0 && o.best < 3600 ? o.best : null;
    const runs = typeof o.runs === 'number' && Number.isInteger(o.runs) && o.runs >= 0 ? o.runs : 0;
    return { best, runs };
  } catch {
    return { best: null, runs: 0 };
  }
}

export function keepBest(raw, secs) {
  const cur = parseBest(raw);
  const valid = typeof secs === 'number' && Number.isFinite(secs) && secs > 0 && secs < 3600;
  if (!valid) return cur;
  const isNew = cur.best == null || secs < cur.best;
  return { best: isNew ? Math.round(secs * 10) / 10 : cur.best, runs: cur.runs + 1, isNew };
}

export class BeaconDrill {
  constructor(seed = 1) {
    this.field = makeField(seed);
    this.seed = this.field.seed;
    this.bag = this.field.bag;
    this.scoopsNeeded = this.field.scoopsNeeded;

    this.phase = 'ready';
    this.time = 0;
    this.splits = { signal: null, coarse: null, fine: null, probe: null, shovel: null };

    this.player = { x: FIELD.startX, y: FIELD.startY, heading: -Math.PI / 2 };
    this.reading = dipoleReading(this.player.x, this.player.y, HEIGHT_COARSE, this.bag, this.player.heading);

    this.coarseLow = Infinity;
    this.coarseReversed = 0;
    this.movingAway = false;

    this.fineEntry = null;
    this.fineMin = null;
    this.fineTraveled = 0;
    this.fineBracketed = false;
    this.fineTrend = 'flat';
    this._prevFineDist = null;

    this.pinpointSpot = null;
    this.probeCursor = { x: this.player.x, y: this.player.y };
    this.spiralIndex = 0;
    this.probes = [];
    this.probeCooldown = 0;
    this.strike = null;

    this.scoops = 0;
    this.shovelCooldown = 0;

    this.track = [{ x: this.player.x, y: this.player.y, phase: 'signal' }];
    this.events = [];
    this.message = 'Practice beacon hidden in a bag under the snow. Start the drill and sweep for a signal.';
  }

  get beaconHeight() {
    return this.phase === 'fine' ? HEIGHT_FINE : HEIGHT_COARSE;
  }

  get signalDist() {
    if (this.phase === 'coarse' || this.phase === 'fine') {
      return Math.round(this.reading.displayDist * 10) / 10;
    }
    return null;
  }

  get showArrow() {
    if (this.phase === 'coarse') return true;
    if (this.phase === 'fine' && this.reading.displayDist > RECOARSE_DIST) return true;
    return false;
  }

  get shovelProgress() {
    return clamp(this.scoops / this.scoopsNeeded, 0, 1);
  }

  start() {
    if (this.phase !== 'ready') return false;
    this.phase = 'signal';
    this.message = 'No signal yet. Sweep across the field in wide strips.';
    this.events.push({ type: 'start' });
    return true;
  }

  step(dt, input = {}) {
    const d = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
    if (this.phase === 'ready' || this.phase === 'done') return;

    this.time += d;
    if (this.probeCooldown > 0) this.probeCooldown = Math.max(0, this.probeCooldown - d);
    if (this.shovelCooldown > 0) this.shovelCooldown = Math.max(0, this.shovelCooldown - d);

    // Resolve movement vector from either directional input (mx, my) or target point.
    let vx = Number.isFinite(input.mx) ? input.mx : 0;
    let vy = Number.isFinite(input.my) ? input.my : 0;
    let maxStep = Infinity;

    if (vx === 0 && vy === 0 && input.target && Number.isFinite(input.target.x) && Number.isFinite(input.target.y)) {
      const ref = this.phase === 'probe' ? this.probeCursor : this.player;
      const tx = input.target.x - ref.x;
      const ty = input.target.y - ref.y;
      const dist = Math.hypot(tx, ty);
      if (dist > 0.04) {
        vx = tx / dist;
        vy = ty / dist;
        maxStep = dist;
      }
    } else {
      const mag = Math.hypot(vx, vy);
      if (mag > 1) { vx /= mag; vy /= mag; }
    }

    // Move probe crosshair during probe phase.
    if (this.phase === 'probe') {
      if ((vx !== 0 || vy !== 0) && this.pinpointSpot) {
        const move = Math.min(maxStep, 1.8 * d);
        this.aimProbe(this.probeCursor.x + vx * move, this.probeCursor.y + vy * move);
      }
      return;
    }

    // Searcher only walks during signal, coarse, fine.
    if (this.phase !== 'signal' && this.phase !== 'coarse' && this.phase !== 'fine') return;

    let speed = SPEED[this.phase];
    if (this.phase === 'coarse' && this.reading.displayDist < 5.5) {
      // Naturally ease pace as you approach the 3 m fine-search boundary.
      const f = clamp((this.reading.displayDist - FINE_DIST) / (5.5 - FINE_DIST), 0, 1);
      speed = 2.0 + f * (SPEED.coarse - 2.0);
    }

    let moved = 0;
    if (vx !== 0 || vy !== 0) {
      const dist = Math.min(maxStep, speed * d);
      const nx = clamp(this.player.x + vx * dist, FIELD.margin, this.field.w - FIELD.margin);
      const ny = clamp(this.player.y + vy * dist, FIELD.margin, this.field.h - FIELD.margin);
      moved = Math.hypot(nx - this.player.x, ny - this.player.y);
      this.player.x = nx;
      this.player.y = ny;
      if (moved > 1e-4) this.player.heading = Math.atan2(vy, vx);
    }

    const last = this.track[this.track.length - 1];
    if (Math.hypot(this.player.x - last.x, this.player.y - last.y) >= 0.45) {
      this.track.push({ x: this.player.x, y: this.player.y, phase: this.phase });
    }

    this.reading = dipoleReading(this.player.x, this.player.y, this.beaconHeight, this.bag, this.player.heading);

    // Phase 1 -> 2: Signal acquired
    if (this.phase === 'signal') {
      if (this.reading.acquired) {
        this.splits.signal = this.time;
        this.phase = 'coarse';
        this.coarseLow = this.reading.displayDist;
        this.movingAway = false;
        this.track.push({ x: this.player.x, y: this.player.y, phase: 'coarse' });
        this.message = 'Signal acquired. Follow the flux arrow and watch the number drop.';
        this.events.push({ type: 'acquire', dist: this.signalDist });
      }
      return;
    }

    // Phase 2 -> 3: Coarse search down to 3 m
    if (this.phase === 'coarse') {
      if (this.reading.displayDist < this.coarseLow) {
        this.coarseLow = this.reading.displayDist;
        this.movingAway = false;
      } else if (this.reading.displayDist > this.coarseLow + 0.7) {
        if (!this.movingAway) this.coarseReversed++;
        this.movingAway = true;
      }

      if (this.reading.displayDist <= FINE_DIST) {
        this.splits.coarse = this.time;
        this.phase = 'fine';
        this.movingAway = false;
        // Recompute at snow level (beacon lowered close to snow)
        this.reading = dipoleReading(this.player.x, this.player.y, HEIGHT_FINE, this.bag, this.player.heading);
        this.fineEntry = { x: this.player.x, y: this.player.y, dist: this.reading.displayDist };
        this.fineMin = { x: this.player.x, y: this.player.y, dist: this.reading.displayDist };
        this._prevFineDist = this.reading.displayDist;
        this.fineTraveled = 0;
        this.fineBracketed = false;
        this.fineTrend = 'flat';
        this.track.push({ x: this.player.x, y: this.player.y, phase: 'fine' });
        this.message = 'Under 3 m. Drop the beacon near the snow, move slowly, and bracket for the lowest number.';
        this.events.push({ type: 'enter-fine', dist: this.signalDist });
      } else if (this.movingAway) {
        this.message = 'Number rising. Turn back toward the flux arrow.';
      } else if (this.reading.displayDist <= 5.0) {
        this.message = 'Closing in. Slow down as you approach 3 m.';
      } else {
        this.message = 'Follow the flux arrow. Keep the distance number falling.';
      }
      return;
    }

    // Phase 3: Fine search bracketing
    if (this.phase === 'fine') {
      this.fineTraveled += moved;
      const cur = this.reading.displayDist;
      const prev = this._prevFineDist ?? cur;

      if (cur < this.fineMin.dist - 0.005) {
        this.fineMin = { x: this.player.x, y: this.player.y, dist: cur };
        this.fineTrend = 'low';
      } else if (moved > 0.003) {
        if (cur < prev - 0.006) this.fineTrend = 'down';
        else if (cur > prev + 0.006) this.fineTrend = 'up';
        else this.fineTrend = 'flat';
      }
      this._prevFineDist = cur;

      if (
        (this.fineEntry && this.fineMin.dist <= this.fineEntry.dist - 0.15 && cur >= this.fineMin.dist + 0.06) ||
        this.reading.horizDist <= 0.35
      ) {
        this.fineBracketed = true;
      }

      if (cur > RECOARSE_DIST) {
        this.message = 'Drifted past 3 m. Follow the arrow back toward your low mark.';
      } else if (this.reading.horizDist <= 0.4 && this.fineTraveled >= 0.45) {
        this.message = `Low reading (${this.signalDist.toFixed(1)} m). Switch to probe and check the spot.`;
      } else if (this.fineTrend === 'up' && this.fineMin) {
        this.message = 'Number rising. Return to your low mark and cross 90° to narrow it.';
      } else {
        this.message = 'Move slowly in a cross pattern until you find the lowest number.';
      }
    }
  }

  canPinpoint() {
    if (this.phase !== 'fine') {
      const reason = this.phase === 'ready'
        ? 'Start the drill first.'
        : this.phase === 'signal' || this.phase === 'coarse'
          ? 'Follow the signal into fine search (under 3 m) before probing.'
          : 'Already past fine search.';
      return { ok: false, reason };
    }
    if (this.fineTraveled < 0.45 && this.reading.horizDist > 0.45) {
      return { ok: false, reason: 'Sweep slowly near the snow first to find the lowest reading.' };
    }
    if (this.reading.horizDist > PINPOINT_RADIUS) {
      return { ok: false, reason: 'Reading can go lower. Cross left and right to bracket the minimum.' };
    }
    return { ok: true, reason: '' };
  }

  // Transition fine -> probe, locking the pinpoint spot.
  pinpoint() {
    const check = this.canPinpoint();
    if (!check.ok) {
      this.message = check.reason;
      this.events.push({ type: 'blocked', text: check.reason });
      return { ok: false, reason: check.reason };
    }
    this.splits.fine = this.time;
    this.phase = 'probe';
    this.pinpointSpot = { x: this.player.x, y: this.player.y };
    this.probeCursor = { x: this.player.x, y: this.player.y };
    this.spiralIndex = 0;
    this.probeCooldown = 0;
    this.message = 'Probe straight down at your low mark, then work outward in a 25 cm spiral.';
    this.events.push({ type: 'pinpoint', x: this.pinpointSpot.x, y: this.pinpointSpot.y });
    return { ok: true };
  }

  aimProbe(x, y) {
    if (this.phase !== 'probe' || !this.pinpointSpot) return false;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    let dx = x - this.pinpointSpot.x;
    let dy = y - this.pinpointSpot.y;
    const dist = Math.hypot(dx, dy);
    if (dist > PROBE_REACH) {
      dx = (dx / dist) * PROBE_REACH;
      dy = (dy / dist) * PROBE_REACH;
    }
    this.probeCursor = {
      x: clamp(this.pinpointSpot.x + dx, FIELD.margin, this.field.w - FIELD.margin),
      y: clamp(this.pinpointSpot.y + dy, FIELD.margin, this.field.h - FIELD.margin),
    };
    return true;
  }

  // Drive the probe at (x, y) during probe phase. Strictly blocked in earlier phases.
  probeAt(x = this.probeCursor.x, y = this.probeCursor.y) {
    if (this.phase !== 'probe') {
      const reason = this.phase === 'signal' || this.phase === 'coarse'
        ? 'Complete signal, coarse and fine search before probing.'
        : this.phase === 'fine'
          ? 'Finish bracketing the lowest reading, then switch to probe.'
          : this.phase === 'shovel'
            ? 'Probe is already on the bag. Dig it out with the shovel.'
            : 'Drill is not in probe phase.';
      this.events.push({ type: 'blocked', text: reason });
      return { ok: false, reason };
    }
    if (this.probeCooldown > 0) return { ok: false, reason: 'cooldown' };

    this.aimProbe(x, y);
    const px = this.probeCursor.x;
    const py = this.probeCursor.y;
    const hit = Math.hypot(px - this.bag.x, py - this.bag.y) <= this.bag.radius;
    const entry = { x: px, y: py, hit, depth: hit ? this.bag.depth : null };
    this.probes.push(entry);
    this.probeCooldown = PROBE_COOLDOWN;

    if (hit) {
      this.strike = { x: px, y: py, depth: this.bag.depth };
      this.splits.probe = this.time;
      this.phase = 'shovel';
      this.shovelCooldown = 0;
      this.message = `Strike on the practice bag at ${this.bag.depth.toFixed(1)} m. Leave the probe in and shovel from slightly downhill.`;
      this.events.push({ type: 'probe-hit', x: px, y: py, depth: this.bag.depth, count: this.probes.length });
      return { ok: true, hit: true, depth: this.bag.depth, count: this.probes.length };
    }

    // Advance default probe cursor to the next unprobed 25 cm spiral spot.
    this._advanceSpiral();
    this.message = `Snow only (probe ${this.probes.length}). Step 25 cm outward around the spiral.`;
    this.events.push({ type: 'probe-miss', x: px, y: py, count: this.probes.length });
    return { ok: true, hit: false, count: this.probes.length };
  }

  _advanceSpiral() {
    if (!this.pinpointSpot) return;
    for (let guard = 0; guard < 120; guard++) {
      this.spiralIndex++;
      const { dx, dy } = spiralOffset(this.spiralIndex, PROBE_STEP);
      const cx = clamp(this.pinpointSpot.x + dx, FIELD.margin, this.field.w - FIELD.margin);
      const cy = clamp(this.pinpointSpot.y + dy, FIELD.margin, this.field.h - FIELD.margin);
      if (Math.hypot(cx - this.pinpointSpot.x, cy - this.pinpointSpot.y) > PROBE_REACH) continue;
      const already = this.probes.some(p => Math.hypot(p.x - cx, p.y - cy) < 0.14);
      if (!already) {
        this.probeCursor = { x: cx, y: cy };
        return;
      }
    }
  }

  // Shovel one scoop during shovel phase. Strictly blocked until probe strikes the bag.
  dig() {
    if (this.phase !== 'shovel') {
      const reason = this.phase === 'done'
        ? 'Practice bag is already uncovered.'
        : 'Strike the practice bag with the probe first, and leave the probe in.';
      this.events.push({ type: 'blocked', text: reason });
      return { ok: false, reason };
    }
    if (this.shovelCooldown > 0) return { ok: false, reason: 'cooldown' };

    this.scoops++;
    this.shovelCooldown = SHOVEL_COOLDOWN;
    const progress = this.shovelProgress;
    const cleared = Math.min(this.bag.depth, Math.round(progress * this.bag.depth * 10) / 10);

    if (this.scoops >= this.scoopsNeeded) {
      this.splits.shovel = this.time;
      this.phase = 'done';
      this.message = `Practice bag uncovered at ${this.bag.depth.toFixed(1)} m in ${formatClock(this.time)}.`;
      this.events.push({ type: 'scoop', progress: 1, cleared: this.bag.depth });
      this.events.push({ type: 'done', time: this.time });
      return { ok: true, scoops: this.scoops, needed: this.scoopsNeeded, done: true, progress: 1 };
    }

    this.message = `Clearing snow (${cleared.toFixed(1)} m of ${this.bag.depth.toFixed(1)} m). Keep a steady rhythm.`;
    this.events.push({ type: 'scoop', progress, cleared });
    return { ok: true, scoops: this.scoops, needed: this.scoopsNeeded, done: false, progress };
  }

  phaseDurations() {
    const s = this.splits;
    const signal = s.signal != null ? s.signal : null;
    const coarse = s.coarse != null && s.signal != null ? s.coarse - s.signal : null;
    const fine = s.fine != null && s.coarse != null ? s.fine - s.coarse : null;
    const probe = s.probe != null && s.fine != null ? s.probe - s.fine : null;
    const shovel = s.shovel != null && s.probe != null ? s.shovel - s.probe : null;
    return {
      signal,
      coarse,
      fine,
      probe,
      shovel,
      total: s.shovel != null ? s.shovel : this.time,
    };
  }

  debrief() {
    const d = this.phaseDurations();
    const probes = this.probes.length;
    const depth = this.bag.depth.toFixed(1);
    let tip = 'Clean sequence from signal through shovel. Real debris, cold and stress make every step harder — practice on snow and take a real rescue class.';
    if (probes > 6) {
      tip = `It took ${probes} probes to strike the bag. Spend two more seconds crossing 90° during fine search so the first or second probe hits.`;
    } else if (this.coarseReversed > 0) {
      tip = 'The distance rose during coarse search. Stay aligned with the curved flux arrow and slow down before 3 m.';
    } else if (d.signal != null && d.signal > 16) {
      tip = 'Sweeping wide, steady search strips cuts time off signal acquisition.';
    } else if (d.fine != null && d.fine > 14) {
      tip = 'In fine search, hold the beacon low, pass the minimum once, return to the low mark, then cross at 90°.';
    }

    return {
      summary: `Practice bag found at ${depth} m in ${formatClock(d.total)} (${probes} ${probes === 1 ? 'probe' : 'probes'}, ${this.scoops} scoops).`,
      tip,
      splits: d,
      probes,
      scoops: this.scoops,
      depth: this.bag.depth,
    };
  }
}
