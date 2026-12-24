// The eight scenes of the post (scene 3 is the reader's: they pick the mechanism), one story: Alice and Bob share a Titanic notebook. Each is a script the canvas plays
// (stage.jsx). Nothing calls a model, so every scene plays the same way for every reader. The one place where the
// model's behaviour is the point (judge) shows runs recorded while building the reimplementation, and says so.
// Numbers are from the real data (frontend/public/app/data/titanic.csv, 891 rows × 12 columns; Age is missing 177
// times, Cabin 687, Embarked 2), and the errors are the ones pandas raises.
import { ALL } from './stage.jsx';

const NO_AGE = ALL.filter(c => c !== 'Age');
const ENC = d => `${d}['Sex'] = ${d}['Sex'].map({'male': 0, 'female': 1})`;
const FILL_C = `df['Age'] = df['Age'].fillna(df['Age'].median())\n${ENC('df')}`;
const DROP_C = `df = df.dropna(axis=1)\n${ENC('df')}`;
const FILL = 'fill missing ages in df with the median';
const DROP = 'drop columns with missing values in df';
const RAW_ERR = "ValueError: could not convert string to float: 'Braund, Mr. Owen Harris'";
const plotC = d => `sns.heatmap(${d}.corr(), annot=True)`;
const plotP = d => `plot the correlation matrix of ${d} as a heatmap`;
const storeP = n => `fill missing ages in df with the median, encode Sex as 0/1, store the result as [[${n}]]`;
const storeC = n => `${n} = df.copy()\n${n}['Age'] = ${n}['Age'].fillna(${n}['Age'].median())\n${ENC(n)}`;

const blk = (id, who, title, prompt, code, out, more) => ({ id, who, title, prompt, code, out, ...more });
const alice = (prompt, code, more) => blk('a1', 'A', 'Clean and encode', prompt, code, null, more);
const bob = (d, out, more) => blk('b1', 'B', 'Correlation', plotP(d), plotC(d.replace(/\[\[|\]\]/g, '')), out, more);
const plain = s => s.replace(/\[\[|\]\]/g, '');
const node0 = s => s.match(/\[\[(.*?)\]\]/)[1];
// a Messages entry, as the app lists it: mechanism, status, from (who, what), to (who, what), the note
const msg = (p, m) => p.set(d => { d.msgs.push(m); });
const state = (p, id, s) => p.set(d => { d.msgs.find(m => m.id === id).state = s; });
const edge = (p, e) => p.set(d => { d.edges.push(e); });
const setB = (p, id, patch) => p.set(() => Object.assign(p.b(id), patch));
const flag = (p, k, v) => p.set(d => { d.flags[k] = v; });
const EDITED = 'Updated by Alice · edit prompt'; // the app's tag on a block someone else changed

// The app's flow (PromptInput.jsx, Wiki.jsx, mechanisms.js): a selected phrase becomes a node and the source; the
// Prompt Wiki then offers the four mechanisms on each of a teammate's rows; the chosen one opens a dialog for a note.
async function makeSource(p, id, word) {
  if (word) { await p.select('B', id, word); await p.makeNode('B', id); }
  else await p.press('B', `${id}:n0`); // an existing node: click it
  p.set(d => { d.flags[`${id}:n0`] = 'src'; d.source = { b: id, label: node0(p.b(id).prompt) }; });
  await p.wait(700);
}
const DIALOG = {
  refer: (s, t, mine) => ({ title: 'Refer to Alice’s prompt', ok: 'Refer', ph: 'Optional note for the model, e.g. use the encoded frame',
    body: `Your prompt “${mine}” is rewritten, with its code, from “${t}” (prompt, code and execution result).` }),
  request: (s, t, mine) => ({ title: 'Request to Alice', ok: 'Send request', ph: 'What do you need? e.g. fill missing values instead of dropping the columns',
    body: `Ask Alice to finish “${t}”. Your prompt “${mine}” is regenerated once it is done, and again whenever it changes.` }),
  share: (s, t) => ({ title: 'Share with Alice', ok: 'Share', ph: 'Optional note for Alice', body: `Alice gets a pop-up offering “${s}” for “${t}”.` }),
  link: (s, t) => ({ title: 'Link to Alice’s prompt', ok: 'Link', ph: 'Optional: why they belong together',
    body: `“${s}” and “${t}” stay in sync: when either side’s code changes, the other is checked and updated.` }),
};
const TOAST = { request: 'Request sent to Alice. Your prompt updates when it is fulfilled.', share: 'Shared. Waiting for Alice to accept.',
  link: 'Linked. Changing either side now updates the other. Click the link dot to unlink.' };
