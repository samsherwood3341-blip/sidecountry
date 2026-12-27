import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ACQUIRE_DIST,
  BAG_RADIUS,
  CLASSES,
  DISCLAIMER,
  FIELD,
  FINE_DIST,
  HEIGHT_COARSE,
  HEIGHT_FINE,
  PINPOINT_RADIUS,
  PROBE_COOLDOWN,
  PROBE_STEP,
  SHOVEL_COOLDOWN,
  BeaconDrill,
  dipoleReading,
  formatClock,
  keepBest,
  makeField,
  parseBest,
  pulseInterval,
  spiralOffset,
} from '../js/beacon.js';

const readText = rel => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');

test('beacon field generation is deterministic, bounded, and always starts out of signal range', () => {
  const origRandom = Math.random;
  Math.random = () => { throw new Error('Math.random must not be called in js/beacon.js'); };
  try {
    assert.deepEqual(makeField(42), makeField(42));
    assert.notDeepEqual(makeField(42).bag, makeField(43).bag);
    assert.doesNotMatch(readText('js/beacon.js'), /Math\.random\s*\(/, 'pure beacon module must not call Math.random()');

    for (let seed = 1; seed <= 50; seed++) {
      const f = makeField(seed);
      assert.ok(f.bag.x >= 4.5 && f.bag.x <= FIELD.w - 4.5, `seed ${seed} x=${f.bag.x}`);
      assert.ok(f.bag.y >= 3.0 && f.bag.y <= 16.0, `seed ${seed} y=${f.bag.y}`);
      assert.ok(f.bag.depth >= 0.7 && f.bag.depth <= 1.4, `seed ${seed} depth=${f.bag.depth}`);
      assert.ok(f.scoopsNeeded >= 7 && f.scoopsNeeded <= 14);
      const start = dipoleReading(FIELD.startX, FIELD.startY, HEIGHT_COARSE, f.bag);
      assert.equal(start.acquired, false, `seed ${seed} must start outside signal range (got ${start.displayDist})`);
    }
  } finally {
    Math.random = origRandom;
  }
});

test('dipole math: axial coupling is 2x perpendicular, unique global minimum overhead, flux lines converge', () => {
  const bag = { x: 18, y: 10, depth: 1.0, angle: 0, radius: BAG_RADIUS };
  const over = dipoleReading(18, 10, HEIGHT_FINE, bag);
  assert.ok(Math.abs(over.displayDist - (1.0 + HEIGHT_FINE)) < 1e-9, 'overhead displayed distance equals true vertical distance');
  assert.ok(Number.isFinite(over.fluxX + over.fluxY) && Math.abs(Math.hypot(over.fluxX, over.fluxY) - 1) < 1e-9);

  // Along axis vs perpendicular at equal 3D distance (in the plane of the dipole, z = 0)
  const axial = dipoleReading(28, 10, -1.0, bag);
  const perp = dipoleReading(18, 20, -1.0, bag);
  assert.ok(Math.abs(axial.strength / perp.strength - 2) < 1e-6, 'axial magnetic field is 2x perpendicular');
  assert.ok(axial.displayDist < perp.displayDist, 'stronger axial field yields smaller displayed distance');

  // Strict unique global minimum directly above the bag across all nearby offsets
  for (let a = 0; a < 16; a++) {
    const th = (a / 16) * Math.PI * 2;
    for (const off of [0.1, 0.35, 0.8, 1.5, 3.0]) {
      const r = dipoleReading(bag.x + Math.cos(th) * off, bag.y + Math.sin(th) * off, HEIGHT_FINE, bag);
      assert.ok(r.displayDist > over.displayDist, `offset ${off} at angle ${th} must exceed overhead minimum`);
    }
  }

  // Exact perpendicular bisector tie-break produces unit finite vector without NaN
  const bisector = dipoleReading(18, 20, HEIGHT_COARSE, bag, -Math.PI / 2);
  assert.ok(Number.isFinite(bisector.fluxX + bisector.fluxY));
  assert.ok(Math.abs(Math.hypot(bisector.fluxX, bisector.fluxY) - 1) < 1e-9);

  // Following the curved flux-line tangent from any acquired point around the bag converges to <= FINE_DIST
  for (let seed = 1; seed <= 12; seed++) {
    const f = makeField(seed);
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2;
      let px = Math.max(1.5, Math.min(FIELD.w - 1.5, f.bag.x + Math.cos(ang) * 9.5));
      let py = Math.max(1.5, Math.min(FIELD.h - 1.5, f.bag.y + Math.sin(ang) * 9.5));
      let heading = Math.atan2(f.bag.y - py, f.bag.x - px);
      let reachedFine = false;
      for (let i = 0; i < 400; i++) {
        const rd = dipoleReading(px, py, HEIGHT_COARSE, f.bag, heading);
        if (rd.displayDist <= FINE_DIST) { reachedFine = true; break; }
        px = Math.max(FIELD.margin, Math.min(FIELD.w - FIELD.margin, px + rd.fluxX * 0.2));
        py = Math.max(FIELD.margin, Math.min(FIELD.h - FIELD.margin, py + rd.fluxY * 0.2));
        heading = rd.fluxAngle;
      }
      assert.ok(reachedFine, `seed ${seed} angle ${k} failed to converge along flux line`);
    }
  }
});

