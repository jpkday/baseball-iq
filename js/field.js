// Field geometry + SVG renderer + play animation.
// Coordinates are roughly 1 unit = 1 foot. Home plate at (200, 380).

export const BAGS = {
  H: [200, 380],
  '1B': [263.6, 316.4],
  '2B': [200, 252.7],
  '3B': [136.4, 316.4],
};
export const MOUND = [200, 320];

export const POSITIONS = ['P', 'C', '1B', '2B', 'SS', '3B', 'LF', 'CF', 'RF'];
export const POS_NAMES = {
  P: 'Pitcher', C: 'Catcher', '1B': 'First Baseman', '2B': 'Second Baseman',
  SS: 'Shortstop', '3B': 'Third Baseman', LF: 'Left Fielder', CF: 'Center Fielder', RF: 'Right Fielder',
};
export const START = {
  P: [200, 322], C: [200, 396], '1B': [256, 298], '2B': [234, 256], SS: [166, 256],
  '3B': [144, 300], LF: [108, 202], CF: [200, 160], RF: [292, 202],
};
export const ROLE_INFO = {
  field: { label: 'Field it', color: 'var(--role-field)' },
  cut: { label: 'Cut-off / relay', color: 'var(--role-cut)' },
  cover: { label: 'Cover a base', color: 'var(--role-cover)' },
  backup: { label: 'Back up', color: 'var(--role-backup)' },
  other: { label: 'Other job', color: 'var(--role-other)' },
};

const NS = 'http://www.w3.org/2000/svg';
const BASE_ORDER = ['H', '1B', '2B', '3B', 'H'];

const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const len = (v) => Math.hypot(v[0], v[1]) || 1;
const unit = (v) => { const l = len(v); return [v[0] / l, v[1] / l]; };
export const dist = (a, b) => len(sub(a, b));
const ease = (t) => (t < 0 ? 0 : t > 1 ? 1 : 1 - Math.pow(1 - t, 3));
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}

// Resolve a named point: bag, 'ball', 'M' (mound) or [x,y]
function point(name, sit) {
  if (Array.isArray(name)) return name;
  if (name === 'ball') return sit.ball;
  if (name === 'M') return MOUND;
  if (BAGS[name]) return BAGS[name];
  throw new Error('unknown point ' + name);
}

// Resolve a job target spec to coordinates.
export function resolveTarget(spec, sit, pos) {
  if (spec === 'stay') return START[pos];
  if (typeof spec === 'string') return point(spec, sit);
  const [kind, ...a] = spec;
  switch (kind) {
    case 'pt': return [a[0], a[1]];
    case 'cut': { // on the line from src (default ball) to base, fraction t out from the base
      const base = point(a[0], sit), src = point(a[2] || 'ball', sit);
      return lerp(base, src, a[1] ?? 0.4);
    }
    case 'bk': { // behind a base, on the line of the throw from src
      const base = point(a[0], sit), src = point(a[1] || 'ball', sit);
      const u = unit(sub(base, src));
      const d = a[2] ?? 26;
      return [base[0] + u[0] * d, base[1] + u[1] * d];
    }
    case 'bkf': { // back up the fielder: behind the ball, offset to a side
      const u = unit(sub(sit.ball, BAGS.H));
      const side = a[0] || 0;
      return [sit.ball[0] + u[0] * 22 - u[1] * side * 16, Math.max(118, sit.ball[1] + u[1] * 22 + u[0] * side * 16)];
    }
    case 'mid': return lerp(point(a[0], sit), point(a[1], sit), a[2] ?? 0.5);
    case 'near': { const p = point(a[0], sit); return [p[0] + a[1], p[1] + a[2]]; }
    case 'toward': return lerp(START[pos], point(a[0], sit), a[1] ?? 0.5);
    default: throw new Error('bad spec ' + kind);
  }
}

function runnerRoute(from, to) {
  const i = BASE_ORDER.indexOf(from);
  let j = BASE_ORDER.indexOf(to, i + 1);
  if (to === 'H' && from !== 'H') j = 4;
  return BASE_ORDER.slice(i, j + 1).map((b) => BAGS[b]);
}

