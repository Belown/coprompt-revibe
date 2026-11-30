// The demo canvas: a shared notebook drawn like the app (frontend/), played by a script. A scene is a deterministic
// async function of player calls (move, select, type, click, regenerate…). Every wait goes through tween(), which
// advances only while playing, so the same script can be paused, measured (total length, chapter marks) and
// scrubbed: a seek replays the script from the start, skipping time until it reaches the target.
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { motion, AnimatePresence } from 'motion/react';

export const WHO = { A: { name: 'Alice', c: '#c33a66' }, B: { name: 'Bob', c: '#2d62c4' }, C: { name: 'CoPrompt', c: '#44454c' } };
// the four mechanisms, with the app's colours and wording (frontend/src/lib/util.js, MECH)
export const MECH = {
  refer: { c: '#a85b08', does: 'rebuild my prompt from the target' },
  request: { c: '#0a74a5', does: 'ask its owner to finish it; mine follows' },
  share: { c: '#b2357f', does: 'offer my source to its owner' },
  link: { c: '#6b4fd6', does: 'keep both in sync' },
};
const W = 960; // the canvas is drawn at this width and scaled to fit
const ABORT = Symbol('abort'), STOP = Symbol('stop');
const ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const OFF = { A: { k: 'stage', x: 1.04, y: .3 }, B: { k: 'stage', x: .55, y: 1.06 }, C: { k: 'stage', x: 0, y: 0 } };

class Player {
  constructor(scene, measuring) {
    this.scene = scene; this.subs = new Set(); this.v = 0; this.tok = 0; this.els = {};
    this.playing = false; this.started = false; this.ended = false; this.measuring = measuring; this.choice = null;
    this.load();
    if (!measuring) this.measure();
  }
  // a silent run to the end: total length and chapter marks (with the reader's choice, once made)
  measure() {
    const m = new Player(this.scene, true); m.marks = []; m.choice = this.choice;
    m.run(Infinity).then(() => { this.meta = { total: m.time, marks: m.marks }; this.chooseAt = m.chooseAt; this.emit(); });
  }
  sub = f => { this.subs.add(f); return () => this.subs.delete(f); };
  emit() { this.v++; this.subs.forEach(f => f()); }
  load() {
    Object.values(this.cur ?? {}).forEach(c => c.hot?.removeAttribute('data-hot')); // starting over: nothing is hovered
    this.doc = structuredClone(this.scene.doc);
    this.doc.edges ??= []; this.doc.msgs ??= []; this.doc.flags ??= {};
    this.cur = {};
    for (const w of 'ABC') this.cur[w] = { a: OFF[w], prev: OFF[w], t: 1, on: false, clicks: 0, bend: 1, last: null, from: null };
    this.time = 0;
  }
  async run(skip = 0) {
    const tok = ++this.tok;
    this.load(); this.skip = skip; this.ended = false; this.emit();
    try {
      await this.scene.play(this);
      if (tok === this.tok) { this.ended = true; this.playing = false; this.emit(); }
    } catch (e) { if (e !== ABORT && e !== STOP) throw e; }
  }
  play() { if (!this.started || this.ended) { this.started = true; this.run(0); } this.playing = true; this.auto = false; this.emit(); }
  pause(auto) { this.playing = false; this.auto = auto; this.emit(); }
  seek(t) { this.started = true; this.run(t); }

  // the reader's turn. ask: the scene stops on a question until they go on (a seek or a measure runs through it).
  async ask(q, go = 'Show me') {
    if (this.measuring || this.skip > 0) return;
    this.set(d => { d.ask = { q, go }; }); this.pause(false);
    await this.wait(1);
    this.set(d => { d.ask = null; });
  }
  // choose: the scene waits for the reader to pick a mechanism in the wiki, then plays that branch
  async choose() {
    if (this.measuring) { this.chooseAt = this.time; if (!this.choice) throw STOP; }
    if (this.choice) return this.choice;
    const tok = this.tok;
    this.set(d => { d.picking = true; }); this.pause(false);
    const c = await new Promise(res => { this.onChoice = res; });
    if (tok !== this.tok) throw ABORT;
    this.set(d => { d.picking = false; });
    return c;
  }
  pick = c => { this.choice = c; this.measure(); this.playing = true; this.emit(); this.onChoice?.(c); };
  retry() { this.choice = null; this.ended = false; this.measure(); this.seek(this.chooseAt); }

