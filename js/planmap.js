// The topo map: contours, slope shading, trees, the drawn line and where you are.
import { CELL, GATE_HALF, LANE } from './terrain.js';

import { SURFACE } from './corn.js';
import { BANDS } from './settings.js';
import { FT, GATE, datum, spot, analyse, addPoint, band, names } from './plan.js';
import { RADIUS, safeSpots } from './safe.js';
import { place, trackText, wayDown } from './gpx.js';
import { TAPS, dig, force, pitSpot, pitText } from './pit.js';
import { ASK } from './stops.js';
import * as meet from './meet.js';
import * as pact from './pact.js';
import * as whatif from './whatif.js';
import * as paint from './paint.js';
import * as howlong from './howlong.js';
import * as trail from './trail.js';
import * as oldtrack from './oldtrack.js';
import * as three from './threedays.js';
import * as setskin from './setskin.js';
import * as bearing from './bearing.js';
import * as refix from './refix.js';
import * as cursor from './cursor.js';
import * as packing from './packing.js';
import * as tell from './tell.js';
import * as friend from './friend.js';
import { head as faceOf } from './carpark.js';
import { STOP, TITLE, afterText, best, match, worth } from './standin.js';
import { GUESS, NONE, brokeText, column, gaveWay, guessText, labels } from './layers.js';
import { better, exposure, lookText } from './second.js';
import { KINDS as BELOW, below, belowText } from './below.js';
import { compass } from './days.js';
import { flagText, warns, weekday } from './weekend.js';
import { addUp, analyseUp, clock, reached, suggest, upStart } from './tour.js';
import { Climb } from './climb.js';
import { USUAL } from './change.js';
import { SLACK, SLACKS, fits as sameplan, rows, slackSay, worry, write } from './word.js';
import * as keep from './keep.js';
import * as runout from './runout.js';
import * as sunmap from './sunmap.js';
import * as cornmap from './cornmap.js';
import * as above from './above.js';
import { LEAVE, TURNS, SET_OFF, leftText, outing, planSay } from './daylight.js';
const $ = id => document.getElementById(id), INK = '#14202e';

