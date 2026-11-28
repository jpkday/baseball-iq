import { Field, POSITIONS, POS_NAMES, ROLE_INFO, dist, miniDiamond, shortLabel } from './field.js';
import { SITUATIONS, CATEGORIES, PHILOSOPHY, TIPS } from './situations.js';
import { DECISIONS, DECISION_CATS } from './decisions.js';

const view = document.getElementById('view');
const ROUND = 10;

// ───────── storage ─────────
const KEY = 'baseball-iq-v1';
function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
const store = Object.assign({ pos: 'ANY', jobs: {}, dec: {}, best: 0, rounds: 0, speed: 1, labels: true }, load());
function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* private mode */ } }
function record(bucket, key, ok) {
  const r = store[bucket][key] || (store[bucket][key] = { s: 0, c: 0 });
  r.s++; if (ok) r.c++;
  save();
}

// ───────── helpers ─────────
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; } return a; };
const pct = (c, s) => (s ? Math.round((c / s) * 100) : 0);
const sitById = (id) => SITUATIONS.find((s) => s.id === id);
const outsText = (o) => (o === 0 ? '0 outs' : o === 1 ? '1 out' : `${o} outs`);
const runnersText = (r) => {
  if (!r.length) return 'Bases empty';
  if (r.length === 3) return 'Bases loaded';
  const n = { '1B': '1st', '2B': '2nd', '3B': '3rd' };
  return (r.length === 1 ? 'Runner on ' : 'Runners on ') + r.map((b) => n[b]).join(' & ');
};
const CAT_COLOR = { singles: '#3ccf7a', xbh: '#ff7aa8', firstthird: '#4cc3ff', shallow: '#b58cff', bunts: '#f2b134' };
const catName = (id) => CATEGORIES.find((c) => c.id === id).name;
const catPill = (id) => `<span class="cat-pill" style="--c:${CAT_COLOR[id]}">${esc(catName(id))}</span>`;
const legendHtml = () => Object.values(ROLE_INFO).map((r) => `<span><i style="background:${r.color}"></i>${r.label}</span>`).join('');
// Broadcast-style situation card that sits in the empty foul-territory corner of the field.
function scoreboard(sit) {
  const el = h(`<div class="scoreboard">
    <div class="sb-title">${catPill(sit.cat)}<h2>${esc(sit.title)}</h2></div>
    <div class="sb-row"><span class="sb-md"></span><span class="sb-txt">${esc(sit.runnersLabel)}${sit.outsLabel ? `<small>${esc(sit.outsLabel)}</small>` : ''}</span></div>
  </div>`);
  el.querySelector('.sb-md').appendChild(miniDiamond({ runners: sit.runners }));
  return el;
}
const roleDot = (role) => `<i style="background:${ROLE_INFO[role].color}"></i>`;

function weightedPick(items, weightFn, n) {
  const pool = items.map((it) => ({ it, w: weightFn(it) }));
  const out = [];
  while (out.length < n && pool.length) {
    const total = pool.reduce((a, b) => a + b.w, 0);
    let r = Math.random() * total, i = 0;
    for (; i < pool.length - 1; i++) { r -= pool[i].w; if (r <= 0) break; }
    out.push(pool.splice(i, 1)[0].it);
  }
  return out;
}
// Unseen or often-missed items come up more.
function weight(rec) {
  if (!rec) return 3;
  const miss = 1 - rec.c / rec.s;
  return 0.6 + miss * 4 + (rec.s < 2 ? 1 : 0);
}

// ───────── router ─────────
let cleanup = null;
function route() {
  if (cleanup) { cleanup(); cleanup = null; }
  const hash = location.hash.replace(/^#\/?/, '');
  const [page, arg] = hash.split('/');
  document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('active', a.dataset.tab === (page || 'home') || (page === 'quiz' && a.dataset.tab === 'home')));
  view.innerHTML = '';
  window.scrollTo(0, 0);
  if (page === 'playbook' && arg) renderSituation(arg);
  else if (page === 'playbook') renderPlaybook();
  else if (page === 'stats') renderStats();
  else if (page === 'matrix') renderMatrix();
  else if (page === 'quiz') renderQuiz(arg || 'mixed');
  else renderHome();
}
window.addEventListener('hashchange', route);