  // the one clock: f(t) for t in [0, 1] over ms of play time
  tween(ms, f) {
    const tok = this.tok;
    if (this.skip >= ms) { this.skip -= ms; this.time += ms; this.expire(); f?.(1); return Promise.resolve(); }
    let done = this.skip, last = performance.now(); const base = this.time;
    this.skip = 0;
    return new Promise((res, rej) => {
      const step = now => {
        if (tok !== this.tok) return rej(ABORT);
        if (this.playing) done += Math.min(now - last, 64);
        last = now;
        const t = Math.min(1, done / ms);
        this.time = base + t * ms; this.expire(); f?.(t);
        t >= 1 ? res() : requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }
  wait = ms => this.tween(ms);
  set(f) { f(this.doc); this.emit(); }
  b = id => id === 'modal' ? this.doc.modal : this.doc.blocks.find(b => b.id === id);
  cap(text) { this.marks?.push({ t: this.time, text }); this.set(d => { d.cap = text; }); }
  // the app's toast: on play time, so a seek shows the same toasts at the same moments
  toast(text, ms = 3400) { this.set(d => { d.toast = { text, until: this.time + ms }; }); }
  expire() { if (this.doc.toast && this.time >= this.doc.toast.until) { this.doc.toast = null; this.emit(); } }

  // pointers
  async move(w, k, x = .5, y = .5, ms = 650) {
    const c = this.cur[w];
    if (k !== `caret.${w}`) [...this.doc.blocks, this.doc.modal].forEach(b => { if (b?.caret?.w === w) b.caret = null; });
    Object.assign(c, { prev: c.a, from: c.last, a: { k, x, y }, t: 0, on: true, bend: -c.bend });
    this.emit();
    await this.tween(ms, t => { c.t = t; });
  }
  async leave(w) { await this.move(w, OFF[w].k, OFF[w].x, OFF[w].y, 700); this.cur[w].on = false; this.emit(); }
  async click(w) {
    const c = this.cur[w]; c.clicks++; c.down = true; this.emit();
    await this.wait(150); c.down = false; this.emit(); await this.wait(150);
  }
  async press(w, k, x, y) { await this.move(w, k, x, y); await this.click(w); }

  // text: a prompt (or the dialog's input) is a string; [[…]] marks a node
  async select(w, id, text, f = 'prompt') {
    const b = this.b(id), s = b[f].indexOf(text);
    if (s < 0) throw new Error(`select: “${text}” not in ${id}.${f}`);
    b.caret = { w, i: s, f }; b.sel = null; this.emit();
    if (w !== 'C') await this.move(w, `caret.${w}`, .5, .7, 600);
    b.sel = { w, s, e: s, f };
    await this.tween(text ? 220 + text.length * 18 : 0, t => {
      const e = s + Math.round(t * text.length);
      if (e !== b.sel.e) { b.sel.e = b.caret.i = e; this.emit(); }
    });
  }
  async type(w, id, text, f = 'prompt') {
    const b = this.b(id), c = this.cur[w];
    c.on = false; // like a real pointer, it hides while its owner types
    if (b.sel?.f === f && b.sel.e > b.sel.s) {
      const { s, e } = b.sel;
      b[f] = b[f].slice(0, s) + b[f].slice(e); b.caret = { w, i: s, f };
      b.sel = null; this.emit(); await this.wait(160);
    }
    b.sel = null;
    if (b.caret?.w !== w || b.caret.f !== f) b.caret = { w, i: b[f].length, f };
    for (let n = 0; n < text.length; n++) {
      const i = b.caret.i;
      b[f] = b[f].slice(0, i) + text[n] + b[f].slice(i); b.caret.i++; this.emit();
      await this.wait(w === 'C' ? 26 : text[n] === ' ' ? 80 : 36 + (n * 37) % 26);
    }
  }
  async edit(w, id, from, to, f) { await this.select(w, id, from, f); await this.type(w, id, to, f); }
  // CoPrompt rewrites a prompt: only the part that differs is retyped
  async rewrite(id, to, busy = 'Rewriting prompt…') {
    const from = this.b(id).prompt;
    let p = 0, q = 0;
    while (p < from.length && from[p] === to[p]) p++;
    while (q < from.length - p && q < to.length - p && from[from.length - 1 - q] === to[to.length - 1 - q]) q++;
    const b = this.b(id);
    b.busy = busy; this.emit(); await this.wait(500);
    b.caret = { w: 'C', i: p, f: 'prompt' }; b.sel = { w: 'C', s: p, e: from.length - q, f: 'prompt' }; this.emit();
    await this.wait(400);
    await this.type('C', id, to.slice(p, to.length - q));
    await this.wait(300); b.caret = null; b.busy = null; this.emit();
  }
  // the selection toolbar (Fig. 4a): Make node turns the selected phrase into a chip
  async makeNode(w, id) {
    const b = this.b(id);
    b.bubble = true; this.emit(); await this.wait(250);
    await this.press(w, `${id}.mk`, .5, .6);
    const { s, e } = b.sel;
    b.prompt = `${b.prompt.slice(0, s)}[[${b.prompt.slice(s, e)}]]${b.prompt.slice(e)}`;
    b.sel = b.caret = null; b.bubble = false; this.emit(); await this.wait(300);
  }
  async regen(id, code, busy = 'Generating code…') {
    const b = this.b(id), old = b.code ?? '';
    b.busy = busy; this.emit(); await this.wait(650);
    const ol = old.split('\n'), nl = code.split('\n');
    if (old && ol.some(l => !nl.includes(l))) { b.gone = ol.map(l => !nl.includes(l)); this.emit(); await this.wait(500); }
    b.gone = null; b.add = old ? nl.map(l => !ol.includes(l)) : null; b.gen = (b.gen ?? 0) + 1; b.code = ''; this.emit();
    await this.tween(code.length * 14, t => {
      const n = Math.round(t * code.length);
      if (n !== b.code.length) { b.code = code.slice(0, n); this.emit(); }
    });
    b.busy = null; this.emit();
  }
  async exec(id, out) {
    const b = this.b(id);
    b.busy = 'Running…'; this.emit(); await this.wait(550);
    b.out = out; b.busy = null; this.emit(); await this.wait(200);
  }
  async night(clock, online, label = 'Overnight') {
    this.set(d => { d.dim = label; }); await this.wait(900);
    this.set(d => { d.clock = clock; d.online = online; }); await this.wait(900);
    this.set(d => { d.dim = null; }); await this.wait(300);
  }

  // drawn every frame from the live layout: pointers and the element under each pointer
  frame(root, scale) {
    const R = root.getBoundingClientRect();
    const find = k => k === 'stage' ? root : root.querySelector(`[data-k="${k}"]`);
    const at = a => {
      const el = find(a.k); if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: (r.left - R.left + a.x * r.width) / scale, y: (r.top - R.top + a.y * r.height) / scale };
    };
    for (const w of 'AB') {
      const c = this.cur[w], el = this.els[w]; if (!el) continue;
      const to = at(c.a) ?? c.last ?? at(OFF[w]);
      let p = to;
      if (c.t < 1) {
        const from = at(c.prev) ?? c.from ?? to, e = ease(c.t);
        const dx = to.x - from.x, dy = to.y - from.y, d = Math.hypot(dx, dy) || 1, off = Math.min(70, d * .18) * c.bend * Math.sin(Math.PI * e);
        p = { x: from.x + dx * e - dy / d * off, y: from.y + dy * e + dx / d * off };
      }
      c.last = p;
      el.style.transform = `translate(${p.x}px,${p.y}px)`;
      // the element under a settled pointer looks hovered, and pressed while it clicks
      const hk = c.on && c.t >= 1 ? c.a.k : null;
      if (hk !== c.hk || !c.hot?.isConnected) {
        c.hot?.removeAttribute('data-hot');
        c.hot = hk && hk !== 'stage' ? find(hk) : null; c.hk = hk;
        if (c.hot) { c.hot.dataset.hot = w; c.hot.style.setProperty('--hot', WHO[w].c); }
      }
      if (c.hot) c.hot.toggleAttribute('data-press', !!c.down);
    }
    this.onFrame?.();
  }
}

// ---------- the app's pieces (frontend/src/components) ----------
// icons: the app's stroked set (frontend/src/components/Icon.jsx, Lucide geometry), the ones the canvas uses
const ICONS = {
  refer: '<path d="M12 13V7"/><path d="M18 2h1a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20"/><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2"/><path d="m9 10 3-3 3 3"/><path d="m9 5 3-3 3 3"/>',
  request: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><path d="M6 9v12"/>',
  share: '<path d="m3 8 4-4 4 4"/><path d="M7 4v16"/><path d="M11 12h4"/><path d="M11 16h7"/><path d="M11 20h10"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  node: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>',
  play: '<path d="M6 4.5v15l13-7.5z"/>',
  sparkles: '<path d="M9.94 15.5a2 2 0 0 0-1.44-1.44l-6.13-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.13a.5.5 0 0 1 .96 0l1.58 6.13a2 2 0 0 0 1.44 1.44l6.13 1.58a.5.5 0 0 1 0 .96l-6.13 1.58a2 2 0 0 0-1.44 1.44l-1.58 6.13a.5.5 0 0 1-.96 0z"/>',
  bulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  comment: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  loader: '<path d="M21 12a9 9 0 1 1-6.22-8.56"/>',
  pencil: '<path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/>',
  highlight: '<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>',
  tree: '<path d="M3 5h18"/><path d="M7 12h14"/><path d="M11 19h10"/><path d="M3 5v7a2 2 0 0 0 2 2h2"/><path d="M7 12v5a2 2 0 0 0 2 2h2"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
};
export const Ic = ({ n }) => <svg viewBox="0 0 24 24" className="ai" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[n] }} />;
// a mechanism is always named the way the app names it: its icon, then its name, in its colour (bits.jsx, MechTag)
export const MechTag = ({ t }) => <span className="mtag" style={{ '--c': MECH[t].c }}><Ic n={t} />{t}</span>;

