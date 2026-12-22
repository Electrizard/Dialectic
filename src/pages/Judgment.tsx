import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Cover, ReloadButton } from '@/components/ds/Cover';
import { TopBar } from '@/components/ds/TopBar';
import { ReportDialog } from '@/components/ds/ReportDialog';
import { usePageClass } from '@/components/ds/page';
import { FIELD, useSingularity } from '@/components/ds/singularity';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { getOutcome, type Debate, type DebateMessage } from '@/lib/debate';
import { judgmentView, type Coaching, type CriterionView, type FullView } from '@/lib/judgment';
import { judgingIdle, waitingWords } from '@/lib/result';
import { motionAllowed } from '@/visual/motion.js';
import { DebateNotOpen } from './NotFound';
import '@/styles/pages/judgment.css';

/**
 * /judgment/:id — Judgment A, Re-reading: the whole debate on the left; on the right the verdict,
 * the clashes that decided it, the six criteria with both players' scores, and what each player did
 * well or could change. Choosing a cited turn lights it in the transcript. Every finding is the
 * judge's own (ai-judge's stored JSON, with names in place of "Player 1/2"). Verdicts by the first
 * judge (until December 2026) show the levels and text they were saved with.
 */
export default function Judgment() {
  const { debateId } = useParams<{ debateId: string }>();
  const { user } = useAuth();
  const userId = user!.id; // RequireAuth guarantees a user.
  usePageClass('judgment');

  const [debate, setDebate] = useState<Debate | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [messages, setMessages] = useState<DebateMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const loadDebate = useCallback(async () => {
    const { data, error } = await supabase.from('debates').select('*').eq('id', debateId!).maybeSingle();
    if (error) throw error;
    setDebate(data);
    return data;
  }, [debateId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const d = await loadDebate();
        if (!d || cancelled) return;
        const [{ data: people, error: e1 }, { data: msgs, error: e2 }] = await Promise.all([
          supabase.from('profiles').select('user_id, username').in('user_id', [d.player1_id, d.player2_id]),
          supabase.from('debate_messages').select('*').eq('debate_id', d.id).order('turn_number'),
        ]);
        if (e1) throw e1;
        if (e2) throw e2;
        if (cancelled) return;
        setNames(Object.fromEntries(people.map((p) => [p.user_id, p.username])));
        setMessages(msgs);
      } catch (error) {
        console.error('Error loading judgment', error);
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [loadDebate]);

  const outcome = debate ? getOutcome(debate, userId).kind : null;
  const pending = outcome === 'judging';

  // Still judging: keep checking until the verdict is recorded (it opens here on its own).
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => loadDebate().catch(() => undefined), 4000);
    return () => clearInterval(timer);
  }, [pending, loadDebate]);

  const arena = <Link className="btn btn-secondary" to="/dashboard">Back to the arena</Link>;
  const frame = (body: JSX.Element) => (<><TopBar active="history" />{body}</>);

  if (loading) return frame(<Cover loading title="Opening the judgment" />);
  if (failed) {
    return frame(
      <Cover title="The judgment didn’t load." text="Check your connection, then reload. The verdict is saved, so nothing is lost.">
        <ReloadButton />{arena}
      </Cover>,
    );
  }
  if (!debate) return <DebateNotOpen />;
  if (outcome === 'active') {
    return frame(
      <Cover title="This debate is still going." text="The judgment is written once it ends.">
        <Link className="btn btn-primary" to={`/debate/${debate.id}`}>Back to the debate</Link>{arena}
      </Cover>,
    );
  }
  if (pending) {
    const wait = waitingWords(debate.judging_stage, judgingIdle(debate, Date.now()));
    return frame(
      <Cover loading title={wait.title} text={`The judgment opens here as soon as it’s ready. ${wait.note}`}>
        {arena}
      </Cover>,
    );
  }
  const judged = outcome === 'win' || outcome === 'loss' || outcome === 'draw';
  const view = judged ? judgmentView(debate, userId, names) : null;
  if (!view) {
    return frame(
      <Cover title="This debate has no judgment." text="It ended without a verdict: it was aborted, forfeited, or the judge couldn’t read it, so there is nothing written to show.">
        <Link className="btn btn-primary" to="/history">Open your history</Link>{arena}
      </Cover>,
    );
  }
  return <JudgmentPage debate={debate} messages={messages} view={view} userId={userId} names={names} />;
}