function along(route, t) {
  if (route.length < 2) return route[0];
  const segs = route.length - 1;
  const x = clamp01(t) * segs;
  const k = Math.min(Math.floor(x), segs - 1);
  return lerp(route[k], route[k + 1], x - k);
}

export class Field {
  constructor(container, { onPick, onTap } = {}) {
    this.container = container;
    this.onPick = onPick;
    this.onTap = onTap;
    this.svg = el('svg', { viewBox: '0 104 400 324', class: 'field-svg', role: 'img', 'aria-label': 'Baseball field' });
    container.appendChild(this.svg);
    this.drawField();
    this.layers = {
      trails: el('g', {}, this.svg),
      throws: el('g', {}, this.svg),
      marks: el('g', {}, this.svg),
      runners: el('g', {}, this.svg),
      fielders: el('g', {}, this.svg),
      ball: el('g', {}, this.svg),
      labels: el('g', {}, this.svg),
    };
    this.showLabels = true;
    this.svg.addEventListener('click', (e) => {
      if (!this.onTap || !this.tapEnabled) return;
      const p = this.toSvg(e);
      this.onTap(p);
    });
    this.raf = null;
  }

  toSvg(e) {
    const pt = this.svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const r = pt.matrixTransform(this.svg.getScreenCTM().inverse());
    return [r.x, r.y];
  }

  drawField() {
    const s = this.svg;
    const H = BAGS.H;
    const R = 255;
    const a = R / Math.SQRT2;
    const L = [H[0] - a, H[1] - a], Rp = [H[0] + a, H[1] - a];
    el('rect', { x: -50, y: 0, width: 500, height: 500, class: 'f-bg' }, s);
    // warning track + grass
    el('path', { d: `M${H} L${L} A${R} ${R} 0 0 1 ${Rp} Z`, class: 'f-track' }, s);
    const R2 = R - 12, a2 = R2 / Math.SQRT2;
    el('path', { d: `M${H} L${H[0] - a2},${H[1] - a2} A${R2} ${R2} 0 0 1 ${H[0] + a2},${H[1] - a2} Z`, class: 'f-grass' }, s);
    // mowing stripes
    const g = el('g', { class: 'f-stripes' }, s);
    for (let r = 120; r < R2; r += 24) {
      const b = r / Math.SQRT2;
      el('path', { d: `M${H[0] - b},${H[1] - b} A${r} ${r} 0 0 1 ${H[0] + b},${H[1] - b}`, 'stroke-width': 12 }, g);
    }
    // infield dirt
    el('path', { d: `M${H} L290.1,289.9 A95 95 0 0 0 109.9,289.9 Z`, class: 'f-dirt' }, s);
    el('circle', { cx: H[0], cy: H[1], r: 14, class: 'f-dirt' }, s);
    // infield grass
    const b1 = BAGS['1B'], b2 = BAGS['2B'], b3 = BAGS['3B'];
    el('path', { d: `M200,368 L${b1[0] - 10},${b1[1]} L200,${b2[1] + 10} L${b3[0] + 10},${b3[1]} Z`, class: 'f-ingrass' }, s);
    el('circle', { cx: MOUND[0], cy: MOUND[1], r: 9, class: 'f-dirt' }, s);
    el('rect', { x: 197, y: 319, width: 6, height: 1.6, class: 'f-chalk-fill' }, s);
    // foul lines
    el('line', { x1: H[0], y1: H[1], x2: L[0], y2: L[1], class: 'f-chalk' }, s);
    el('line', { x1: H[0], y1: H[1], x2: Rp[0], y2: Rp[1], class: 'f-chalk' }, s);
    // bases
    for (const k of ['1B', '2B', '3B']) {
      const [x, y] = BAGS[k];
      el('rect', { x: x - 3, y: y - 3, width: 6, height: 6, transform: `rotate(45 ${x} ${y})`, class: 'f-bag' }, s);
    }
    el('path', { d: 'M196,378 L204,378 L204,381 L200,384 L196,381 Z', class: 'f-bag' }, s);
  }