// ───────── home ─────────
function renderHome() {
  const jobRecs = Object.values(store.jobs), decRecs = Object.values(store.dec);
  const s = jobRecs.concat(decRecs).reduce((a, r) => ({ s: a.s + r.s, c: a.c + r.c }), { s: 0, c: 0 });
  const el = h(`<div>
    <section class="hero">
      <span class="eyebrow">Every position · every pitch · every play</span>
      <h1>Know where to be <em>before</em> the ball is hit.</h1>
      <p>Watch the play develop, make the call, then see what all nine fielders should be doing.</p>
    </section>

    <section class="quick-stats">
      <div class="qs"><b>${s.s}</b><span>Answered</span></div>
      <div class="qs"><b>${s.s ? pct(s.c, s.s) + '%' : '–'}</b><span>Correct</span></div>
      <div class="qs"><b>${store.best}</b><span>Best streak</span></div>
    </section>

    <section class="pos-picker">
      <h2>What position do you play?</h2>
      <div class="chips" role="group" aria-label="Your position">
        <button class="chip" data-pos="ANY">All</button>
        ${POSITIONS.map((p) => `<button class="chip" data-pos="${p}" title="${POS_NAMES[p]}">${p}</button>`).join('')}
      </div>
    </section>

    <section class="modes">
      <button class="mode" data-mode="jobs">
        <svg class="ico" viewBox="0 0 24 24"><path fill="currentColor" d="M12 2 2 12l10 10 10-10L12 2Zm0 4 6 6-6 6-6-6 6-6Z"/></svg>
        <span class="eyebrow">Situations</span>
        <h3>Know your job</h3>
        <p>The ball's hit. Where do you go? Pick your job or tap your spot on the field.</p>
        <span class="go">Play 10 →</span>
      </button>
      <button class="mode" data-mode="decisions">
        <svg class="ico" viewBox="0 0 24 24"><path fill="currentColor" d="M13 2 3 14h7l-1 8 10-12h-7l1-8Z"/></svg>
        <span class="eyebrow">Baseball IQ</span>
        <h3>Quick decisions</h3>
        <p>Where's the throw? Do you run? Infield fly or not? Make the call.</p>
        <span class="go">Play 10 →</span>
      </button>
      <button class="mode" data-mode="mixed">
        <svg class="ico" viewBox="0 0 24 24"><path fill="currentColor" d="M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z"/></svg>
        <span class="eyebrow">Game day</span>
        <h3>Mixed round</h3>
        <p>A bit of everything, so you're ready for whatever comes your way.</p>
        <span class="go">Play 10 →</span>
      </button>
    </section>

    <section class="panel philo">
      <span class="eyebrow">You always have a job</span>
      <ol>${PHILOSOPHY.map((p) => `<li>${esc(p)}</li>`).join('')}</ol>
    </section>
  </div>`);
  const setChips = () => el.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.pos === store.pos)));
  setChips();
  el.querySelectorAll('.chip').forEach((c) => c.addEventListener('click', () => { store.pos = c.dataset.pos; save(); setChips(); }));
  el.querySelectorAll('.mode').forEach((m) => m.addEventListener('click', () => { location.hash = '#/quiz/' + m.dataset.mode; }));
  view.appendChild(el);
}

// ───────── building quiz rounds ─────────
function jobItems() {
  const items = [];
  for (const sit of SITUATIONS) {
    for (const pos of POSITIONS) {
      if (store.pos !== 'ANY' && pos !== store.pos) continue;
      items.push({ type: 'job', sit, pos, key: `${sit.id}:${pos}` });
    }
  }
  return items;
}
function buildRound(mode) {
  const jobs = () => weightedPick(jobItems(), (it) => weight(store.jobs[it.key]), ROUND);
  const decs = (n) => weightedPick(DECISIONS.map((q) => ({ type: 'dec', q, key: q.id })), (it) => weight(store.dec[it.key]), n);
  let items;
  if (mode === 'jobs') items = jobs();
  else if (mode === 'decisions') items = decs(ROUND);
  else items = shuffle(jobs().slice(0, 6).concat(decs(4)));
  // decide answer style for job items: tap the field sometimes (when the player actually moves)
  for (const it of items) {
    if (it.type !== 'job') continue;
    const job = it.sit.jobs[it.pos];
    it.tap = false;
    it.choices = jobChoices(it.sit, it.pos);
    if (job.role !== 'field' && Math.random() < 0.35) it.tap = true;
  }
  return items;
}
function jobChoices(sit, pos) {
  const correct = sit.jobs[pos];
  const others = shuffle(POSITIONS.filter((p) => p !== pos).map((p) => sit.jobs[p]));
  const picked = [], seenText = new Set([correct.text]), seenRole = new Set([correct.role]);
  // prefer different roles first, then fill
  for (const pass of [0, 1]) {
    for (const o of others) {
      if (picked.length >= 3) break;
      if (seenText.has(o.text)) continue;
      if (pass === 0 && seenRole.has(o.role)) continue;
      picked.push(o); seenText.add(o.text); seenRole.add(o.role);
    }
  }
  return shuffle([correct, ...picked]).map((j) => ({ text: j.text, ok: j === correct }));
}

