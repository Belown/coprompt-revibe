import { useEffect, useState } from 'react';
import { Demo, MechTag as M } from './stage.jsx';
import * as S from './scenes.jsx';

// The two versions of the reimplementation. Absolute URLs: the post may be hosted elsewhere (the course site), and the
// mock on GitHub Pages keeps working without our server.
const MOCK = 'https://belown.github.io/coprompt-revibe/demo/'; // no API key: scripted answers (frontend/src/lib/demo.js)
const APP = 'https://coprompt-revibe.wangleishen.com/app/';    // a live model: needs an API key
const REPO = 'https://github.com/Belown/coprompt-revibe';

const TOC = [
  ['break', 'A heatmap breaks overnight'], ['words', 'Fix it with words?'], ['point', 'Point at the prompt'],
  ['verbs', 'Four mechanisms'], ['judge', 'Who decides “fulfilled”?'], ['edge', 'The dependency nobody declared'],
  ['next', 'Where this could go'], ['refs', 'References'],
];

// APA 7; checked against Crossref and the papers (2026-11-30). Article numbers only where confirmed.
const REFS = [
  ['Feng, L., Yen, R., You, Y., Fan, M., Zhao, J., & Lu, Z. (2024). CoPrompt: Supporting prompt sharing and referring in collaborative natural language programming. In ', 'Proceedings of the CHI Conference on Human Factors in Computing Systems', ' (pp. 1–21). Association for Computing Machinery.', 'https://doi.org/10.1145/3613904.3642212'],
  ['Ko, A. J., Abraham, R., Beckwith, L., Blackwell, A., Burnett, M., Erwig, M., Scaffidi, C., Lawrance, J., Lieberman, H., Myers, B., Rosson, M. B., Rothermel, G., Shaw, M., & Wiedenbeck, S. (2011). The state of the art in end-user software engineering. ', 'ACM Computing Surveys, 43', '(3), Article 21.', 'https://doi.org/10.1145/1922649.1922658'],
  ['Liu, M. X., Sarkar, A., Negreanu, C., Zorn, B., Williams, J., Toronto, N., & Gordon, A. D. (2023). “What it wants me to say”: Bridging the abstraction gap between end-user programmers and code-generating large language models. In ', 'Proceedings of the 2023 CHI Conference on Human Factors in Computing Systems', ' (Article 598, pp. 1–31). Association for Computing Machinery.', 'https://doi.org/10.1145/3544548.3580817'],
  ['Macke, S., Gong, H., Lee, D. J.-L., Head, A., Xin, D., & Parameswaran, A. (2021). Fine-grained lineage for safer notebook interactions. ', 'Proceedings of the VLDB Endowment, 14', '(6), 1093–1101.', 'https://doi.org/10.14778/3447689.3447712'],
  ['Wang, A. Y., Mittal, A., Brooks, C., & Oney, S. (2019). How data scientists use computational notebooks for real-time collaboration. ', 'Proceedings of the ACM on Human-Computer Interaction, 3', '(CSCW), Article 39.', 'https://doi.org/10.1145/3359141'],
  ['Wu, T., Terry, M., & Cai, C. J. (2022). AI chains: Transparent and controllable human-AI interaction by chaining large language model prompts. In ', 'Proceedings of the 2022 CHI Conference on Human Factors in Computing Systems', ' (pp. 1–22). Association for Computing Machinery.', 'https://doi.org/10.1145/3491102.3517582'],
  ['Zamfirescu-Pereira, J. D., Wong, R. Y., Hartmann, B., & Yang, Q. (2023). Why Johnny can’t prompt: How non-AI experts try (and fail) to design LLM prompts. In ', 'Proceedings of the 2023 CHI Conference on Human Factors in Computing Systems', ' (Article 437, pp. 1–21). Association for Computing Machinery.', 'https://doi.org/10.1145/3544548.3581388'],
  ['Zheng, L., Chiang, W.-L., Sheng, Y., Zhuang, S., Wu, Z., Zhuang, Y., Lin, Z., Li, Z., Li, D., Xing, E. P., Zhang, H., Gonzalez, J. E., & Stoica, I. (2023). Judging LLM-as-a-judge with MT-Bench and Chatbot Arena. In ', 'Advances in Neural Information Processing Systems 36', ' (Datasets and Benchmarks Track).', 'https://proceedings.neurips.cc/paper_files/paper/2023/hash/91f18a1287b398d378ef22505bf41832-Abstract-Datasets_and_Benchmarks.html'],
];

// the section currently on screen, for the table of contents
function useActive() {
  const [active, setActive] = useState(TOC[0][0]);
  useEffect(() => {
    const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && setActive(e.target.id)), { rootMargin: '-30% 0px -60% 0px' });
    TOC.forEach(([id]) => { const el = document.getElementById(id); if (el) io.observe(el); });
    return () => io.disconnect();
  }, []);
  return active;
}