const Av = ({ w, dim }) => <span className={'av' + (dim ? ' away' : '')} style={{ '--who': WHO[w].c }} title={WHO[w].name}>{WHO[w].name[0]}</span>;
const Dots = ({ kinds }) => kinds.length ? <span className="dots">{kinds.map(t => <i key={t} style={{ background: MECH[t].c }} />)}</span> : null;
// the mechanisms a block (or one of its nodes) takes part in: doc.edges holds the scene's actions, {kind, from, to}
const kindsOn = (edges, id) => [...new Set(edges.filter(e => MECH[e.kind] && [e.from, e.to].some(k => k === id || k.startsWith(id + ':'))).map(e => e.kind))];

function Caret({ w }) {
  return <span className="caret" data-k={`caret.${w}`} style={{ '--who': WHO[w].c }}><i>{WHO[w].name}</i></span>;
}

const FMT = [['B', 'fb'], ['I', 'fi'], ['U', 'fu'], ['S', 'fs'], ['</>', 'fc']];
function Bubble({ id }) {
  return (
    <span className="bubble-at"><span className="bubble">
      {FMT.map(([l, c]) => <button key={c} className={c} tabIndex={-1}>{l}</button>)}
      <button tabIndex={-1}><Ic n="highlight" /></button><span className="bsep" />
      <button className="mk" data-k={`${id}.mk`} tabIndex={-1}><Ic n="node" />Make node</button>
    </span></span>
  );
}