// to: a block ('a1') or a node in it ('a1:n0'), picked in the wiki; returns the two labels
async function pick(p, from, to, kind, note = '') {
  const [tb, tn] = to.split(':'), s = p.doc.source.label;
  const t = tn ? node0(p.b(tb).prompt) : plain(p.b(tb).prompt);
  if (tn) { await p.press('B', `wiki.${to}`); p.set(d => { d.tgt = to; }); await p.wait(250); }
  await p.press('B', `wiki.${tb}.${kind}`);
  p.set(d => { d.modal = { id: 'modal', input: '', ...DIALOG[kind](s, t, plain(p.b(from).prompt)) }; });
  await p.wait(900);
  if (note) { await p.press('B', 'modal.input', .2, .5); await p.type('B', 'modal', note, 'input'); await p.wait(300); }
  await p.press('B', 'modal.ok');
  p.set(d => { d.modal = null; d.source = d.tgt = null; delete d.flags[`${from}:n0`]; });
  if (TOAST[kind]) p.toast(TOAST[kind]);
  return { s, t, note };
}

// 1. The heatmap changes overnight and nothing says so.
export const silent = {
  h: 870,
  takeaway: 'Bob’s prompt depended on Alice’s, but nobody wrote that down. So nothing checked it.',
  doc: {
    clock: '23:40', online: ['A'], blocks: [
      alice(`${FILL}, encode Sex as 0/1`, FILL_C, { out: { text: '891 rows × 12 columns' } }),
      bob('df', { heat: ALL }),
    ],
  },
  async play(p) {
    p.cap('23:40. Bob has gone home. His heatmap reads Alice’s df.');
    await p.wait(1400);
    await p.move('A', 'a1.prompt', .8, .5, 900);
    p.cap('Alice decides to drop the incomplete columns instead of filling them.');
    await p.wait(400);
    await p.edit('A', 'a1', FILL, DROP);
    await p.wait(300);
    await p.press('A', 'a1.gen');
    await p.regen('a1', DROP_C);
    await p.press('A', 'a1.run');
    await p.exec('a1', { text: '891 rows × 9 columns' });
    setB(p, 'a1', { tag: EDITED });
    p.cap('Her block runs fine. Nothing tells her that Bob’s block reads her df.');
    await p.wait(1800);
    await p.leave('A');
    await p.night('08:10', ['B']);
    p.cap('08:10. Bob opens the notebook and runs his plot again.');
    await p.wait(500);
    await p.press('B', 'b1.run');
    await p.exec('b1', { heat: NO_AGE });
    await p.move('B', 'b1.out', .42, .55, 800);
    await p.ask('Compare it with the heatmap Bob left last night. What changed?');
    p.cap('Age is gone. No error, no message. His code didn’t change; his data did.');
    setB(p, 'b1', { why: 'Age had 177 missing values, so “drop columns with missing values” removed it.' });
    await p.wait(2600);
    p.cap('Bob’s prompt says “df”. It never said which df: the one Alice’s new first line now rewrites.');
    const at = p.b('b1').prompt.indexOf('df');
    setB(p, 'b1', { sel: { w: 'B', s: at, e: at + 2, f: 'prompt' } });
    setB(p, 'a1', { hl: [0] });
    await p.wait(3600);
  },
};

