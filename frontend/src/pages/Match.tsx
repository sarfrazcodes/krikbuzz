import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Link } from "react-router";
import { ArrowRight, Radio, ChevronDown } from "lucide-react";
import india from "flag-icons/flags/4x3/in.svg";
import australia from "flag-icons/flags/4x3/au.svg";
import type { InningsState as Period, MatchResult } from "@kb/shared";
import { Digits, Bat } from "../components/match/Digits";
import { Celebration, Chip } from "../components/match/Effects";
import { useStream, type Frame, type Centre } from "../lib/stream";
export const team = (id: string) => (id === "IND" ? "India" : "Australia");
export function Flag({ id }: { id: string }) {
  return <img className="flag" src={id === "IND" ? india : australia} alt="" />;
}
export function resultText(r: MatchResult) {
  return r.winner
    ? team(r.winner) +
        " won by " +
        r.margin +
        " " +
        (r.margin === 1 ? r.by.slice(0, -1) : r.by)
    : "Match tied";
}
function situation(c: Centre) {
  const s = c.periods.at(-1)!;
  return c.result
    ? resultText(c.result)
    : s.number === 1
      ? team(s.teamId) + " batting first · " + s.remaining + " balls left"
      : team(s.teamId) +
        " need " +
        s.required +
        " runs from " +
        s.remaining +
        " balls";
}
export function Board({ featured = false }: { featured?: boolean }) {
  const { card: c, status, animate } = useStream();
  const s = c?.periods.at(-1);
  const previous = c?.periods[0];
  return (
    <motion.section
      layout="position"
      layoutId="broadcast"
      transition={{ duration: 0.24 }}
      className={"scoreboard panel " + (featured ? "featured" : "")}
      aria-label="Simulation scoreboard"
      data-game={c?.gameId}
      data-seq={c?.lastSeq}
    >
      <div className="ground">
        <div className="broadcast-label">
          <motion.span
            role="status"
            key={status}
            initial={{ opacity: 0.55 }}
            animate={{ opacity: 1 }}
            className={status}
          >
            <Radio size={15} />
            {status}
          </motion.span>{" "}
          <span>{featured ? "Interactive demo" : "Simulation"} · T20</span>
        </div>
        {s && c && previous ? (
          <>
            <div className="teams">
              <div>
                <h2>
                  <Flag id={s.teamId} />
                  {team(s.teamId)} {!s.finished && <Bat />}
                </h2>
                <div className="big">
                  <strong>
                    <Digits
                      historical={!animate}
                      score={s.runs + "/" + s.wickets}
                    />
                  </strong>{" "}
                  <small>({s.overs})</small>
                </div>
              </div>
              <div className="other">
                <h2>
                  {team(s.teamId === "IND" ? "AUS" : "IND")}
                  <Flag id={s.teamId === "IND" ? "AUS" : "IND"} />
                </h2>
                {s.number === 1 ? (
                  <div className="waiting">Yet to bat</div>
                ) : (
                  <div className="big">
                    <strong>
                      {previous.runs}/{previous.wickets}
                    </strong>{" "}
                    <small>({previous.overs})</small>
                  </div>
                )}
              </div>
            </div>
            {featured ? (
              <p className="situation" aria-live="polite">
                {situation(c)}
              </p>
            ) : (
              <h1 className="situation" aria-live="polite">
                {situation(c)}
              </h1>
            )}
          </>
        ) : (
          <div className="placeholder">
            India vs Australia ·{" "}
            {status === "Connecting" ? "Loading score…" : "Score unavailable"}
          </div>
        )}
      </div>
      {status !== "Live" && status !== "Connecting" && c && (
        <div role="alert" className="notice">
          {status} · Last known score at delivery {c.lastSeq}
        </div>
      )}
      {featured ? (
        <div className="feature-foot">
          <span>Simulated match · New ball every few seconds</span>
          <Link className="cta" to="/matches/demo">
            Enter Demo Match <ArrowRight size={17} />
          </Link>
        </div>
      ) : (
        s && (
          <div className="metrics">
            {[
              ["Innings", s.number === 1 ? "1st" : "2nd"],
              ["CRR", s.runRate.toFixed(2)],
              s.target
                ? ["RRR", s.requiredRunRate?.toFixed(2) ?? "–"]
                : [
                    "Extras",
                    Object.values(s.extras).reduce((a, b) => a + b, 0),
                  ],
              [
                "Partnership",
                s.partnership.runs + " (" + s.partnership.balls + ")",
              ],
            ].map(([k, v]) => (
              <div key={k}>
                {k} <b>{v}</b>
              </div>
            ))}
          </div>
        )
      )}
    </motion.section>
  );
}
function Bats({ s, full = false }: { s: Period; full?: boolean }) {
  return (
    <table aria-label="Batting">
      <thead>
        <tr>
          {["Batter", "R", "B", "4s", "6s", "SR"].map((d) => (
            <th key={d}>{d}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {s.batting.map((p, i) =>
          full || i === s.striker || i === s.partner ? (
            <tr key={p.id}>
              <td>
                {p.name}
                {!s.finished && i === s.striker && (
                  <>
                    {"\u00A0"}
                    <motion.span layoutId="bat" className="inline-block">
                      <Bat />
                    </motion.span>
                  </>
                )}
                {full && (
                  <small>
                    {p.out
                      ? p.out.kind.toLowerCase() +
                        " · " +
                        s.bowling.find((b) => b.id === p.out?.bowlerId)?.name
                      : i <= s.wickets + 1
                        ? "Not out"
                        : "Yet to bat"}
                  </small>
                )}
              </td>
              <td>{p.runs}</td>
              <td>{p.balls}</td>
              <td>{p.fours}</td>
              <td>{p.sixes}</td>
              <td>{p.balls ? p.strikeRate.toFixed(2) : "–"}</td>
            </tr>
          ) : null,
        )}
      </tbody>
    </table>
  );
}
function Bowls({ s, full = false }: { s: Period; full?: boolean }) {
  return (
    <table aria-label="Bowling">
      <thead>
        <tr>
          {["Bowler", "O", "M", "R", "W", "Econ"].map((d) => (
            <th key={d}>{d}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {s.bowling.map((b, i) =>
          full || i === s.bowler ? (
            <tr key={b.id}>
              <td>
                {b.name}
                {full && (
                  <small>
                    {b.wides} WD · {b.noBalls} NB
                  </small>
                )}
              </td>
              <td>{b.overs}</td>
              <td>{b.maidens}</td>
              <td>{b.runs}</td>
              <td>{b.wickets}</td>
              <td>{b.legalBalls ? b.economy.toFixed(2) : "–"}</td>
            </tr>
          ) : null,
        )}
      </tbody>
    </table>
  );
}
export function Cards({ periods }: { periods: Period[] }) {
  const [selected, set] = useState<number>();
  const s = periods.find((p) => p.number === selected) ?? periods.at(-1)!;
  return (
    <section className="panel card">
      <div className="switches">
        {periods.map((p) => (
          <button
            key={p.teamId}
            aria-pressed={s === p}
            onClick={() => set(p.number)}
          >
            {team(p.teamId)} {p.runs}/{p.wickets} ({p.overs})
          </button>
        ))}
      </div>
      <motion.div
        key={s.teamId}
        initial={{ opacity: 0.6 }}
        animate={{ opacity: 1 }}
      >
        <Bats s={s} full />
        <div className="totals">
          <span>
            Extras {Object.values(s.extras).reduce((a, b) => a + b, 0)}
          </span>
          <b>CRR {s.runRate.toFixed(2)}</b>
        </div>
        <Bowls s={s} full />
        <div className="falls">
          <b>Fall of wickets</b>
          <p>
            {s.falls
              .map(
                (f, i) =>
                  f.runs +
                  "/" +
                  (i + 1) +
                  " (" +
                  s.batting.find((b) => b.id === f.batterId)?.name +
                  ")",
              )
              .join(" · ") || "No wickets"}
          </p>
        </div>
      </motion.div>
    </section>
  );
}
function token(f: Frame) {
  if (f.isWicket) return "W";
  if (f.delivery === "WIDE") return "Wd";
  if (f.delivery === "NO_BALL") return "Nb";
  if (f.extraDetails.byes) return f.extras + "b";
  if (f.extraDetails.legByes) return f.extras + "lb";
  return String(f.batRuns);
}
function describe(f: Frame) {
  if (f.dismissal)
    return "Wicket! " + (f.dismissal === "BOWLED" ? "Bowled." : "Caught.");
  if (f.delivery === "NO_BALL")
    return (
      "No-ball. " +
      (f.batRuns ? f.batRuns + " off the bat. " : "") +
      "Free hit if play continues."
    );
  if (f.delivery === "WIDE")
    return "Wide · " + f.extras + " extra" + (f.extras === 1 ? "" : "s");
  if (f.extras)
    return (
      f.extras +
      (f.extraDetails.byes ? " bye" : " leg bye") +
      (f.extras === 1 ? "" : "s")
    );
  return [
    "Dot ball.",
    "A single.",
    "Two runs.",
    "Three runs.",
    "FOUR! Boundary.",
    "",
    "SIX! Six runs off the bat.",
  ][f.batRuns];
}
function Timeline({
  s,
  c,
  animate,
}: {
  s: Period;
  c: Centre;
  animate: number;
}) {
  const over = s.summaries.at(-1);
  const balls = c.recent.filter(
    (b) =>
      b.innings === s.number &&
      Math.floor(b.legalBallsBefore / 6) + 1 === over?.number,
  );
  const last = balls.at(-1);
  const show = last && animate === last.seq;
  return (
    <div className="timeline">
      <span>
        {over?.legalBalls === 6 ? "Over " + over.number : "This over"}
      </span>
      <div className="deliveries">
        {balls.map((f) => (
          <Chip key={f.seq} result={token(f)} arrive={show && last === f} />
        ))}
        {Array.from({ length: 6 - (over?.legalBalls ?? 0) }, (_, i) => (
          <Chip key={"slot" + i} />
        ))}
      </div>
      <b>{over?.runs ?? 0} runs</b>
      {show && <Celebration key={animate} result={token(last)} />}
    </div>
  );
}
function Feed({ c, animate }: { c: Centre; animate: number }) {
  return (
    <section className="feed">
      <h2>
        Ball by ball <small>Delivery log</small>
      </h2>
      {c.recent
        .slice()
        .reverse()
        .map((f) => {
          const s = c.periods[f.innings - 1];
          const result = token(f);
          const end = f.delivery === "LEGAL" && f.score.legalBalls % 6 === 0;
          return (
            <div key={f.seq}>
              {end && (
                <div className="summary">
                  End of over {f.score.legalBalls / 6} · {s.teamId}{" "}
                  {f.score.runs}/{f.score.wickets}
                </div>
              )}
              <motion.article
                className="entry"
                initial={f.seq === animate ? { opacity: 0, y: -7 } : false}
                animate={{ opacity: 1, y: 0 }}
              >
                <span>
                  {Math.floor(f.legalBallsBefore / 6)}.
                  {(f.legalBallsBefore % 6) + 1}
                </span>
                <Chip result={result} />
                <div>
                  <b>
                    {s.bowling.find((p) => p.id === f.bowlerId)?.name}{" "}
                    <span>to</span>{" "}
                    {s.batting.find((p) => p.id === f.batterId)?.name}
                  </b>
                  <p className={"line" + result}>{describe(f)}</p>
                </div>
              </motion.article>
            </div>
          );
        })}
    </section>
  );
}
export function Match() {
  const { card: c, status, animate } = useStream();
  const [initial] = useState(c?.lastSeq);
  const [full, setFull] = useState(false);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const change = () => setCompact(scrollY > 260);
    window.addEventListener("scroll", change);
    return () => window.removeEventListener("scroll", change);
  }, []);
  const reduced = useReducedMotion();
  const effect = reduced || initial === animate ? 0 : animate;
  const s = c?.periods.at(-1);
  return (
    <>
      <Board />
      {c && s && (
        <>
          <div className="stickybar">
            {compact && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="compact"
              >
                <b>
                  {s.teamId} {s.runs}/{s.wickets} ({s.overs})
                </b>
                <span>{status} · Simulation</span>
              </motion.div>
            )}
            <nav aria-label="Match view">
              {["Live", "Scorecard"].map((v, i) => (
                <button
                  key={v}
                  aria-pressed={full === !!i}
                  onClick={() => setFull(!!i)}
                >
                  {v}
                  {full === !!i && <motion.i layoutId="subtab" />}
                </button>
              ))}
            </nav>
          </div>
          <div className="columns">
            <div>
              {full ? (
                <Cards key={c.gameId} periods={c.periods} />
              ) : (
                <>
                  <section className="panel card">
                    {!s.finished && (
                      <>
                        <Bats s={s} />
                        <Bowls s={s} />
                      </>
                    )}
                    <Timeline s={s} c={c} animate={effect} />
                  </section>
                  <Feed c={c} animate={effect} />
                </>
              )}
            </div>
            <aside>
              <section className="panel details">
                <h2>Match details</h2>
                {[
                  ["Format", "T20 · Simulation"],
                  ["Batting", team(s.teamId)],
                  ["Target", s.target ?? "–"],
                  ["Balls left", s.remaining],
                  ["Delivery", "#" + c.lastSeq],
                ].map(([k, v]) => (
                  <div className="row" key={k}>
                    {k}
                    <b>{v}</b>
                  </div>
                ))}
              </section>
              <section className="panel details">
                <h2>Recent overs</h2>
                {s.summaries
                  .slice(-5)
                  .reverse()
                  .map((o) => (
                    <div key={o.number} className="row">
                      Over {o.number} {o.legalBalls < 6 ? "· In progress" : ""}
                      <b>
                        {o.runs} runs{o.wickets ? " · " + o.wickets + " W" : ""}
                      </b>
                    </div>
                  ))}
                <Link className="more" to="/history">
                  Simulation history{" "}
                  <ChevronDown className="-rotate-90" size={16} />
                </Link>
              </section>
            </aside>
          </div>
        </>
      )}
    </>
  );
}