test('strict five-phase search order is enforced (signal -> coarse -> fine -> probe -> shovel -> done)', () => {
  const origRandom = Math.random;
  Math.random = () => { throw new Error('Math.random called during BeaconDrill'); };
  try {
    const d = new BeaconDrill(42);
    assert.equal(d.phase, 'ready');
    assert.equal(d.time, 0);
    assert.equal(d.signalDist, null);

    // Cannot move, pinpoint, probe, or shovel before start()
    d.step(0.1, { mx: 0, my: -1 });
    assert.equal(d.time, 0);
    assert.equal(d.pinpoint().ok, false);
    assert.equal(d.probeAt().ok, false);
    assert.equal(d.dig().ok, false);

    // Start -> Signal search
    assert.equal(d.start(), true);
    assert.equal(d.start(), false, 'cannot start twice');
    assert.equal(d.phase, 'signal');
    assert.equal(d.pinpoint().ok, false);
    assert.equal(d.probeAt().ok, false);
    assert.equal(d.dig().ok, false);

    // Sweep toward the burial until signal locks -> Coarse search
    let guard = 0;
    while (d.phase === 'signal' && guard++ < 600) {
      d.step(0.05, { target: { x: d.bag.x, y: d.bag.y } });
    }
    assert.equal(d.phase, 'coarse');
    assert.ok(d.splits.signal > 0);
    assert.ok(d.signalDist != null && d.signalDist <= ACQUIRE_DIST);
    assert.equal(d.showArrow, true);

    // In coarse search, probing and shoveling and pinpointing remain strictly blocked
    assert.equal(d.pinpoint().ok, false);
    assert.equal(d.probeAt().ok, false);
    assert.equal(d.dig().ok, false);

    // Walking away during coarse search flags movingAway and increments coarseReversed
    const awayX = d.player.x + (d.player.x - d.bag.x) * 2;
    const awayY = Math.min(FIELD.h - 1, d.player.y + 4);
    for (let i = 0; i < 30 && !d.movingAway; i++) d.step(0.05, { target: { x: awayX, y: awayY } });
    assert.equal(d.movingAway, true);
    assert.ok(d.coarseReversed >= 1);

    // Follow the dipole flux arrow into Fine search (<= 3.0 m)
    guard = 0;
    while (d.phase === 'coarse' && guard++ < 800) {
      d.step(0.05, { mx: d.reading.fluxX, my: d.reading.fluxY });
    }
    assert.equal(d.phase, 'fine');
    assert.ok(d.splits.coarse > d.splits.signal);
    assert.equal(d.showArrow, false, 'directional arrows switch off inside 3 m fine search');

    // Cannot probe or shovel while still in fine search, and cannot pinpoint right at the 3 m boundary
    assert.equal(d.probeAt().ok, false);
    assert.equal(d.dig().ok, false);
    assert.equal(d.pinpoint().ok, false, 'cannot lock pinpoint while far from minimum');

    // Bracket closely over the buried practice bag
    guard = 0;
    while (d.reading.horizDist > 0.45 && guard++ < 600) {
      d.step(0.05, { target: { x: d.bag.x + 0.38, y: d.bag.y } });
    }
    for (let i = 0; i < 12; i++) d.step(0.05, { target: { x: d.bag.x + 0.38, y: d.bag.y } });
    assert.ok(d.reading.horizDist <= PINPOINT_RADIUS);
    assert.equal(d.canPinpoint().ok, true);
    assert.equal(d.pinpoint().ok, true);
    assert.equal(d.phase, 'probe');
    assert.ok(d.splits.fine > d.splits.coarse);
    assert.equal(d.signalDist, null, 'beacon is stowed during probe phase');

    // Cannot shovel before probing strikes the practice bag
    assert.equal(d.dig().ok, false);

    // First probe off-center misses, cooldown blocks immediate retry
    const miss = d.probeAt(d.bag.x + 0.55, d.bag.y);
    assert.equal(miss.ok, true);
    assert.equal(miss.hit, false);
    assert.equal(d.phase, 'probe');
    assert.equal(d.probeAt().reason, 'cooldown');

    // Advance past cooldown and probe the spiral until hitting the bag
    let struck = false;
    for (let i = 0; i < 25 && d.phase === 'probe'; i++) {
      d.step(PROBE_COOLDOWN + 0.02, {});
      const res = d.probeAt();
      if (res.ok && res.hit) { struck = true; break; }
    }
    assert.equal(struck, true, '25 cm spiral from valid pinpoint strikes the buried bag');
    assert.equal(d.phase, 'shovel');
    assert.ok(d.strike && d.strike.depth === d.bag.depth);
    assert.ok(d.splits.probe > d.splits.fine);

    // Probing is now blocked during shovel phase
    assert.equal(d.probeAt().ok, false);

    // Shovel to completion respecting cooldown
    const firstScoop = d.dig();
    assert.equal(firstScoop.ok, true);
    assert.equal(d.dig().reason, 'cooldown');

    guard = 0;
    while (d.phase === 'shovel' && guard++ < 40) {
      d.step(SHOVEL_COOLDOWN + 0.02, {});
      d.dig();
    }
    assert.equal(d.phase, 'done');
    assert.equal(d.scoops, d.scoopsNeeded);
    assert.equal(d.shovelProgress, 1);

    // Clock freezes when done and splits are strictly ordered
    const doneTime = d.time;
    d.step(0.1, { mx: 1, my: 0 });
    assert.equal(d.time, doneTime);
    assert.equal(d.dig().ok, false);

    const dur = d.phaseDurations();
    assert.ok(dur.signal > 0 && dur.coarse > 0 && dur.fine > 0 && dur.probe > 0 && dur.shovel > 0);
    assert.ok(Math.abs(dur.signal + dur.coarse + dur.fine + dur.probe + dur.shovel - dur.total) < 1e-9);

    const deb = d.debrief();
    assert.match(deb.summary, /Practice bag found/);
    assert.ok(deb.tip.length > 20);
  } finally {
    Math.random = origRandom;
  }
});