  clear() {
    cancelAnimationFrame(this.raf);
    for (const k in this.layers) this.layers[k].innerHTML = '';
    this.labelsOn = false;
    this.focused = null;
    this.tl = null;
    this.t = 0;
    this.playing = false;
    if (this._resolve) { const r = this._resolve; this._resolve = null; r(); }
    this.fielderEls = {};
    this.runnerEls = [];
  }

  // Set up a situation in its pre-pitch state.
  setup(sit, { you = null, dim = false } = {}) {
    this.clear();
    this.sit = sit;
    this.you = you;
    this.targets = {};
    for (const p of POSITIONS) this.targets[p] = resolveTarget(sit.jobs[p].to, sit, p);

    // trails (drawn during play)
    this.trailEls = {};
    for (const p of POSITIONS) {
      const role = sit.jobs[p].role;
      this.trailEls[p] = el('line', {
        x1: START[p][0], y1: START[p][1], x2: START[p][0], y2: START[p][1],
        class: 'trail', stroke: ROLE_INFO[role].color, opacity: 0,
      }, this.layers.trails);
    }

    // runners
    this.runnerEls = (sit.runners || []).map((b) => {
      const g = el('g', { class: 'runner' }, this.layers.runners);
      el('circle', { r: 6.5 }, g);
      g.setAttribute('transform', `translate(${BAGS[b][0] + 4},${BAGS[b][1] - 5})`);
      return { g, base: b };
    });
    // batter
    const bg = el('g', { class: 'runner batter' }, this.layers.runners);
    el('circle', { r: 6.5 }, bg);
    bg.setAttribute('transform', `translate(${BAGS.H[0] - 9},${BAGS.H[1] - 2})`);
    this.batterEl = { g: bg, base: 'H' };

    // fielders
    this.fielderEls = {};
    for (const p of POSITIONS) {
      const isYou = p === you;
      const g = el('g', { class: 'fielder' + (isYou ? ' you' : '') + (dim && !isYou ? ' dim' : ''), tabindex: 0, 'data-pos': p }, this.layers.fielders);
      if (isYou) el('circle', { r: 17, class: 'you-ring' }, g);
      el('circle', { r: 12.5, class: 'f-body', fill: 'var(--fielder)' }, g);
      el('text', { y: 3.8, 'text-anchor': 'middle', class: 'f-label' }, g).textContent = p;
      g.setAttribute('transform', `translate(${START[p]})`);
      g.addEventListener('click', (e) => { if (this.onPick && !this.tapEnabled) { e.stopPropagation(); this.onPick(p); } });
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' && this.onPick) this.onPick(p); });
      this.fielderEls[p] = g;
    }

    // ball at home
    this.ballShadow = el('ellipse', { rx: 3, ry: 1.6, class: 'ball-shadow', opacity: 0 }, this.layers.ball);
    this.ballEl = el('circle', { r: 3.2, class: 'ball', cx: BAGS.H[0], cy: BAGS.H[1] - 4 }, this.layers.ball);
  }

  setRoleColors(on) {
    for (const p of POSITIONS) {
      const body = this.fielderEls[p].querySelector('.f-body');
      body.setAttribute('fill', on ? ROLE_INFO[this.sit.jobs[p].role].color : 'var(--fielder)');
      this.fielderEls[p].classList.toggle('colored', on);
      if (on) this.fielderEls[p].classList.remove('dim');
    }
  }

  highlight(pos) {
    for (const p of POSITIONS) this.fielderEls[p].classList.toggle('selected', p === pos);
  }

  // Isolate one player: everyone else dims (pos = null shows the whole team).
  focus(pos) {
    for (const p of POSITIONS) {
      this.fielderEls[p].classList.toggle('selected', p === pos);
      const dim = !!pos && p !== pos && p !== this.you;
      this.fielderEls[p].classList.toggle('dim', dim);
      this.trailEls[p].classList.toggle('dim', dim);
    }
    this.layers.labels.querySelectorAll('.f-tag').forEach((g) => g.classList.toggle('dim', !!pos && g.dataset.pos !== pos));
    this.focused = pos;
  }

