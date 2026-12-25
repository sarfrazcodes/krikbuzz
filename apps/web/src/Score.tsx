import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import india from "flag-icons/flags/4x3/in.svg";
import aus from "flag-icons/flags/4x3/au.svg";
import type { Match } from "./preview/fixture";
import { usePreview } from "./preview/store";

export function Digits({ score }: { score: string }) {
  const reduce = useReducedMotion();
  const historical = usePreview((s) => s.historical);
  if (reduce || historical) return score;
  return (
    <span aria-label={score}>
      {[...score].map((c, i) => (
        <span aria-hidden key={i} className="digit">
          <AnimatePresence initial={false}>
            <motion.span
              key={c}
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "-100%" }}
              transition={{ duration: 0.25, ease: "easeOut" }}
            >
              {c}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  );
}
export function Bat() {
  return (
    <svg className="bat" viewBox="0 0 24 24" aria-label="Batting" role="img">
      <path fill="currentColor" d="M1 16 13 4l2 2 5-5 3 3-5 5 2 2L8 23z" />
    </svg>
  );
}
export function Score({ m }: { m: Match }) {
  const situation =
    m.wickets === 10
      ? "India all out"
      : m.needed
        ? "India need " + m.needed + " runs from " + m.left + " balls"
        : "India win by " + (10 - m.wickets) + " wickets";
  return (
    <section className="scoreboard panel" aria-label="Match scoreboard">
      <div className="ground">
        <div className="teams">
          <div>
            <h2>
              <img src={india} alt="" />
              India <Bat />
            </h2>
            <div className="big">
              <strong>
                <Digits score={m.runs + "/" + m.wickets} />
              </strong>{" "}
              <small>({m.over})</small>
            </div>
          </div>
          <div className="other">
            <h2>
              Australia
              <img src={aus} alt="" />
            </h2>
            <div className="big">
              <strong>182/7</strong> <small>(20.0)</small>
            </div>
          </div>
        </div>
        <div className="format">
          T20 <span>•</span> 2nd innings
        </div>
        <h1 aria-live="polite">{situation}</h1>
      </div>
      <div className="metrics">
        {[
          ["Target", 183],
          ["CRR", ((m.runs * 6) / m.balls).toFixed(2)],
          ["RRR", ((m.needed * 6) / m.left).toFixed(2)],
          ["Partnership", m.stand + " (" + m.standBalls + ")"],
        ].map(([k, v]) => (
          <div key={k}>
            {k} <b>{v}</b>
          </div>
        ))}
      </div>
    </section>
  );
}