// 2. Bob tries to fix it with words alone.
const TRIES = [
  ['First he asks for Age by name.', 'plot the correlation matrix of df including Age',
    "cols = ['Survived', 'Pclass', 'Sex', 'Age', 'SibSp', 'Parch', 'Fare']\nsns.heatmap(df[cols].corr(), annot=True)",
    { err: 'KeyError: "[\'Age\'] not in index"' }, 'He can ask for Age, but Alice’s step already threw it away.'],
  ['Then he goes around Alice and reads the raw file.', 'plot the correlation matrix of the original Titanic data',
    "raw = pd.read_csv('titanic.csv')\nsns.heatmap(raw.corr(), annot=True)", { err: RAW_ERR },
    'Going around Alice skips her cleaning and her encoding too.'],
];
export const words = {
  h: 880,
  takeaway: 'Every phrasing is a guess about what Alice’s prompt produced.',
  doc: {
    clock: '08:12', online: ['B'], blocks: [
      alice(`${DROP}, encode Sex as 0/1`, DROP_C, { out: { text: '891 rows × 9 columns' } }),
      bob('df', { heat: NO_AGE }),
    ],
  },
  async play(p) {
    p.cap('It’s a language interface, after all. Bob rewrites his prompt.');
    await p.wait(1200);
    for (const [cap, say, code, out, why] of TRIES) {
      p.cap(cap);
      setB(p, 'b1', { why: null });
      await p.edit('B', 'b1', p.b('b1').prompt, say);
      await p.press('B', 'b1.gen');
      await p.regen('b1', code);
      await p.press('B', 'b1.run');
      await p.exec('b1', out);
      setB(p, 'b1', { why });
      await p.move('B', 'b1.out', .5, .5, 700);
      await p.wait(2400);
    }
  },
};