// a prompt string with its nodes, the selection and the caret; pre prefixes the nodes' keys (the wiki's copy)
function Text({ b, f, flags, tgt, pre = '' }) {
  const s = b[f], sel = b.sel?.f === f ? b.sel : null, caret = b.caret?.f === f ? b.caret : null;
  const lo = sel ? Math.min(sel.s, sel.e) : -1, hi = sel ? Math.max(sel.s, sel.e) : -1;
  const root = []; let cur = root, run = null, chips = 0, key = 0;
  const flush = () => {
    if (!run) return;
    cur.push(run.sel ? <mark key={key++} className="sel" style={{ '--who': WHO[sel.w].c }}>{run.s}</mark> : run.s); run = null;
  };
  for (let i = 0; i <= s.length; i++) {
    if (b.bubble && f === 'prompt' && i === lo) { flush(); cur.push(<Bubble key={key++} id={b.id} />); }
    if (caret?.i === i) { flush(); cur.push(<Caret key={key++} w={caret.w} />); }
    if (i === s.length) break;
    if (s.startsWith('[[', i)) { flush(); const kids = []; root.push({ kids, n: chips++ }); cur = kids; i++; continue; }
    if (s.startsWith(']]', i)) { flush(); cur = root; i++; continue; }
    const inSel = i >= lo && i < hi;
    if (!run || run.sel !== inSel) { flush(); run = { s: '', sel: inSel }; }
    run.s += s[i];
  }
  flush();
  return root.map(x => {
    if (!x?.kids) return x;
    const k = `${b.id}:n${x.n}`, fl = flags[k], m = MECH[fl];
    return <span key={k} data-k={pre + k} className={'node' + (fl === 'src' ? ' src' : '') + (tgt === k ? ' tsel' : '')}
      style={m ? { borderColor: m.c } : null}>{x.kids}{m && <span className="nd"><i style={{ background: m.c }} /></span>}</span>;
  });
}

const tint = l => l.split(/('[^']*'|#.*$|\b\d+(?:\.\d+)?\b)/).map((t, i) =>
  i % 2 ? <span key={i} className={t[0] === "'" ? 'tk-s' : t[0] === '#' ? 'tk-c' : 'tk-n'}>{t}</span> : t);
function Code({ b }) {
  return (
    <pre className="code">{b.code.split('\n').map((l, i) =>
      <span key={`${b.gen ?? 0}-${i}`} data-k={`${b.id}.L${i}`} className={'ln' + (b.gone?.[i] ? ' gone' : '') + (b.add?.[i] ? ' add' : '') + (b.hl?.includes(i) ? ' flag' : '')}>{tint(l)}</span>)}</pre>
  );
}