  mark(p, cls = 'tap-mark') {
    const g = el('g', { class: cls, transform: `translate(${p})` }, this.layers.marks);
    el('circle', { r: 7 }, g);
    el('path', { d: 'M-4,-4 L4,4 M4,-4 L-4,4' }, g);
    return g;
  }

  targetRing(p) {
    el('circle', { cx: p[0], cy: p[1], r: 9, class: 'target-ring' }, this.layers.marks);
  }

  // ── timeline ──
  // mode: 'hit' = only the ball off the bat (fielders frozen), 'full' = the whole play.
  buildTimeline(mode = 'full') {
    const sit = this.sit;
    const full = mode === 'full';
    const kind = sit.kind || 'ground';
    const hitDur = { bunt: 500, ground: 900, line: 750, fly: 1300, pop: 1300, none: 0 }[kind] ?? 900;
    const ballStart = sit.ballFrom ? point(sit.ballFrom, sit) : [BAGS.H[0], BAGS.H[1] - 4];
    const moveStart = 150, moveDur = 1700;
    const chain = [];
    if (full && sit.throws) {
      let t0 = Math.max(hitDur, 1400) + 250;
      let from = sit.ball;
      for (const step of sit.throws) {
        // throw steps name a fielder (their end spot) or a bag ('H', or 'bag:2B')
        const to = this.targets[step] || point(step.replace('bag:', ''), sit);
        const dur = Math.max(280, dist(from, to) * 3.2);
        chain.push({ from, to, t0, t1: t0 + dur });
        from = to; t0 += dur + 120;
      }
    }
    const routes = [];
    for (const [from, to] of full ? sit.advance || [] : []) {
      const r = from === 'H' ? this.batterEl : this.runnerEls.find((x) => x.base === from);
      if (!r) continue;
      const route = runnerRoute(from, to).map((b, i) => (i === 0 ? [b[0] + (from === 'H' ? -9 : 4), b[1] - 5] : [b[0] + 4, b[1] - 5]));
      routes.push({ r, route, dur: (route.length - 1) * 800 });
    }
    const throwEnd = chain.length ? chain[chain.length - 1].t1 : hitDur;
    const total = full ? Math.max(moveStart + moveDur, throwEnd, ...routes.map((x) => x.dur + 100)) + 200 : hitDur + 50;
    const phases = full ? [
      { label: 'Ball in play', t: 0 },
      { label: 'Read & react', t: Math.min(hitDur, 900) },
      ...(chain.length ? [{ label: 'The throw', t: chain[0].t0 }] : []),
      { label: 'Play over', t: total },
    ] : [];
    this.tl = { mode, full, kind, hitDur, ballStart, moveStart, moveDur, chain, routes, total, phases };
    return this.tl;
  }

  phaseAt(t) {
    const ph = this.tl?.phases || [];
    let k = 0;
    for (let i = 0; i < ph.length; i++) if (t >= ph[i].t - 1) k = i;
    return k;
  }