// 3. The reader's turn: Bob points at Alice's prompt, and the reader picks the mechanism. Each pick plays what it does.
const ASK = 'keep Age: fill it instead of dropping columns';
const BRANCH = {
  async request(p) {
    p.cap('Request: Bob says what he needs, and Alice gets it in her Messages.');
    const { t } = await pick(p, 'b1', 'a1', 'request', ASK);
    flag(p, 'b1:n0', 'request');
    edge(p, { id: 'r', kind: 'request', from: 'b1:n0', to: 'a1' });
    msg(p, { id: 'r', kind: 'request', from: 'B', fl: 'df', to: 'A', tl: t, note: ASK, state: 'open' });
    await p.move('B', 'b1.out', .7, .3, 900);
    p.cap('Alice reads the request, and changes “drop” to “fill”.');
    await p.move('A', 'msg.r', .6, .4, 900);
    await p.wait(1200);
    await p.edit('A', 'a1', DROP, FILL);
    await p.press('A', 'a1.gen');
    await p.regen('a1', FILL_C);
    p.cap('CoPrompt checks her new code against the request…');
    state(p, 'r', 'checking…');
    setB(p, 'b1', { busy: `checking request on “${plain(p.b('a1').prompt)}”…` });
    await p.wait(1500);
    setB(p, 'b1', { busy: null });
    state(p, 'r', 'fulfilled');
    p.cap('…judges it fulfilled, and regenerates Bob’s block. Bob didn’t touch it.');
    setB(p, 'b1', { tag: 'Auto-updated · request' });
    await p.regen('b1', plotC('df'), 'request: regenerating prompt + code…');
    await p.exec('b1', { heat: ALL });
    p.toast(`Request fulfilled by “${plain(p.b('a1').prompt)}”: “${plain(p.b('b1').prompt)}” regenerated.`);
    await p.wait(3000);
  },
  async refer(p) {
    p.cap('Refer: rebuild Bob’s prompt from Alice’s prompt, code and result.');
    const { t } = await pick(p, 'b1', 'a1', 'refer');
    flag(p, 'b1:n0', 'refer');
    edge(p, { id: 'f', kind: 'refer', from: 'a1', to: 'b1:n0' });
    msg(p, { id: 'f', kind: 'refer', from: 'B', fl: 'df', to: 'A', tl: t, state: 'done' });
    await p.move('B', 'b1', .92, .12, 800);
    await p.rewrite('b1', plotP('[[df]], with incomplete columns dropped and Sex encoded,'), 'refer: regenerating prompt + code…');
    await p.regen('b1', plotC('df'), 'refer: regenerating prompt + code…');
    await p.exec('b1', { heat: NO_AGE });
    p.toast(`Your prompt was rebuilt from “${t}”.`);
    p.cap('Bob’s prompt now describes Alice’s df exactly. It still has no Age: refer copies what she has, it can’t change it.');
    await p.move('B', 'b1.out', .45, .55, 800);
    await p.wait(3200);
  },
  async link(p) {
    p.cap('Link: keep Bob’s “df” and Alice’s prompt in step.');
    const { t } = await pick(p, 'b1', 'a1', 'link');
    flag(p, 'b1:n0', 'link');
    edge(p, { id: 'l', kind: 'link', from: 'b1:n0', to: 'a1' });
    msg(p, { id: 'l', kind: 'link', from: 'B', fl: 'df', to: 'A', tl: t, state: 'active' });
    await p.wait(1400);
    p.cap('Now nothing happens. A link reacts to the next change on either side, and nobody is changing anything.');
    await p.press('B', 'b1.run');
    await p.exec('b1', { heat: NO_AGE });
    await p.move('B', 'b1.out', .45, .55, 800);
    p.cap('Even when Alice edits her step, the link only keeps Bob in step with it. It can’t ask her to keep Age.');
    await p.wait(3200);
  },
  async share(p) {
    p.cap('Share: offer Bob’s “df”, with a note, to Alice.');
    const note = 'my heatmap needs Age, please keep it';
    const { s, t } = await pick(p, 'b1', 'a1', 'share', note);
    flag(p, 'b1:n0', 'share');
    edge(p, { id: 's', kind: 'share', from: 'b1:n0', to: 'a1' });
    msg(p, { id: 's', kind: 'share', from: 'B', fl: s, to: 'A', tl: t, note, state: 'open' });
    setB(p, 'a1', { popup: { title: `Bob shared “${s}” with you`, lines: [
      `From “${plain(p.b('b1').prompt)}” into your prompt “${t}”.`, `Note from Bob: ${note}`, 'Accepting regenerates your block’s code with it.'] } });
    p.cap('Alice gets a pop-up, and accepts.');
    await p.move('A', 'a1', .5, .5, 800);
    await p.wait(1800);
    await p.press('A', 'a1.accept');
    setB(p, 'a1', { popup: null });
    state(p, 's', 'accepted');
    await p.regen('a1', FILL_C, 'share: regenerating code…');
    p.cap('Her code now fills Age, but her prompt still says “drop columns”: a share changes code, not the prompt.');
    setB(p, 'a1', { hl: [0] });
    await p.wait(2600);
    p.cap('And nothing tells Bob. His heatmap gets Age back only when he happens to run it again.');
    await p.move('B', 'b1.out', .45, .4, 900);
    await p.wait(1200);
    await p.press('B', 'b1.run');
    await p.exec('b1', { heat: ALL });
    await p.wait(2600);
  },
};
const VERDICT = {
  request: 'Request fits: Bob can’t change Alice’s step, but he can ask her to, and his block follows when she does. Try another to see why the others don’t.',
  refer: 'Refer brings Alice’s context into Bob’s prompt, and her context is the problem. Refer helps when the information is already there.',
  link: 'Link keeps two prompts in step after a change. Bob doesn’t need to stay in step with Alice’s df; he needs her df changed.',
  share: 'Share got Age back, by a detour: Alice’s prompt no longer matches her code, and nothing tracked Bob’s side. Share is for offering something, not asking.',
};
export const choose = {
  h: 860, choose: true,
  takeaway: c => VERDICT[c],
  doc: {
    clock: '08:20', online: ['A', 'B'], blocks: [
      alice(`${DROP}, encode Sex as 0/1`, DROP_C),
      bob('df', { heat: NO_AGE }),
    ],
  },
  async play(p) {
    p.cap('Bob selects “df” in his prompt and makes it a node: a chip that stands for “this exact thing”.');
    await p.wait(900);
    await makeSource(p, 'b1', 'df');
    p.cap('The Prompt Wiki now shows the four mechanisms on each of Alice’s rows.');
    await p.move('B', 'wiki.a1', .3, .5, 900);
    await p.wait(600);
    await p.leave('B');
    p.cap('Your turn. Which of the four buttons on Alice’s prompt gets Age back into Bob’s heatmap?');
    const kind = await p.choose();
    await BRANCH[kind](p);
  },
};