// ---------- outputs ----------
// Pairwise correlations of the real Titanic data (frontend/public/app/data/titanic.csv), computed with pandas after
// Alice's cleaning: Age filled with the median, Sex encoded female = 1. Rounded to two decimals.
const R = {
  'Survived Pclass': -0.34, 'Survived Sex': 0.54, 'Survived Age': -0.06, 'Survived SibSp': -0.04, 'Survived Parch': 0.08,
  'Survived Fare': 0.26, 'Pclass Sex': -0.13, 'Pclass Age': -0.34, 'Pclass SibSp': 0.08, 'Pclass Parch': 0.02,
  'Pclass Fare': -0.55, 'Sex Age': -0.08, 'Sex SibSp': 0.11, 'Sex Parch': 0.25, 'Sex Fare': 0.18, 'Age SibSp': -0.23,
  'Age Parch': -0.17, 'Age Fare': 0.10, 'SibSp Parch': 0.41, 'SibSp Fare': 0.16, 'Parch Fare': 0.22,
};
export const ALL = ['Survived', 'Pclass', 'Sex', 'Age', 'SibSp', 'Parch', 'Fare'];
const corr = (a, b) => a === b ? 1 : R[`${a} ${b}`] ?? R[`${b} ${a}`];
// positive = warm, negative = cool; the number is printed too, so colour is never the only cue
const fill = v => `hsl(${v >= 0 ? 12 : 214} 72% ${97 - Math.abs(v) * 44}%)`;
const fmt = v => (Math.sign(v) * Math.round(Math.abs(v) * 10) / 10 || 0).toFixed(1).replace('0.', '.');
const pop = { initial: { opacity: 0, scale: .3 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: .3 }, transition: { type: 'spring', stiffness: 380, damping: 32 } };

function Heat({ cols }) {
  return (
    <div className="heat" role="img" aria-label={`Correlation heatmap of ${cols.join(', ')}`}>
      <AnimatePresence mode="popLayout" initial={false}>
        {cols.map((a, i) => <motion.span layout {...pop} key={'r' + a} className="hl" style={{ gridRow: i + 2, gridColumn: 1 }}>{a}</motion.span>)}
        {cols.map((a, j) => <motion.span layout {...pop} key={'c' + a} className="hc" style={{ gridRow: 1, gridColumn: j + 2 }}><i>{a}</i></motion.span>)}
        {cols.flatMap((a, i) => cols.map((c, j) =>
          <motion.span layout {...pop} key={a + '|' + c} className="cell" style={{ gridRow: i + 2, gridColumn: j + 2, background: fill(corr(a, c)) }}>{fmt(corr(a, c))}</motion.span>))}
      </AnimatePresence>
    </div>
  );
}
function Out({ o }) {
  if (o.heat) return <Heat cols={o.heat} />;
  if (o.err) return <pre className="err">{o.err}</pre>;
  if (o.text) return <p className="otext">{o.text}</p>;
  if (o.skew) return <table className="skew"><tbody>{o.skew.map(([k, v]) =>
    <tr key={k} className={Math.abs(v) > 2 ? 'hi' : ''}><td>{k}</td><td>{v.toFixed(2)}</td><td><i style={{ width: Math.abs(v) * 14 }} /></td></tr>)}</tbody></table>;
  if (o.bars) return <div className="bars">{o.bars.map(([k, v]) => <span key={k} style={{ '--h': v }}><b>{k}</b>{String(v).replace('0.', '.')}</span>)}</div>;
  return null;
}
const outKind = o => Object.keys(o)[0];

// ---------- notebook: a heading (the task) over each prompt block, as in the app's editor ----------
const rise = { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -4 }, transition: { duration: .25 } };

function Block({ b, d }) {
  const here = 'AB'.includes(b.caret?.w) ? b.caret.w : null; // someone is typing in it (PromptBlock's presence)
  return (
    <motion.div layout="position" className="task">
      <div className="hb" data-k={`${b.id}.h`}><span className="lvl">H2</span><Av w={b.who} /><span className="htext">{b.title}</span></div>
      <div data-block data-k={b.id} className={'nb' + (here ? ' here' : '')} style={{ '--who': WHO[here ?? b.who].c }}>
        <AnimatePresence>{b.tag && <motion.span {...rise} key={b.tag} className="newtag">{b.tag}</motion.span>}</AnimatePresence>
        {here && <span className="presence"><Ic n="pencil" />{WHO[here].name}</span>}
        <div className="phead">
          <Av w={b.who} />
          <p className="prompt" data-k={`${b.id}.prompt`}><Text b={b} f="prompt" flags={d.flags} /></p>
          <Dots kinds={kindsOn(d.edges, b.id)} />
          <span className="tools">{['node', 'bulb', 'history', 'comment'].map(n => <button key={n} tabIndex={-1}><Ic n={n} /></button>)}</span>
        </div>
        <AnimatePresence>{b.busy && <motion.div {...rise} className="busy"><Ic n="loader" />{b.busy}</motion.div>}</AnimatePresence>
        <AnimatePresence>{b.popup && <motion.div {...rise} className="offer" key="offer">
          <b>{b.popup.title}</b>
          {b.popup.lines.map(l => <p key={l}>{l}</p>)}
          <span><button data-k={`${b.id}.decline`}>Decline</button><button data-k={`${b.id}.accept`} className="primary">Accept</button></span>
        </motion.div>}</AnimatePresence>
        {b.code != null && !b.hideCode && <Code b={b} />}
        <div className="runbar">
          <button className="gen" data-k={`${b.id}.gen`}><Ic n="sparkles" />{b.code || b.hideCode ? 'Update code' : 'Generate code'}<kbd>Enter</kbd></button>
          <button className="run" data-k={`${b.id}.run`}><Ic n="play" />Run</button>
          <button className="rst">Reset</button>
        </div>
        <AnimatePresence mode="popLayout" initial={false}>
          {b.out && <motion.div {...rise} key={outKind(b.out)} className="out" data-k={`${b.id}.out`}><Out o={b.out} /></motion.div>}
        </AnimatePresence>
        <AnimatePresence>{b.why && <motion.p {...rise} key={b.why} className="why">{b.why}</motion.p>}</AnimatePresence>
      </div>
    </motion.div>
  );
}