test('accurate fine search strikes on first probe, drifting out restores return arrow, and NaN input stays safe', () => {
  const d = new BeaconDrill(7);
  d.start();
  // Bad inputs never introduce NaN
  d.step(NaN, { mx: NaN, my: Infinity, target: { x: NaN, y: -Infinity } });
  assert.ok(Number.isFinite(d.player.x + d.player.y + d.time + d.reading.displayDist));

  // Walk into fine search
  for (let i = 0; i < 600 && d.phase !== 'fine'; i++) {
    d.step(0.05, { target: { x: d.bag.x, y: d.bag.y } });
  }
  assert.equal(d.phase, 'fine');
  assert.equal(d.showArrow, false);

  // Drift back out beyond 3.8 m -> arrow returns to guide searcher back in without reverting phase
  for (let i = 0; i < 160 && !d.showArrow; i++) {
    d.step(0.05, { mx: 0, my: 1 });
  }
  assert.equal(d.phase, 'fine');
  assert.equal(d.showArrow, true);

  // Return directly over the buried practice bag
  for (let i = 0; i < 300 && d.reading.horizDist > 0.08; i++) {
    d.step(0.05, { target: { x: d.bag.x, y: d.bag.y } });
  }
  assert.equal(d.pinpoint().ok, true);
  assert.equal(d.phase, 'probe');
  const first = d.probeAt();
  assert.equal(first.ok, true);
  assert.equal(first.hit, true, 'pinpointing directly over the bag strikes on the first probe');
  assert.equal(d.probes.length, 1);
  assert.equal(d.phase, 'shovel');
});