// 4. Refer: rebuild Bob's prompt from Alice's, once.
export const refer = {
  h: 870,
  takeaway: 'Refer copies Alice’s context into Bob’s prompt once. It fixes today, not tomorrow.',
  doc: {
    clock: '09:05', online: ['A', 'B'], blocks: [
      alice(storeP('df_filled'), storeC('df_filled'), { tag: EDITED }),
      bob('df', { heat: ALL }),
    ],
  },
  async play(p) {
    p.cap('Next morning. Alice now stores her result as df_filled, and leaves df raw.');
    await p.wait(1600);
    await p.press('B', 'b1.run');
    await p.exec('b1', { err: RAW_ERR });
    p.cap('Bob’s plot still reads df, and raw df has text columns in it.');
    await p.wait(2000);
    p.cap('He makes “df” a node and picks refer on Alice’s prompt: rebuild his prompt from her prompt, code and result.');
    await makeSource(p, 'b1', 'df');
    const { t } = await pick(p, 'b1', 'a1', 'refer');
    p.set(d => { d.flags['b1:n0'] = 'refer'; d.edges.push({ id: 'f', kind: 'refer', from: 'a1', to: 'b1:n0' }); });
    msg(p, { id: 'f', kind: 'refer', from: 'B', fl: 'df', to: 'A', tl: t, state: 'done' });
    await p.move('B', 'b1', .92, .12, 800);
    await p.rewrite('b1', plotP('[[df_filled]]'), 'refer: regenerating prompt + code…');
    await p.regen('b1', plotC('df_filled'), 'refer: regenerating prompt + code…');
    await p.exec('b1', { heat: ALL });
    p.toast(`Your prompt was rebuilt from “${t}”.`);
    p.cap('Done. The refer stays listed, but it was a one-time rebuild: nothing watches Alice’s block for Bob.');
    await p.wait(2000);
    p.cap('Later, Alice renames her result to df_ready.');
    await p.move('A', 'a1.prompt', .5, .5, 800);
    await p.edit('A', 'a1', 'df_filled', 'df_ready');
    await p.press('A', 'a1.gen');
    await p.regen('a1', storeC('df_ready'));
    await p.leave('A');
    p.cap('Bob’s prompt still says df_filled. Nothing told him it changed.');
    await p.press('B', 'b1.run');
    await p.exec('b1', { err: "NameError: name 'df_filled' is not defined" });
    await p.wait(3000);
  },
};

// 5. Link: a dependency that stays alive. As in the app, a new link does nothing by itself: the next code change
// on either side is checked against the other.
export const link = {
  h: 850,
  takeaway: 'A link is a dependency that stays alive: when either side changes, the other is checked and updated.',
  doc: {
    clock: '11:40', online: ['A', 'B'], blocks: [
      alice(storeP('df_ready'), storeC('df_ready')),
      bob('[[df_filled]]', { err: "NameError: name 'df_filled' is not defined" }),
    ],
  },
  async play(p) {
    p.cap('Still broken. Bob renames his node to df_ready by hand, and regenerates.');
    await p.wait(1200);
    await p.edit('B', 'b1', 'df_filled', 'df_ready');
    await p.press('B', 'b1.gen');
    await p.regen('b1', plotC('df_ready'));
    await p.press('B', 'b1.run');
    await p.exec('b1', { heat: ALL });
    p.cap('This time he links his df_ready to Alice’s, so the two names can’t drift apart again.');
    await makeSource(p, 'b1');
    await pick(p, 'b1', 'a1:n0', 'link');
    p.set(d => { d.flags['b1:n0'] = d.flags['a1:n0'] = 'link'; d.edges.push({ id: 'l', kind: 'link', from: 'b1:n0', to: 'a1:n0' }); });
    msg(p, { id: 'l', kind: 'link', from: 'B', fl: 'df_ready', to: 'A', tl: 'df_ready', state: 'active' });
    await p.leave('B');
    p.cap('Then Alice renames hers again, to df_clean.');
    await p.move('A', 'a1.prompt', .6, .5, 800);
    await p.edit('A', 'a1', 'df_ready', 'df_clean');
    await p.press('A', 'a1.gen');
    await p.regen('a1', storeC('df_clean'));
    p.set(d => { d.msgs[0].tl = 'df_clean'; });
    p.cap('Her code changed, so the link fires: CoPrompt updates Bob’s prompt and code to match. Bob does nothing.');
    setB(p, 'b1', { busy: 'link: checking dependency…' });
    await p.wait(900);
    setB(p, 'b1', { busy: null, tag: 'Auto-updated · link' });
    await p.rewrite('b1', plotP('[[df_clean]]'), 'link: updating prompt + code…');
    p.set(d => { d.msgs[0].fl = 'df_clean'; });
    await p.regen('b1', plotC('df_clean'), 'link: updating prompt + code…');
    p.toast(`Link: “${plain(p.b('b1').prompt)}” updated automatically.`);
    await p.exec('b1', { heat: ALL });
    await p.wait(3000);
  },
};