// ───────── quiz ─────────
function renderQuiz(mode) {
  const items = buildRound(mode);
  const results = [];
  let i = 0, streak = 0;
  let field = null;
  let alive = true;
  cleanup = () => { alive = false; if (field) field.clear(); };

  const shell = h(`<div>
    <div class="quiz-top">
      <button class="quit" aria-label="Quit round">✕</button>
      <div class="progress">${items.map(() => '<i></i>').join('')}</div>
      <span class="streak" aria-live="polite"></span>
    </div>
    <div class="stage"></div>
  </div>`);
  shell.querySelector('.quit').addEventListener('click', () => { location.hash = '#/'; });
  view.appendChild(shell);
  const stage = shell.querySelector('.stage');
  const pips = shell.querySelectorAll('.progress i');
  const streakEl = shell.querySelector('.streak');

  function updateTop() {
    pips.forEach((p, k) => { p.className = k < results.length ? (results[k].ok ? 'ok' : 'bad') : k === i ? 'now' : ''; });
    streakEl.textContent = streak >= 2 ? `🔥 ${streak} in a row` : '';
  }

  function finish(ok, item) {
    results.push({ ok, item });
    streak = ok ? streak + 1 : 0;
    if (streak > store.best) store.best = streak;
    record(item.type === 'job' ? 'jobs' : 'dec', item.key, ok);
    updateTop();
  }

  function nextBtn(container) {
    const last = i === items.length - 1;
    const b = h(`<button class="btn primary">${last ? 'See results' : 'Next play →'}</button>`);
    b.addEventListener('click', () => { i++; if (i >= items.length) summary(); else show(); });
    container.appendChild(b);
    b.focus({ preventScroll: true });
  }

  function show() {
    updateTop();
    stage.innerHTML = '';
    if (field) { field.clear(); field = null; }
    const it = items[i];
    if (it.type === 'job') showJob(it); else showDecision(it);
  }

  function showJob(it) {
    const { sit } = it;
    const el = h(`<div class="quiz-grid">
      <div class="field-col">
        <div class="field-wrap big"></div>
        <div class="legend" hidden>${legendHtml()}</div>
      </div>
      <div class="panel ask">
        <div class="playing-as">
          <div class="sec-head"><span>Playing as</span><small>Tap a player to switch</small></div>
          <div class="pos-row">${POSITIONS.map((p) => `<button class="pchip" data-pos="${p}" aria-pressed="${p === it.pos}">${p}</button>`).join('')}</div>
        </div>
        <h3>You're the <em class="who-name"></em></h3>
        <p class="prompt"></p>
        <div class="choices"></div>
        <div class="fb-slot"></div>
      </div>
    </div>`);
    stage.appendChild(el);
    const wrap = el.querySelector('.field-wrap');
    const choicesEl = el.querySelector('.choices');
    const fbSlot = el.querySelector('.fb-slot');
    let answered = false;
    let exploreBox = null;

    const explore = (p) => {
      field.focus(p === it.pos ? null : p);
      el.querySelectorAll('.pchip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.pos === p)));
      if (!exploreBox) return;
      const j = sit.jobs[p];
      exploreBox.innerHTML = `<span class="badge" style="background:${ROLE_INFO[j.role].color}">${p}</span>
        <span><b>${esc(POS_NAMES[p])}</b> <small style="color:${ROLE_INFO[j.role].color}">${ROLE_INFO[j.role].label}</small><br>${esc(j.text)}</span>`;
    };
    const switchPos = (p) => {
      if (p === it.pos) return;
      it.pos = p;
      it.key = `${sit.id}:${p}`;
      it.choices = jobChoices(sit, p);
      if (sit.jobs[p].role === 'field') it.tap = false;
      stage.innerHTML = '';
      if (field) { field.clear(); field = null; }
      showJob(it);
    };
    el.querySelectorAll('.pchip').forEach((c) => c.addEventListener('click', () => (answered ? explore(c.dataset.pos) : switchPos(c.dataset.pos))));

    const pos = it.pos;
    const job = sit.jobs[pos];
    el.querySelector('.who-name').textContent = POS_NAMES[pos];
    el.querySelector('.prompt').textContent = it.tap ? 'Tap the spot on the field where you should go.' : 'What\'s your job on this play?';

    field = new Field(wrap, {
      onPick: (p) => (answered ? explore(p) : switchPos(p)),
      onTap: (p) => {
        if (answered) return;
        answered = true;
        field.tapEnabled = false;
        wrap.classList.remove('tapping');
        wrap.querySelector('.field-hint')?.remove();
        const target = field.targets[pos];
        const d = dist(p, target);
        const ok = d <= 30;
        field.mark(p);
        field.targetRing(target);
        reveal(ok, ok ? (d <= 14 ? 'Right on the spot!' : 'Close enough. Good read!') : 'Not quite');
      },
    });
    field.setup(sit, { you: pos, dim: true });
    wrap.appendChild(scoreboard(sit));

    const hitPromise = field.play('hit');
    if (it.tap) {
      hitPromise.then(() => {
        if (!alive || answered || !field) return;
        field.tapEnabled = true;
        wrap.classList.add('tapping');
        wrap.appendChild(h('<div class="field-hint">Tap where you go</div>'));
      });
    } else {
      it.choices.forEach((c) => {
        const b = h(`<button class="choice">${esc(c.text)}</button>`);
        b.addEventListener('click', () => {
          if (answered) return;
          answered = true;
          choicesEl.querySelectorAll('.choice').forEach((x, k) => {
            x.disabled = true;
            if (it.choices[k].ok) x.classList.add('correct');
          });
          if (!c.ok) b.classList.add('wrong');
          reveal(c.ok, c.ok ? pick(['Nailed it!', 'That\'s your job!', 'Heads-up baseball!', 'Exactly right!']) : 'Not quite');
        });
        choicesEl.appendChild(b);
      });
    }

    function reveal(ok, verdict) {
      finish(ok, it);
      field.setRoleColors(true);
      el.querySelector('.legend').hidden = false;
      el.querySelector('.playing-as small').textContent = 'Tap any player to see their job';
      field.play('full');
      const fb = h(`<div class="feedback ${ok ? 'good' : 'bad'}" role="status">
        <div class="verdict">${esc(verdict)}</div>
        <p><b>${esc(POS_NAMES[pos])}:</b> ${esc(job.text)}</p>
        ${sit.tip ? `<div class="callout"><span class="callout-ico">!</span><span>${esc(sit.tip)}</span></div>` : ''}
        <div class="explore muted">Tap any other player on the field to see their job on this play.</div>
        <div class="row"></div>
      </div>`);
      exploreBox = fb.querySelector('.explore');
      const row = fb.querySelector('.row');
      const replay = h('<button class="btn ghost small">↻ Replay</button>');
      replay.addEventListener('click', () => { const f = field.focused; field.setup(sit, { you: pos }); field.setRoleColors(true); field.focus(f); field.play('full'); });
      row.appendChild(replay);
      fbSlot.appendChild(fb);
      nextBtn(row);
    }
  }

  function showDecision(it) {
    const q = it.q;
    const el = h(`<div class="panel dec-card">
      <div class="tags"><span class="tag hot">${esc(DECISION_CATS[q.cat])}</span></div>
      <div class="dec-situation">
        <div class="md-slot"></div>
        <div class="facts">${esc(runnersText(q.runners))}<span>${esc(outsText(q.outs))}</span></div>
      </div>
      <p class="dec-prompt">${esc(q.prompt)}</p>
      <div class="choices"></div>
      <div class="fb-slot"></div>
    </div>`);
    el.querySelector('.md-slot').appendChild(miniDiamond({ runners: q.runners, outs: q.outs }));
    const choicesEl = el.querySelector('.choices');
    // shuffle choices but keep track of the answer
    const order = shuffle(q.choices.map((c, k) => ({ c, ok: k === q.answer })));
    let answered = false;
    order.forEach((o) => {
      const b = h(`<button class="choice">${esc(o.c)}</button>`);
      b.addEventListener('click', () => {
        if (answered) return;
        answered = true;
        choicesEl.querySelectorAll('.choice').forEach((x, k) => { x.disabled = true; if (order[k].ok) x.classList.add('correct'); });
        if (!o.ok) b.classList.add('wrong');
        finish(o.ok, it);
        const fb = h(`<div class="feedback ${o.ok ? 'good' : 'bad'}" role="status">
          <div class="verdict">${o.ok ? pick(['Smart!', 'Good call!', 'You got it!', 'That\'s baseball IQ!']) : 'Not quite'}</div>
          <p>${esc(q.why)}</p>
          <div class="row"></div>
        </div>`);
        el.querySelector('.fb-slot').appendChild(fb);
        nextBtn(fb.querySelector('.row'));
      });
      choicesEl.appendChild(b);
    });
    stage.appendChild(el);
  }

  function summary() {
    if (field) { field.clear(); field = null; }
    store.rounds++; save();
    const score = results.filter((r) => r.ok).length;
    const missed = results.filter((r) => !r.ok);
    const msg = score === ROUND ? 'Perfect round. You\'re a coach on the field!'
      : score >= 8 ? 'Great baseball IQ. Keep it up.'
      : score >= 5 ? 'Solid. Review the misses below and run it back.'
      : 'Every pro started here. Check the misses and try again.';
    shell.querySelector('.streak').textContent = '';
    stage.innerHTML = '';
    const el = h(`<div class="panel summary">
      <span class="eyebrow">Round complete</span>
      <div class="score-big">${score}/${results.length}</div>
      <p class="muted" style="margin:0">${msg}</p>
      <div class="row" style="justify-content:center">
        <button class="btn primary again">Play again</button>
        <a class="btn ghost" href="#/">Home</a>
      </div>
      ${missed.length ? `<div class="review"><h3 style="font-size:18px">Review your misses</h3>${missed.map(({ item }) => item.type === 'job'
        ? `<a class="item" href="#/playbook/${item.sit.id}" style="text-decoration:none"><b>${esc(item.sit.title)} · ${esc(item.sit.runnersLabel)}</b><span>${esc(POS_NAMES[item.pos])}: ${esc(item.sit.jobs[item.pos].text)}</span></a>`
        : `<div class="item"><b>${esc(item.q.prompt)}</b><span>${esc(item.q.choices[item.q.answer])}. ${esc(item.q.why)}</span></div>`).join('')}</div>` : ''}
    </div>`);
    el.querySelector('.again').addEventListener('click', () => route());
    stage.appendChild(el);
  }

  show();
}
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// ───────── playbook ─────────
function renderPlaybook() {
  const myPos = store.pos !== 'ANY' ? store.pos : null;
  const el = h(`<div>
    <div class="pb-head">
      <div>
        <span class="eyebrow">Study mode</span>
        <h1>Playbook</h1>
      </div>
      <div class="chips" role="group" aria-label="Show my job for">
        <button class="chip" data-pos="ANY">All</button>
        ${POSITIONS.map((p) => `<button class="chip" data-pos="${p}">${p}</button>`).join('')}
      </div>
    </div>
    <p class="muted" style="margin-top:-6px">${myPos ? `Showing the <b style="color:var(--text)">${POS_NAMES[myPos]}</b>'s job on every play.` : 'Pick a position to see that player\'s job on every play.'}</p>
    ${CATEGORIES.map((c) => `<section class="cat">
      <h2>${esc(c.name)}</h2><p>${esc(c.blurb)}</p>
      <div class="sit-list">${SITUATIONS.filter((s) => s.cat === c.id).map((s) => {
        const recs = POSITIONS.map((p) => store.jobs[`${s.id}:${p}`]).filter(Boolean);
        const m = recs.length ? pct(recs.reduce((a, r) => a + r.c, 0), recs.reduce((a, r) => a + r.s, 0)) : 0;
        return `<a class="sit-link" href="#/playbook/${s.id}">
          <b>${esc(s.title)}</b><span>${esc(s.runnersLabel)}${s.outsLabel ? ' · ' + esc(s.outsLabel) : ''}</span>
          ${myPos ? `<span class="myjob">${roleDot(s.jobs[myPos].role)}${esc(s.jobs[myPos].text)}</span>` : ''}
          ${recs.length ? `<div class="mastery" title="${m}% correct"><i style="width:${m}%"></i></div>` : ''}
        </a>`;
      }).join('')}</div>
    </section>`).join('')}
    <section class="panel">
      <span class="eyebrow">Tips & reminders</span>
      <ul class="tips" style="margin-top:10px">${TIPS.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
    </section>
  </div>`);
  el.querySelectorAll('.chip').forEach((c) => {
    c.setAttribute('aria-pressed', String(c.dataset.pos === store.pos));
    c.addEventListener('click', () => { store.pos = c.dataset.pos; save(); route(); });
  });
  view.appendChild(el);
}

const pbFilter = { q: '', cat: 'all' };

function renderSituation(id) {
  const sit = sitById(id);
  if (!sit) { location.hash = '#/playbook'; return; }
  const idx = SITUATIONS.indexOf(sit);
  const prev = SITUATIONS[idx - 1], next = SITUATIONS[idx + 1];
  const el = h(`<div class="pb-layout">
    <aside class="pb-side">
      <label class="search"><span aria-hidden="true">⌕</span><input type="search" placeholder="Search plays, runners…" value="${esc(pbFilter.q)}" aria-label="Search plays"></label>
      <div class="filter-tabs" role="tablist">
        <button data-cat="all">All <small>${SITUATIONS.length}</small></button>
        ${CATEGORIES.map((c) => `<button data-cat="${c.id}">${esc(c.name)} <small>${SITUATIONS.filter((s) => s.cat === c.id).length}</small></button>`).join('')}
      </div>
      <div class="play-list"></div>
    </aside>

    <section class="pb-main">
      <div class="pb-bar">
        <a class="back" href="#/playbook">← All plays</a>
        <div class="counter">
          <span>${idx + 1} / ${SITUATIONS.length}</span>
          ${prev ? `<a class="nav-btn" href="#/playbook/${prev.id}" aria-label="Previous play">◀</a>` : '<span class="nav-btn off">◀</span>'}
          ${next ? `<a class="nav-btn" href="#/playbook/${next.id}" aria-label="Next play">▶</a>` : '<span class="nav-btn off">▶</span>'}
        </div>
      </div>
      <div class="field-wrap big"></div>
      <div class="tp-slot"></div>
      <div class="legend">${legendHtml()}</div>
    </section>

    <aside class="pb-panel">
      <div class="panel">
        <div class="sec-head"><span>Position focus</span><small>Tap to isolate</small></div>
        <div class="focus-grid">
          <button data-pos="ALL" class="all">ALL</button>
          ${POSITIONS.map((p) => `<button data-pos="${p}">${p}</button>`).join('')}
        </div>
      </div>
      <div class="panel focus-card"></div>
      ${sit.tip ? `<div class="callout"><span class="callout-ico">!</span><span>${esc(sit.tip)}</span></div>` : ''}
      <div class="sec-head" style="margin-top:6px"><span>All 9 assignments</span></div>
      <div class="jobs"></div>
    </aside>
  </div>`);
  view.appendChild(el);

  // ── sidebar list ──
  const listEl = el.querySelector('.play-list');
  const renderList = () => {
    const q = pbFilter.q.trim().toLowerCase();
    const items = SITUATIONS.filter((s) => (pbFilter.cat === 'all' || s.cat === pbFilter.cat)
      && (!q || `${s.title} ${s.runnersLabel} ${s.outsLabel || ''} ${catName(s.cat)}`.toLowerCase().includes(q)));
    listEl.innerHTML = items.length ? items.map((s) => `<a class="play-item${s.id === sit.id ? ' active' : ''}" href="#/playbook/${s.id}">
        <span class="pi-top">${catPill(s.cat)}<span class="num">#${SITUATIONS.indexOf(s) + 1}</span></span>
        <b>${esc(s.title)}</b><span class="pi-sub">${esc(s.runnersLabel)}${s.outsLabel ? ' · ' + esc(s.outsLabel) : ''}</span>
      </a>`).join('') : '<p class="empty" style="padding:12px">No plays match.</p>';
    el.querySelectorAll('.filter-tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.cat === pbFilter.cat)));
  };
  renderList();
  const act = listEl.querySelector('.active');
  if (act) listEl.scrollTop = act.offsetTop - listEl.offsetTop - listEl.clientHeight / 2 + act.clientHeight / 2;
  el.querySelector('.search input').addEventListener('input', (e) => { pbFilter.q = e.target.value; renderList(); });
  el.querySelectorAll('.filter-tabs button').forEach((b) => b.addEventListener('click', () => { pbFilter.cat = b.dataset.cat; renderList(); }));

  // ── field + focus ──
  const jobsEl = el.querySelector('.jobs');
  const card = el.querySelector('.focus-card');
  const rows = {};
  let focused = store.pos !== 'ANY' ? store.pos : null;
  const select = (p) => {
    focused = p === 'ALL' || p === focused ? null : p;
    applyFocus();
    if (focused) rows[focused].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const applyFocus = () => {
    field.focus(focused);
    for (const k in rows) rows[k].classList.toggle('selected', k === focused);
    el.querySelectorAll('.focus-grid button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pos === (focused || 'ALL'))));
    if (!focused) {
      card.innerHTML = `<span class="eyebrow">Full team defense</span><h3>Pick a player</h3>
        <p class="muted">Tap any player on the field, or a position above, to isolate that player's path and job.</p>`;
    } else {
      const j = sit.jobs[focused];
      card.innerHTML = `<div class="fc-head"><span class="badge big" style="background:${ROLE_INFO[j.role].color}">${focused}</span>
        <div><span class="eyebrow" style="color:${ROLE_INFO[j.role].color}">${ROLE_INFO[j.role].label}</span><h3>${esc(POS_NAMES[focused])}</h3></div></div>
        <p class="fc-job">${esc(j.text)}</p>
        <span class="fc-tag" style="--c:${ROLE_INFO[j.role].color}">${esc(shortLabel(sit, focused))}</span>`;
    }
  };
  const field = new Field(el.querySelector('.field-wrap'), { onPick: select });
  field.showLabels = store.labels;
  el.querySelector('.field-wrap').appendChild(scoreboard(sit));
  for (const p of POSITIONS) {
    const j = sit.jobs[p];
    const r = h(`<button class="job"><span class="badge" style="background:${ROLE_INFO[j.role].color}">${p}</span>
      <span><span class="who">${esc(POS_NAMES[p])}<small>${ROLE_INFO[j.role].label}</small></span><p>${esc(j.text)}</p></span></button>`);
    r.addEventListener('click', () => select(p));
    rows[p] = r;
    jobsEl.appendChild(r);
  }
  el.querySelectorAll('.focus-grid button').forEach((b) => b.addEventListener('click', () => select(b.dataset.pos)));

  const setupField = () => { field.setup(sit, { you: null }); field.setRoleColors(true); field.buildTimeline('full'); applyFocus(); };
  setupField();
  const tp = transport(field, { onReset: setupField });
  el.querySelector('.tp-slot').appendChild(tp.el);
  field.seek(0);
  const timer = setTimeout(() => field.play('full', store.speed), 400);
  cleanup = () => { clearTimeout(timer); tp.destroy(); field.clear(); };
}