test('spiral probe offsets expand cleanly on a 25 cm grid without duplicates', () => {
  const seen = new Set();
  assert.deepEqual(spiralOffset(0), { dx: 0, dy: 0 });
  for (let i = 0; i < 49; i++) {
    const p = spiralOffset(i, PROBE_STEP);
    const key = `${Math.round(p.dx * 100)},${Math.round(p.dy * 100)}`;
    assert.equal(seen.has(key), false, `duplicate spiral point at ${i}: ${key}`);
    seen.add(key);
  }
  for (let gx = -1; gx <= 1; gx++) {
    for (let gy = -1; gy <= 1; gy++) {
      assert.ok(seen.has(`${gx * 25},${gy * 25}`));
    }
  }
});

test('pulse cadence, clock formatting, and best-time storage handle edge cases cleanly', () => {
  assert.equal(pulseInterval('ready', null), null);
  assert.equal(pulseInterval('probe', 1.2), null);
  assert.ok(pulseInterval('coarse', 1.5) < pulseInterval('coarse', 10.0), 'beeps speed up as distance shrinks');
  assert.equal(formatClock(0), '0:00.0');
  assert.equal(formatClock(65.49), '1:05.5');
  assert.equal(formatClock(15.96), '0:16.0');
  assert.equal(formatClock(-5), '0:00.0');
  assert.equal(formatClock(NaN), '0:00.0');

  assert.deepEqual(parseBest('not json'), { best: null, runs: 0 });
  assert.deepEqual(parseBest('{"best":-5,"runs":"x"}'), { best: null, runs: 0 });
  const first = keepBest(null, 42.34);
  assert.deepEqual(first, { best: 42.3, runs: 1, isNew: true });
  assert.equal(formatClock(keepBest(null, 15.96).best), formatClock(15.96));
  const slower = keepBest(JSON.stringify(first), 51.0);
  assert.deepEqual(slower, { best: 42.3, runs: 2, isNew: false });
  const faster = keepBest(JSON.stringify(slower), 35.12);
  assert.deepEqual(faster, { best: 35.1, runs: 3, isNew: true });
});

test('sober copy, practice gear only, no Lump, and real rescue class links', () => {
  assert.match(DISCLAIMER, /Practice drill, not rescue training/i);
  const urls = CLASSES.map(c => c.url).join(' ');
  assert.match(urls, /nwac\.us\/avalanche-awareness-classes/);
  assert.match(urls, /avtraining\.org/);
  assert.match(urls, /avalanche\.ca\/training/);

  const html = readText('beacon/index.html');
  const htmlVisible = html.replace(/<[^>]+>/g, ' ');
  const core = readText('js/beacon.js');
  const ui = readText('js/beacon-ui.js');
  const all = `${html}\n${core}\n${ui}`;

  assert.match(html, /Practice drill, not rescue training/);
  assert.match(html, /Not for trip planning/);
  assert.match(html, /nwac\.us\/avalanche-awareness-classes/);
  assert.match(html, /avtraining\.org/);
  assert.match(html, /avalanche\.ca\/training/);
  assert.match(htmlVisible, /practice beacon/i);
  assert.match(htmlVisible, /gear bag/i);

  assert.doesNotMatch(all, /\blump\b/i, 'Lump must never appear in beacon practice');
  assert.doesNotMatch(htmlVisible, /\b(victim|corpse|human body|dead|dying|casualty|gore|blood|buried person|person buried|skier buried)\b/i, 'practice gear only, never a person');
  assert.doesNotMatch(`${core}\n${ui}`, /\b(victim|corpse|dead|dying|casualty|gore|blood|buried person|skier buried)\b/i, 'practice gear only in code copy');
});