// 6. Share: Bob's context flows the other way, and Alice decides.
const SKEW = [['Fare', 4.79], ['SibSp', 3.70], ['Parch', 2.75], ['Pclass', -0.63], ['Age', 0.51]];
const ZSCORE = "num = df_clean.select_dtypes('number').columns\nz = (df_clean[num] - df_clean[num].mean()) / df_clean[num].std()\ndf_clean = df_clean[(z.abs() < 3).all(axis=1)]";
const IQR = "for col in ['Fare', 'SibSp', 'Parch']:  # the skewed features\n    q1, q3 = df_clean[col].quantile([.25, .75])\n    df_clean = df_clean[df_clean[col] <= q3 + 1.5 * (q3 - q1)]";
const HINT = 'filter only Fare, SibSp and Parch, the skewed ones';
export const share = {
  h: 840,
  takeaway: 'Share runs the other way: Bob offers context to a teammate, and she chooses whether to use it.',
  doc: {
    clock: '14:15', online: ['A', 'B'], blocks: [
      blk('a2', 'A', 'Outliers', 'remove outliers of df_clean', ZSCORE),
      blk('b2', 'B', 'Skewness', 'calculate the skewness of all features in df_clean', 'df_clean.skew(numeric_only=True)', { skew: SKEW }),
    ],
  },
  async play(p) {
    p.cap('Alice removes outliers with a z-score on every column.');
    await p.move('A', 'a2.L2', .4, .5, 900);
    await p.wait(1200);
    p.cap('Bob’s skewness result says only Fare, SibSp and Parch are heavily skewed.');
    await p.move('B', 'b2.out', .3, .3, 800);
    await p.move('B', 'b2.out', .3, .55, 500);
    await p.wait(1000);
    p.cap('He makes “skewness” a node and picks share on Alice’s prompt, with a note.');
    await makeSource(p, 'b2', 'skewness');
    const { s, t } = await pick(p, 'b2', 'a2', 'share', HINT);
    flag(p, 'b2:n0', 'share');
    edge(p, { id: 's', kind: 'share', from: 'b2:n0', to: 'a2', state: 'pending' });
    msg(p, { id: 's', kind: 'share', from: 'B', fl: s, to: 'A', tl: t, note: HINT, state: 'open' });
    setB(p, 'a2', { popup: { title: `Bob shared “${s}” with you`, lines: [
      `From “${plain(p.b('b2').prompt)}” into your prompt “${t}”.`, `Note from Bob: ${HINT}`, 'Accepting regenerates your block’s code with it.'] } });
    await p.move('B', 'b2', .9, .2, 800);
    p.cap('Alice gets a pop-up. A share only offers; she decides.');
    await p.move('A', 'a2', .5, .45, 700);
    await p.wait(2200);
    await p.press('A', 'a2.accept');
    setB(p, 'a2', { popup: null });
    p.set(d => { d.edges[0].state = null; });
    state(p, 's', 'accepted');
    p.cap('Her code regenerates with Bob’s context. Her prompt didn’t change; her context did.');
    await p.regen('a2', IQR, 'share: regenerating code…');
    await p.wait(3000);
  },
};