function Pointer({ p, w }) {
  const c = p.cur[w];
  return (
    <div className={'ptr' + (c.on ? '' : ' off')} ref={el => { if (el) p.els[w] = el; }} style={{ '--who': WHO[w].c }} aria-hidden="true">
      {c.clicks > 0 && <i key={c.clicks} className="rip" />}
      <svg viewBox="0 0 20 22" width="20" height="22"><path d="M3 2v16.2l4.3-4.1 3 6.6 2.9-1.3-3-6.5h6.1z" /></svg>
      <span>{WHO[w].name}</span>
    </div>
  );
}

// ---------- sidebar: Prompt Wiki over Messages (Wiki.jsx, Messages.jsx) ----------
const PickCtx = createContext(null); // set while a scene waits for the reader to pick a mechanism
function Pills({ id, show }) {
  const pick = useContext(PickCtx);
  if (!show) return null;
  return <span className={'pills' + (pick ? ' live' : '')}>{Object.keys(MECH).map(t =>
    <button key={t} className="pill" data-k={`wiki.${id}.${t}`} style={{ '--c': MECH[t].c }} tabIndex={pick ? 0 : -1}
      title={pick ? `${t}: ${MECH[t].does}` : undefined} aria-label={pick ? t : undefined}
      onClick={pick ? e => { e.stopPropagation(); pick(t); } : undefined}><Ic n={t} /></button>)}</span>;
}

function Wiki({ d }) {
  const src = d.source;
  const target = id => !!src && src.b !== id; // the app offers all four on a teammate's prompt or task
  return (
    <section className="pane wiki">
      <h3 className="pane-h"><Ic n="tree" />Prompt Wiki<span className="help">?</span></h3>
      <AnimatePresence mode="wait" initial={false}>
        {src ? <motion.div {...rise} key="src" className="srcbar">
          <div className="sb-top"><Ic n="node" /><span>Source <code>{src.label}</code></span><Ic n="x" /></div>
          <dl className="sb-mechs">{Object.entries(MECH).map(([t, m]) => <div key={t} style={{ '--c': m.c }}><dt><Ic n={t} />{t}</dt><dd>{m.does}</dd></div>)}</dl>
        </motion.div> : <motion.div {...rise} key="legend" className="legend">{Object.keys(MECH).map(t => <MechTag key={t} t={t} />)}</motion.div>}
      </AnimatePresence>
      <div className={'tree' + (src ? ' picking' : '')}>
        {d.blocks.map(b => <div key={b.id}>
          <div className={'wrow wh' + (src && !target(b.id) ? ' nope' : '')}>
            <span className="hl">H2</span><Av w={b.who} /><span className="wtext">{b.title}</span>
            <Pills id={b.id + '.h'} show={target(b.id)} />
          </div>
          <div className={'wrow wp' + (src?.b === b.id ? ' is-src' : '')} data-k={`wiki.${b.id}`}>
            <Dots kinds={kindsOn(d.edges, b.id)} /><Av w={b.who} />
            <span className="wtext"><Text b={{ id: b.id, prompt: b.prompt }} f="prompt" flags={d.flags} tgt={d.tgt} pre="wiki." /></span>
            {src?.b === b.id ? <span className="srctag">source</span> : <Pills id={b.id} show={target(b.id)} />}
          </div>
        </div>)}
      </div>
    </section>
  );
}