// the two pointers in the title: the same arrow the scenes use
const HPtr = ({ who, name }) => (
  <i className={'hptr ' + who} aria-hidden="true">
    <span><svg viewBox="0 0 20 22" width="20" height="22"><path d="M3 2v16.2l4.3-4.1 3 6.6 2.9-1.3-3-6.5h6.1z" /></svg><b>{name}</b></span>
  </i>
);

const H = ({ id, children }) => <h2 id={id}>{children}</h2>;

export default function App() {
  const active = useActive();
  return (
    <div className="page">
      <nav className="toc" aria-label="Contents">
        <p className="kicker">Contents</p>
        <ol>{TOC.map(([id, t]) => <li key={id}><a href={`#${id}`} className={active === id ? 'on' : ''}>{t}</a></li>)}</ol>
        <p className="toc-foot">Every scene is a scripted replay. Use the notebook yourself: <a href={MOCK}>without an API key</a> or <a href={APP}>with one</a>.</p>
      </nav>

      <article>
        <header className="hero">
          <p className="kicker">Collaborative natural-language programming</p>
          <h1>Whose <span className="hsel">prompt<HPtr who="a" name="Alice" /></span> is it anyway?<HPtr who="b" name="Bob" /></h1>
          <p className="dek">Two people build one program out of each other’s prompts. What breaks, what CoPrompt (CHI ’24) does about it, and what I learned rebuilding it from the paper.</p>
          <p className="byline"><b>Wanglei Shen</b><span>8 scenes</span><span>about 10 minutes</span></p>
        </header>

        <p>Language models let people program in sentences: describe a step, a model writes the code, run it. That works well alone. But teams build programs together, often in shared <em>notebooks</em>, documents where several people’s code, results and notes sit side by side (Wang et al., 2019). What happens when one program is assembled from several people’s prompts? My answer is that it turns into an old problem: <em>end-user software engineering</em>, keeping programs correct when their authors are not trying to be software engineers (Ko et al., 2011). I make the case with CoPrompt (Feng et al., 2024), a research system for collaborative prompting, which I rebuilt from its paper. You can use my version <a href={MOCK}>without an API key</a>, where scripted answers replace the model, or <a href={APP}>with one</a>, where a real model answers.</p>
        <p>Meet Alice and Bob. They share a notebook on the Titanic passenger list, one row per passenger. Alice cleans the data; Bob plots it. In the code, <code>df</code> is the table every step reads. Press play on a scene to watch it.</p>

        <H id="break">A heatmap breaks overnight</H>
        <p>Bob’s last step is a correlation heatmap: one coloured cell for each pair of columns, showing how strongly they move together.</p>
        <Demo n="1" title="Bob’s heatmap is done. Then the night passes." scene={S.silent} />
        <p>Teams that write code by hand have version control, reviews and tests for exactly this. In shared notebooks they mostly don’t: real-time co-editing gave data scientists a shared context, but without deliberate coordination partners also interfered with each other’s work (Wang et al., 2019). Prompts make it worse. The code under Bob’s prompt changed while he slept, and his one sentence gave no hint of what it assumed.</p>

        <H id="words">Fix it with words?</H>
        <p>Bob rewrites his prompt.</p>
        <Demo n="2" title="Two new prompts for the same block." scene={S.words} />
        <p>Neither is a bad prompt; both are guesses. Liu et al. (2023) call this the <em>abstraction gap</em>: users must work out which phrasing the system will turn into the code they mean, and non-experts explore phrasings opportunistically rather than systematically (Zamfirescu-Pereira et al., 2023). With a collaborator the gap doubles: Bob is guessing what the model will do <em>and</em> what Alice’s prompt made it do. The fix isn’t in his prompt at all. It is a dependency nobody wrote down.</p>

        <H id="point">Point at the prompt instead</H>
        <p>CoPrompt’s idea is that prompts are things you can point at. Select a phrase in your prompt and it becomes a <em>node</em>, a chip that means “this exact thing”. In the <em>Prompt Wiki</em>, an outline of everyone’s tasks beside the notebook, you then pick a teammate’s prompt and one of four mechanisms: <M t="refer" />, <M t="request" />, <M t="share" /> or <M t="link" />. Scene 3 stops halfway and hands you Bob’s mouse. Pick the one you think gets Age back, then try the others.</p>
        <Demo n="3" title="Your turn: which mechanism fixes Bob’s heatmap?" scene={S.choose} />
        <p>Only <M t="request" /> does the whole job. The problem sits in Alice’s step; request asks her to change it, and Bob’s block then follows by itself. (Share gets Age back too, but nothing updates Bob.) The others answer different situations. The next morning brings one: nothing is missing, but the name Bob depends on has moved.</p>
        <Demo n="4" title="Refer: rebuild Bob’s prompt from Alice’s." scene={S.refer} />
        <p><M t="refer" /> rebuilds Bob’s prompt from Alice’s prompt, code and result, as in the paper’s Figure 4. The paper doesn’t say whether it follows later changes; in my rebuild it doesn’t. For a name that keeps moving, Bob needs a connection that stays.</p>
        <Demo n="5" title="Link: connect the two names for good." scene={S.link} />
        <p><M t="share" /> runs the other way, from Bob to Alice.</p>
        <Demo n="6" title="Share: Bob knows something Alice should use." scene={S.share} />

        <H id="verbs">Four mechanisms, one idea</H>
        <table className="verbs">
          <thead><tr><th>Mechanism</th><th>Direction</th><th>Lifetime</th><th>Who acts</th></tr></thead>
          <tbody>
            <tr><td><M t="refer" /></td><td>their prompt → yours</td><td>once</td><td>you</td></tr>
            <tr><td><M t="request" /></td><td>your need → their block</td><td>until fulfilled*</td><td>they deliver, the tool checks</td></tr>
            <tr><td><M t="share" /></td><td>your context → their block</td><td>once, if accepted</td><td>they decide</td></tr>
            <tr><td><M t="link" /></td><td>both ways</td><td>until unlinked</td><td>the tool, on every change</td></tr>
          </tbody>
        </table>
        <p className="note">* My rebuild keeps checking a fulfilled request; the paper leaves this open.</p>
        <p>Together they move collaboration from “read your teammate’s code and adapt yours” to “declare how my intent depends on yours, and let the system maintain it”. In the paper’s study with 12 participants, pairs finished a data-analysis task faster with CoPrompt than with a shared code editor and an AI assistant (23.2 against 26.8 minutes) and edited code far less (median 45.5 edits against 111.5).</p>

        <H id="judge">Who decides “fulfilled”?</H>
        <p>When Bob chose request in scene 3, something decided that Alice had delivered. In a spreadsheet that would be a formula: deterministic and cheap. In CoPrompt it is another model call: “does this code meet this request?” Here is that judge in my rebuild, asked five times about the same code.</p>
        <Demo n="7" title="Alice answers the request. Is it fulfilled?" scene={S.judge} />
        <p>Is dropping 687 passengers “filling instead of dropping”? No column was dropped, which is all the request literally asked. The question is ambiguous, and the model answered it differently on different runs. Model judges can also be swayed by things that shouldn’t matter, such as the order and length of the answers they compare (Zheng et al., 2023). Here, the verdict decides whether Bob’s block is rewritten while he isn’t looking. The authors report that the automatic updates made one participant “feel a slight loss of control” (Feng et al., 2024, p. 13). I think this is where it comes from. My rebuild lets you compare: without an API key, this check is a fixed rule that always gives the same answer; with one, the model decides.</p>

        <H id="edge">The dependency nobody declared</H>
        <Demo n="8" title="A second plot, connected to nothing." scene={S.invisible} />
        <p>Requests and links protect only the dependencies someone declared. This is the end-user software engineering problem again: people who program to get their own task done rarely invest in the testing that would catch a break like this (Ko et al., 2011). CoPrompt asks them to declare each dependency by hand, and whatever they don’t click is unprotected.</p>

        <H id="next">Where this could go</H>
        <p>Rebuilding CoPrompt showed me where the model is asked to do too much. The paper’s link check sees only each side’s current code: when Alice moved her result into a new variable, it answered “no update needed” in three of three runs with the model I used (DeepSeek). Once also shown her previous code, it propagated the change in five of five. A checker has to know what changed.</p>
        <p>So I would split the work. Which variables each block reads and writes can be found from the code, without a model; tools that trace this in notebooks already exist (Macke et al., 2021). That alone could have warned Bob in scene 8 without anyone drawing a link. The model then does what only it can: rewrite a prompt to fit a changed upstream step. Breaking a model’s work into visible, editable steps makes it more controllable (Wu et al., 2022), and checks deserve the same: when a judge decides, its reasoning belongs in front of the person whose code it is about to change, with a one-click undo. Bob’s morning would then start with “Alice’s change affects your heatmap; here is why”, not with a silently different heatmap.</p>
        <p>CoPrompt’s lasting contribution is its vocabulary. Refer, request, share and link are things teammates already say to each other. The open question is how much of the follow-through we hand to a model that might answer differently next time.</p>

        <aside className="try">
          <p><b>Try it yourself.</b> The reimplementation is a working notebook, in two versions. Both load Python in the browser, which can take 40 s the first time.</p>
          <p><b>Without an API key:</b> Alice and Bob on one page, with scripted answers instead of a model, so every reader gets the same results. It covers the Titanic exercise only; <i>Guide</i> lists the steps.</p>
          <p><b>With an API key:</b> a live model, your own prompts and real teammates. Paste a DeepSeek key under <i>API key</i>, then open the session in two windows, one as Alice and one as Bob.</p>
          <span><a href={MOCK}>Open without a key</a><a href={APP}>Open with a key</a><a href={REPO}>Source and notes</a></span>
        </aside>

        <section className="refs">
          <H id="refs">References</H>
          {REFS.map(([a, it, b, doi]) => <p key={doi}>{a}<i>{it}</i>{b} <a href={doi}>{doi}</a></p>)}
        </section>

        <footer className="bio">
          <p><b>About the author.</b> I am a Master’s student in the seminar on User-Centered Programming Interfaces at ETH Zurich, and I revibed CoPrompt from its paper for this post.</p>
        </footer>
      </article>
    </div>
  );
}