// 7. Who decides that a request is fulfilled? Five recorded runs of the real check.
// From NOTES.md (2026-11-09, DeepSeek deepseek-flash, Fig. 15 with a reasoning field, same input each time): one run said
// fulfilled, four said not fulfilled. The order of the runs was not recorded, so they resolve together, unnumbered.
const RUNS = [false, false, true, false, false];
export const judge = {
  h: 840,
  takeaway: 'The same input, five verdicts, not all the same. In the tool, each verdict decides whether Bob’s block is rewritten.',
  doc: {
    clock: '16:02', online: ['A', 'B'], flags: { 'b1:n0': 'request' },
    edges: [{ id: 'r', kind: 'request', from: 'b1:n0', to: 'a1' }],
    msgs: [{ id: 'r', kind: 'request', from: 'B', fl: 'df', to: 'A', tl: 'fill missing values in df without dropping any rows or columns',
      note: 'keep Age: fill it instead of dropping columns', state: 'open' }],
    blocks: [
      alice('fill missing values in df without dropping any rows or columns',
        `df['Age'] = df['Age'].fillna(df['Age'].median())\ndf['Embarked'] = df['Embarked'].fillna(df['Embarked'].mode()[0])\n${ENC('df')}\ndf = df.dropna()`),
      bob('[[df]]', { heat: NO_AGE }),
    ],
  },
  async play(p) {
    p.cap('Bob asked Alice to keep Age. She answers with this code.');
    await p.move('A', 'a1.L0', .5, .5, 900);
    for (const l of [1, 2, 3]) await p.move('A', `a1.L${l}`, .3, .5, 450);
    p.cap('Look at the last line. Cabin is empty for 687 of 891 passengers, so it keeps 204 rows. No column is dropped.');
    setB(p, 'a1', { why: 'Every column survives. Most passengers don’t.' });
    await p.wait(3200);
    p.cap('Is the request fulfilled? CoPrompt asks the model. These are five recorded runs, on code that ends in the same dropna().');
    state(p, 'r', 'checking…');
    p.set(d => { d.checks = { title: 'Request check · 5 runs', label: 'Fig. 15 template', runs: RUNS.map(() => null),
      foot: 'Same input every time. Recorded with deepseek-flash while building the reimplementation; run order not recorded.' }; });
    await p.wait(2200);
    for (let i = 0; i < RUNS.length; i++) { p.set(d => { d.checks.runs[i] = RUNS[i]; }); await p.wait(160); }
    state(p, 'r', '1 yes · 4 no');
    p.cap('One run says fulfilled, four say not. Whichever comes back decides whether Bob’s block is rewritten.');
    await p.wait(3500);
  },
};

// 8. A dependency nobody declared breaks, and no mechanism notices.
export const invisible = {
  h: 940,
  takeaway: 'Mechanisms only protect what someone thought to connect.',
  doc: {
    clock: '17:30', online: ['A', 'B'], flags: { 'a1:n0': 'link', 'b1:n0': 'link' },
    edges: [{ id: 'l', kind: 'link', from: 'b1:n0', to: 'a1:n0' }, { id: 'r', kind: 'request', from: 'b1', to: 'a1' }],
    msgs: [{ id: 'r', kind: 'request', from: 'B', fl: 'plot the correlation matrix of df_clean as a heatmap', to: 'A',
      tl: 'fill missing ages in df with the median, store the result as df_clean', state: 'fulfilled' },
      { id: 'l', kind: 'link', from: 'B', fl: 'df_clean', to: 'A', tl: 'df_clean', state: 'active' }],
    blocks: [
      alice('fill missing ages in df with the median, store the result as [[df_clean]]', '', { hideCode: true }),
      blk('a3', 'A', 'Encode', 'encode Sex as 0/1', ENC('df_clean')),
      blk('b1', 'B', 'Correlation', plotP('[[df_clean]]'), '', null, { hideCode: true }),
      blk('b3', 'B', 'Survival by sex', 'bar chart of the survival rate by Sex in df_clean',
        "df_clean.groupby('Sex')['Survived'].mean().plot.bar()", { bars: [['female', .74], ['male', .19]] }),
    ],
  },
  async play(p) {
    p.cap('Bob’s heatmap is covered twice: a request and a link to Alice’s cleaning.');
    await p.move('B', 'b1', .8, .5, 900);
    await p.wait(1400);
    p.cap('His bar chart reads Sex too. It is connected to nothing.');
    await p.move('B', 'b3.out', .4, .6, 800);
    await p.wait(1800);
    await p.leave('B');
    await p.night('23:15', ['A'], 'That evening');
    p.cap('That night, Alice switches to one-hot encoding.');
    await p.move('A', 'a3.prompt', .5, .5, 900);
    await p.edit('A', 'a3', 'encode Sex as 0/1', 'one-hot encode Sex');
    await p.press('A', 'a3.gen');
    await p.regen('a3', "df_clean = pd.get_dummies(df_clean, columns=['Sex'])");
    setB(p, 'a3', { tag: EDITED });
    await p.wait(800);
    await p.leave('A');
    await p.night('08:05', ['B']);
    p.cap('Next morning. The request and the link stay quiet: neither covers this.');
    p.set(d => { d.quiet = true; });
    await p.wait(1600);
    await p.press('B', 'b3.run');
    await p.exec('b3', { err: "KeyError: 'Sex'" });
    p.cap('Bob’s bar chart breaks. Nothing connected it to Alice’s encoding: its prompt has no dots.');
    await p.wait(3500);
  },
};