const Line = ({ lbl, w, l }) => <div className="mline"><span className="lbl">{lbl}</span><Av w={w} /><span className="jump">“{l}”</span></div>;
function Messages({ d }) {
  const open = d.msgs.filter(m => m.state === 'open').length;
  return (
    <section className="pane msgs">
      <h3 className="pane-h"><Ic n="inbox" />Messages{open > 0 && <span className="count">{open} new</span>}</h3>
      <AnimatePresence initial={false}>
        {d.msgs.map(m => <motion.div layout {...rise} key={m.id} data-k={`msg.${m.id}`} className={'msg' + (m.state === 'open' ? ' new' : '')}>
          <div className="mtop">
            {m.state === 'open' && <span className="udot" />}<MechTag t={m.kind} />
            <em key={m.state} className="mstat" data-s={m.state}>{m.state}</em>
            <span className="grow" />{m.kind === 'link' && m.state === 'active' && <button tabIndex={-1}>Unlink</button>}
          </div>
          <Line lbl="From" w={m.from} l={m.fl} /><Line lbl="To" w={m.to} l={m.tl} />
          {m.note && <div className="mmsg">{m.note}</div>}
        </motion.div>)}
      </AnimatePresence>
      {(!d.msgs.length || d.quiet) && <p className="none">Nothing new</p>}
    </section>
  );
}

function Sidebar({ d }) {
  return (
    <aside className="side">
      <Wiki d={d} />
      <Messages d={d} />
      <AnimatePresence>{d.checks && <motion.section {...rise} className="pane checks">
        <h3 className="pane-h">{d.checks.title}</h3>
        {d.checks.runs.map((r, i) => <div key={i} className={'run ' + (r == null ? 'wait' : r ? 'yes' : 'no')}>
          <span>{d.checks.label}</span><em>{r == null ? 'asking the model…' : r ? 'fulfilled' : 'not fulfilled'}</em></div>)}
        {d.checks.foot && <p className="foot">{d.checks.foot}</p>}
      </motion.section>}</AnimatePresence>
    </aside>
  );
}

// the dialog a mechanism opens for its optional note (mechanisms.js, mech)
function Dialog({ m }) {
  return (
    <motion.div className="modal" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .2 }}>
      <motion.div className="dlg" initial={{ y: 8 }} animate={{ y: 0 }}>
        <h4>{m.title}</h4>
        <p>{m.body}</p>
        <p className="inp" data-k="modal.input"><Text b={m} f="input" flags={{}} />{!m.input && <span className="ph">{m.ph}</span>}</p>
        <div className="btns"><button>Cancel</button><button className="primary" data-k="modal.ok">{m.ok}</button></div>
      </motion.div>
    </motion.div>
  );
}