  // Draw the state of the play at time t (ms).
  renderAt(t) {
    const { full, kind, hitDur, ballStart, moveStart, moveDur, chain, routes, total } = this.tl;
    const sit = this.sit;
    let bp, lift = 0;
    if (t < hitDur || !chain.length) {
      const p = clamp01(t / (hitDur || 1));
      bp = lerp(ballStart, sit.ball, kind === 'ground' || kind === 'bunt' ? ease(p) : p);
      if (kind === 'fly' || kind === 'pop') lift = Math.sin(Math.PI * p) * (kind === 'pop' ? 1.6 : 1.2);
      if (kind === 'line') lift = Math.sin(Math.PI * p) * 0.3;
    } else {
      bp = sit.ball;
      for (const c of chain) if (t >= c.t0) bp = lerp(c.from, c.to, clamp01((t - c.t0) / (c.t1 - c.t0)));
    }
    this.ballEl.setAttribute('cx', bp[0]);
    this.ballEl.setAttribute('cy', bp[1] - lift * 18);
    this.ballEl.setAttribute('r', 3.6 * (1 + lift * 0.6));
    this.ballShadow.setAttribute('cx', bp[0]);
    this.ballShadow.setAttribute('cy', bp[1] + 1);
    this.ballShadow.setAttribute('opacity', lift > 0.05 ? 0.5 : 0);
    if (!full) return;

    const mp = ease((t - moveStart) / moveDur);
    for (const p of POSITIONS) {
      const pos = lerp(START[p], this.targets[p], mp);
      this.fielderEls[p].setAttribute('transform', `translate(${pos})`);
      const tr = this.trailEls[p];
      tr.setAttribute('x2', pos[0]); tr.setAttribute('y2', pos[1]);
      tr.setAttribute('opacity', dist(START[p], this.targets[p]) > 8 && t > moveStart ? 0.9 : 0);
    }
    for (const { r, route, dur } of routes) r.g.setAttribute('transform', `translate(${along(route, ease((t - 100) / dur))})`);
    this.layers.throws.innerHTML = '';
    for (const c of chain) {
      if (t < c.t0) continue;
      const end = lerp(c.from, c.to, clamp01((t - c.t0) / (c.t1 - c.t0)));
      el('line', { x1: c.from[0], y1: c.from[1], x2: end[0], y2: end[1], class: 'throw-line' }, this.layers.throws);
    }
    const done = t >= total - 1;
    if (done && this.showLabels && !this.labelsOn) { this.drawLabels(); this.labelsOn = true; }
    if (!done && this.labelsOn) { this.layers.labels.innerHTML = ''; this.labelsOn = false; }
  }

  // Animate from the start. Resolves when the play finishes (or is paused).
  play(mode = 'full', speed = 1) {
    this.buildTimeline(mode);
    this.t = 0;
    this.speed = speed;
    return this.resume();
  }

  resume() {
    if (!this.tl) this.buildTimeline('full');
    this.pause(true);
    if (this.t >= this.tl.total) this.t = 0;
    this.playing = true;
    let last = performance.now();
    return new Promise((resolve) => {
      this._resolve = resolve;
      const frame = (now) => {
        this.t = Math.min(this.tl.total, this.t + (now - last) * (this.speed || 1));
        last = now;
        this.renderAt(this.t);
        const done = this.t >= this.tl.total;
        this.onTick?.(this.t, this.tl, this.playing && !done);
        if (!done) this.raf = requestAnimationFrame(frame);
        else { this.playing = false; this.onTick?.(this.t, this.tl, false); this._resolve = null; resolve(); }
      };
      this.raf = requestAnimationFrame(frame);
    });
  }

  pause(silent = false) {
    cancelAnimationFrame(this.raf);
    const was = this.playing;
    this.playing = false;
    if (this._resolve) { const r = this._resolve; this._resolve = null; r(); }
    if (was && !silent) this.onTick?.(this.t, this.tl, false);
  }

  seek(t) {
    if (!this.tl || !this.tl.full) this.buildTimeline('full');
    this.pause(true);
    this.t = Math.max(0, Math.min(this.tl.total, t));
    this.renderAt(this.t);
    this.onTick?.(this.t, this.tl, false);
  }

  // Role tags under each fielder's end spot, nudged so they don't overlap.
  drawLabels() {
    const L = this.layers.labels;
    L.innerHTML = '';
    // tags scale up on small screens so they stay readable
    const k = Math.min(1.4, Math.max(1, 560 / (this.svg.clientWidth || 560)));
    const fs = 7.6 * k, th = 11.5 * k;
    // boxes are {x (center), y (center), w, h}
    const hit = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 1.5 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + 1;
    const circles = POSITIONS.map((p) => ({ p, x: this.targets[p][0], y: this.targets[p][1], w: 25, h: 25 }));
    const placed = [];
    const order = POSITIONS.slice().sort((a, b) => this.targets[a][1] - this.targets[b][1]);
    for (const p of order) {
      const txt = shortLabel(this.sit, p);
      if (!txt) continue;
      const w = (txt.length * 4.7 + 9) * k;
      const [cx, cy] = this.targets[p];
      const cands = [[0, 13 + th / 2], [0, -13 - th / 2], [13 + w / 2, 0], [-13 - w / 2, 0],
        [0, 15 + th * 1.5], [0, -15 - th * 1.5], [13 + w / 2, th], [-13 - w / 2, th]];
      let best = null, bestScore = Infinity;
      for (const [dx, dy] of cands) {
        const box = { x: Math.min(398 - w / 2, Math.max(w / 2 + 2, cx + dx)), y: Math.min(424 - th / 2, cy + dy), w, h: th };
        const score = placed.filter((q) => hit(q, box)).length * 2 + circles.filter((c) => c.p !== p && hit(c, box)).length;
        if (score < bestScore) { best = box; bestScore = score; }
        if (score === 0) break;
      }
      placed.push(best);
      const g = el('g', { class: 'f-tag' + (p === this.you ? ' you' : '') + (this.focused && this.focused !== p ? ' dim' : ''), 'data-pos': p }, L);
      el('rect', { x: best.x - w / 2, y: best.y - th / 2, width: w, height: th, rx: th / 2, fill: ROLE_INFO[this.sit.jobs[p].role].color }, g);
      el('text', { x: best.x, y: best.y + fs * 0.36, 'text-anchor': 'middle', style: `font-size:${fs}px` }, g).textContent = txt;
    }
  }

}