// Playback bar: phase label, scrubber, reset/step/play, speed, labels toggle.
function transport(field, { onReset } = {}) {
  const el = h(`<div class="transport">
    <div class="tp-top"><span class="phase"></span><span class="kbd-hint">Space play/pause · ← → step</span></div>
    <div class="scrub-wrap"><input type="range" class="scrub" min="0" max="1000" value="0" step="1" aria-label="Play timeline"><div class="ticks"></div></div>
    <div class="tp-row">
      <div class="tp-btns">
        <button class="tp reset" title="Reset">↺<span class="lbl"> Reset</span></button>
        <button class="tp back" title="Step back">⏮<span class="lbl"> Step</span></button>
        <button class="tp play">▶ Play</button>
        <button class="tp fwd" title="Step forward"><span class="lbl">Step </span>⏭</button>
      </div>
      <div class="tp-right">
        <div class="seg" role="group" aria-label="Speed"><span>Speed</span>${[0.5, 1, 1.5].map((v) => `<button data-v="${v}">${v}x</button>`).join('')}</div>
        <button class="tp labels" aria-pressed="${store.labels}" title="Show role tags">🏷<span class="lbl"> Labels</span></button>
      </div>
    </div>
  </div>`);
  const scrub = el.querySelector('.scrub'), phaseEl = el.querySelector('.phase'), playBtn = el.querySelector('.play'), ticks = el.querySelector('.ticks');
  let tickFor = null;
  const update = (t, tl, playing) => {
    if (!tl || !tl.full) return;
    if (tickFor !== tl) {
      tickFor = tl;
      ticks.innerHTML = tl.phases.map((p) => `<i style="left:${(p.t / tl.total) * 100}%"></i>`).join('');
    }
    scrub.value = Math.round((t / tl.total) * 1000);
    scrub.style.setProperty('--p', `${(t / tl.total) * 100}%`);
    const k = field.phaseAt(t);
    phaseEl.innerHTML = `<b>Phase ${k + 1}</b> · ${esc(tl.phases[k].label)}`;
    playBtn.innerHTML = playing ? '❚❚ Pause' : t >= tl.total ? '↻ Replay' : '▶ Play';
    playBtn.classList.toggle('on', !!playing);
  };
  field.onTick = update;
  const toggle = () => {
    if (field.playing) field.pause();
    else if (field.tl?.full && field.t > 0 && field.t < field.tl.total) { field.speed = store.speed; field.resume(); }
    else { onReset?.(); field.play('full', store.speed); }
  };
  const step = (dir) => {
    if (!field.tl?.full) field.buildTimeline('full');
    const ph = field.tl.phases.map((p) => p.t), t = field.t;
    const target = dir > 0 ? ph.find((x) => x > t + 5) : [...ph].reverse().find((x) => x < t - 5);
    field.seek(target ?? (dir > 0 ? field.tl.total : 0));
  };
  playBtn.addEventListener('click', toggle);
  el.querySelector('.reset').addEventListener('click', () => { onReset?.(); field.seek(0); });
  el.querySelector('.back').addEventListener('click', () => step(-1));
  el.querySelector('.fwd').addEventListener('click', () => step(1));
  scrub.addEventListener('input', () => field.seek((scrub.value / 1000) * (field.tl?.total || 1)));
  const segBtns = el.querySelectorAll('.seg button');
  const markSpeed = () => segBtns.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.v) === store.speed)));
  segBtns.forEach((b) => b.addEventListener('click', () => { store.speed = Number(b.dataset.v); field.speed = store.speed; save(); markSpeed(); }));
  markSpeed();
  el.querySelector('.labels').addEventListener('click', (e) => {
    store.labels = !store.labels; save();
    e.currentTarget.setAttribute('aria-pressed', String(store.labels));
    field.showLabels = store.labels;
    field.labelsOn = false;
    field.layers.labels.innerHTML = '';
    if (field.tl) field.renderAt(field.t);
    field.focus(field.focused);
  });
  const onKey = (e) => {
    if (e.target.closest('input:not([type=range]), textarea')) return;
    if (e.code === 'Space') { e.preventDefault(); toggle(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  };
  document.addEventListener('keydown', onKey);
  return { el, destroy: () => { document.removeEventListener('keydown', onKey); field.onTick = null; } };
}

// ───────── cheat sheet (matrix) ─────────
function renderMatrix() {
  const my = store.pos !== 'ANY' ? store.pos : null;
  const el = h(`<div>
    <div class="pb-head">
      <div><span class="eyebrow">Every play · every position</span><h1>Cheat sheet</h1></div>
      <div class="chips" role="group" aria-label="Highlight position">
        <button class="chip" data-pos="ANY">All</button>
        ${POSITIONS.map((p) => `<button class="chip" data-pos="${p}">${p}</button>`).join('')}
      </div>
    </div>
    <p class="muted" style="margin-top:-6px">Tap a play to watch it. ${my ? `The <b style="color:var(--text)">${POS_NAMES[my]}</b> column is highlighted.` : 'Pick a position to highlight its column.'}</p>
    <div class="legend" style="margin-bottom:12px">${Object.values(ROLE_INFO).map((r) => `<span><i style="background:${r.color}"></i>${r.label}</span>`).join('')}</div>
    <div class="matrix-wrap">
      <table class="matrix">
        <thead><tr><th class="sticky">Play</th>${POSITIONS.map((p) => `<th class="${p === my ? 'mine' : ''}">${p}</th>`).join('')}</tr></thead>
        <tbody>${CATEGORIES.map((c) => `<tr class="cat-row"><td class="sticky" colspan="1">${esc(c.name)}</td><td colspan="9"></td></tr>
          ${SITUATIONS.filter((s) => s.cat === c.id).map((s) => `<tr data-id="${s.id}">
            <td class="sticky"><b>${esc(s.title)}</b><span>${esc(s.runnersLabel)}${s.outsLabel ? ' · ' + esc(s.outsLabel) : ''}</span></td>
            ${POSITIONS.map((p) => { const j = s.jobs[p]; return `<td class="${p === my ? 'mine' : ''}" title="${esc(POS_NAMES[p] + ': ' + j.text)}"><span class="cell" style="--c:${ROLE_INFO[j.role].color}">${esc(shortLabel(s, p))}</span></td>`; }).join('')}
          </tr>`).join('')}`).join('')}
        </tbody>
      </table>
    </div>
  </div>`);
  el.querySelectorAll('.chip').forEach((c) => {
    c.setAttribute('aria-pressed', String(c.dataset.pos === store.pos));
    c.addEventListener('click', () => { store.pos = c.dataset.pos; save(); route(); });
  });
  el.querySelectorAll('tr[data-id]').forEach((tr) => tr.addEventListener('click', () => { location.hash = '#/playbook/' + tr.dataset.id; }));
  view.appendChild(el);
}

// ───────── stats ─────────
function renderStats() {
  const byPos = POSITIONS.map((p) => {
    let s = 0, c = 0;
    for (const k in store.jobs) if (k.endsWith(':' + p)) { s += store.jobs[k].s; c += store.jobs[k].c; }
    return { p, s, c };
  });
  const byCat = Object.entries(DECISION_CATS).map(([id, name]) => {
    let s = 0, c = 0;
    for (const q of DECISIONS) if (q.cat === id && store.dec[q.id]) { s += store.dec[q.id].s; c += store.dec[q.id].c; }
    return { name, s, c };
  });
  const tough = Object.entries(store.jobs)
    .filter(([, r]) => r.c < r.s)
    .map(([k, r]) => ({ k, r, acc: r.c / r.s }))
    .sort((a, b) => a.acc - b.acc || b.r.s - a.r.s)
    .slice(0, 8);
  const bar = (label, s, c) => `<div class="bar"><span>${label}</span><div class="track"><div class="fill" style="width:${pct(c, s)}%"></div></div><span class="num">${s ? pct(c, s) + '%' : '–'}</span></div>`;
  const el = h(`<div>
    <div class="pb-head"><div><span class="eyebrow">How you're doing</span><h1>Stats</h1></div></div>
    <div class="stat-grid">
      <section class="panel"><h3 style="font-size:18px;margin-bottom:12px">Know your job · by position</h3>
        <div class="bars">${byPos.map((x) => bar(x.p, x.s, x.c)).join('')}</div></section>
      <section class="panel"><h3 style="font-size:18px;margin-bottom:12px">Quick decisions</h3>
        <div class="bars">${byCat.map((x) => bar(x.name, x.s, x.c)).join('')}</div>
        <p class="muted" style="margin:14px 0 0;font-size:14px">Best streak: <b style="color:var(--accent)">${store.best}</b> · Rounds played: <b style="color:var(--text)">${store.rounds}</b></p>
      </section>
      <section class="panel"><h3 style="font-size:18px;margin-bottom:12px">Plays to work on</h3>
        <div class="tough">${tough.length ? tough.map(({ k, r }) => {
          const [sid, p] = k.split(':'); const s = sitById(sid);
          return s ? `<a href="#/playbook/${sid}"><span style="color:var(--text);font-weight:500">${p} · ${esc(s.title)} (${esc(s.runnersLabel)})</span><span>${r.c}/${r.s}</span></a>` : '';
        }).join('') : '<p class="empty">Nothing yet. Missed plays will show up here so you can study them.</p>'}</div>
      </section>
    </div>
    <p style="margin-top:22px"><button class="btn ghost small reset">Reset my stats</button></p>
  </div>`);
  el.querySelector('.reset').addEventListener('click', () => {
    if (!confirm('Reset all stats on this device?')) return;
    store.jobs = {}; store.dec = {}; store.best = 0; store.rounds = 0; save(); route();
  });
  view.appendChild(el);
}

route();