function JudgmentPage({ debate, messages, view, userId, names }: {
  debate: Debate; messages: DebateMessage[]; view: NonNullable<ReturnType<typeof judgmentView>>;
  userId: string; names: Record<string, string>;
}) {
  const [reportOpen, setReportOpen] = useState(false);
  const oppId = debate.player1_id === userId ? debate.player2_id : debate.player1_id;
  const oppName = names[oppId] ?? 'your opponent';
  const { cited, cite, clear, trRef, back, goBack } = useCitations();
  const { full } = view;
  const { canvasRef } = useSingularity(
    { ...FIELD, base: '#01020A', glow: 0.6, spread: 0.2, speed: motionAllowed() ? 0.4 : 0, maxDpr: 2 },
    (h) => h.set({ x: 66, y: 66, radius: 24 }, true),
  );

  return (
    <>
      <TopBar active="history" />
      <main className="jd">
        <header className="jd-head">
          <canvas className="mini-void" aria-hidden="true" ref={canvasRef} />
          <div>
            <p className="meta">{view.meta}</p>
            <h1 className="j-prop">{debate.topic}</h1>
            <p className="headline">
              {view.winner ? <><b className={view.winner.side}>{view.winner.name}</b> won, arguing {view.winner.side}.</> : full ? 'A draw.' : 'No clear winner.'}
              {full?.margin && <span className="margin">{full.margin}</span>}
            </p>
            <p className="sub">{view.sub}</p>
          </div>
        </header>

        <div className="jd-body">
          <section className="tr-col" aria-labelledby="tr-title">
            <div className="tr-head">
              <h2 className="col-title" id="tr-title">The debate</h2>
              {cited.length > 0 && <button className="tr-clear" type="button" onClick={clear}>Show every turn</button>}
            </div>
            <div className={`tr-scroll${cited.length ? ' focusing' : ''}`} tabIndex={0} aria-label="Transcript" ref={trRef}>
              {messages.length === 0 ? <p className="tr-empty">No arguments were recorded.</p> : (
                <ol className="transcript">
                  {messages.map((m) => {
                    const who = view.sideOf[m.user_id];
                    return (
                      <li key={m.id} className={`${who?.side ?? 'for'}${cited.includes(m.turn_number) ? ' lit' : ''}`} id={`t-${m.turn_number}`} tabIndex={-1}>
                        <p className="by"><b>{who?.name ?? 'Unknown'}</b> &nbsp;Turn {m.turn_number}</p>
                        <p>{m.message}</p>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </section>

          <section className="rr-col" aria-labelledby="rr-title">
            {full && <Verdict view={view} full={full} cite={cite} />}
            {view.criteria ? (
              <>
                <h2 className="col-title" id="rr-title">The judge re-reads it, one criterion at a time</h2>
                <Criteria criteria={view.criteria} names={[nameOn(view, 'for'), nameOn(view, 'against')]} held={!!full?.held} cite={cite} />
              </>
            ) : (
              <>
                <h2 className="col-title" id="rr-title">The criteria</h2>
                <p className="no-crit">This judgment was recorded without levels for the six criteria.</p>
              </>
            )}

            {full && <CoachingNotes coaching={full.coaching} cite={cite} />}
            {full && <Diagnostic full={full} names={[nameOn(view, 'for'), nameOn(view, 'against')]} />}
            {!full && <section className="verdict" aria-labelledby="v-title">
              <h2 id="v-title">The verdict</h2>
              {view.reasoning && <p className="reasoning">{view.reasoning}</p>}
              {view.overall.length > 0 && <div className="overall">{view.overall.map((p, i) => <p key={i}>{p}</p>)}</div>}
              {view.feedback.length > 0 && (
                <div className="feedback">
                  {groupFeedback(view.feedback).map((g, i) => (
                    <div key={i} className={g.side}>
                      {g.items.map((f, k) => (
                        <div key={k} style={k ? { marginTop: 'var(--s-3)' } : undefined}><h3>{f.title}</h3><p>{f.text}</p></div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
              {view.standards && <p className="standards">{view.standards}</p>}
            </section>}
            <div className="end-acts">
              <Link className="btn btn-primary" to="/dashboard">Back to the arena</Link>
              <Link className="btn btn-quiet" to="/history">See all your debates</Link>
              <button className="btn btn-quiet" type="button" onClick={() => setReportOpen(true)}>Report or block</button>
            </div>
            <ReportDialog open={reportOpen} onClose={() => setReportOpen(false)} debateId={debate.id} opponentId={oppId} opponentName={oppName} />
          </section>
        </div>
      </main>
      {back && <button className="btn btn-secondary back-up" type="button" onClick={goBack}>Back to the judgment</button>}
    </>
  );
}

type Cite = (turns: number[], to: number) => void;

/**
 * Lights the turns a finding rests on and brings one into view: inside the transcript's own window
 * beside the judgment, or down the page on narrow screens, with a way back.
 */
function useCitations() {
  const [cited, setCited] = useState<number[]>([]);
  const [back, setBack] = useState<number | null>(null);
  const trRef = useRef<HTMLDivElement>(null);
  const behavior = () => (motionAllowed() ? 'smooth' : 'auto') as ScrollBehavior;
  const cite: Cite = useCallback((turns, to) => {
    setCited(turns);
    const box = trRef.current, li = document.getElementById(`t-${to}`);
    if (!box || !li) return;
    if (window.matchMedia('(max-width: 960px)').matches) {
      setBack(window.scrollY);
      box.scrollTo({ top: li.offsetTop - box.offsetTop - 8 });
      box.scrollIntoView({ behavior: behavior(), block: 'start' });
    } else box.scrollTo({ top: li.offsetTop - box.offsetTop - 8, behavior: behavior() });
    li.focus({ preventScroll: true });
  }, []);
  const clear = useCallback(() => setCited([]), []);
  const goBack = useCallback(() => {
    if (back !== null) window.scrollTo({ top: back, behavior: behavior() });
    setBack(null);
  }, [back]);
  return { cited, cite, clear, trRef, back: back !== null, goBack };
}

function Cites({ turns, cite, label = 'Rests on' }: { turns: number[]; cite: Cite; label?: string }) {
  if (turns.length === 0) return null;
  return (
    <p className="cites">
      {label}
      {turns.map((n) => <button key={n} type="button" onClick={() => cite(turns, n)}>Turn {n}</button>)}
    </p>
  );
}

function Verdict({ view, full, cite }: { view: NonNullable<ReturnType<typeof judgmentView>>; full: FullView; cite: Cite }) {
  return (
    <section className="verdict first" aria-labelledby="v-title">
      <h2 id="v-title">{full.headline || 'The verdict'}</h2>
      {view.reasoning && <p className="reasoning">{view.reasoning}</p>}
      <Cites turns={full.decisiveTurns} cite={cite} label="Decided in" />
      {full.reviewed && <p className="standards">This one needed a closer look, so a third judge read the debate and settled it.</p>}
      {full.clashes.length > 0 && (
        <>
          <h3 className="col-title clash-title">Where the debate was decided</h3>
          <ol className="clashes">
            {full.clashes.map((c, i) => (
              <li key={i} className={c.winner?.side ?? ''}>
                <h4>{c.question}</h4>
                <p className="went">{c.winner ? <>Went to <b>{c.winner.name}</b></> : 'Neither side came out ahead'}</p>
                <p>{c.finding}</p>
                <Cites turns={c.turns} cite={cite} />
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

function CoachingNotes({ coaching, cite }: { coaching: Coaching[]; cite: Cite }) {
  if (coaching.length === 0) return null;
  return (
    <section className="verdict" aria-labelledby="c-title">
      <h2 id="c-title">What to keep, what to change</h2>
      <div className="coaching">
        {coaching.map((p) => (
          <div key={p.side} className={p.side}>
            <h3><b>{p.name}</b> {p.side}</h3>
            {p.strengths.length > 0 && (
              <>
                <h4 className="kind">Did well</h4>
                {p.strengths.map((s, i) => (
                  <div className="note" key={i}><h5>{s.title}</h5><p>{s.text}</p><Cites turns={s.turns} cite={cite} /></div>
                ))}
              </>
            )}
            {p.improvements.length > 0 && (
              <>
                <h4 className="kind">To work on, most important first</h4>
                {p.improvements.map((x, i) => (
                  <div className="note" key={i}>
                    <h5>{x.title}</h5>
                    <p>{x.problem} {x.impact}</p>
                    <p><b>Next time:</b> {x.action}</p>
                    {x.example && <blockquote><span>An example written by the judge, not something {p.name} said</span>{x.example}</blockquote>}
                    <Cites turns={x.turns} cite={cite} label={`${x.criterion}, from`} />
                  </div>
                ))}
              </>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function Diagnostic({ full, names }: { full: FullView; names: [string, string] }) {
  const [f, a] = full.diagnostic;
  if (f === null && a === null) return null;
  return (
    <section className="diagnostic" aria-labelledby="d-title">
      <h2 className="col-title" id="d-title">Performance score</h2>
      <p className="figures">
        <span className="for"><b>{names[0]}</b> <span className="num">{f ?? '–'}</span></span>
        <span className="against"><b>{names[1]}</b> <span className="num">{a ?? '–'}</span></span>
      </p>
      <p className="standards">Out of 100, from the six criteria. It describes how each player debated and doesn’t decide the winner: a player can score higher and still lose the point the debate turned on.</p>
    </section>
  );
}

const nameOn = (v: NonNullable<ReturnType<typeof judgmentView>>, side: 'for' | 'against') =>
  Object.values(v.sideOf).find((s) => s.side === side)?.name ?? side;

/** A draw's four blocks become two columns, one per player; a decision keeps its two. */
function groupFeedback(items: { side: 'for' | 'against'; title: string; text: string }[]) {
  const out: { side: 'for' | 'against'; items: typeof items }[] = [];
  for (const f of items) {
    const last = out[out.length - 1];
    if (last && last.side === f.side) last.items.push(f);
    else out.push({ side: f.side, items: [f] });
  }
  return out;
}

function Criteria({ criteria, names, held, cite }: { criteria: CriterionView[]; names: [string, string]; held: boolean; cite: Cite }) {
  const [at, setAt] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const c = criteria[at];
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = (at + (e.key === 'ArrowRight' ? 1 : criteria.length - 1)) % criteria.length;
    setAt(next);
    tabs.current[next]?.focus();
  };
  return (
    <>
      <div className="crit-tabs" role="tablist" aria-label="Criteria" onKeyDown={onKey}>
        {criteria.map((x, i) => (
          <button key={x.key} ref={(el) => { tabs.current[i] = el; }} type="button" role="tab" id={`tab-${i}`} aria-controls="crit"
            aria-selected={i === at} tabIndex={i === at ? 0 : -1} onClick={() => setAt(i)}>{x.name}</button>
        ))}
      </div>
      <article className="crit" id="crit" role="tabpanel" aria-labelledby={`tab-${at}`}>
        <h3>{c.name}</h3>
        <p className="test">{c.test}</p>
        <div className="scores">
          {(['for', 'against'] as const).map((side, k) => (
            <div key={side} className={side}>
              <span className="who"><b>{names[k]}</b> {side}</span>
              <span className="lvl">
                <span className="dots" aria-hidden="true">{Array.from({ length: c.max }, (_, i) => <i key={i} className={i < c.scores[k].level ? 'on' : ''} />)}</span>
                <span>{c.scores[k].word ?? 'Not assessed'}{c.max === 4 && c.scores[k].word && <span className="visually-hidden">, {c.scores[k].level} of 4</span>}</span>
              </span>
            </div>
          ))}
        </div>
        {c.comparison && <p className="finding">{c.comparison}</p>}
        {held && <p className="test">The judge’s comments are being reviewed.</p>}
        {c.findings.map((f) => (
          <div key={f.side} className={`found ${f.side}`}>
            {(f.text || f.turns.length > 0) && <p><b>{f.name}</b> {f.text}</p>}
            <Cites turns={f.turns} cite={cite} />
          </div>
        ))}
      </article>
      <div className="crit-nav">
        <button className="btn btn-secondary" type="button" disabled={at === 0} onClick={() => setAt(at - 1)}>Previous criterion</button>
        <button className="btn btn-secondary" type="button" disabled={at === criteria.length - 1} onClick={() => setAt(at + 1)}>Next criterion</button>
      </div>
    </>
  );
}