let BAND = BANDS.stock; export const setBands = alt => { BAND = alt ? BANDS.alt : BANDS.stock; };
// Diagonal stripes for slopes that are suspect, drawn sharp on dense screens
function stripes(g) {
  const c = document.createElement('canvas'), n = c.width = c.height = 18, p = c.getContext('2d'); p.strokeStyle = '#b8301a'; p.lineWidth = 4; p.beginPath(); for (const o of [-n, 0, n]) { p.moveTo(o - 2, n + 2); p.lineTo(o + n + 2, -2); } p.stroke();
  const f = g.createPattern(c, 'repeat'); f.setTransform(new DOMMatrix().scale(0.5)); return f;
}
export class PlanMap {
  constructor() {
    this.base = $('mapBase'); this.top = $('mapTop'); this.pts = [{ ...GATE }]; this.ups = []; this.alt = [{ ...GATE }]; this.meets = []; this.mode = 'look'; this.shade = true; this.photo = false; this.job = 0; this.leave = SET_OFF; this.turn = 0; this.kept = keep.fresh();
    $('tLeave').append(...LEAVE.map(h => new Option(clock(h), h))); $('tLeave').onchange = e => { this.leave = +e.target.value; this.panel(); }; $('tTurn').onchange = e => { this.turn = +e.target.value; this.panel(); };
    this.top.addEventListener('click', e => { const b = this.top.getBoundingClientRect(); this.tap((e.clientX - b.left) / this.k - this.t.half, (e.clientY - b.top) / this.k); });
    $('mLook').onclick = () => this.setMode('look'); $('mDraw').onclick = () => this.setMode('draw'); $('mAlt').onclick = () => this.setMode('alt');
    $('mUp').onclick = () => this.setMode('up'); $('mAuto').onclick = () => { this.ups = suggest(this.t); this.pick = null; this.draw(); }; $('oldGo').onclick = () => { this.ups = this.skin.map(p => ({ ...p })); this.pick = null; this.setMode('up'); };
    $('stopUndo').onclick = () => { if (this.stop.pact) { this.stop.act('no'); return; } this.stop.pts.pop(); this.draw(); }; $('cloudGo').onclick = () => { this.cloud = this.cloudy ? null : this.seed; this.draw(); $(this.cloudy ? 'cloudList' : 'cloudGo').scrollIntoView({ block: 'nearest' }); }; $('mStop').onclick = () => this.setMode(this.mode === 'stop' ? 'look' : 'stop'); $('meetGo').onclick = () => this.betterMeet(); $('meetOut').onclick = () => { this.meets = this.meets.filter(q => q !== this.meetAt); this.meetAt = null; this.draw(); $('mStop').focus({ preventScroll: true }); }; $('meetOk').onclick = () => { this.meetAt = null; this.draw(); $('mStop').focus({ preventScroll: true }); };
    Object.assign($('longMin'), { min: howlong.LOW, max: howlong.HIGH, step: howlong.STEP, value: howlong.START }); const slide = (by = 0) => { const e = $('longMin'); if (by) e.value = +e.value + by; const t = howlong.span(+e.value); $('longNum').textContent = t; e.setAttribute('aria-valuetext', t); }; slide(); $('longMin').oninput = () => slide(); $('longLess').onclick = () => slide(-howlong.STEP); $('longMore').onclick = () => slide(howlong.STEP);
    const told = said => { this.guess = { seed: this.t.seed, said, was: howlong.total(this.upSaid) }; this.panel(); $('longSaid').hidden ? $('tLeave').focus({ preventScroll: true }) : $('longSaid').focus({ preventScroll: true }); $('times').scrollIntoView({ block: 'nearest' }); }; $('longGo').onclick = () => told(+$('longMin').value); $('longSkip').onclick = () => told(0);
    $('mWind').onclick = () => this.openWhat(); $('whatDone').onclick = () => this.closeWhat(); $('mKeep').onclick = () => this.openKeep(); $('kpDone').onclick = () => this.closeKeep(); $('kpMore').onclick = () => this.moreLines(); $('kpOut').onclick = () => this.dropLine(); $('mSun').onclick = () => this.openSky(); $('skyDone').onclick = () => this.closeSky(); $('skyHour').oninput = () => this.skyTo(+$('skyHour').value); $('skyLess').onclick = () => this.skyTo(this.sky.hour - sunmap.BIG); $('skyMore').onclick = () => this.skyTo(this.sky.hour + sunmap.BIG); $('skySnow').onclick = () => { this.sky.snow = !this.sky.snow; this.draw(); }; $('skyDrop').onclick = () => { const q = this.sky; this.toHour(cornmap.nearest(this.t, q.hour), q.snow); };
    $('mAbove').onclick = () => this.openAbove(); $('abDone').onclick = () => this.closeAbove(); $('abAt').oninput = () => this.aboveTo(+$('abAt').value); $('abLess').onclick = () => this.aboveTo(this.over.at - 2); $('abMore').onclick = () => this.aboveTo(this.over.at + 2); $('abWorst').onclick = () => this.aboveTo(above.worst(this.over.list), true); $('abUp').onclick = () => this.aboveWay('up'); $('abDown').onclick = () => this.aboveWay('down'); this.wireDial($('whatDial')); this.wireBrush(this.top); this.wireCursor(this.top);
    $('tintRub').onclick = () => { this.tint.rub = !this.tint.rub; this.tintPanel(); }; $('tintClear').onclick = () => { this.tint.cells.clear(); this.tint.rub = false; this.draw(); }; $('tintShade').onclick = () => { this.tint.shade = !this.tint.shade; this.tintPanel(); this.paint(); };
    $('mPhoto').onclick = () => { this.photo = !this.photo; $('mPhoto').setAttribute('aria-pressed', this.photo); this.paint(); };
    $('mUndo').onclick = () => { const a = this.drawing; if (a.length > 1) a.pop(); this.pick = null; this.draw(); };
    $('mShade').onclick = () => { this.shade = !this.shade; $('mShade').setAttribute('aria-pressed', this.shade); this.paint(); };
    $('trkUse').onclick = () => { const p = this.parts && wayDown(this.parts, this.t); if (p) { this.pts = p; this.pick = null; this.setMode('draw'); } };
    $('pastGo').onclick = () => { this.past.on = true; this.pick = null; this.setMode(this.past.climb && this.past.how !== 'buried' ? 'up' : 'draw'); };
    $('mPit').onclick = () => { if (this.you) this.openPit(); else this.openSite(); }; $('siteGo').onclick = () => this.openPit(this.site.at); $('siteTop').onclick = () => this.openPit(); $('siteNo').onclick = () => this.closeSite(); $('siteBack').onclick = () => { this.site = { want: null, at: null, miss: 0 }; this.draw(); }; $('siteHint').onclick = () => this.siteHint(); $('pitTap').onclick = () => this.tapPit(); $('pitDone').onclick = () => this.closePit();
    $('wSlack').append(...SLACKS.map(([h, n]) => new Option(n, h))); $('wSlack').onchange = e => { this.slack = +e.target.value; this.showWord(); }; $('mFor').onclick = $('frChange').onclick = () => this.openFriend(); $('frKeep').onclick = () => { this.friend = this.asking; this.closeFriend(); }; $('frNext').onclick = () => { const all = friend.kinds(this.t); this.showFriend(all[(all.indexOf(this.asking.kind) + 1) % all.length]); $('frNext').focus({ preventScroll: true }); }; $('frNo').onclick = () => { this.friend = null; this.closeFriend(); }; $('tellGo').onclick = () => this.openTell(); $('tellKeep').onclick = () => { this.told = this.telling.said; this.closeTell(); }; $('tellNo').onclick = () => { this.told = null; this.closeTell(); }; $('packGo').onclick = () => this.openPack(); $('packKeep').onclick = () => { this.bag = this.packing; this.closePack(); }; $('packNo').onclick = () => { this.bag = null; this.closePack(); }; $('wordGo').onclick = () => this.openWord(); $('wordKeep').onclick = () => { this.note = this.noting; this.closeWord(); }; $('wordNo').onclick = () => { this.note = null; this.closeWord(); };
    $('mActs').addEventListener('scroll', () => this.fade(), { passive: true });
    new ResizeObserver(() => { if (this.t && this.base.clientWidth && Math.abs(this.base.clientWidth - this.w) > 4) { this.paint(); if (this.tint?.q) this.aimTint(); if ((this.stop?.lay || this.stop?.run) && this.stop.q) this.aimLay(); } }).observe($('mapBox'));
  }
  // you: { x, z, heading, trail } when opened in the middle of a run
  open(t, you, past = null, blind = false) {
    this.blind = !!you && blind;
    if (this.t !== t) { if (this.seed !== t.seed) { this.guess = null; this.leave = SET_OFF; this.turn = 0; this.note = null; this.bag = this.told = null; this.friend = this.friends = null; { const old = this.recall?.(t); this.pts = old?.pts || [{ ...GATE }]; this.alt = old?.alt || [{ ...GATE }]; this.meets = old?.meets || []; this.ups = t.real ? old?.ups || [upStart(t)] : []; this.kept = this.recallKept?.(t) || keep.fresh(); } } this.t = t; this.seed = t.seed; }
    this.site = this.stop = this.what = this.fix = this.side = this.sky = this.over = null; this.endTint(); this.dropCursor(); this.you = you; this.setPast(past); this.setTrack(this.track); this.pick = you && !blind ? spot(t, you.x, you.z) : null; this.idea = null; this.climbing = null; this.setMode('look'); $('choice').hidden = true;
    const f = t.forecast(); $('mapWind').textContent = `Wind from the ${f.windFrom}. Expect slab on ${f.faces}-facing slopes, 30° to 50°.${t.corn ? ` You drop in at ${clock(t.hour)}. East softens first, then south, then west.` : ''}${t.old ? ` ${weekday(t.old.day)}'s wind left some on ${compass(t.old.windFrom + 180)}-facing slopes too.` : ''}`;
    $('north').style.transform = `rotate(${180 - t.azimuth}deg)`;
    this.paint();
    const y = (you && !blind ? you.z : 0) * this.k - $('mapBox').clientHeight * 0.35; $('mapBox').scrollTop = Math.max(0, y);
  }
  // Your own GPX track, already on the device
  setTrack(o) { this.track = o; const p = o && this.t?.real ? place(o, this.t.meta) : []; this.parts = p.length ? p : null; if (this.parts) { $('trkText').textContent = trackText(o, p, this.t); $('trkUse').hidden = !wayDown(p, this.t); } }
  // A line from the season log, with the stretches that crossed suspect slopes. The plan starts empty, and the one you had is kept until you draw
  setPast(o) { this.past = o; if (!o || o.seen) return; o.seen = true; o.on = false; this.pts = [{ ...GATE }]; this.meets = []; this.ups = [upStart(this.t)]; }
  // Where would you stop? One slope with your partner's line on it. Everything else about the map steps aside until it is over
  openStop(t, q) { this.open(t, null); this.stop = { q, at: null, said: null }; this.draw(); const y = q.pts.reduce((s, p) => s + p.z, 0) / q.pts.length; $('mapBox').scrollTop = Math.max(0, y * this.k - $('mapBox').clientHeight * 0.5); }
  // Agree before you race: a bare map both players look at, with the stops agreed so far and the one being asked about. `act` in main.js sends the answer
  openPact(t, p, who, act, way = false) { this.open(t, null); this.stop = { pact: p, who, act, at: null, way }; $('mapWind').textContent = `Wind from the ${t.forecast().windFrom}.`; this.draw(); const q = way ? p.line.at(-1) : p.ask || p.list[0]; $('mapBox').scrollTop = q ? Math.max(0, q.z * this.k - $('mapBox').clientHeight * 0.45) : 0; }
  // News from the other side. A spot of your own that you had only tapped stays, unless there is no room left for it
  pactNews(what) { const s = this.stop, way = pact.WAY.includes(what), was = s.way; if (way || what === 'ask') s.way = way; if (s.pact.full || what === 'ask' || way || was !== s.way) s.at = null; this.draw(); const to = s.pact.ask || s.way && s.pact.line.at(-1); if (to) { const y = to.z * this.k, box = $('mapBox'); if (y < box.scrollTop + 40 || y > box.scrollTop + box.clientHeight - 60) box.scrollTop = Math.max(0, y - box.clientHeight * 0.45); } }
  drawPact(g, line, X, Z, tag) {
    if (this.stop.way) { this.drawWay(g, line, X, Z, tag); return; } const { pact: p, at } = this.stop, own = p.done && pact.route(this.t, p), spot = at || p.ask, all = [...p.list, ...(spot ? [spot] : [])], called = [];
    if (own) this.wayLine(line, own); else if (all.length) { line(pact.way(this.t, all), '#fff', 6); line(pact.way(this.t, all), INK, 2.5, [6, 8]); }
    const flag = (q, c, name) => { const x = X(q), y = Z(q); for (const [col, w] of [['#fff', 7], [INK, 3]]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 30); g.stroke(); } g.beginPath(); g.moveTo(x, y - 31); g.lineTo(x + 20, y - 23); g.lineTo(x, y - 14); g.closePath(); g.fillStyle = c; g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke(); g.beginPath(); g.arc(x, y, 5, 0, 7); g.fillStyle = INK; g.fill(); called.push({ s: name, x: x + 8, y: y - 17 }); };
    if (at && p.yours) flag(p.ask, '#fff', this.stop.who); p.list.forEach(q => flag(q, '#2f62b8', 'Agreed')); if (spot) flag(spot, '#f4c430', at || p.mine ? 'You' : this.stop.who); for (const n of names(called, this.w)) tag(n.s, n.x, n.y, n.a);
    tag('Top', X(GATE) + 13, Math.max(16, Z(GATE) + 5));
  }
  // The line you draw together, suspect parts in red
  wayLine(line, pts) { line(pts, '#fff', 8); line(pts, INK, 4); const s = analyse(this.t, pts).samples; for (let i = 1; i < s.length; i++) if (s[i].suspect) line([s[i - 1], s[i]], '#d8432a', 4.5); }
  drawWay(g, line, X, Z, tag) {
    const { pact: p, at, who } = this.stop, pts = pact.route(this.t, p), called = []; if (pts.length > 1) this.wayLine(line, pts); if (at) { line([pts.at(-1), at], '#fff', 8); line([pts.at(-1), at], INK, 3.5, [7, 8]); const s = analyse(this.t, [pts.at(-1), at]).samples; for (let i = 1; i < s.length; i++) if (s[i].suspect && i % 3) line([s[i - 1], s[i]], '#d8432a', 5); }
    const dot = (q, c, r) => { g.beginPath(); g.arc(X(q), Z(q), r, 0, 7); g.fillStyle = c; g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke(); }, low = q => ({ ...q, z: Math.min(q.z, this.t.length - 8 / this.k) });
    for (const q of p.list) { dot(q, '#fff', 8); called.push({ s: 'Stop', x: X(q), y: Z(q) }); } p.line.forEach((q, i) => { const o = low(q); dot(o, p.own(i) ? '#f4c430' : '#7fa8ea', 7); if (i >= p.line.length - 2 && !(p.done && i === p.line.length - 1)) called.push({ s: p.own(i) ? 'You' : who, x: X(o), y: Z(o) }); }); if (at) { const o = low(at); dot(o, '#fff', 8); if (at.z < this.t.length) called.push({ s: 'Here?', x: X(o), y: Z(o) }); }
    for (const n of names(called.reverse(), this.w)) tag(n.s, n.x, n.y, n.a); tag('Top', X(GATE) + 13, Math.max(16, Z(GATE) + 5)); tag(this.t.real ? this.t.meta.end : 'Road', X(GATE) + (pts.at(-1).z >= this.t.length || at?.z >= this.t.length ? (X(at || pts.at(-1)) > this.w / 2 ? -90 : 90) : 0), this.t.length * this.k - 7, 'center');
  }
  wayPanel() {
    const s = this.stop, p = s.pact, pts = pact.route(this.t, p), v = s.at ? pact.weigh(this.t, [pts.at(-1), s.at], true) : p.line.length ? pact.weigh(this.t, pts) : null, c = pact.lineCard(p, s.at, s.who, s.at?.z >= this.t.length); $('stop').dataset.grade = v && (s.at || p.done) ? v.good ? 'good' : v.good === false ? 'stop' : 'fair' : ''; $('stop').dataset.kind = '';
    $('stopAt').textContent = c.title && p.done ? v.title : ''; $('stopHead').textContent = c.title || v.title; $('stopText').textContent = v && (s.at || p.done) ? `${v.text} ${c.text}` : c.text; $('stopList').hidden = !v; $('stopList').replaceChildren(...(v ? v.rows : []).map(r => { const li = document.createElement('li'); li.dataset.ok = r.ok; li.textContent = r.text; return li; }));
    $('stopNote').textContent = s.note || (v ? `${p.done ? '' : 'Only a finished line goes on the hill. '}Angle and wind side only, so the map can be wrong.` : ''); $('stopGo').textContent = c.go || (p.lastMine ? 'Waiting' : 'Your turn'); $('stopGo').disabled = !c.go; $('stopUndo').hidden = !c.no; $('stopUndo').disabled = false; $('stopUndo').textContent = c.no || 'Undo'; $('stopLeave').textContent = 'Back';
  }
  pactPanel() {
    if (this.stop.way) { this.wayPanel(); return; } const s = this.stop, p = s.pact, own = p.done ? pact.route(this.t, p) : null, spot = s.at || p.ask, v = spot && pact.check(this.t, p.list, spot, s.who, own), c = pact.card(p, s.at, s.who); $('stop').dataset.grade = v ? v.good ? 'good' : v.good === false ? 'stop' : 'fair' : ''; $('stop').dataset.kind = '';
    $('stopAt').textContent = c.title && v ? v.title : ''; $('stopHead').textContent = c.title || v.title; $('stopText').textContent = v ? `${v.text} ${c.text}` : c.text; $('stopList').hidden = !v; $('stopList').replaceChildren(...(v ? v.rows : []).map(r => { const li = document.createElement('li'); li.dataset.ok = r.ok; li.textContent = r.text; return li; }));
    $('stopNote').textContent = s.note || (v ? 'From slope angle and wind side only, so it can be wrong.' + (own ? '' : ' Dashes: straight from stop to stop.') : ''); $('stopGo').textContent = c.go || (p.mine ? 'Waiting' : `Ask ${s.who}`); $('stopGo').disabled = !c.go; $('stopUndo').hidden = !c.no; $('stopUndo').disabled = false; $('stopUndo').textContent = c.no || 'Undo'; $('stopLeave').textContent = 'Back';
  }
  // One run, three kinds of day: your way down on a map that keeps quiet, then all three lines together, one day's stripes at a time
  openTrio(t, o) { this.open(t, null); this.stop = { trio: true, pts: [{ ...GATE }], ...o }; $('mapWind').textContent = `Wind from the ${t.forecast().windFrom}.`; this.draw(); $('mapBox').scrollTop = 0; }
  trioDay(i) { const s = this.stop; s.day = i; this.t = s.ts[i]; $('mapWind').textContent = `${three.NAME[three.KINDS[i]]}. Wind from the ${this.t.forecast().windFrom}.`; this.draw(); }
  drawTrio(g, line, X, Z, tag) {
    const s = this.stop, k = this.k, dots = pts => pts.forEach((p, i) => { g.beginPath(); g.arc(X(p), Math.max(8, Z(p)), i ? 5.5 : 7, 0, 7); g.fillStyle = i ? '#f4c430' : INK; g.fill(); g.lineWidth = 2; g.strokeStyle = i ? INK : '#fff'; g.stroke(); });
    if (s.pts && !s.says) { if (s.pts.length > 1) { line(s.pts, '#fff', 8); line(s.pts, INK, 4); } dots(s.pts); }
    if (s.says) {
      const v = s.says[s.day], bad = (s.marks ||= [])[s.day] ||= three.stripes(this.t, v.kind, whatif.GRID); this.patches(g, bad); g.fillStyle = '#ffffff80'; g.fill(); g.fillStyle = this.stripes ||= stripes(g); g.fill();
      s.lines.forEach((p, i) => { if (i !== s.day) { line(p, '#fff', 6.5); line(p, '#6f7f9c', 3.5); } }); if (v.grade !== 'good') { line(s.ways[s.day], '#fff', 7); line(s.ways[s.day], '#2f62b8', 4, [9, 7]); }
      line(s.lines[s.day], '#fff', 9); line(s.lines[s.day], INK, 5.5); for (let i = 1; i < v.all.length; i++) if (v.all[i].bad) line([v.all[i - 1], v.all[i]], '#d8432a', 5.5);
      // A number on each line, each at its own height so they never sit on top of each other
      for (const i of [0, 1, 2].sort((a, b) => (a === s.day) - (b === s.day))) { const z = this.t.length * (0.3 + i * 0.2), p = s.lines[i], n = Math.max(1, p.findIndex(q => q.z >= z)), a = p[n - 1], b = p[n], x = X({ x: a.x + (b.x - a.x) * (z - a.z) / (b.z - a.z || 1) }), on = i === s.day; g.beginPath(); g.arc(x, z * k, 12, 0, 7); g.fillStyle = on ? '#f4c430' : '#fff'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke(); g.fillStyle = INK; g.font = '800 17px "Barlow Condensed",sans-serif'; g.textAlign = 'center'; g.fillText(i + 1, x, z * k + 6); }
    }
    tag('Top', X(GATE) + 13, Math.max(16, Z(GATE) + 5)); tag(this.t.meta.end, X(GATE), this.t.length * k - 7, 'center');
  }
  trioPanel() {
    const s = this.stop, v = s.says?.[s.day], e = s.end, full = !!s.pts && !s.says && three.done(this.t, s.pts); $('stop').dataset.grade = e ? e.good ? 'good' : e.good === false ? 'stop' : 'fair' : '';
    $('stopAt').textContent = s.head || ''; $('stopHead').textContent = e ? e.title : s.title || 'One run, three kinds of day'; $('stopText').textContent = e ? e.text : s.lost ? 'That run did not load.' : s.ask || 'Finding a storm, a windy day and a corn day.'; $('stopList').hidden = true; $('trio').hidden = !v;
    if (v) { $('trioDays').replaceChildren(...s.says.map((q, i) => { const b = document.createElement('button'), n = document.createElement('b'), m = document.createElement('i'); b.type = 'button'; n.textContent = `${i + 1} ${three.NAME[q.kind]}`; m.textContent = { good: 'Good line', fair: 'Could be better', poor: 'Too much' }[q.grade]; m.dataset.fit = { good: 'good', fair: 'care', poor: 'no' }[q.grade]; b.setAttribute('aria-pressed', i === s.day); b.append(n, m); b.onclick = () => { this.trioDay(i); $('trioDays').children[i].focus({ preventScroll: true }); }; return b; })); $('trioText').textContent = v.text; $('trioRule').textContent = three.RULE[v.kind]; }
    $('stopNote').replaceChildren(...(s.note || (s.ask ? [s.pts.length < 2 ? 'Tap your way down, top to bottom. Slope colors show how steep it is.' : full ? 'Top to bottom. Happy with it?' : 'Keep going, all the way down.'] : [])));
    $('stopGo').textContent = e ? 'Another run' : s.lost ? 'Try again' : 'Lock it in'; $('stopGo').disabled = !e && !s.lost && !full; $('stopUndo').hidden = !s.ask || !!e; $('stopUndo').disabled = !(s.pts?.length > 1); $('stopLeave').textContent = e ? 'Done' : 'Leave';
  }
  stopTap(x, z) {
    const s = this.stop; if (s.way) { const p = s.pact; if (!p.myPoint) return; s.note = pact.refusePoint(this.t, p, x, z); s.at = s.note ? null : { x: Math.round(x), z: z > this.t.length - 60 ? this.t.length : Math.round(z) }; this.draw(); return; } if (s.pact) { if (s.pact.mine || s.pact.full) return; const why = pact.refuse(this.t, s.pact.list, x, z, s.pact.done ? pact.route(this.t, s.pact) : null); s.note = why; s.at = why ? null : { x: Math.round(x), z: Math.round(z) }; this.draw(); return; } if (s.trio) { if (!s.ask || s.says || three.done(this.t, s.pts)) return; if (addPoint(s.pts, Math.max(-this.t.half, Math.min(this.t.half, x)), z > this.t.length - 60 ? this.t.length : z, this.t)) this.draw(); else $('stopNote').textContent = 'Lines only go down. Tap below your last point.'; return; } if (!s.q || s.said) return; if (s.run) { s.at = runout.flag(s.q, x, z) || s.at; this.draw(); return; } if (s.lay) { if (!setskin.there(s.q, s.pts)) { setskin.add(s.q, s.pts, Math.max(-this.t.half, Math.min(this.t.half, x)), Math.max(0, Math.min(this.t.length, z))); this.draw(); } return; } s.at = spot(this.t, x, z); this.draw(); }
  stopSaid(v) { this.stop.said = v; if (this.stop.run) this.paint(); else this.draw(); if (this.stop.lay || this.stop.run) { this.aimLay(); return; } const box = $('mapBox'), zs = [this.stop.at, v.better || this.stop.at].map(p => p.z * this.k), lo = Math.min(...zs), hi = Math.max(...zs); if (lo < box.scrollTop + 40 || hi > box.scrollTop + box.clientHeight - 60) box.scrollTop = Math.max(0, (lo + hi) / 2 - box.clientHeight * 0.45); }
  drawStop(g, line, X, Z, tag) {
    if (this.stop.pact) { this.drawPact(g, line, X, Z, tag); return; }
    if (this.stop.trio) { this.drawTrio(g, line, X, Z, tag); return; }
    if (this.stop.lay) { this.drawLay(g, line, X, Z, tag); return; } if (this.stop.run) { this.drawRun(g, line, X, Z, tag); return; }
    const { q, at, said: v } = this.stop, k = this.k, dot = (p, c, r) => { g.beginPath(); g.arc(X(p), Z(p), r, 0, 7); g.fillStyle = c; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke(); }, called = [], name = (s, p) => called.push({ s, x: X(p), y: Z(p) }); if (!q) return;
    if (v) {
      // Everywhere a slide on that slope could run, hatched
      g.save(); g.beginPath(); for (const c of q.zone) { const [i, j] = c.split(',').map(Number); g.rect(X({ x: (i - 0.5) * 12 }), (j - 0.5) * 12 * k, 12 * k + 0.5, 12 * k + 0.5); } g.clip(); g.fillStyle = '#ffffff70'; g.fillRect(0, 0, this.w, this.t.length * k); g.beginPath(); const top = Math.min(...q.pts.map(Z)) - 200, end = Math.max(...q.pts.map(Z)) + 460; for (let a = top - this.w; a < end; a += 9) { g.moveTo(0, a + this.w); g.lineTo(this.w, a); } g.strokeStyle = '#b8301a'; g.lineWidth = 2; g.stroke(); g.restore();
    }
    line(q.pts, '#fff', 10); line(q.pts, INK, 7.5); if (!v) line(q.pts, '#f4c430', 4); else q.watch.forEach((p, i) => { if (i && v.seen[i]) line([q.watch[i - 1], p], '#f4c430', 4); });
    dot(q.pts[0], INK, 7); const e = q.pts[q.pts.length - 1], b = q.pts[q.pts.length - 2], a = Math.atan2(Z(e) - Z(b), X(e) - X(b)); g.save(); g.translate(X(e), Z(e)); g.rotate(a); g.beginPath(); g.moveTo(13, 0); g.lineTo(-7, -10); g.lineTo(-7, 10); g.closePath(); g.fillStyle = '#f4c430'; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke(); g.restore(); name('Start', q.pts[0]);
    if (v?.better) { dot(v.better, '#cfe8c8', 11); dot(v.better, INK, 2.5); name('Better', v.better); }
    if (at) { dot(at, v ? v.good ? '#cfe8c8' : v.good === false ? '#d8432a' : '#f4c430' : '#fff', 10); name('You', at); }
    for (const n of names(called.reverse(), this.w)) tag(n.s, n.x, n.y, n.a);
  }
  // Set a good skin track: two flags, your own way between them, then the map's answer over it
  openLay(t, q) {
    this.open(t, null); this.stop = { lay: true, q, pts: [{ ...q.a }], said: null }; const box = $('mapBox'); box.style.setProperty('--zoom', `${Math.max(100, t.half * 200 / setskin.WIDE)}%`); box.classList.add('zoomed', 'roam'); $('mapWind').textContent = `Wind from the ${t.forecast().windFrom}.`; this.paint(); this.aimLay();
  }
  aimLay() { const { q, run } = this.stop, box = $('mapBox'), H = box.clientHeight - this.lip, top = q.from * this.k, foot = q.to * this.k; box.scrollLeft = (q.left + this.t.half) * this.k; box.scrollTop = Math.max(0, foot - top > H ? run ? top : foot - H : (top + foot - H) / 2); if (run) { this.stop.foot = box.scrollTop + H; this.draw(); } }
  drawLay(g, line, X, Z, tag) {
    const { q, pts, said: v } = this.stop; if (!q) return; const flag = (p, name, on) => { const x = X(p), y = Z(p); g.lineWidth = 7; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 30); g.stroke(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke(); g.beginPath(); g.moveTo(x, y - 31); g.lineTo(x + 20, y - 23); g.lineTo(x, y - 14); g.closePath(); g.fillStyle = on ? '#f4c430' : '#fff'; g.fill(); g.lineWidth = 2.5; g.stroke(); g.beginPath(); g.arc(x, y, 5, 0, 7); g.fillStyle = INK; g.fill(); const s = x > (q.left + this.t.half + setskin.WIDE) * this.k - 70 ? -1 : 1; tag(name, x + (s > 0 ? 24 : -10), y - 17, s < 0 ? 'right' : 'left'); };
    if (v) { this.patches(g, whatif.suspects(this.t, this.stop.hill ||= whatif.hill(this.t), whatif.today(this.t))); g.fillStyle = this.stripes ||= stripes(g); g.fill(); if (v.better) { line(v.better.pts, '#fff', 9); line(v.better.pts, '#2f62b8', 5); } }
    if (pts.length > 1) {
      line(pts, '#fff', 9); line(pts, INK, 5, v ? [] : [9, 7]); if (v) { const S = v.up.samples, steep = new Set(v.up.steepAt); for (let i = 1; i < S.length; i++) { const c = S[i].exposed || S[i].suspect ? '#d8432a' : steep.has(i) ? '#f4c430' : ''; if (c) line([S[i - 1], S[i]], c, 5); } }
      else for (const p of pts.slice(1)) { g.beginPath(); g.arc(X(p), Z(p), 5.5, 0, 7); g.fillStyle = '#f4c430'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke(); }
    }
    flag(q.a, 'Start', false); flag(q.b, 'Top', true);
  }
  // How far would it run? A start, the way down from it as dashes, a scale bar, and your flag. The fan and its fuzzy edge wait for the answer
  openRun(t, q) { this.open(t, null); this.stop = { run: true, q, at: null, said: null }; const box = $('mapBox'); box.style.setProperty('--zoom', `${Math.max(100, t.half * 200 / setskin.WIDE)}%`); box.classList.add('zoomed', 'roam'); $('mapWind').textContent = 'Lines are 40 ft apart. Big slides can run through trees.'; this.paint(); this.aimLay(); }
  // The fan as a small picture, one dot to a square, so it fades out when it is drawn large. No hard line where the snow would stop, because nobody knows it
  fanPic(cells) {
    const S = runout.CELL, c = document.createElement('canvas'), o = this.t.half / S; c.width = Math.ceil(this.t.half * 2 / S) + 1; c.height = Math.ceil(this.t.length / S) + 1; const g = c.getContext('2d'), mid = (runout.FAR + runout.NEARLY) / 2;
    for (const p of cells) { g.fillStyle = `rgba(216,66,42,${p.deg >= runout.NEARLY ? 0.72 : p.deg >= mid ? 0.48 : 0.26})`; g.fillRect(Math.round(p.x / S + o), Math.round(p.z / S), 1, 1); } return c;
  }
  drawRun(g, line, X, Z, tag) {
    const { q, at, said: v } = this.stop, k = this.k; if (!q) return;
    if (v) { const c = this.stop.fan ||= this.fanPic(runout.fan(this.t, q.a)), S = runout.CELL * k; g.imageSmoothingEnabled = true; g.drawImage(c, X({ x: -this.t.half }) - S / 2, -S / 2, c.width * S, c.height * S); }
    line(q.pts, '#fff', 8); line(q.pts, INK, 4, [2, 9]); const x = X(q.a), y = Z(q.a), side = p => (X(p) > (q.left + this.t.half + setskin.WIDE) * k - 90 ? -1 : 1); g.beginPath(); g.arc(x, y, 9, 0, 7); g.fillStyle = '#d8432a'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); tag('Start', x + 15 * side(q.a), y + 5, side(q.a) < 0 ? 'right' : 'left');
    if (at) { const a = X(at), b = Z(at), s = side(at); if (v) { line([q.a, at], '#fff', 5); line([q.a, at], '#23508f', 2.5); } for (const [c, w] of [['#fff', 7], [INK, 3]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(a, b); g.lineTo(a, b - 32); g.stroke(); } g.beginPath(); g.moveTo(a, b - 33); g.lineTo(a + 21, b - 25); g.lineTo(a, b - 15); g.closePath(); g.fillStyle = '#f4c430'; g.fill(); g.lineWidth = 2.5; g.stroke(); g.beginPath(); g.arc(a, b, 5, 0, 7); g.fillStyle = INK; g.fill(); tag(v ? `${Math.round(at.deg)}°` : 'You', a + (s > 0 ? 25 : -10), b - 17, s < 0 ? 'right' : 'left'); }
    // How long 500 feet is, in the corner the way down leaves free
    const box = $('mapBox'), L = 500 / FT * k, low = q.pts.at(-1), left = X(low) > (q.left + this.t.half + setskin.WIDE / 2) * k, bx = left ? box.scrollLeft + 14 : box.scrollLeft + box.clientWidth - L - 26, by = Math.min(q.to * k, this.stop.foot || 1e9) - 40; g.fillStyle = '#fffffff0'; g.beginPath(); g.roundRect(bx - 4, by, L + 20, 32, 8); g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke(); g.beginPath(); g.moveTo(bx + 6, by + 19); g.lineTo(bx + 6, by + 25); g.lineTo(bx + 6 + L, by + 25); g.lineTo(bx + 6 + L, by + 19); g.stroke(); g.font = '700 16px "Barlow Condensed",sans-serif'; g.textAlign = 'center'; g.fillStyle = INK; g.fillText('500 ft', bx + 6 + L / 2, by + 18);
  }
  // How it is going, without a word about the slopes around it
  layText() { const { q, pts } = this.stop, n = pts.length; if (n < 2) return setskin.ASK.text; const a = pts[n - 2], b = pts[n - 1], rise = this.t.height(b.x, b.z) - this.t.height(a.x, a.z), deg = Math.round(Math.atan(rise / Math.hypot(b.x - a.x, b.z - a.z)) * 180 / Math.PI); return `That leg ${deg > 0 ? `climbs at about ${deg}°` : deg < 0 ? `drops at about ${-deg}°` : 'is flat'}. ${setskin.there(q, pts) ? 'You are at the top flag.' : 'Keep going to the top flag.'}`; }
  // Color in the wind side. One stretch of the run fills the map, with the wind on show and the slope color put away until you have painted
  openTint(t, q, head = '') {
    this.open(t, null); this.tint = { q, head, cells: new Set(), said: null, rub: false, shade: false, ring: null }; const box = $('mapBox'); box.style.setProperty('--zoom', `${t.half * 200 / paint.WIDE}%`); box.classList.add('zoomed'); $('mapWind').textContent = `Wind from the ${t.forecast().windFrom}.`; this.paint(); this.aimTint();
  }
  aimTint() { const { q } = this.tint, box = $('mapBox'); box.scrollLeft = (q.left + this.t.half) * this.k; box.scrollTop = Math.max(0, (q.from + q.to) / 2 * this.k - (box.clientHeight - this.lip) / 2); }
  get lip() { return innerWidth < 860 && !(innerHeight <= 500 && innerWidth > innerHeight) ? 18 : 0; }   // on a phone the panel's round corners sit over the foot of the map
  // A cursor for the arrow keys and a controller. Enter or A taps, and Backspace takes the last point back
  get canCursor() { return !!this.t && !!this.k && !this.tint && !this.card && !this.climbing && !this.hole && !this.noting && !this.packing && !this.telling && !this.asking; }
  // The points in hand, and which way they go: down the map or up it
  get hand() { const s = this.stop; return s ? s.way ? { pts: [{ ...GATE }, ...s.pact.line], way: 1 } : s.lay ? { pts: s.pts, way: -1 } : s.trio && s.ask && !s.says ? { pts: s.pts, way: 1 } : null : this.you || this.site || this.idea ? null : this.mode === 'up' ? { pts: this.ups, way: -1 } : this.mode === 'draw' || this.mode === 'alt' ? { pts: this.drawing, way: 1 } : null; }
  wireCursor(e) {
    e.addEventListener('focus', () => { if (this.canCursor && e.matches(':focus-visible')) this.aimCursor(0, 0); }); e.addEventListener('blur', () => this.dropCursor()); e.addEventListener('pointerdown', () => this.dropCursor());
    e.addEventListener('keydown', ev => {
      if (!this.canCursor || ev.metaKey || ev.ctrlKey || ev.altKey) return; const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key], n = ev.shiftKey ? cursor.LEAP : cursor.STEP;
      if (d) this.aimCursor(d[0] * n, d[1] * n); else if (ev.key === 'Enter' || ev.key === ' ') { if (!ev.repeat) this.tapCursor(); } else if (ev.key === 'Backspace') this.backCursor(); else return; ev.preventDefault(); ev.stopPropagation();
    });
  }
  dropCursor() { this.cur = null; clearTimeout(this.curSay); $('mapCur').hidden = $('mapKeys').hidden = true; }
  aimCursor(dx, dz) {
    const box = $('mapBox'), k = this.k, H = box.clientHeight - this.lip, s = this.stop; if (this.cur) this.cur = cursor.move(this.t, this.cur, dx, dz); else { const h = this.hand, mid = s?.q?.pts ? s.q.pts[Math.floor(s.q.pts.length / 2)] : this.fix?.all[0] || this.pick || { x: (box.scrollLeft + box.clientWidth / 2) / k - this.t.half, z: (box.scrollTop + H / 2) / k }; this.cur = cursor.begin(this.t, h?.pts.at(-1), h?.way || 0, mid); }
    if ((s?.lay || s?.run) && s.q) this.cur.x = Math.max(s.q.left + 4, Math.min(s.q.left + setskin.WIDE - 4, this.cur.x));
    const c = $('mapCur'), x = (this.cur.x + this.t.half) * k, y = this.cur.z * k, M = Math.min(70, H / 4); c.hidden = $('mapKeys').hidden = false; c.style.transform = `translate(${x}px,${y}px)`; if (y < box.scrollTop + M) box.scrollTop = Math.max(0, y - M); else if (y > box.scrollTop + H - M) box.scrollTop = y - H + M; this.tellCursor();
  }
  // Read out once it stops moving
  tellCursor(first = '') {
    clearTimeout(this.curSay); this.curSay = setTimeout(() => { if (!this.cur) return; const p = this.cur, s = this.stop, near = this.fix?.all.find(q => Math.hypot(q.x - p.x, q.z - p.z) * this.k < 34), t = `${first}${cursor.read(this.t, p, { last: this.hand?.pts.at(-1), goal: s?.lay ? s.q?.b : null, spare: !!s?.lay, name: near?.name })}`; $('mapSay').textContent = $('mapSay').textContent === t ? `${t}\u00a0` : t; }, 260);
  }
  tapCursor() {
    if (!this.cur) { this.aimCursor(0, 0); return; } const was = this.hand?.pts.length; this.tap(this.cur.x, this.cur.z); const h = this.hand, n = h?.pts.length; if (!h) return; if (n === was) return; const l = h.pts.at(-1); this.cur = { x: l.x, z: l.z }; this.aimCursor(0, 0);
    const end = this.stop?.lay ? setskin.there(this.stop.q, h.pts) : h.way < 0 ? reached(h.pts) : l.z >= this.t.length - 1; this.tellCursor(`Point ${n - 1} is down.${end ? ` That's the ${h.way < 0 ? 'top' : 'bottom'}.` : ''} `);
  }
  backCursor() { const b = $(this.stop?.lay || this.stop?.trio ? 'stopUndo' : 'mUndo'); if (b.disabled || !b.getClientRects().length) return; b.click(); this.tellCursor('Last point taken back. '); }
  endTint() { this.tint = null; const box = $('mapBox'); if (!box.classList.contains('zoomed')) return; box.classList.remove('zoomed', 'roam'); box.scrollLeft = 0; }
  tintSaid(v) { Object.assign(this.tint, { said: v, ring: null, rub: false }); this.draw(); this.aimTint(); }   // the panel grew, so put the stretch back in the middle
  wireBrush(e) {
    let on = null, last = null, due = 0; const soon = () => { due ||= requestAnimationFrame(() => { due = 0; if (this.tint) this.draw(); }); }, live = () => this.tint?.q && !this.tint.said, at = ev => { const b = e.getBoundingClientRect(); return { x: (ev.clientX - b.left) / this.k - this.t.half, z: (ev.clientY - b.top) / this.k }; }, dab = p => { if (paint.stroke(this.tint.q, this.tint.cells, last || p, p, this.tint.rub)) soon(); last = p; };
    e.addEventListener('pointerdown', ev => { if (!live() || on != null || ev.button) return; ev.preventDefault(); on = ev.pointerId; e.setPointerCapture(on); last = this.tint.ring = null; dab(at(ev)); });
    e.addEventListener('pointermove', ev => { if (ev.pointerId !== on || !live()) return; const all = ev.getCoalescedEvents?.() || []; for (const q of all.length ? all : [ev]) dab(at(q)); }); for (const k of ['pointerup', 'pointercancel']) e.addEventListener(k, ev => { if (ev.pointerId === on) on = null; });
    // By keyboard: the arrows move a ring, and Space puts paint under it, or rubs it out
    e.addEventListener('keydown', ev => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key]; if (!live() || !d && ev.key !== ' ') return; ev.preventDefault(); ev.stopPropagation(); const { q } = this.tint, r = this.tint.ring ||= { x: q.left + paint.WIDE / 2, z: (q.from + q.to) / 2 }; if (d) { r.x = Math.max(q.left, Math.min(q.left + paint.WIDE - 1, r.x + d[0] * 20)); r.z = Math.max(q.from, Math.min(q.to - 1, r.z + d[1] * 20)); } else { last = null; dab({ ...r }); } this.draw(); });
  }
  drawTint(g, line, X, Z, tag) {
    const { q, cells, said, ring } = this.tint, k = this.k; if (!q) return; const x0 = X({ x: q.left }), y0 = q.from * k, W = paint.WIDE * k, H = (q.to - q.from) * k; g.fillStyle = '#14202e99'; g.fillRect(0, 0, this.w, y0); g.fillRect(0, y0 + H, this.w, this.t.length * k);
    this.patches(g, paint.spots(cells)); g.fillStyle = '#f4c430a6'; g.fill();
    if (said) { this.patches(g, paint.spots(q.want)); g.fillStyle = this.stripes ||= stripes(g); g.fill(); }
    if (ring) { g.beginPath(); g.arc(X(ring), Z(ring), paint.BRUSH * k, 0, 7); for (const [c, w] of [['#fff', 6], [INK, 3]]) { g.strokeStyle = c; g.lineWidth = w; g.stroke(); } }
    // Which way the wind blows across this map, and how close the lines sit at 30 degrees
    const f = 24, cx = x0 + W - f - 10, cy = y0 + f + 10, a = Math.atan2(this.t.wind.z, this.t.wind.x), disc = '#fffffff0'; g.save(); g.translate(cx, cy); g.beginPath(); g.arc(0, 0, f, 0, 7); g.fillStyle = disc; g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke(); g.rotate(a); g.beginPath(); g.moveTo(-14, 0); g.lineTo(5, 0); g.strokeStyle = '#23508f'; g.lineWidth = 6; g.lineCap = 'butt'; g.stroke(); g.beginPath(); g.moveTo(16, 0); g.lineTo(2, -10); g.lineTo(2, 10); g.closePath(); g.fillStyle = '#23508f'; g.fill(); g.restore(); tag('Wind', cx - f - 6, cy + 5, 'right');
    const gap = 40 / FT / Math.tan(Math.PI / 6) * k, bx = x0 + 10, by = y0 + H - gap * 2 - 24; g.fillStyle = disc; g.beginPath(); g.roundRect(bx, by, 76, gap * 2 + 14, 8); g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke(); g.strokeStyle = '#4b3c33'; g.lineWidth = 1.6; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(bx + 9, by + 7 + i * gap); g.lineTo(bx + 36, by + 7 + i * gap); g.stroke(); } g.font = '700 17px "Barlow Condensed",sans-serif'; g.textAlign = 'left'; g.fillStyle = INK; g.fillText('30°', bx + 44, by + 13 + gap);
  }
  tintPanel() {
    const s = this.tint; $('tint').hidden = !s; if (!s) return; const { q, cells, said: v, end } = s, busy = !q || !!v; $('tint').dataset.grade = end ? end.good ? 'good' : '' : v ? v.good ? 'good' : v.good === false ? 'stop' : 'fair' : '';
    $('tintAt').textContent = s.head || ''; $('tintHead').textContent = end ? end.title : v ? v.title : 'Color in the wind side'; $('tintText').textContent = end ? end.text : v ? v.text : s.lost ? 'That slope did not load.' : !q ? 'Off to the next slope.' : 'Paint what is steep enough to slide and loaded by this wind. Steep enough: lines as close as the 30° key, or closer.';
    $('tintList').hidden = !v || !!end; $('tintList').replaceChildren(...(v && !end ? v.rows : []).map(r => { const li = document.createElement('li'); li.dataset.k = r.kind; li.textContent = r.text; return li; })); $('tintNote').replaceChildren(...(s.note || []));
    $('tintGo').textContent = s.next || (s.lost ? 'Try again' : 'Check it'); $('tintGo').disabled = !s.lost && !v && !cells?.size; $('tintRub').hidden = $('tintClear').hidden = busy; $('tintRub').setAttribute('aria-pressed', !!s.rub); $('tintClear').disabled = !cells?.size; $('tintShade').hidden = !v || !!end; $('tintShade').setAttribute('aria-pressed', !!s.shade); $('tintLeave').textContent = end ? 'Done' : 'Leave';
  }
  // Squares on the map grid as one path. Side by side ones go in together, so dragging stays quick
  patches(g, list, S = whatif.GRID) { const k = this.k, a = [...list].sort((p, q) => p.z - q.z || p.x - q.x); g.beginPath(); for (let i = 0; i < a.length;) { let j = i + 1; while (j < a.length && a[j].z === a[i].z && a[j].x - a[j - 1].x === S) j++; g.rect((a[i].x - S / 2 + this.t.half) * k, (a[i].z - S / 2) * k, (j - i) * S * k + 0.4, S * k + 0.4); i = j; } }
  // `end` is the summary after the last slope, `note` the small print. main.js fills both in
  stopPanel() {
    const s = this.stop; $('stop').hidden = !s; if (!s) { $('stop').dataset.grade = ''; return; }   // a grade left behind would keep the map tools hidden on a phone
    $('trio').hidden = true; if (s.pact) { this.pactPanel(); return; } $('stopUndo').textContent = 'Undo'; $('stop').dataset.kind = s.trio && !s.says ? 'draw' : s.run ? 'run' : ''; if (s.trio) { this.trioPanel(); return; } const { q, at, said: v, end } = s; $('stop').dataset.grade = end ? end.good ? 'good' : '' : v ? v.good ? 'good' : v.good === false ? 'stop' : 'fair' : '';
    $('stopAt').textContent = s.head || ''; $('stopHead').textContent = end ? end.title : v ? v.title : s.lay ? setskin.ASK.title : s.run ? runout.ASK.title : ASK.title; $('stopUndo').hidden = !s.lay || !q || !!v || !!end; $('stopUndo').disabled = !(s.pts?.length > 1); $('stopText').textContent = end ? end.text : v ? v.text : s.lost ? 'That slope did not load.' : !q ? 'Off to the next slope.' : s.lay ? this.layText() : s.run ? at ? runout.flagText(at) : runout.ASK.text : at ? `${Math.round(at.slope)}°, facing ${at.aspect}. Stop here, or tap somewhere else.` : ASK.text;
    $('stopList').hidden = !v || !!end; $('stopList').replaceChildren(...(v && !end ? v.rows : []).map(r => { const li = document.createElement('li'); li.dataset.ok = r.ok; li.textContent = r.text; return li; }));
    $('stopNote').replaceChildren(...(s.note || [])); $('stopGo').textContent = s.next || (s.lost ? 'Try again' : s.lay || s.run ? 'Check it' : 'Stop here'); $('stopGo').disabled = !s.lost && !v && !(s.lay ? q && setskin.there(q, s.pts) : at); $('stopLeave').textContent = end ? 'Done' : 'Leave';
  }
  // What if the wind had turned? A dial to turn it, and it swings back to the day's own wind when you let go. Nothing here is saved
  openWhat() {
    const t = this.t, down = this.pts.length > 1, line = down ? this.pts : this.ups.length > 1 ? this.ups : null, list = whatif.pieces(t, line), day = whatif.today(t); this.pick = null;
    this.what = { hill: whatif.hill(t), list, day, at: day, held: false, r: whatif.rose(t, list), name: down ? 'line' : 'way up', line }; this.draw(); $('what').scrollIntoView({ block: 'nearest' }); $('whatDial').focus({ preventScroll: true });
  }
  closeWhat() { this.what = null; this.draw(); $('mWind').focus({ preventScroll: true }); }
  turnWind(at) { const q = this.what; if (!q) return; q.back = 0; const to = whatif.nearest(at); if (q.held && to === q.at) return; q.held = true; q.at = to; this.draw(); }
  // Long enough to read the last answer, then round the short way
  letGo(wait = 1100) {
    const q = this.what; if (!q?.held) return; const job = q.back = performance.now(), from = q.at, turn = ((q.day - from + 540) % 360) - 180, still = matchMedia('(prefers-reduced-motion:reduce)').matches;
    const step = () => { if (this.what !== q || q.back !== job) return; const f = (performance.now() - job - wait) / 450; if (f >= 0) { q.held = false; q.at = still || f >= 1 ? q.day : whatif.norm(from + turn * (1 - (1 - f) ** 3)); this.draw(); if (q.at === q.day) return; } requestAnimationFrame(step); }; requestAnimationFrame(step);
  }
  wireDial(e) {
    const turn = ev => { const b = e.getBoundingClientRect(), x = ev.clientX - b.left - b.width / 2, y = ev.clientY - b.top - b.height / 2; if (Math.hypot(x, y) > 8) this.turnWind(whatif.offMap(this.t, Math.atan2(x, -y) * 180 / Math.PI)); }; let on = null;
    e.addEventListener('pointerdown', ev => { if (!this.what || on != null) return; ev.preventDefault(); on = ev.pointerId; e.setPointerCapture(on); e.focus({ preventScroll: true }); turn(ev); }); e.addEventListener('pointermove', ev => { if (ev.pointerId === on) turn(ev); });
    for (const k of ['pointerup', 'pointercancel']) e.addEventListener(k, ev => { if (ev.pointerId === on) { on = null; this.letGo(); } });
    e.addEventListener('keydown', ev => { const n = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[ev.key]; if (!n || !this.what) return; ev.preventDefault(); ev.stopPropagation(); this.turnWind(this.what.at + n * whatif.STEP); }); e.addEventListener('blur', () => this.letGo(0));
  }
  drawWhat(g, line, X, Z, tag) {
    const q = this.what, t = this.t, k = this.k; this.patches(g, whatif.suspects(t, q.hill, q.at));
    g.fillStyle = '#ffffff80'; g.fill(); g.fillStyle = this.stripes ||= stripes(g); g.fill();
    if (q.line) { line(q.line, '#fff', 10); line(q.line, INK, 7); const set = new Set(whatif.suspects(t, q.list, q.at)); let run = []; for (const p of [...q.list, null]) { if (p && set.has(p)) run.push(p); else { if (run.length > 1) line(run, '#f4c430', 3.5); run = []; } } }
    tag(t.real ? 'Top' : 'Start', X(GATE) + 13, Math.max(16, Z(GATE) + 5)); tag(t.real ? t.meta.end : 'Road', X(GATE), t.length * k - 7, 'center');
  }
  whatPanel() {
    const q = this.what; $('what').hidden = !q; if (!q) return; const v = whatif.say(this.t, q.list, q.r, q.day, q.held ? q.at : null, q.name), e = $('whatDial'); e.innerHTML = whatif.dial(this.t, q.r, q.day, q.at); $('whatTag').textContent = v.tag; $('whatHead').textContent = v.head; $('whatText').textContent = v.text; $('what').dataset.held = q.held;
    e.setAttribute('aria-valuenow', Math.round(q.at)); e.setAttribute('aria-valuetext', `${v.tag}: ${v.head}. ${v.text}`);
  }
  // A card that takes over the map for a moment: the wind dial, your lines side by side, the sun, or what hangs above
  get card() { return this.what || this.side || this.sky || this.over; }
  // Up to three lines for this run, kept on this device. The one on the map is the plan, and the others wait their turn
  get inHand() { return { pts: this.pts, ups: this.ups, alt: this.alt, meets: this.stops }; }
  openKeep() { this.pick = null; this.side = { memo: new Map() }; this.draw(); this.showWhole(); $('lines').scrollIntoView({ block: 'nearest' }); $('kpDone').focus({ preventScroll: true }); }
  closeKeep() { this.side = null; this.draw(); $('mKeep').focus({ preventScroll: true }); }
  showWhole() { const box = $('mapBox'), z = this.pts.at(-1).z / 2 * this.k; box.scrollTop = Math.max(0, z - box.clientHeight / 2); }
  takeLine(o) { if (!o) return false; const { pts, ups, alt, meets } = o.plan; Object.assign(this, { kept: o.keep, pts, ups: ups.length ? ups : [upStart(this.t)], alt: alt || [{ ...GATE }], meets: meets || [] }); this.meetAt = this.pick = null; this.saveKept?.(this.t, this.kept); return true; }
  toLine(i) { if (i !== this.kept.at) this.takeLine(keep.turn(this.kept, this.inHand, i)); this.draw(); $('kpHead').querySelector('[aria-pressed=true]')?.focus({ preventScroll: true }); }
  moreLines() { if (!this.takeLine(keep.more(this.kept, this.inHand, GATE))) return; this.side = null; this.setMode('draw'); $('mapBox').scrollTop = 0; $('mDraw').focus({ preventScroll: true }); }
  dropLine() { if (this.takeLine(keep.out(this.kept))) { this.draw(); $('kpDone').focus({ preventScroll: true }); } }
  get lined() { return this.kept.all.map(p => p || this.inHand); }
  factsOf(p) { const k = JSON.stringify([p.pts, p.ups, this.legs, this.snowKey]), m = this.side.memo; if (!m.has(k)) m.set(k, keep.facts(this.t, p, this.legs, this.snow)); return m.get(k); }
  drawKeep(g, line, X, Z, tag) {
    const all = this.lined, k = this.k, on = this.kept.at; for (const [i, p] of all.entries()) if (i !== on) { line(p.pts, '#fff', 7); line(p.pts, '#6f7f9c', 4); }
    if (this.ups.length > 1) { line(this.ups, '#fff', 7); line(this.ups, '#23508f', 3.5, [9, 6]); } if (this.pts.length > 1) { line(this.pts, '#fff', 9); line(this.pts, INK, 5.5); }
    for (const p of all) { if (p.pts.length < 2) continue; const s = analyse(this.t, p.pts).samples; for (let i = 1; i < s.length; i++) if (s[i].suspect) line([s[i - 1], s[i]], '#d8432a', p.pts === this.pts ? 5.5 : 4); }
    // A number on each line, each at its own height so they never sit on top of each other
    for (const i of all.map((_, n) => n).sort((a, b) => (a === on) - (b === on))) { const p = all[i].pts; if (p.length < 2) continue; const z = p[0].z + (p.at(-1).z - p[0].z) * (0.32 + i * 0.18), n = Math.max(1, p.findIndex(q => q.z >= z)), a = p[n - 1], b = p[n], x = X({ x: a.x + (b.x - a.x) * (z - a.z) / (b.z - a.z || 1) }); g.beginPath(); g.arc(x, z * k, 13, 0, 7); g.fillStyle = i === on ? '#f4c430' : '#fff'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke(); g.fillStyle = INK; g.font = '800 18px "Barlow Condensed",sans-serif'; g.textAlign = 'center'; g.fillText(i + 1, x, z * k + 6); }
    tag('Top', X(GATE) + 13, Math.max(16, Z(GATE) + 5)); tag(this.t.meta.end, X(GATE), this.t.length * k - 7, 'center');
  }
  keepPanel() {
    $('lines').hidden = !this.side; if (!this.side) return; const all = this.lined.map(p => this.factsOf(p)), n = all.length, el = (t, s) => { const e = document.createElement(t); if (s != null) e.textContent = s; return e; }; $('kpSay').textContent = keep.say(all);
    const head = el('tr'); head.append(el('td')); for (let i = 0; i < n; i++) { const th = el('th'), b = el('button', i + 1); th.scope = 'col'; b.type = 'button'; b.setAttribute('aria-pressed', i === this.kept.at); b.setAttribute('aria-label', `Line ${i + 1}${i === this.kept.at ? ', on the map' : ''}`); b.onclick = () => this.toLine(i); th.append(b); head.append(th); } $('kpHead').replaceChildren(head);
    $('kpRows').replaceChildren(...keep.rows(all, this.covered).map(r => { const tr = el('tr'), th = el('th', r.name); th.scope = 'row'; tr.append(th, ...r.said.map((s, i) => { const td = el('td', s); if (r.calm === i) { td.className = 'calm'; td.append(el('small', 'least')); } return td; })); return tr; }));
    $('kpMore').hidden = !keep.room(this.kept, this.inHand); $('kpOut').hidden = n < 2; $('kpOut').textContent = `Remove line ${this.kept.at + 1}`;
  }
  // Where the sun is on this run, hour by hour. Off until you ask for it, and nothing about it is kept
  async openSky(hour = 0, snow = false) {
    const t = this.t, { from, to } = sunmap.hours(t.dayInfo.day), q = this.sky = { hour: Math.max(from, Math.min(to, hour || t.hour || 10)), snow: snow && !!t.corn }; this.pick = null; Object.assign($('skyHour'), { min: from, max: to, step: sunmap.STEP, value: q.hour }); this.paint(); $('sky').scrollIntoView({ block: 'nearest' }); $('skyHour').focus({ preventScroll: true });
    try { const { h, top } = await this.hillOf(t); if (this.sky !== q) return; const m = q.map = new sunmap.SunMap(h, t, top); q.down = m.line(this.plan); q.up = m.line(this.ups); q.times = [['Way down', q.down], ['Way up', q.up]].filter(a => a[1]).map(([n, l]) => [n, m.times(l).map(sunmap.timeSay)]); } catch { if (this.sky !== q) return; q.lost = true; } this.draw();
  }
  closeSky() { this.sky = null; this.paint(); $('mSun').focus({ preventScroll: true }); }
  skyTo(hour) { const q = this.sky, e = $('skyHour'); if (!q) return; q.hour = Math.max(+e.min, Math.min(+e.max, hour)); e.value = q.hour; this.skyPanel(); if (!q.due) { q.due = true; requestAnimationFrame(() => { q.due = false; if (this.sky === q) this.draw(); }); } }
  drawSky(g, line, X, Z, tag) {
    const q = this.sky, m = q.map, k = this.k; if (q.snow) this.drawSnow(g, q, line); else if (m) {
      const s = m.shade(q.hour), c = this.skyPic ||= document.createElement('canvas'), p = c.getContext('2d'); c.width = m.nx; c.height = m.nz; const img = p.createImageData(m.nx, m.nz); for (let i = 0; i < s.length; i++) img.data.set([24, 44, 96, Math.round(s[i] * 150)], i * 4); p.putImageData(img, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(c, 0, 0, m.nx * sunmap.GRID * k, m.nz * sunmap.GRID * k);
      for (const [l, w] of [[q.up, 4], [q.down, 5.5]]) { if (!l) continue; line(l, '#fff', w + 4); line(l, INK, w + 1); for (let i = 1; i < l.length; i++) if (m.dark(l[i], q.hour) < 0.5 && (l !== q.up || i % 3)) line([l[i - 1], l[i]], '#f4c430', w - 1); }
    }
    tag('Top', X(GATE) + 13, Math.max(16, Z(GATE) + 5)); tag(this.t.meta.end, X(GATE), this.t.length * k - 7, 'center');
  }
  // On corn days, the same clock over the snow: ice, corn or slush, from the thaw the game skis on. Off until asked for, so you can work it out first
  get corned() { const m = this.cornMemo?.t === this.t ? this.cornMemo : this.cornMemo = new cornmap.CornMap(this.t), key = JSON.stringify(this.pts); if (m.key !== key) { m.key = key; m.down = m.line(this.plan); m.day = null; } return m; }
  drawSnow(g, q, line) {
    const m = this.corned, k = this.k, c = this.snowPic ||= document.createElement('canvas'), p = c.getContext('2d'), ink = Object.fromEntries(cornmap.KEYS.map(n => [n, [1, 3, 5].map(i => parseInt(cornmap.COLORS[n].slice(i, i + 2), 16))])); c.width = m.nx; c.height = m.nz;
    const img = p.createImageData(m.nx, m.nz); m.picture(q.hour).forEach((s, i) => img.data.set([...ink[s], s === 'ice' ? 120 : 150], i * 4)); p.putImageData(img, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(c, 0, 0, m.nx * cornmap.GRID * k, m.nz * cornmap.GRID * k);
    if (this.ups.length > 1) { line(this.ups, '#fff', 7); line(this.ups, '#23508f', 3.5, [9, 6]); } const l = m.down; if (!l) return; line(l, '#fff', 11); line(l, INK, 8); for (let i = 1; i < l.length; i++) line([l[i - 1], l[i]], cornmap.COLORS[m.at(l[i], q.hour)], 5);
  }
  snowPanel(q) {
    const on = q.snow, m = on && this.corned, can = !!this.t.corn && !!this.toHour && !this.past && !!this.run?.() && !this.noSkin?.(), e = $('skyDrop'); $('skySnow').hidden = !this.t.corn; $('skySnow').textContent = on ? 'Show the sun' : 'Show the snow'; $('skyKey').hidden = $('skyDay').hidden = !on; e.hidden = !can; e.textContent = cornmap.label(this.t, q.hour); e.disabled = cornmap.already(this.t, cornmap.nearest(this.t, q.hour));
    if (!on) return; $('skySay').textContent = cornmap.say(m.down && m.share(m.down, q.hour)); $('skyTimes').hidden = true; $('skyNote').textContent = cornmap.NOTE; $('skyDay').hidden = !m.down; if (m.down) $('skyDay').innerHTML = cornmap.strip(m, m.down, q.hour);
  }
  // What your line sits under: every steep slope above one spot on it whose slide could get that far. Worked out the first time you ask
  openAbove() {
    const t = this.t, near = this.pick, q = this.over = { way: this.mode === 'draw' || this.ups.length < 2 ? 'down' : 'up', at: 0, list: null }; this.pick = null; if (this.hang?.t !== t) this.hang = new above.Above(t); const h = this.hang; this.paint(); $('above').scrollIntoView({ block: 'nearest' }); $('abDone').focus({ preventScroll: true });
    const ready = () => { if (this.over !== q) return; const a = near && ['up', 'down'].map(w => ({ w, ...this.nearOn(this.ways[w], near.x, near.z) })).sort((a, b) => a.d - b.d)[0]; this.aboveWay(a?.d < 40 ? a.w : q.way, a?.d < 40 ? a.at : null); $('abAt').focus({ preventScroll: true }); };
    if (h.done) { ready(); return; } const job = h.job ||= h.scan(), step = () => { if (this.over !== q) return; const stop = performance.now() + 10; while (performance.now() < stop) if (job.next().done) { ready(); return; } requestAnimationFrame(step); }; step();
  }
  closeAbove() { this.over = null; this.paint(); $('mAbove').focus({ preventScroll: true }); }
  // Both ways, looked up from every 10 m of them, kept until one changes
  get ways() { const key = JSON.stringify([this.pts, this.ups]), m = this.wayMemo; if (m?.h === this.hang && m.key === key) return m.all; const all = { up: this.hang.line(this.ups), down: this.hang.line(this.plan) }; this.wayMemo = { h: this.hang, key, all }; return all; }
  nearOn(list, x, z) { return (list || []).reduce((b, p, i) => { const d = Math.hypot(p.x - x, p.z - z); return d < b.d ? { d, at: i } : b; }, { d: Infinity, at: 0 }); }
  aboveWay(way, at = null) { const q = this.over, all = this.ways; q.way = all[way] ? way : way === 'up' ? 'down' : 'up'; q.list = all[q.way]; $('abAt').max = q.list.length - 1; this.aboveTo(at ?? above.worst(q.list), true); }
  aboveTo(at, show = false) { const q = this.over; if (!q?.list) return; q.at = Math.max(0, Math.min(q.list.length - 1, at)); $('abAt').value = q.at; this.draw(); const b = $('mapBox'), y = q.list[q.at].z * this.k; if (show || y > b.scrollTop + b.clientHeight - 24 || y < b.scrollTop + 60) b.scrollTop = Math.max(0, y - b.clientHeight * 0.72); }
  aboveTap(x, z) { const q = this.over; if (!q.list) return; const [a, b] = ['up', 'down'].map(w => ({ w, ...this.nearOn(this.ways[w], x, z) })).sort((a, b) => a.d - b.d); const p = b.d < a.d + 6 && b.w === q.way ? b : a; if (p.w !== q.way) this.aboveWay(p.w, p.at); else this.aboveTo(p.at); }
  drawAbove(g, line, X, Z, tag) {
    const q = this.over, k = this.k, v = q.list?.[q.at], deep = d => (d >= above.SURE ? 0.78 : 0.2 + 0.4 * (d - above.EDGE) / (above.SURE - above.EDGE)); if (v) { const n = above.CELL * k; for (const { q: s, deg } of v.hits) { g.fillStyle = `rgba(216,67,42,${deep(deg)})`; g.fillRect(X(s) - n / 2, Z(s) - n / 2, n + 0.4, n + 0.4); } }
    for (const [w, pts, c] of [['up', this.ups, '#23508f'], ['down', this.pts, INK]]) { if (pts.length < 2) continue; const on = w === q.way; line(pts, '#fff', on ? 10 : 7); line(pts, c, on ? 6 : 3.5, w === 'up' && !on ? [9, 6] : []); if (!on || !q.list) continue; const l = q.list; for (let i = 1; i < l.length; i++) if (above.reached(l[i])) line([l[i - 1], l[i]], above.likely(l[i]) ? '#d8432a' : '#f4a58f', 6); }
    if (v) { const p = v.worst; if (p) { const way = p.q.pts.slice(0, p.end + 1); line(way, '#fff', 6); line(way, INK, 3, [1, 7]); } const x = X(v), y = Math.max(12, Math.min(this.t.length * k - 12, Z(v))); g.beginPath(); g.arc(x, y, 11, 0, 7); g.fillStyle = '#f4c430'; g.fill(); g.lineWidth = 3.5; g.strokeStyle = INK; g.stroke(); tag('You', x + (x > this.w - 60 ? -17 : 17), y + 5, x > this.w - 60 ? 'right' : 'left'); }
    if (!v || Math.hypot(X(v) - X(GATE), Z(v) - Z(GATE)) > 34) tag('Top', X(GATE) + 13, Math.max(16, Z(GATE) + 5)); if (!v || this.t.length * k - Z(v) > 40 || Math.abs(X(v) - X(GATE)) > 110) tag(this.t.meta.end, X(GATE), this.t.length * k - 7, 'center');
  }
  abovePanel() {
    const q = this.over; $('above').hidden = !q; if (!q) return; const v = q.list?.[q.at], s = v && above.say(this.t, v); $('above').dataset.level = s ? s.level : ''; $('abHead').textContent = s ? s.title : "What's above you?"; $('abText').textContent = s ? s.text : 'Looking up the hill.'; $('abSum').textContent = v ? above.sum(q.list, q.way) : ''; $('abNote').textContent = above.NOTE;
    $('abWays').hidden = !(this.pts.length > 1 && this.ups.length > 1); for (const w of ['up', 'down']) $(w === 'up' ? 'abUp' : 'abDown').setAttribute('aria-pressed', q.way === w); for (const id of ['abAt', 'abLess', 'abMore', 'abWorst']) $(id).disabled = !v; if (!v) return; $('abLess').disabled = !q.at; $('abMore').disabled = q.at >= q.list.length - 1; $('abWorst').disabled = !q.list.some(above.reached); $('abAt').setAttribute('aria-valuetext', `${Math.round(q.at / (q.list.length - 1) * 100)}% along your way ${q.way}. ${s.title}`);
  }
  skyPanel() {
    const q = this.sky; $('sky').hidden = !q; if (!q) return; const m = q.map, name = sunmap.title(q.hour); $('skyAt').textContent = name; $('skyHour').setAttribute('aria-valuetext', name); $('skyLess').disabled = q.hour <= +$('skyHour').min; $('skyMore').disabled = q.hour >= +$('skyHour').max;
    if (!q.snow) { $('skySay').textContent = q.lost ? 'The mountain did not load. Close this and try again.' : m ? sunmap.say(m.day, q.hour, q.down && m.part(q.down, q.hour), q.up && m.part(q.up, q.hour)) : 'Finding the sun.'; $('skyTimes').hidden = !q.times?.length; $('skyNote').textContent = sunmap.NOTE; }
    if (q.times && !q.shown) { q.shown = true; $('skyRows').replaceChildren(...q.times.map(([n, l]) => { const tr = document.createElement('tr'), th = document.createElement('th'); th.scope = 'row'; th.textContent = n; tr.append(th, ...l.map(s => { const td = document.createElement('td'); td.textContent = s; return td; })); return tr; })); }
    this.snowPanel(q);
  }
  // A pit where you stand, or on a small test slope near the top if you have not dropped in yet
  openPit(at = null) {
    const q = at || this.you || pitSpot(this.t), p = this.hole = { stand: at, ...dig(this.t, q.x, q.z), n: 0, broke: false, layers: this.layersOf?.(this.t) || null };
    $('pitWhere').textContent = `${at ? 'Where you chose' : this.you ? 'Right where you stopped' : 'On a small test slope near the top'}: ${Math.round(p.slope)}°, facing ${p.aspect}, ${Math.round(p.ft).toLocaleString()} ft.`;
    $('pitHead').textContent = 'Tap the column'; $('pitSay').textContent = 'Thirty taps, harder every ten. See when it breaks.'; $('pitTap').hidden = false; $('pitDone').textContent = 'Fill it in'; $('pit').dataset.broke = 'no'; $('pitGuess').textContent = p.layers ? p.layers.length ? GUESS : NONE : ''; $('pitPic').setAttribute('aria-label', p.layers ? guessText(p.layers) : 'A column of snow with a shovel on top'); this.showPit(p); $('pit').hidden = false; $('pitTap').focus({ preventScroll: true });
  }
  // On a real day the column shows the layers the brief guessed at. The practice mountain has no past weather, so it stays plain
  showPit(p) {
    const some = !!p.layers?.length; $('pitAll').setAttribute('transform', some ? 'translate(46 0)' : ''); $('pitCol').innerHTML = p.layers ? column(p.layers, p.broke, p.gave) : column([], p.broke); $('pitLab').innerHTML = some ? labels(p.layers, p.gave) : '';
  }
  // What the test said, and which guessed layer it likely broke on
  pitSaid(p) { return pitText(p) + (p.broke && p.layers ? brokeText(p.gave) : '') + (p.stand ? ` ${afterText(p.stand)}` : ''); }
  // Digging in the right place: first the slope you want to know about, then a spot that stands in for it
  openSite() { this.site = { want: null, at: null, miss: 0 }; this.pick = null; this.setMode('look'); $('siteHead').scrollIntoView({ block: 'nearest' }); $('siteTop').focus({ preventScroll: true }); }
  closeSite() { this.site = null; this.draw(); $('mPit').focus({ preventScroll: true }); }
  siteTap(x, z) {
    const q = this.site; q.none = false; if (!q.want) { const s = spot(this.t, x, z); q.off = !worth(s); if (!q.off) q.want = s; } else { q.at = match(this.t, q.want, x, z); if (q.at.stop || q.at.grade === 'poor') q.miss++; } this.draw(); $('site').scrollIntoView({ block: 'nearest' }); const box = $('mapBox'), y = z * this.k; if (y > box.scrollTop + box.clientHeight - 44) box.scrollTop = y - box.clientHeight * 0.6;   // the panel grew, so keep the spot in view
  }
  siteHint() { const q = this.site, b = best(this.t, q.want); q.none = !b; if (b) { q.at = b; q.shown = true; $('mapBox').scrollTop = Math.max(0, b.z * this.k - $('mapBox').clientHeight * 0.5); } this.draw(); $(b ? 'siteGo' : 'siteBack').focus({ preventScroll: true }); }
  sitePanel() {
    const q = this.site; $('site').hidden = !q; if (!q) return; const { want, at } = q; $('site').dataset.grade = at ? at.stop ? 'stop' : at.grade : '';
    $('siteHead').textContent = at ? at.stop ? STOP : TITLE[at.grade] : want ? 'Now find a spot like it' : 'Dig in the right place';
    $('siteText').textContent = q.none ? "There's nowhere good to dig for that slope on this map. Pick another slope, or do without the test." : at ? at.text : want ? `You asked about ${Math.round(want.slope)}°, facing ${want.aspect}, at ${(Math.round(want.ft / 50) * 50).toLocaleString()} ft. Tap somewhere small with the same side, height and steepness. Clear of trees, and nothing big above.` : q.off ? 'That one is too gentle or too steep to hold a slab. Tap something from 30° to 50°.' : 'A pit only tells you about snow like the snow you dug in. Which slope do you want to know about? Tap it.';
    $('siteList').hidden = !at; $('siteList').replaceChildren(...(at ? at.rows : []).map(r => { const li = document.createElement('li'); li.dataset.ok = r.ok; li.textContent = r.text; return li; }));
    $('siteGo').hidden = !at || at.stop; $('siteTop').hidden = !!want; $('siteBack').hidden = !want; $('siteHint').hidden = !want || q.miss < 2 || q.shown || q.none;
  }

  tapPit() {
    const p = this.hole; if (!p || p.broke || p.n >= TAPS) return; p.n++; const s = $('pitShovel'); s.classList.remove('hit'); void s.getBoundingClientRect(); s.classList.add('hit'); p.broke = p.n === p.taps; this.knock?.(p.n, p.broke); if (!p.broke && p.n < TAPS) { $('pitSay').textContent = `${force(p.n)}: ${p.n}`; return; }
    if (p.broke) { p.gave = p.layers && gaveWay(p.layers, p.taps); this.showPit(p); void $('pitTop').getBoundingClientRect(); }
    $('pitHead').textContent = p.broke ? 'It broke' : 'It held'; $('pit').dataset.broke = p.broke ? 'yes' : 'no'; $('pitSay').textContent = this.pitSaid(p); $('pitTap').hidden = true; $('pitDone').textContent = 'Back to the map'; $('pitDone').focus({ preventScroll: true }); (this.pits ||= new Map()).set(this.seed, [...this.pits.get(this.seed) || [], p].slice(-6));
  }
  closePit() { const p = this.hole, done = p && (p.broke || p.n >= TAPS); if (done) this.site = null; $('pit').hidden = true; this.hole = null; if (done) { this.dug?.(this.t, p); this.pick = null; this.draw(); $('spot').textContent = this.pitSaid(p); } (done || !this.site ? $('mPit') : p?.stand ? $('siteGo') : $('siteTop')).focus({ preventScroll: true }); }
  // The note for someone at home. It describes the plan as it is right now, and goes out of date when the plan moves on
  draft() { return write(this.t, this.day, this.pts, this.backup, this.slack ?? SLACK, this.partner?.() || ''); }
  openWord() { this.slack = this.note?.slack ?? this.slack ?? SLACK; $('wSlack').value = this.slack; $('wordNo').textContent = this.note ? 'Take it back' : 'Not today'; $('word').hidden = false; this.showWord(); $('word').scrollTop = 0; $('wordKeep').focus({ preventScroll: true }); }
  showWord() {
    const n = this.noting = this.draft(), s = slackSay(n), all = [...rows(n, this.t, new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(this.t.dayInfo.day + 'T00:00:00Z'))), ['Worry', worry(n)]];
    $('wordRows').replaceChildren(...all.map(([a, b]) => { const d = document.createElement('div'), x = document.createElement('dt'), y = document.createElement('dd'); x.textContent = a; y.textContent = b; d.append(x, y); return d; })); $('wordSay').textContent = s.text; $('wordSay').dataset.bad = s.bad;
  }
  closeWord() { this.noting = null; $('word').hidden = true; this.panel(); $('wordGo').focus({ preventScroll: true }); }
  // What goes in the pack this morning. Never opened, it's the usual pack and changes nothing
  openPack() { this.packing = [...this.bag || []]; $('packNo').textContent = this.bag ? 'Empty it out' : 'Skip packing'; $('packFacts').replaceChildren(...packing.facts(this.t, this.day).map(s => { const p = document.createElement('p'); p.textContent = s; return p; })); $('pack').hidden = false; this.showPack(); $('pack').scrollTop = 0; $('packList').firstElementChild.focus({ preventScroll: true }); }
  showPack() {
    const bag = this.packing; if (!$('packList').childElementCount) $('packList').replaceChildren(...packing.ORDER.map(k => { const q = packing.THINGS[k], b = document.createElement('button'), n = document.createElement('b'), w = document.createElement('span'), y = document.createElement('small'); b.type = 'button'; b.dataset.thing = k; b.setAttribute('role', 'checkbox'); n.textContent = q.name; w.textContent = `${q.lb} lb`; y.textContent = q.why; b.append(n, w, y); b.onclick = () => { const a = this.packing, i = a.indexOf(k); i < 0 ? a.push(k) : a.splice(i, 1); this.showPack(); }; return b; }));
    for (const b of $('packList').children) b.setAttribute('aria-checked', bag.includes(b.dataset.thing)); $('packSay').textContent = packing.weightText(bag, this.upSaid.hours - (this.t.meta.walk || 0) * 1.609 / 4);
  }
  closePack() { this.packing = null; $('pack').hidden = true; this.panel(); $('packGo').focus({ preventScroll: true }); }
  // Tell Robin what matters today: up to three lines, true this morning and about this plan. Said once for the visit, and it changes nothing about the climb
  get canTell() { return !this.friend && !!this.partner?.() && !!this.run?.() && !this.noSkin?.() && !this.covered && this.upDone && this.pts.length > 1 && analyse(this.t, this.pts).complete; }
  talkNow(day) { return tell.talk(this.t, this.run(), { up: this.upSaid, down: analyse(this.t, this.pts), day, turn: this.turn }); }
  openTell() {
    const all = this.talkNow(this.day), said = (this.told || []).filter(k => all.some(l => l.key === k)); this.telling = { all, said }; $('tellNo').textContent = this.told ? 'Take it back' : 'Not today';
    $('tellList').replaceChildren(...all.map(l => { const b = document.createElement('button'), i = document.createElement('i'); b.type = 'button'; b.dataset.k = l.key; b.append(i, l.text); b.onclick = () => { this.telling.said = tell.tick(this.telling.said, l.key); this.showTell(); }; return b; })); $('tell').hidden = false; this.showTell(); $('tell').scrollTop = 0; $('tellList').firstElementChild.focus({ preventScroll: true });
  }
  showTell() {
    const said = this.telling.said, full = said.length >= tell.MOST; for (const b of $('tellList').children) { const i = said.indexOf(b.dataset.k); b.setAttribute('aria-pressed', i >= 0); b.setAttribute('aria-disabled', full && i < 0); b.firstChild.textContent = i < 0 ? '' : i + 1; }
    $('tellKeep').disabled = !said.length; $('tellSay').textContent = full ? "That's three. Tap one again to swap it." : said.length ? `${said.length} of ${tell.MOST}. Fewer is fine, if that's all there is.` : 'Tap up to three. Start with the big one.';
  }
  closeTell() { this.telling = null; $('tell').hidden = true; this.panel(); $('tellGo').focus({ preventScroll: true }); }
  tellPanel(on) { $('tellGo').hidden = !on; $('tellSaid').hidden = !on || !this.told; if (!on) return; const all = this.told && this.talkNow(this.day), n = all ? this.told.filter(k => all.some(l => l.key === k)).length : 0; if (!n) $('tellSaid').hidden = true; $('tellGo').textContent = n ? 'Change what you told Robin' : 'Tell Robin what matters today'; if (n) $('tellSaid').textContent = `Robin: "${tell.reply(all, this.told)}"`; }
  // Plan for someone else: a card about them first, then their needs stay beside the map with what the plan says now. For this visit only
  openFriend() { this.showFriend(this.friend?.kind || friend.first(this.t)); $('frNo').textContent = this.friend ? `Leave ${this.friend.name} at home` : 'Not today'; $('friend').hidden = false; $('friend').scrollTop = 0; $('frKeep').focus({ preventScroll: true }); }
  showFriend(kind) {
    const own = this.pace || 1, crew = this.t.real ? { ...this.snow, crew: 1, old: null } : null, f = this.asking = (this.friends ||= {})[kind] ||= friend.make(this.t, kind, own, crew); $('frFace').innerHTML = faceOf(f.face); $('frName').textContent = f.name; $('frAbout').textContent = f.about;
    $('frNeeds').replaceChildren(...f.wants.map(w => { const li = document.createElement('li'); li.textContent = friend.need(f, w); return li; })); $('frKeep').textContent = `Bring ${f.name}`; $('frNext').hidden = friend.kinds(this.t).length < 2;
  }
  closeFriend() { this.asking = null; $('friend').hidden = true; this.draw(); $(this.friend ? 'frChange' : 'mFor').focus({ preventScroll: true }); }
  friendPanel(show) {
    const f = show && this.friend; $('frBox').hidden = !f; if (!f) return; const up = this.ups.length > 1 ? this.upSaid : null, done = up && this.upDone, day = done && !this.covered ? outing(this.shoulder(new Climb(this.t, up, 1, this.leave))) : null, p = { up, day, turn: done ? this.turn : 0, line: this.plan, stops: this.stops, covered: done && this.covered };
    $('frHead').textContent = `Planning for ${f.name}`; $('frList').replaceChildren(...f.wants.map(w => { const li = document.createElement('li'), b = document.createElement('b'); b.textContent = friend.reading(f, w, p); li.append(friend.need(f, w), b); return li; }));
  }
  // How long the climb takes: your gear, and whoever came along
  get legs() { return (this.pace || 1) * (this.friend?.pace || 1); }
  // The plan knows the weight. What you left behind only shows once you're out there
  shoulder(c, out = false) { if (!this.bag) return c; const o = outing(c), k = packing.cost(this.bag, this.t, o, c.total); c.carry(k.weight + (out ? k.up : 0), out ? k.down : 0); if (out) { c.kit = k; c.packSay = packing.stops(k); } return c; }
  get drawing() { return this.mode === 'up' ? this.ups : this.mode === 'alt' ? this.alt : this.pts; }
  // Plan B counts once it reaches the bottom
  get backup() { return this.t?.real && this.alt.length > 1 && analyse(this.t, this.alt).complete ? this.alt : null; }
  get plan() { return this.pts.length > 1 ? this.pts : null; }
  // Places to stop and wait beside the line. Tap one to read it again, or somewhere new to add it
  get carried() { return this.pts.length > 1 && this.pts[this.pts.length - 1].z >= this.t.length - 60; }
  get stops() { const k = JSON.stringify([this.pts, this.meets]); if (this.stopMemo?.k !== k) this.stopMemo = { k, all: this.t?.real ? meet.fits(this.pts, this.meets) : [] }; return this.stopMemo.all; }
  meetTap(x, z) {
    const near = this.stops.map(q => ({ q, d: Math.hypot(q.x - x, q.z - z) * this.k })).filter(o => o.d < 24).sort((a, b) => a.d - b.d)[0]; if (near) { this.meetAt = near.q; this.draw(); this.showMeet(); return; }
    const why = meet.refuse(this.pts, this.meets, x, z); if (why) { this.meetAt = null; this.draw(); $('spot').textContent = why; return; } this.meets = [...this.stops, (this.meetAt = { x, z })]; this.meetNone = false; this.draw(); this.showMeet();
  }
  betterMeet() { const q = this.meetAt, b = q && meet.better(this.t, this.pts, this.stops, q, this.partner?.() || ''); if (b) { this.meets = [...this.stops.filter(o => o !== q), (this.meetAt = b)]; } else this.meetNone = q; this.draw(); this.showMeet(); $(b ? 'meetOk' : 'meetOut').focus({ preventScroll: true }); }
  showMeet() { const q = this.meetAt; if (!q) return; $('meet').scrollIntoView({ block: 'nearest' }); const box = $('mapBox'), y = q.z * this.k; if (y > box.scrollTop + box.clientHeight - 40 || y < box.scrollTop + 30) box.scrollTop = Math.max(0, y - box.clientHeight * 0.5); }   // the panel grew, so keep the stop in view
  meetPanel() {
    const q = this.mode === 'stop' && this.stops.includes(this.meetAt) ? this.meetAt : null; $('meet').hidden = !q; if (!q) return; const v = meet.check(this.t, this.pts, this.stops, q, this.partner?.() || ''), n = this.stops.length, none = this.meetNone === q;
    $('meet').dataset.grade = v.good ? 'good' : v.good === false ? 'stop' : 'fair'; $('meetAt').textContent = `Stop ${this.stops.indexOf(q) + 1} of ${n}`; $('meetHead').textContent = v.title; $('meetText').textContent = `${v.text}${none ? " There's nothing better close by. Take it out, or try another part of your line." : ''}`; $('meetGo').hidden = v.good || none;
    $('meetList').replaceChildren(...v.rows.map(r => { const li = document.createElement('li'); li.dataset.ok = r.ok; li.textContent = r.text; return li; }));
  }
  drawMeets(g, X, Z) {
    this.stops.forEach((q, i) => { const x = X(q), y = Z(q), on = this.mode === 'stop' && q === this.meetAt; if (on) { g.beginPath(); g.arc(x, y, 18, 0, 7); g.strokeStyle = '#fff'; g.lineWidth = 7; g.stroke(); g.strokeStyle = INK; g.lineWidth = 3; g.stroke(); } g.beginPath(); g.arc(x, y, 12, 0, 7); g.fillStyle = '#23508f'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.stroke(); g.font = '800 17px "Barlow Condensed",sans-serif'; g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText(i + 1, x, y + 6); });
  }
  setMode(m) { this.mode = m; this.meetAt = null; $('mStop').setAttribute('aria-pressed', m === 'stop'); $('mActs').scrollLeft = 0; $('mLook').setAttribute('aria-pressed', m === 'look'); $('mDraw').setAttribute('aria-pressed', m === 'draw'); $('mAlt').setAttribute('aria-pressed', m === 'alt'); $('mUp').setAttribute('aria-pressed', m === 'up'); this.draw(); }
  tap(x, z) {
    if (this.over) { this.aboveTap(x, z); return; } if (this.card || this.tint) return; if (this.stop) { this.stopTap(x, z); return; } if (this.climbing) return; if (this.site) { this.siteTap(x, z); return; } if (this.fix) { const near = this.fix.all.map(q => ({ q, d: Math.hypot(q.x - x, q.z - z) * this.k })).sort((a, b) => a.d - b.d)[0]; if (near.d < 34) this.pickFix(near.q); return; } if (this.idea) { this.pick = spot(this.t, x, z); this.draw(); return; }
    if (this.mode === 'stop' && !this.you) { this.pick = null; this.meetTap(x, z); return; }
    if (this.mode === 'up' && !this.you) { const at = this.ups.length, mid = oldtrack.between(this.skin, this.ups[at - 1], { x, z }); if (addUp(this.t, this.ups, x, z)) { this.ups.splice(at, 0, ...mid); this.pick = null; } else if (!reached(this.ups)) { $('spot').textContent = 'Tap a little further along your track.'; return; } this.draw(); return; }
    if ((this.mode === 'draw' || this.mode === 'alt') && !this.you) { if (addPoint(this.drawing, x, z, this.t)) this.pick = null; else { $('spot').textContent = 'Lines only go down. Tap below your last point.'; return; } }
    else this.pick = spot(this.t, x, z);
    this.draw();
  }
  paint() {
    const w = this.w = this.base.clientWidth; if (!w) return;
    const k = this.k = w / (this.t.half * 2), h = Math.round(this.t.length * k), d = Math.min(devicePixelRatio || 1, 2);
    for (const c of [this.base, this.top]) { c.width = Math.round(w * d); c.height = Math.round(h * d); c.style.height = h + 'px'; c.getContext('2d').setTransform(d, 0, 0, d, 0, 0); }
    const g = this.base.getContext('2d'), t = this.t, job = ++this.job, nx = this.t.half * 2 / CELL, nz = Math.floor(this.t.length / CELL), o = this.t.half / CELL, px = CELL * k;
    const pic = this.photo && !this.tint && t.real && t.meta.photo ? this.getPhoto(t.meta.id) : null; if (pic && !pic.complete) { pic.onload = () => { if (this.photo) this.paint(); }; }
    const usePic = pic?.complete && pic.naturalWidth;
    g.fillStyle = '#eef3fc'; g.fillRect(0, 0, w, h); g.lineCap = 'round'; const shade = this.tint ? this.tint.shade : this.shade && !this.sky && !this.over && !(this.stop?.run && this.stop.said), near = !!this.tint || !!this.stop?.lay || !!this.stop?.run;
    const D = datum(t), step = 40 / FT, zero = D.h, rows = 24; let j0 = 0; const labels = [];
    // Drawn a strip at a time so the page never locks up
    const strip = () => {
      if (job !== this.job) return; const stop = performance.now() + 12;
      while (j0 < nz && performance.now() < stop) {
        const j1 = Math.min(nz, j0 + rows), img = new ImageData(nx, j1 - j0), thin = new Path2D(), bold = new Path2D();
        for (let j = j0; j < j1; j++) for (let i = 0; i < nx; i++) {
          const a = t.node(i - o, j), b = t.node(i + 1 - o, j), c = t.node(i - o, j + 1), e = t.node(i + 1 - o, j + 1);
          const gx = (b + e - a - c) / (2 * CELL), gz = (c + e - a - b) / (2 * CELL), s = t.slopeOf({ x: gx, z: gz }), l = 1 / Math.hypot(1, gx, gz);
          // Multi-directional Swiss hillshade: warm sunlit ridges + cool alpine-blue shadows
          const key = Math.max(0, Math.min(1, 0.54 + 0.68 * (gx * 0.56 + 0.50 + gz * 0.44) * l));
          const fill = Math.max(0, Math.min(1, 0.52 + 0.48 * (-gx * 0.46 + 0.65 + gz * 0.32) * l));
          const lit = key * 0.72 + fill * 0.28;
          let R = 176 + 78 * lit, G = 194 + 58 * lit, B = 222 + 30 * lit;
          // Canopy density shading so open alpine bowls, skiable glades, and thick timber read at a glance
          const cov = t.cover ? Math.min(1, t.cover((i - o + 0.5) * CELL, (j + 0.5) * CELL)) : 0;
          if (cov > 0.05 && !usePic) {
            const cm = Math.min(1, cov * 1.15) * (shade ? 0.16 : 0.34);
            R = R * (1 - cm) + 128 * cm; G = G * (1 - cm) + 174 * cm; B = B * (1 - cm) + 148 * cm;
          }
          // Exposed Cascade granite cliff shading on walls >47 deg
          if (s > 47 && !usePic) {
            const rm = Math.min(1, (s - 47) / 10) * (shade ? 0.32 : 0.58);
            const rk = 62 + 44 * lit;
            R = R * (1 - rm) + rk * rm; G = G * (1 - rm) + (rk + 5) * rm; B = B * (1 - rm) + (rk + 14) * rm;
          }
          const q = shade ? BAND[band(s)] : ''; if (q) { const m = 0.60; R = R * (1 - m) + parseInt(q.slice(1, 3), 16) * m; G = G * (1 - m) + parseInt(q.slice(3, 5), 16) * m; B = B * (1 - m) + parseInt(q.slice(5, 7), 16) * m; }
          if (usePic && q) { R = parseInt(q.slice(1, 3), 16); G = parseInt(q.slice(3, 5), 16); B = parseInt(q.slice(5, 7), 16); }
          img.data.set([R, G, B, usePic ? (q ? 105 : 0) : 255], ((j - j0) * nx + i) * 4);
          // Contours by marching squares
          const lo = Math.ceil((Math.min(a, b, c, e) - zero) / step), hi = Math.floor((Math.max(a, b, c, e) - zero) / step);
          for (let n = lo; n <= hi; n++) {
            const y = zero + n * step, P = []; const cut = (u, v, x0, z0, x1, z1) => { if ((u < y) !== (v < y)) { const f = (y - u) / (v - u); P.push([(i + x0 + (x1 - x0) * f) * px, (j + z0 + (z1 - z0) * f) * px]); } };
            cut(a, b, 0, 0, 1, 0); cut(b, e, 1, 0, 1, 1); cut(c, e, 0, 1, 1, 1); cut(a, c, 0, 0, 0, 1);
            const path = n % 5 ? thin : bold; for (let m = 0; m + 1 < P.length; m += 2) { path.moveTo(...P[m]); path.lineTo(...P[m + 1]); }
            if (n % 5 === 0 && P.length && (i === Math.round(nx * 0.12) || i === Math.round(nx * 0.86))) labels.push([P[0], Math.round(D.ft + n * 40)]);
          }
        }
        const buf = document.createElement('canvas'); buf.width = nx; buf.height = j1 - j0; buf.getContext('2d').putImageData(img, 0, 0);
        if (usePic) { const m = t.meta; g.drawImage(pic, (m.half - t.half) / 2, (m.pre + j0 * CELL) / 2, t.half, (j1 - j0) * CELL / 2, 0, j0 * px, w, (j1 - j0) * px + 0.6); }
        g.drawImage(buf, 0, j0 * px, w, (j1 - j0) * px + 0.6);
        g.strokeStyle = usePic ? '#ffffff' : '#4b3c33'; g.globalAlpha = near ? 0.62 : 0.34; g.lineWidth = near ? 1 : 0.7; g.stroke(thin); g.globalAlpha = 0.75; g.lineWidth = 1.3; g.stroke(bold); g.globalAlpha = 1;
        j0 = j1;
      }
      if (j0 < nz) { requestAnimationFrame(strip); return; }
      const tw = Math.ceil(t.half / 48); for (let x = -tw; x < tw; x++) for (let z = 0; z <= this.t.length / 48; z++) for (const q of t.tile(x, z)) {
        if (usePic) break;
        const X = (q.x + this.t.half) * k, Z = q.z * k;
        if (t.real) {
          const r = Math.max(0.9, (1.05 + q.h * 0.065) * k);
          g.fillStyle = q.h >= 12 ? '#1c4438' : '#2d5c4e'; g.globalAlpha = near ? 0.24 : q.h >= 12 ? 0.56 : 0.44;
          g.beginPath(); g.arc(X, Z, r, 0, 6.283); g.fill();
          continue;
        }
        g.fillStyle = q.rock ? INK : '#2f5a50'; g.globalAlpha = q.rock ? 0.9 : 0.62; g.beginPath();
        if (q.rock) { g.moveTo(X - 2.4, Z + 2); g.lineTo(X, Z - 2.4); g.lineTo(X + 2.4, Z + 2); } else g.arc(X, Z, Math.max(1.1, k * 2), 0, 7); g.fill();
      }
      g.globalAlpha = 1; g.font = '700 12px "Barlow Condensed",sans-serif'; g.textAlign = 'center'; g.lineWidth = 3.5; g.strokeStyle = '#f3f7ff'; g.fillStyle = '#4b3c33'; let lastY = -99;
      for (const [[x, y], v] of labels.sort((p, q) => p[0][1] - q[0][1])) { if (y - lastY < 46) continue; lastY = y; g.strokeText(v.toLocaleString(), x, y + 4); g.fillText(v.toLocaleString(), x, y + 4); }
      if (t.real) { g.textAlign = 'center'; g.font = '700 14px "Barlow Condensed",sans-serif'; g.lineWidth = 4; for (const [nm, x, z] of t.meta.names) { let Z = z * k; const X = (x + t.half) * k, foot = t.length * k - 7; if (Z < 24 || nm === t.meta.end) continue; const half = g.measureText(nm).width / 2 + 4, c = Math.min(w - half, Math.max(half, X)); if (Math.abs(Z - foot) < 20 && Math.abs(c - (GATE.x + t.half) * k) < half + 8 + t.meta.end.length * 4) Z = foot - 22;   // clear of the name at the bottom
        g.strokeStyle = '#f3f7ff'; g.strokeText(nm, c, Z); g.fillStyle = '#23508f'; g.fillText(nm, c, Z); } }
      this.base.dataset.ready = this.seed;
    };
    delete this.base.dataset.ready; strip(); this.draw();
  }
  draw() {
    if (this.t && !this.stop && !this.tint && !this.what && !this.you && !this.climbing && !(this.past && this.pts.length < 2 && this.ups.length < 2)) this.save?.(this.t, this.pts, this.ups, this.alt, this.meets);
    if (!this.k) return; const g = this.top.getContext('2d'), k = this.k, X = p => (p.x + this.t.half) * k, Z = p => p.z * k;
    g.clearRect(0, 0, this.w, this.t.length * k); g.lineJoin = g.lineCap = 'round';
    const line = (pts, c, w, dash = []) => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(X(p), Z(p)) : g.moveTo(X(p), Z(p))); g.setLineDash(dash); g.strokeStyle = c; g.lineWidth = w; g.stroke(); g.setLineDash([]); };
    const tag = (s, x, y, a = 'left') => { g.font = '700 16px "Barlow Condensed",sans-serif'; g.textAlign = a; g.lineWidth = 4; g.strokeStyle = '#f3f7ff'; g.strokeText(s, x, y); g.fillStyle = INK; g.fillText(s, x, y); };
    if (this.stop) { this.drawStop(g, line, X, Z, tag); this.panel(); return; } if (this.tint) { this.drawTint(g, line, X, Z, tag); this.panel(); return; } if (this.what) { this.drawWhat(g, line, X, Z, tag); this.panel(); return; } if (this.side) { this.drawKeep(g, line, X, Z, tag); this.panel(); return; } if (this.sky) { this.drawSky(g, line, X, Z, tag); this.panel(); return; } if (this.over) { this.drawAbove(g, line, X, Z, tag); this.panel(); return; }
    for (const q of safeSpots(this.t)) { g.beginPath(); g.arc(X(q), Z(q), Math.max(8, RADIUS * k), 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke(); }
    if (this.parts) for (const p of this.parts) { line(p, '#fff', 8.5); line(p, '#d8432a', 5, [0.1, 8]); }
    if (this.past && !this.you) this.drawPast(g, line, X, Z);
    if (this.you?.trail.length > 1 && !this.blind) { line(this.you.trail, '#fff', 4.5); line(this.you.trail, '#3c64ad', 2.5); }
    if (this.skin && !this.idea) { const s = this.skin; line(s, '#fff', 7.5); line(s, '#6f7f9c', 4.5); line(s, '#fff', 1.6); if (this.mode === 'up') { const p = s[Math.floor(s.length * 0.55)], side = X(p) > this.w - 90 ? -1 : 1; tag('Old track', X(p) + 11 * side, Z(p) + 5, side < 0 ? 'right' : 'left'); } }
    if (this.ups.length > 1 && !this.you) { line(this.ups, '#fff', 7); line(this.ups, '#23508f', 3.5, [9, 6]); }
    if (this.ups.length && !this.you) { const q = this.ups[this.ups.length - 1]; g.beginPath(); g.arc(X(q), Math.min(this.t.length * k - 9, Math.max(8, Z(q))), 7, 0, 7); g.fillStyle = '#23508f'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); }
    if (this.alt.length > 1 && !this.you && !this.idea) { line(this.alt, '#fff', 8); line(this.alt, INK, 4, [1, 8]); const q = this.alt[this.alt.length - 1]; if (this.mode === 'alt') { g.beginPath(); g.arc(X(q), Z(q), 6, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke(); } }
    if (this.pts.length > 1) { line(this.pts, '#fff', 8); line(this.pts, INK, 4); }
    const under = this.under;
    this.pts.forEach((p, i) => { g.beginPath(); g.arc(X(p), Math.max(8, Z(p)), i ? 5.5 : 7, 0, 7); g.fillStyle = i ? '#f4c430' : INK; g.fill(); g.lineWidth = 2; g.strokeStyle = i ? INK : '#fff'; g.stroke(); });
    if (this.idea) { line(this.idea, '#fff', 10); line(this.idea, INK, 7.5); line(this.idea, '#f4c430', 4); }
    if (this.alt.length > 1 && this.pts.length > 1 && !this.you && !this.idea) for (const [who, a, b] of [['A', this.pts, this.alt], ['B', this.alt, this.pts]]) { const m = a[Math.floor(a.length / 2)], o = b.reduce((p, q) => (Math.abs(q.z - m.z) < Math.abs(p.z - m.z) ? q : p)), s = m.x > o.x || m.x === o.x && who === 'A' ? 1 : -1; tag(who, Math.max(16, Math.min(this.w - 16, X(m) + 13 * s)), Z(m) + 5, s < 0 ? 'right' : 'left'); }
    if (this.bearings && this.mode !== 'up' && this.mode !== 'alt' && !this.idea) this.drawLegs(g, line, X, Z); else if (under) this.drawBelow(g, under, line, X, Z, tag);
    if (this.t.rope) { const y = this.t.rope * k, gap = GATE_HALF * k; g.fillStyle = '#ffffff99'; g.fillRect(X({ x: -LANE }), 0, LANE * 2 * k, (this.t.rope - 6) * k); for (const [c, dash] of [[INK, []], ['#f4c430', [7, 7]]]) { g.beginPath(); g.moveTo(0, y); g.lineTo(X({ x: 0 }) - gap, y); g.moveTo(X({ x: 0 }) + gap, y); g.lineTo(this.w, y); g.setLineDash(dash); g.strokeStyle = c; g.lineWidth = 3.5; g.stroke(); } g.setLineDash([]); tag('Gate', X({ x: 0 }), y + 20, 'center'); }
    tag(this.t.real ? 'Top' : 'Start', X(GATE) + 13, Math.max(16, Z(GATE) + 5)); tag(this.t.real ? this.t.meta.end : 'Road', X(GATE), this.t.length * k - 7, 'center');
    if (this.t.chute) { const c = this.t.chute; tag('Couloir', X(c) + (c.x > 0 ? -18 : 18) * k - (c.x > 0 ? 6 : -6), Z(c) + 6, c.x > 0 ? 'right' : 'left'); g.setLineDash([3, 6]); g.strokeStyle = INK; g.lineWidth = 2.5; for (const s of [-1, 1]) { g.beginPath(); for (let i = 0; i <= 12; i++) { const f = i / 12, x = c.x + c.bend * Math.sin(f * Math.PI) + s * 11; g[i ? 'lineTo' : 'moveTo'](X({ x }), (c.z + c.len * f) * k); } g.stroke(); } g.setLineDash([]); }
    for (const q of this.t.pillows) { const x = X(q), y = Z(q); g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = 2; for (let i = 0; i < q.rows; i++) { g.beginPath(); g.ellipse(x, y + (i + 0.5) * 9 * k, 8 * k, 4 * k, 0, 0, 7); g.fill(); g.stroke(); } tag('Pillows', x + 11 * k + 4, y + q.rows * 4.5 * k + 5); }
    for (const q of this.pits?.get(this.seed) || []) { const x = X(q), y = Z(q), s = q.broke ? String(q.n) : '30+'; g.fillStyle = q.broke && q.n <= 20 ? '#d8432a' : '#fff'; g.strokeStyle = INK; g.lineWidth = 2.5; g.beginPath(); g.rect(x - 14, y - 11, 28, 22); g.fill(); g.stroke(); g.font = '700 14px "Barlow Condensed",sans-serif'; g.textAlign = 'center'; g.fillStyle = q.broke && q.n <= 20 ? '#fff' : INK; g.fillText(s, x, y + 5); }
    for (const q of this.seen?.get(this.seed) || []) this.sighting(g, q, X(q), Z(q), tag);
    for (const q of this.flags || []) if (q.line === this.t.meta?.id && q.aspect) this.flag(g, q, X(q), Z(q), tag);
    if (this.idea) for (const [who, a, b] of [['Robin', this.idea, this.pts], ['You', this.pts, this.idea]]) { const m = a[Math.floor(a.length / 2)], o = b.reduce((p, q) => (Math.abs(q.z - m.z) < Math.abs(p.z - m.z) ? q : p)), s = m.x > o.x ? 1 : -1, x = X(m) + 13 * s; tag(who, Math.max(44, Math.min(this.w - 44, x)), Z(m) + 5, s < 0 ? 'right' : 'left'); }
    if (this.site?.want) {
      const { want: q, at: s } = this.site, ring = (x, y, c, r) => { for (const [k, w] of [['#fff', 7], [c, 3.5]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.strokeStyle = k; g.lineWidth = w; g.stroke(); } }, away = X(q) > this.w - 110 ? -1 : 1; if (s) line([q, s], INK, 2.5, [2, 7]); ring(X(q), Z(q), INK, 15); tag('This slope', X(q) + 22 * away, Z(q) + 5, away < 0 ? 'right' : 'left');
      if (s) { const x = X(s), y = Z(s), c = s.stop ? '#d8432a' : { good: '#cfe8c8', fair: '#f4c430', poor: '#fff' }[s.grade], side = x > this.w - 70 ? -1 : 1, under = Math.abs(x - X(q)) < 90 && Math.abs(y - Z(q)) < 24; g.beginPath(); g.rect(x - 10, y - 10, 20, 20); g.fillStyle = c; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke(); if (under) tag('Dig', x, y + 28, 'center'); else tag('Dig', x + 16 * side, y + 5, side < 0 ? 'right' : 'left'); }
    }
    if (!this.idea && !this.site) this.drawMeets(g, X, Z); if (this.fix) this.drawFix(g, line, X, Z);
    if (this.pick) { const x = X(this.pick), y = Z(this.pick); g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.arc(x, y, 12, 0, 7); g.stroke(); g.strokeStyle = '#d8432a'; g.lineWidth = 3; g.stroke(); }
    if (this.climbing) { const q = this.climbing.pos; g.beginPath(); g.arc(X(q), Math.max(10, Z(q)), 10, 0, 7); g.fillStyle = '#d8432a'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); }
    if (this.you && !this.blind) { g.save(); g.translate(X(this.you), Z(this.you)); g.rotate(-this.you.heading); g.beginPath(); g.moveTo(0, 13); g.lineTo(-8, -8); g.lineTo(0, -4); g.lineTo(8, -8); g.closePath(); g.fillStyle = '#d8432a'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); g.restore(); }
    this.panel(); this.changed?.();
  }
  // What a slide on each suspect stretch would run into, for the line in hand. Worked out once until the line changes
  get under() {
    const pts = this.mode === 'alt' && this.alt.length > 1 ? this.alt : this.pts; if (pts.length < 2 || this.you || this.climbing || this.site || this.stop || this.tint || this.card || this.idea || this.mode === 'up' || this.mode === 'stop' || this.past && !this.past.on) return null;
    const key = JSON.stringify(pts), u = this.underMemo; if (u?.t === this.t && u.key === key) return u.all; const all = below(this.t, pts); this.underMemo = { t: this.t, key, all }; return all;
  }
  // A dotted trail down the fall line from each one, a badge where it ends, and the word beside it when there is room
  drawBelow(g, all, line, X, Z, tag) {
    const on = [], words = []; for (const q of all) { line(q.path, '#fff', 5); line(q.path, '#d8432a', 2.5, [1, 6]); }
    for (const q of all) {
      const x = Math.max(14, Math.min(this.w - 14, X(q))), y = Z(q), bad = q.kind !== 'open', p = a => a.forEach(([u, v], i) => g[i ? 'lineTo' : 'moveTo'](x + u, y + v)); if (on.some(o => Math.hypot(o.x - x, o.y - y) < 24)) continue;
      on.push({ x, y, name: BELOW[q.kind], side: x < 90 ? 1 : x > this.w - 90 || x < X(q.from) ? -1 : 1 }); g.beginPath(); g.arc(x, y, 12, 0, 7); g.fillStyle = bad ? '#d8432a' : '#fff'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke(); g.strokeStyle = g.fillStyle = bad ? '#fff' : INK; g.beginPath();
      if (q.kind === 'trees') { p([[0, -8], [6, 3], [-6, 3]]); g.closePath(); g.fill(); g.beginPath(); p([[0, 3], [0, 7]]); } else if (q.kind === 'gully') p([[-7, -5], [-1, 5], [1, 5], [7, -5]]); else if (q.kind === 'cliff') p([[-7, -5], [0, -5], [0, 5], [7, 5]]); else { p([[0, -6], [-6, 5]]); p([[0, -6], [0, 6]]); p([[0, -6], [6, 5]]); } g.stroke();
    }
    for (const o of on) { const x0 = o.side > 0 ? o.x + 15 : o.x - 79, free = b => b.x + 12 < x0 || b.x - 12 > x0 + 64 || Math.abs(b.y - o.y) > 21; if (on.every(b => b === o || free(b)) && words.every(w => Math.abs(w.y - o.y) > 18 || Math.abs(w.x0 - x0) > 64)) { words.push({ x0, y: o.y }); tag(o.name, o.x + 17 * o.side, o.y + 5, o.side < 0 ? 'right' : 'left'); } }
  }
  // What you noticed through the binoculars: a small eye where it was
  sighting(g, q, x, y, tag) { y = Math.max(16, y); const s = x > this.w - 110 || y < 34 && x > 100 && Math.abs(x - this.w / 2) < 100 && x < this.w / 2 ? -1 : 1; if (s > 0 && y < 34 && Math.abs(x - this.w / 2) < 60) y = 38; g.fillStyle = q.kind === 'sun' || q.kind === 'tracks' ? '#fff' : '#f4c430'; g.strokeStyle = INK; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x - 13, y); g.quadraticCurveTo(x, y - 14, x + 13, y); g.quadraticCurveTo(x, y + 14, x - 13, y); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.arc(x, y, 3.8, 0, 7); g.fillStyle = INK; g.fill(); tag(q.name, x + 18 * s, y + 5, s < 0 ? 'right' : 'left'); }
  // What you noticed the day before, planted where you noticed it. Red for a warning
  flag(g, q, x, y, tag) {
    const s = x > this.w - 110 ? -1 : 1; g.lineWidth = 3; g.strokeStyle = INK; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 26); g.stroke(); g.beginPath(); g.moveTo(x, y - 27); g.lineTo(x + 19 * s, y - 20); g.lineTo(x, y - 12); g.closePath(); g.fillStyle = warns(q) ? '#d8432a' : '#fff'; g.fill(); g.lineWidth = 2; g.stroke(); tag(flagText(q), x + 24 * s, y - 14, s < 0 ? 'right' : 'left');
  }
  // Caution tape where it was suspect, a cross where it let go
  drawPast(g, line, X, Z) {
    const o = this.past; for (const p of [o.up, o.down]) if (p.length > 1) { line(p, '#fff', 6.5); line(p, '#4a6490', 3); }
    for (const p of o.parts) { line(p, '#fff', 12); line(p, INK, 8.5); g.lineCap = 'butt'; line(p, '#f4c430', 8.5, [6, 6]); g.lineCap = 'round'; }
    if (o.slid) { const x = X(o.slid), y = Z(o.slid); g.beginPath(); g.arc(x, y, 13, 0, 7); g.fillStyle = '#d8432a'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); g.beginPath(); for (const s of [-1, 1]) { g.moveTo(x - 5, y - 5 * s); g.lineTo(x + 5, y + 5 * s); } g.stroke(); }
  }
  pastPanel() {
    const o = this.past, show = !!o && !this.you && !this.climbing && !this.site && !this.card; $('past').hidden = !show; if (!show) return; $('pastGo').hidden = o.on;
    if (!o.on) { $('pastText').textContent = lookText(o); $('pastTitle').textContent = o.title; return; }
    const up = this.ups.length > 1 ? this.ups : [], down = this.plan || [], both = up.length + down.length, m = exposure(this.t, down).metres + exposure(this.t, up, 170).metres; $('pastTitle').textContent = 'This time'; $('pastText').textContent = !both ? 'Draw around the striped parts.' : (better(o.metres, m) || 'No suspect slope to compare last time.') + (down.length && this.pts[this.pts.length - 1].z < this.t.length - 60 ? ' Carry it to the bottom.' : '');
  }
  // The second row of tools slides sideways on a phone. It fades at the edge while there is more to see
  fade() { const e = $('mActs'); requestAnimationFrame(() => e.classList.toggle('more', e.scrollWidth - e.clientWidth - e.scrollLeft > 6)); }
  panel() {
    if (this.mode === 'stop' && !this.carried) { this.setMode('look'); return; } this.stopPanel(); this.tintPanel(); this.whatPanel(); this.keepPanel(); this.skyPanel(); this.abovePanel(); this.meetPanel(); this.pastPanel(); this.sitePanel(); this.fade(); $('lineBelow').textContent = belowText(this.under || []);
    const n = v => Math.round(v).toLocaleString(), p = this.pick, on = this.pts.length > 1, el = $('spot');
    const real = this.t.real, up = reached(this.ups), busy = !!this.climbing || !!this.idea || !!this.site || !!this.stop || !!this.tint || !!this.card;
    $('mapEnd').textContent = this.you ? 'Keep skiing' : up ? 'Start the climb' : on ? (real ? 'Skip the climb' : 'Ski this line') : real ? 'Ski without a plan' : 'Duck the gate';
    for (const id of ['mLook', 'mDraw', 'mUndo', 'mUp']) $(id).hidden = !!this.you || busy || (id === 'mUp' && !real); $('mAlt').hidden = !!this.you || busy || !real || !(on || this.alt.length > 1); $('mStop').hidden = !!this.you || busy || !real || !this.carried; $('mStop').textContent = this.stops.length ? `Stops: ${this.stops.length}` : 'Plan stops'; $('mUndo').hidden ||= this.mode === 'stop' || this.mode === 'look' && this.pts.length < 2; $('mAuto').hidden = this.mode !== 'up' || !!this.you || busy; $('mPhoto').hidden = !real; $('mPit').hidden = busy || this.blind; $('mGlass').hidden = !real || !!this.you || busy; $('glassGo').hidden = !!this.seen?.has(this.seed); $('mWind').hidden = !real || !!this.you || busy; $('mShade').hidden = !!this.sky || !!this.over; $('mAbove').hidden = !real || !!this.you || busy || !!document.body.dataset.guide || !on && this.ups.length < 2; $('mSun').hidden = !!this.you || busy || !this.hillOf || !sunmap.sunny(this.t); $('mKeep').hidden = !real || !!this.you || busy || !!this.past || !!document.body.dataset.guide || !on && this.kept.all.length < 2; $('mKeep').textContent = this.kept.all.length > 1 ? `Line ${this.kept.at + 1} of ${this.kept.all.length}` : 'Compare lines'; $('mGpx').hidden = !real || !!this.you || busy; $('trk').hidden = !this.parts || !!this.you || busy || this.mode !== 'look'; $('mapEnd').hidden = $('mapBack').hidden = busy; $('mapQuick').hidden = busy || !!this.you || !up || !real; this.times(up && real && !this.you && !busy && !document.body.dataset.guide);
    $('mFor').hidden = !real || !!this.you || busy || !!this.friend || !!document.body.dataset.guide; this.friendPanel(real && !this.you && !busy && !document.body.dataset.guide); this.fixPanel(); this.cloudPanel(busy || up && this.mode === 'up'); $('oldBox').hidden = true; $('mUndo').disabled = this.drawing.length < 2; if (this.climbing || this.site || this.stop || this.tint || this.card) { $('lineBox').hidden = true; if (this.site || this.stop || this.tint || this.card) el.textContent = ''; return; }
    if (this.fix) el.textContent = ''; else if (!p && this.blind) el.textContent = `You are in the cloud at ${n(Math.round(this.you.ft / 10) * 10)} ft. The map can't say where. Leg ${this.you.leg + 1}: ${bearing.legText(this.you.legs[this.you.leg], this.you.leg === this.you.legs.length - 1)}.`;
    else if (p) { el.replaceChildren(); const b = document.createElement('b'); b.textContent = `${this.you && p.x === this.you.x ? 'You are on ' : ''}${Math.round(p.slope)}°, facing ${p.aspect}`; const s = document.createElement('span'); s.textContent = ` at ${n(p.ft)} ft. ${p.wet ? 'Steep, and the sun has soaked it. Suspect.' : p.old ? `Steep enough, and ${weekday(this.t.old.day)}'s wind loaded it. Suspect.` : p.suspect ? 'Steep enough and on the loaded side. Suspect.' : p.slope < 27 ? 'Too gentle to slide by itself. Check what is above.' : p.slope < 30 ? 'Just under slide angle.' : p.slope > 50 ? 'Cliff.' : p.cover > 0.55 ? 'Slide angle, but in thick trees.' : 'Slide angle, but on the scoured side.'}`; if (p.sun != null) s.textContent += this.you && p.x === this.you.x ? ` ${SURFACE[this.t.snow(p.x, p.z)]}.` : p.sun ? ` ${p.sun} ${p.sun === 1 ? 'hour' : 'hours'} of sun on it by ${clock(this.t.hour)}.` : ` No sun on it yet at ${clock(this.t.hour)}.`; el.append(b, s); }
    else if (this.mode === 'stop') el.textContent = this.meetAt ? '' : this.stops.length ? this.stops.length < meet.MAX ? 'Tap a stop to read it, or add another beside your line.' : 'Tap a stop to read it, or to take it out.' : `Tap beside your line where you'd stop${this.partner?.() ? ` and wait for ${this.partner()}` : ' and look again'}. Up to four.`;
    else if (this.mode === 'alt') el.textContent = this.alt.length > 1 ? this.backup ? up ? 'Plan B is ready. You choose at the top.' : 'Plan B is ready. Draw a way up too: you choose at the top.' : 'Carry plan B to the bottom.' : 'Draw a mellower line, in case the climb changes your mind.';
    else if (this.idea) el.textContent = 'Tap either line to read the slope.';
    else el.textContent = this.mode === 'draw' ? on ? '' : 'Tap down the map to draw your line from the top.' : this.mode === 'up' ? reached(this.ups) ? '' : this.ups.length > 1 ? 'Keep going to the top.' : 'Tap your way up from the bottom, or start from a suggested track. It knows about effort, not avalanches.' : this.past && !this.you && !this.past.on ? '' : 'Tap anywhere to read the slope.';
    const box = !this.you && !busy && (this.mode === 'up' || this.mode === 'look' && !on) && this.skin; $('oldBox').hidden = !box; if (box) { const u = this.ups.length > 1 ? this.upSaid : null; $('oldText').textContent = oldtrack.mapText(this.skinUp, u, this.covered); $('oldNote').textContent = oldtrack.NOTE; $('oldGo').hidden = !!u?.done && oldtrack.share(u) > 0.95; }
    const climb = this.mode === 'up' && this.ups.length > 1; $('lineBox').hidden = !(on || climb) || !!this.you || !!this.idea || this.mode === 'stop'; if (!(on || climb) || this.you || this.idea || this.mode === 'stop') return;
    if (this.mode !== 'draw' && this.mode !== 'alt' && this.ups.length > 1 && (climb || !on)) { this.upPanel(); return; }
    const a = analyse(this.t, this.mode === 'alt' && this.alt.length > 1 ? this.alt : this.pts), c = $('profile'), w = c.clientWidth || 300, h = 60, d = Math.min(devicePixelRatio || 1, 2); c.width = w * d; c.height = h * d; const g = c.getContext('2d'); g.scale(d, d);
    const hi = a.samples[0].ft, lo = Math.min(...a.samples.map(s => s.ft)), y = s => 11 + (hi - s.ft) / Math.max(1, hi - lo) * (h - 21), bw = w / a.samples.length;
    a.samples.forEach((s, i) => { g.fillStyle = BAND[band(s.slope)] || '#b9cae6'; g.fillRect(i * bw, y(s), bw + 0.6, h - y(s)); if (s.suspect) { g.fillStyle = INK; g.fillRect(i * bw, h - 6, bw + 0.6, 6); } });
    // Tiny evergreen silhouettes along the profile crest wherever the line passes through timber
    g.fillStyle = '#1f4d3d'; let lastTx = -9;
    a.samples.forEach((s, i) => {
      if (!(s.cover > 0.14)) return;
      const x = (i + 0.5) * bw, gap = Math.max(4.5, 10 - s.cover * 6);
      if (x - lastTx < gap) return; lastTx = x;
      const py = y(s), th = 5 + Math.min(1, s.cover) * 5, tw = 2.6 + Math.min(1, s.cover) * 1.4;
      g.beginPath(); g.moveTo(x, py - th); g.lineTo(x - tw, py); g.lineTo(x + tw, py); g.closePath(); g.fill();
    });
    g.beginPath(); a.samples.forEach((s, i) => g[i ? 'lineTo' : 'moveTo']((i + 0.5) * bw, y(s))); g.strokeStyle = INK; g.lineWidth = 1.6; g.stroke();
    $('lineSum').textContent = `${this.mode === 'alt' && this.alt.length > 1 ? 'Plan B. ' : ''}Steepest ${Math.round(a.max)}°. ${n(a.steep * FT)} ft on 30° or more, ${n(a.suspect * FT)} ft of it suspect. Drops ${n(a.drop)} ft.${a.complete || this.mode === 'alt' ? '' : ' Carry it to the bottom for the plan bonus.'}`;
  }
  // The way up, worked out once for as long as nothing about it changes. A climb gets its own copy, because it writes on it
  get upSaid() { const u = this.upMemo; if (u && u.t === this.t && u.pace === this.legs && u.key === JSON.stringify([this.ups, this.snowKey])) return u.up; const up = analyseUp(this.t, this.ups, this.legs, this.snow); this.upMemo = { t: this.t, pace: this.legs, key: JSON.stringify([this.ups, this.snowKey]), up }; return up; }
  // New snow to break trail through, and whether there is someone to swap leads with
  get snow() { return this.t.real ? { inches: trail.depth(this.t.dayInfo, this.t.corn), crew: this.partner?.() && !this.friend ? 2 : 1, old: this.skin } : null; }
  get snowKey() { const s = this.snow; return s && [s.inches, s.crew, !!s.old]; }
  // Cloud down on the run: your line as legs to ski by compass and altimeter. Chosen for this visit to the day only
  get cloudy() { return this.cloud === this.seed && !!this.t?.real && bearing.socked(this.t.weather); }
  get bearings() { if (this.blind && this.you.legs) return this.fix ? null : this.you.legs; if (!this.cloudy || !this.carried) return null; const key = JSON.stringify(this.pts), m = this.legMemo; if (m?.t !== this.t || m.key !== key) this.legMemo = { t: this.t, key, all: bearing.legs(this.t, this.pts) }; return this.legMemo.all; }
  cloudPanel(busy) {
    const show = this.t.real && !busy && !this.you && this.carried && bearing.socked(this.t.weather) && (this.mode === 'look' || this.mode === 'draw') && !(this.past && !this.past.on) && !document.body.dataset.guide, all = show && this.bearings; $('cloudBox').hidden = !show; if (!show) return;
    $('cloudText').textContent = all ? bearing.PLAN : bearing.ASK; $('cloudGo').textContent = all ? 'Thin the cloud out' : 'Plan bearings'; $('cloudNote').hidden = $('cloudList').hidden = !all;
    $('cloudList').replaceChildren(...(all || []).map((q, i) => { const li = document.createElement('li'), b = document.createElement('b'), w = bearing.legWarn(q); b.textContent = bearing.degrees(q.deg); li.append(b, ` ${bearing.legText(q, i === all.length - 1).slice(5)}`); if (w) { const s = document.createElement('small'); s.textContent = w; li.append(s); } return li; }));
  }
  // Where am I? Stopped in the cloud, a few places on the map that fit. Tap one to compare, then ski from it, or go back up your tracks
  startFix() { if (!this.blind || !this.you.ask) return; const { p, sure, ft } = this.you.ask, all = refix.places(this.t, p, sure); this.fix = { all, at: null, sure, p, say: refix.intro(all.length, all.find(q => q.me).tell, ft, sure) }; this.pick = null; this.draw(); const zs = all.map(q => q.z * this.k); $('mapBox').scrollTop = Math.max(0, (Math.min(...zs) + Math.max(...zs)) / 2 - $('mapBox').clientHeight * 0.45); $('fixBox').scrollIntoView({ block: 'nearest' }); $('fixRows').firstChild.focus({ preventScroll: true }); }
  pickFix(q) { this.fix.at = q; this.fix.legs = refix.again(this.t, this.pts, q); this.draw(); }
  fixPanel() {
    const f = this.fix, can = this.blind && !!this.you.ask; $('fixBox').hidden = !can; if (!can) return; $('fixHead').textContent = f ? f.say.head : 'Not sure where you are?'; $('fixUnder').hidden = $('fixRows').hidden = $('fixBack').hidden = !f; $('fixGo').hidden = !!f && !f.at; $('fixNo').hidden = !f; $('fixGo').classList.toggle('main', !!f); $('mapEnd').hidden = $('mapBack').hidden = !!f; $('fixGo').textContent = f ? `I'm at ${f.at?.name}` : 'Work it out';
    if (!f) { $('fixText').textContent = 'Stop here. Your altitude and the slope under your skis leave only a few places on the map.'; return; }
    $('fixUnder').textContent = `Under your skis: ${f.say.under}`; $('fixText').textContent = f.at ? refix.legSay(f.legs[0], f.at.name) : f.say.ask; $('fixBack').textContent = refix.backText(this.t, f.p, f.sure);
    const box = $('fixRows'); if (box.childElementCount !== f.all.length || box.dataset.seed !== f.say.under) { box.dataset.seed = f.say.under; box.replaceChildren(...f.all.map(q => { const b = document.createElement('button'), n = document.createElement('b'); b.type = 'button'; n.textContent = q.name; b.append(n, refix.tellText(q.tell, f.sure)); b.onclick = () => this.pickFix(q); return b; })); }
    f.all.forEach((q, i) => box.children[i].setAttribute('aria-pressed', q === f.at));
  }
  drawFix(g, line, X, Z) {
    const f = this.fix; if (f.at) for (const q of f.legs) { line([q.from, q.to], '#fff', 6); line([q.from, q.to], '#23508f', 3); }
    for (const q of f.all) { const on = q === f.at, r = on ? 16 : 13; g.beginPath(); g.arc(X(q), Z(q), r, 0, 7); g.fillStyle = on ? '#f4c430' : '#fff'; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke(); g.font = '800 18px "Barlow Condensed",sans-serif'; g.textAlign = 'center'; g.fillStyle = INK; g.fillText(q.name, X(q), Z(q) + 6); }
  }
  drawLegs(g, line, X, Z) {
    const all = this.bearings; for (const q of all) { line([q.from, q.to], '#fff', 6); line([q.from, q.to], '#23508f', 3); }
    all.forEach((q, i) => { const a = { x: (q.from.x + q.to.x) / 2, z: (q.from.z + q.to.z) / 2 }, s = bearing.degrees(q.deg); g.font = '800 17px "Barlow Condensed",sans-serif'; const w = g.measureText(`${i + 1}  ${s}`).width + 16, x = Math.max(w / 2 + 3, Math.min(this.w - w / 2 - 3, X(a) + (X(a) > this.w / 2 ? -1 : 1) * (w / 2 + 12))), y = Z(a); g.beginPath(); g.roundRect(x - w / 2, y - 13, w, 26, 8); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke(); g.fillStyle = INK; g.textAlign = 'center'; g.fillText(`${i + 1}  ${s}`, x, y + 6); });
    for (const q of all.slice(0, -1)) { g.beginPath(); g.arc(X(q.to), Z(q.to), 6, 0, 7); g.fillStyle = '#f4c430'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke(); }
  }
  // An old skin track, on some mornings with trail to break. Worked out once a day and run
  get skin() { if (!this.t?.real || this.noSkin?.()) return null; if (this.skinMemo?.t !== this.t) { const m = this.skinMemo = { t: this.t, pts: null, work: oldtrack.laying(this.t, !!window.__skin) }, go = () => { if (this.skinMemo !== m || !m.work) return; this.laySkin(1); if (m.work) setTimeout(go, 16); else if (m.pts && this.t === m.t) this.draw(); }; setTimeout(go, 50); } return this.skinMemo.pts; }
  // A few steps of the search at a time, or all that is left before the climb starts
  laySkin(steps = 1e9) { const m = this.skinMemo; for (; m?.work && steps > 0; steps--) { const s = m.work.next(); if (s.done) { m.pts = s.value; m.work = null; } } }
  get skinUp() { const m = this.skinMemo, key = `${this.legs}|${this.snowKey}`; if (m.key !== key) { m.key = key; m.up = analyseUp(this.t, m.pts, this.legs, this.snow); } return m.up; }
  upPanel() {
    const n = v => Math.round(v).toLocaleString(), a = this.upSaid, c = $('profile'), w = c.clientWidth || 300, h = 60, d = Math.min(devicePixelRatio || 1, 2), m = this.t.meta;
    c.width = w * d; c.height = h * d; const g = c.getContext('2d'); g.scale(d, d); const hs = a.samples.map(s => s.h), lo = Math.min(...hs), hi = Math.max(...hs), bw = w / hs.length;
    const py = s => 11 + (hi - s.h) / Math.max(1, hi - lo) * (h - 21);
    a.samples.forEach((s, i) => { const y = py(s); g.fillStyle = BAND[band(s.slope)] || '#b9cae6'; g.fillRect(i * bw, y, bw + 0.6, h - y); if (s.exposed || s.suspect) { g.fillStyle = INK; g.fillRect(i * bw, h - 6, bw + 0.6, 6); } });
    g.fillStyle = '#1f4d3d'; let lastTx = -9;
    a.samples.forEach((s, i) => {
      const cov = this.t.cover ? this.t.cover(s.x, s.z) : 0; if (!(cov > 0.14)) return;
      const x = (i + 0.5) * bw, gap = Math.max(4.5, 10 - cov * 6);
      if (x - lastTx < gap) return; lastTx = x;
      const y = py(s), th = 5 + Math.min(1, cov) * 5, tw = 2.6 + Math.min(1, cov) * 1.4;
      g.beginPath(); g.moveTo(x, y - th); g.lineTo(x - tw, y); g.lineTo(x + tw, y); g.closePath(); g.fill();
    });
    g.beginPath(); a.samples.forEach((s, i) => g[i ? 'lineTo' : 'moveTo']((i + 0.5) * bw, py(s))); g.strokeStyle = INK; g.lineWidth = 1.6; g.stroke();
    const all = Math.round(a.hours * 60) + USUAL.car + USUAL.top, H = Math.floor(all / 60), M = all % 60;
    $('lineSum').textContent = `From ${m.car}${m.walk ? `, ${m.walk} miles in` : ''}: climbs ${n(a.gain * FT)} ft${this.covered ? '. You guess how long' : ` in about ${H} h ${M} min, with the changeovers`}. ${n(a.exposed * FT)} ft on or under suspect slopes.${a.tooSteep > 30 ? ` ${n(a.tooSteep * FT)} ft is too steep to skin well.` : ''}${this.covered ? '' : trail.planText(a.trail, this.partner?.())}`;
  }
  getPhoto(id) { this.pics ||= {}; if (!this.pics[id]) { const p = this.pics[id] = new Image(); p.src = `data/lines/${id}.jpg`; } return this.pics[id]; }
  // Robin's line beside yours, until you have settled on one
  ask(line) { this.setMode('look'); this.idea = line; this.pick = null; this.draw(); }
  get upDone() { return this.t?.real && reached(this.ups); }
  newClimb() { if (this.skin === null) this.laySkin(); const c = new Climb(this.t, analyseUp(this.t, this.ups, this.legs, this.snow), 1, this.leave); this.shoulder(c, true); c.turnBy(this.turn); if (this.told && this.canTell) { const all = this.talkNow(outing(c)), said = this.told.filter(k => all.some(l => l.key === k)); c.told = { lines: all, said }; c.recall = tell.bring(all, said, c); } if (this.skin) c.up.skin = { pts: this.skin, exposed: this.skinUp.exposed }; return (this.lastClimb = c); }
  // Guess the climb first, if you asked for it in the settings. Until you have, every time that depends on the climb stays covered
  get covered() { return !!this.guessing && !!this.t?.real && !this.you && this.guess?.seed !== this.seed; }
  longPanel() {
    const ask = this.covered, u = this.upSaid, w = this.t.meta.walk || 0, g = !ask && this.guessing && this.guess?.said ? this.guess : null; $('long').hidden = !ask; $('longSaid').hidden = !g; $('times').classList.toggle('asking', ask);
    if (ask) $('longAsk').textContent = howlong.askText(u, w, this.snowSay?.(this.t.dayInfo)) + trail.askText(u.trail); if (!g) return;
    const v = howlong.judge(g.said, u); g.was = v.was; $('longTitle').textContent = v.title; $('longText').textContent = v.text; $('longSaid').dataset.good = v.good; $('longNote').textContent = howlong.DEEP;
    $('longSum').replaceChildren(...[...howlong.parts(u, w, this.legs || 1), { name: 'Car to top', min: v.was, note: '' }].map(p => { const d = document.createElement('div'), a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = p.name; if (p.note) { const s = document.createElement('small'); s.textContent = p.note; a.append(' ', s); } b.textContent = howlong.span(p.min); d.append(a, b); return d; }));
  }
  // When you leave the car, and the time you'd turn around whatever happens. Kept until you change the day or the run
  times(on) {
    $('times').hidden = !on; if (!on) return; this.longPanel(); const both = this.pts.length > 1 && analyse(this.t, this.pts).complete, c = this.shoulder(new Climb(this.t, this.upSaid, 1, this.leave)), o = this.day = outing(c), fixed = !!this.t.hour, v = planSay(o, this.turn, fixed), fits = TURNS.filter(h => h > c.from), key = fits.join();
    $('leaveBox').hidden = fixed; $('tLeave').value = this.leave; if ($('tTurn').dataset.key !== key) { $('tTurn').dataset.key = key; $('tTurn').replaceChildren(new Option('No set time', 0), ...fits.map(h => new Option(clock(h), h))); } $('tTurn').value = fits.includes(this.turn) ? this.turn : 0; if (!fits.includes(this.turn)) this.turn = 0; $('timeSay').textContent = v.text; $('timeSay').dataset.bad = v.bad; $('timeSay').hidden = this.covered;
    $('packGo').hidden = this.covered || !!this.noSkin?.(); $('packGo').textContent = this.bag ? `Packed: ${+packing.pounds(this.bag).toFixed(2)} lb` : 'Pack for the day'; this.tellPanel(this.canTell);
    const n = this.note, ok = both && sameplan(n, this.t, o, this.pts, this.backup); $('wordGo').hidden = !both || this.covered; $('wordGo').dataset.old = !!n && !ok; $('wordGo').textContent = !n ? 'Leave word at home' : ok ? `Word left: worry after ${clock(n.by)}` : 'Your plan changed. Update the note';
  }
  // Walk the track on the map, in fast time. Stops where there is something to decide. `hike` can be a climb already under way
  climb(done, hike = this.newClimb()) {
    const S = hike.S, me = hike.skiers[0], sec = Math.min(14, 5 + S.length * 0.03), here = () => S[Math.floor(me.i)]; let last = 0, asked = null; if (hike.leads) hike.leads.auto = true; const day = outing(hike), c = this.climbing = { pos: here() }; this.pick = null; this.setMode('look'); $('spot').textContent = '';
    const back = hike.recall; let heard = '';
    const show = () => { c.pos = here(); const box = $('mapBox'); if (back && !heard && hike.fate == null && me.i >= back.at) heard = ` Robin: "${back.text(hike)}"`; $('spot').textContent = `${hike.time}, ${Math.round(c.pos.ft).toLocaleString()} ft. ${leftText(day, hike.hour)}.${heard && hike.fate == null && me.i < back.at + hike.last * 0.25 ? heard : ''}`; this.draw(); return box; }, finish = () => { this.climbing = null; $('choice').hidden = true; done(hike.over, hike.result); };
    const ask = e => { asked = e; $('choice').hidden = false; $('choiceText').textContent = e.text; $('choice').querySelector('small')?.toggleAttribute('hidden', !!e.clock); $('goOn').textContent = e.cross ? 'Cross it' : 'Keep going'; $('goOn').onclick = () => { $('choice').hidden = true; hike.answer(true); if (hike.fate != null) { hike.walk(Infinity, 0, true); show(); finish(); } }; $('goBack').onclick = () => { hike.answer(false); finish(); }; $('goBack').focus({ preventScroll: true }); };
    const step = now => {
      if (this.climbing !== c) return; const dt = Math.min(0.1, (now - (last || now)) / 1000) * (window.__fast || 1); last = now;
      if (!hike.ask) { hike.walk(dt * S.length / sec, 0, true); const box = show(), y = c.pos.z * this.k - box.clientHeight * 0.5; box.scrollTop += (y - box.scrollTop) * Math.min(1, dt * 5); }
      if (hike.ask && hike.ask !== asked) ask(hike.ask); if (hike.over) { finish(); return; }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}