// Short tag for a fielder's job, e.g. "Cut-off to 3B", "Backs up LF". Jobs can override with .label
const BN = { '1B': '1B', '2B': '2B', '3B': '3B', H: 'home' };
export function shortLabel(sit, pos) {
  const j = sit.jobs[pos];
  if (j.label) return j.label;
  const to = j.to;
  const kind = Array.isArray(to) ? to[0] : to;
  const baseOf = () => (kind === 'near' || kind === 'bk' ? to[1] : BN[to] ? to : null);
  switch (j.role) {
    case 'field':
      if (to === 'ball') return sit.kind === 'bunt' ? 'Fields bunt' : sit.kind === 'fly' || sit.kind === 'pop' ? 'Catches it' : 'Fields it';
      return sit.kind === 'bunt' ? 'Charges' : 'Chases it';
    case 'cut':
      if (kind === 'cut') return (to[2] > 0.52 ? 'Relay to ' : 'Cut-off to ') + BN[to[1]];
      return 'Cut-off';
    case 'cover': {
      const b = baseOf();
      if (b === 'H') return pos === 'C' ? 'Guards home' : 'Covers home';
      if (b && BN[b]) return 'Covers ' + b;
      if (kind === 'mid') return 'Trails runner';
      if (kind === 'toward' && BN[to[1]]) return 'Covers ' + BN[to[1]];
      return 'Covers';
    }
    case 'backup': {
      const b = baseOf();
      if (b && BN[b]) return 'Backs up ' + BN[b];
      if (kind === 'bkf') {
        const f = POSITIONS.find((p) => sit.jobs[p].role === 'field' && sit.jobs[p].to === 'ball');
        return f ? 'Backs up ' + f : 'Backs up';
      }
      return 'Backs up';
    }
    default: return ROLE_INFO[j.role].label;
  }
}

// Small diamond showing runners + outs (for decision questions)
export function miniDiamond({ runners = [], outs = null } = {}) {
  const svg = el('svg', { viewBox: '0 0 120 80', class: 'mini-diamond', 'aria-hidden': 'true' });
  const pos = { '1B': [86, 40], '2B': [60, 14], '3B': [34, 40], H: [60, 66] };
  el('path', { d: 'M60,66 L86,40 L60,14 L34,40 Z', class: 'md-lines' }, svg);
  for (const b of ['1B', '2B', '3B']) {
    const [x, y] = pos[b];
    el('rect', { x: x - 7, y: y - 7, width: 14, height: 14, transform: `rotate(45 ${x} ${y})`, class: runners.includes(b) ? 'md-base on' : 'md-base' }, svg);
  }
  el('path', { d: 'M54,62 L66,62 L66,67 L60,72 L54,67 Z', class: 'md-base' }, svg);
  if (outs !== null) {
    for (let i = 0; i < 2; i++) el('circle', { cx: 100 + i * 12, cy: 70, r: 4.5, class: i < outs ? 'md-out on' : 'md-out' }, svg);
  }
  return svg;
}
