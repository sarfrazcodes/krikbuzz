import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { overs } from "@kb/cricket-engine";
import { legal, total, type Outcome, type Match } from "./preview/fixture";
import { usePreview } from "./preview/store";
import { Bat } from "./Score";
import { australia } from "./preview/fixture";
import { Button } from "./components/ui/button";

function Celebration({ result }: { result: Outcome }) {
  if (!["4", "6", "W"].includes(result)) return null;
  return (
    <motion.div
      aria-hidden="true"
      className={"effect result" + result}
      initial={{ opacity: 1 }}
      animate={{ opacity: [1, 1, 0] }}
      transition={{ duration: 1.15, times: [0, 0.72, 1] }}
    >
      {result === "4" ? (
        <motion.div
          className="sweep"
          initial={{ x: "-100%" }}
          animate={{ x: "100%" }}
          transition={{ duration: 0.48 }}
        />
      ) : result === "6" ? (
        <svg viewBox="0 0 100 44">
          <motion.path
            d="M3 42 Q34 -7 95 9"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.45 }}
          />
          <motion.circle
            r="4"
            fill="currentColor"
            cx="95"
            cy="9"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.35 }}
          />
        </svg>
      ) : (
        <svg viewBox="0 0 70 45" stroke="currentColor" strokeWidth="4">
          <path d="M25 44V15M35 44V15M45 44V15" />
          {[-1, 1].map((d) => (
            <motion.path
              key={d}
              d="M30 12h10"
              animate={{ x: d * 21, y: -6, rotate: 140 * d }}
            />
          ))}
        </svg>
      )}
      <motion.b initial={{ x: 24 }} animate={{ x: 0 }}>
        {result === "4" ? "FOUR" : result === "6" ? "SIX" : "WICKET"}
      </motion.b>
    </motion.div>
  );
}
function Chip({
  result,
  arrive = false,
}: {
  result?: Outcome;
  arrive?: boolean;
}) {
  return (
    <motion.span
      className={"chip result" + result}
      initial={arrive ? { x: 12, opacity: 0 } : false}
      animate={{ x: 0, opacity: 1 }}
      transition={{ duration: 0.2 }}
      aria-label={!result ? "Upcoming" : result === "0" ? "Dot" : result}
    >
      {result === "0" ? "•" : result}
    </motion.span>
  );
}
function Timeline({ m }: { m: Match }) {
  const reduce = useReducedMotion();
  const { events, historical } = usePreview();
  const [initialEvents] = useState(events);
  const result = events.at(-1);
  const animate =
    !reduce && !historical && events !== initialEvents && !!result;
  const complete = m.timeline.length === 0;
  const list = complete ? m.lastOver : m.timeline;
  return (
    <div className="timeline">
      <span>{complete ? "Over " + m.balls / 6 : "This over"}</span>
      <div className="deliveries" key={m.balls - list.filter(legal).length}>
        {list.map((v, i) => (
          <Chip result={v} key={i} arrive={animate && i === list.length - 1} />
        ))}
        {Array.from({ length: 6 - list.filter(legal).length }, (_, i) => (
          <Chip key={"b" + i} />
        ))}
      </div>
      <motion.b
        key={complete ? "end" : "runs"}
        initial={animate && complete ? { opacity: 0 } : false}
        animate={{ opacity: 1 }}
      >
        {total(list)} runs
      </motion.b>
      {animate && <Celebration key={events.length} result={result} />}
    </div>
  );
}
function Batting({
  m,
  full = false,
  aus = false,
}: {
  m: Match;
  full?: boolean;
  aus?: boolean;
}) {
  const rows = aus ? australia : full ? m.players : m.pair;
  return (
    <table>
      <thead>
        <tr>
          <th>Batter</th>
          {["R", "B", "4s", "6s", "SR"].map((v) => (
            <th key={v}>{v}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((p, i) => (
          <tr key={p.name}>
            <td>
              {p.name}
              {p === m.striker && m.wickets < 10 && (
                <motion.span
                  className="inline-block"
                  layoutId="strike"
                  transition={{ duration: 0.22 }}
                >
                  <Bat />
                </motion.span>
              )}
              {full &&
              (aus
                ? i >= 7
                : m.pair.includes(p) && !(m.wickets === 10 && p === m.striker))
                ? " *"
                : ""}
            </td>
            <td>{p.runs}</td>
            <td>{p.balls}</td>
            <td>{p.fours}</td>
            <td>{p.sixes}</td>
            <td>{p.balls ? ((100 * p.runs) / p.balls).toFixed(2) : "–"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
export function Scorecard({ m }: { m: Match }) {
  const [aus, set] = useState(false);
  return (
    <section className="panel card">
      <div className="flex gap-2 p-3">
        {["India", "Australia"].map((v, i) => (
          <Button
            key={v}
            variant={aus === !!i ? "accent" : "outline"}
            aria-pressed={aus === !!i}
            onClick={() => set(!!i)}
          >
            {v}
          </Button>
        ))}
      </div>
      <Batting m={m} full aus={aus} />
      <div className="totals">
        <span>Extras {aus ? 6 : m.extras}</span>
        <b>
          Total{" "}
          {aus
            ? "182/7 (20.0)"
            : m.runs + "/" + m.wickets + " (" + m.over + ")"}
        </b>
      </div>
      <p className="p-4 text-muted text-xs">
        * Not out · Batting scorecard preview
      </p>
    </section>
  );
}
export function Live({ m }: { m: Match }) {
  const b = m.bowler;
  const [initialFeed] = useState(() => new Set(m.feed.map((e) => e.id)));
  const historical = usePreview((s) => s.historical);
  const reduce = useReducedMotion();
  return (
    <>
      <section className="panel card" aria-label="Current players">
        <Batting m={m} />
        <table>
          <thead>
            <tr>
              {["Bowler", "O", "M", "R", "W", "Econ"].map((v) => (
                <th key={v}>{v}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{b.name}</td>
              <td>{overs(b.balls)}</td>
              <td>{b.maidens}</td>
              <td>{b.runs}</td>
              <td>{b.wickets}</td>
              <td>{((6 * b.runs) / b.balls).toFixed(2)}</td>
            </tr>
          </tbody>
        </table>
        <Timeline m={m} />
      </section>
      <section className="feed">
        <h2>Ball by ball</h2>
        {m.feed.map((e) => (
          <motion.article
            key={e.id}
            initial={
              !reduce && !historical && !initialFeed.has(e.id)
                ? { opacity: 0, y: -8 }
                : false
            }
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
            className={e.result ? "entry" : "summary"}
          >
            <span>{e.label}</span>
            {e.result ? (
              <>
                <Chip result={e.result} />
                <div>
                  <b>
                    {e.bowler} <span>to</span> {e.batter}
                  </b>
                  <p className={"line" + e.result}>{e.text}</p>
                </div>
              </>
            ) : (
              e.text
            )}
          </motion.article>
        ))}
      </section>
    </>
  );
}