const LOGO = `${import.meta.env.BASE_URL}favicon.svg`; // the app's logo (frontend/public/favicon.svg)
function Canvas({ p, h }) {
  const d = p.doc;
  const night = /^(2[0-3]|0[0-5])/.test(d.clock);
  return (
    <div className="canvas" style={{ width: W, height: h }}>
      <div className="bar">
        <img className="logo" src={LOGO} alt="" width="24" height="24" />
        <b className="brand">CoPrompt <small>revibe · CHI ’24</small></b>
        <span className="me"><Av w="B" />You are Bob</span>
        <span className="grow" />
        <AnimatePresence mode="wait"><motion.span {...rise} key={d.clock} className={'clock' + (night ? ' night' : '')}>{night ? '☾' : '☀'} {d.clock}</motion.span></AnimatePresence>
        <span className="people">{['A', 'B'].map(w => <Av key={w} w={w} dim={!d.online.includes(w)} />)}</span>
      </div>
      <div className="body">
        <div className="nbk">{d.blocks.map(b => <Block key={b.id} b={b} d={d} />)}</div>
        <Sidebar d={d} />
      </div>
      <AnimatePresence>{d.modal && <Dialog key="modal" m={d.modal} />}</AnimatePresence>
      <AnimatePresence>{d.toast && <motion.div key={d.toast.text} className="toast" {...rise}>{d.toast.text}</motion.div>}</AnimatePresence>
      <AnimatePresence>{d.dim && <motion.div className="dim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .5 }}><span>{d.dim}</span></motion.div>}</AnimatePresence>
      <Pointer p={p} w="A" /><Pointer p={p} w="B" />
    </div>
  );
}


const ICON = { play: 'M8 5.5v13l10.5-6.5z', pause: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z',
  again: 'M5 12a7 7 0 1 0 2.1-5M5 4.5V8h3.5' };
const Icon = ({ k }) => <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" className={'ic ' + k}><path d={ICON[k]} /></svg>;
const mmss = ms => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// a figure on the page: the canvas, its timeline and the line that says what is happening
export function Demo({ scene, n, title }) {
  const [p] = useState(() => new Player(scene));
  useSyncExternalStore(p.sub, () => p.v);
  const fig = useRef(), box = useRef(), stage = useRef(), range = useRef(), clock = useRef();
  const [scale, setScale] = useState(1);
  const [h, setH] = useState(scene.h); // grows to the tallest the notebook gets, never shrinks, so the page doesn't jump back

  // as wide as the column allows, but never taller than the screen minus the controls and the caption below it
  useLayoutEffect(() => {
    const fit = () => setScale(Math.max(.5, Math.min(1.2, fig.current.clientWidth / W, (innerHeight - 190) / h)));
    const ro = new ResizeObserver(fit); ro.observe(fig.current); addEventListener('resize', fit); fit();
    return () => { ro.disconnect(); removeEventListener('resize', fit); };
  }, [h]);
  useLayoutEffect(() => {
    const body = stage.current.querySelector('.body');
    const ro = new ResizeObserver(() => setH(h => Math.max(h, body.offsetTop + body.offsetHeight)));
    ro.observe(body); return () => ro.disconnect();
  }, []);
  useEffect(() => { // never starts by itself; once started, it pauses while off screen and resumes when back
    const io = new IntersectionObserver(([e]) => {
      p.visible = e.isIntersecting;
      if (e.isIntersecting && e.intersectionRatio >= .55) { if (p.auto) p.play(); }
      else if (!e.isIntersecting && p.playing) p.pause(true);
    }, { threshold: [0, .55] });
    io.observe(box.current); return () => io.disconnect();
  }, [p]);
  useEffect(() => {
    let raf;
    p.onFrame = () => {
      if (!range.current || !p.meta) return;
      range.current.value = p.time;
      range.current.style.setProperty('--fill', `${p.time / p.meta.total * 100}%`);
      clock.current.textContent = `${mmss(p.time)} / ${mmss(p.meta.total)}`;
    };
    const loop = () => { if (p.visible !== false && stage.current) p.frame(stage.current, scale); raf = requestAnimationFrame(loop); };
    loop(); return () => cancelAnimationFrame(raf);
  }, [p, scale]);

  const m = p.meta;
  const takeaway = typeof scene.takeaway === 'function' ? scene.takeaway(p.choice) : scene.takeaway;
  const d = p.doc, turn = d.picking || d.ask; // the reader's turn: the scene waits for them, not for play
  const toggle = () => turn ? null : p.playing ? p.pause(false) : p.play();
  return (
    <figure className="demo" ref={fig}>
      <figcaption><span className="sn">Scene {n}</span>{title}</figcaption>
      <div className={'frame' + (d.picking ? ' picking' : '')} ref={box} style={{ width: W * scale, height: h * scale }} onClick={toggle}>
        <div ref={stage} className="stage" style={{ transform: `scale(${scale})` }}>
          <PickCtx.Provider value={d.picking ? p.pick : null}><Canvas p={p} h={h} /></PickCtx.Provider></div>
        {!p.playing && !turn && <button className={'big' + (p.started && !p.ended ? ' resume' : '')} onClick={e => { e.stopPropagation(); p.play(); }}>
          <Icon k={p.ended ? 'again' : 'play'} />{p.ended ? 'Replay' : p.started ? 'Resume' : `Play scene ${n}`}</button>}
      </div>
      <div className="ctl">
        <button className="pp" onClick={toggle} aria-label={p.playing ? 'Pause' : p.ended ? 'Replay' : 'Play'}><Icon k={p.playing ? 'pause' : p.ended ? 'again' : 'play'} /></button>
        <div className="track">
          {m && <input ref={range} type="range" min="0" max={m.total} step="any" aria-label={`Scene ${n} timeline`}
            onInput={e => p.seek(+e.target.value)} />}
          {m?.marks.map((k, i) => <button key={i} className="tick" style={{ left: `${k.t / m.total * 100}%` }} title={k.text}
            aria-label={`Jump to: ${k.text}`} onClick={() => p.seek(k.t + 1)} />)}
        </div>
        <span className="time" ref={clock}>0:00</span>
      </div>
      {d.ask
        ? <p className="cap ask" aria-live="polite"><span key="ask"><b>{d.ask.q}</b><button onClick={() => p.play()}><Icon k="play" />{d.ask.go}</button></span></p>
        : <p className="cap" aria-live="polite"><span key={d.cap ?? ''}>{d.cap ?? 'Press play to watch Alice and Bob work.'}</span></p>}
      <AnimatePresence>{p.ended && <motion.div {...rise} className="after">
        {takeaway && <p className="takeaway">{takeaway}</p>}
        {scene.choose && <button className="retry" onClick={() => p.retry()}>Try another mechanism</button>}
      </motion.div>}</AnimatePresence>
      <p className="small-note">The replay is drawn at desktop size and reads best on a larger screen.</p>
    </figure>
  );
}
