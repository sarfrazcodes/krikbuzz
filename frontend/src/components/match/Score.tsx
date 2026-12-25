import { Digits, Bat } from "./Digits";
export { Bat };
import india from "flag-icons/flags/4x3/in.svg";
import aus from "flag-icons/flags/4x3/au.svg";
import type { Match } from "../../preview/fixture";
import { usePreview } from "../../preview/store";

export function Score({ m }: { m: Match }) {
  const historical = usePreview((s) => s.historical);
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
                <Digits
                  historical={historical}
                  score={m.runs + "/" + m.wickets}
                />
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
