import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Timer,
  Target,
  Sparkles,
  LockKeyhole,
  Trophy,
} from "lucide-react";
import { motion } from "motion/react";
import { buckets } from "@kb/shared";
import { usePreview, playStep } from "./preview/store";
import { type Match, total } from "./preview/fixture";
import { Button } from "./components/ui/button";
import { Modal } from "./Modal";

function Countdown({ start }: { start?: number }) {
  const [remaining, set] = useState(10000);
  useEffect(() => {
    if (!start) return;
    const update = () => set(Math.max(0, 10000 - (Date.now() - start)));
    update();
    const id = setInterval(update, 100);
    return () => clearInterval(id);
  }, [start]);
  const time = start ? remaining : 10000;
  return (
    <>
      <span className="timer">
        <Timer size={16} />
        00:{String(Math.ceil(time / 1000)).padStart(2, "0")}
      </span>
      <div className="track">
        <motion.div
          initial={false}
          animate={{ scaleX: time / 10000 }}
          transition={{ ease: "linear", duration: 0.1 }}
        />
      </div>
    </>
  );
}

export function Playback() {
  const start = usePreview((s) => s.started);
  useEffect(() => {
    if (!start) return;
    const id = setInterval(() => {
      playStep(start);
      if (Date.now() - start >= 25000) clearInterval(id);
    }, 100);
    return () => clearInterval(id);
  }, [start]);
  return null;
}
export function Prediction({ m }: { m: Match }) {
  const { started, pick, reset, events } = usePreview();
  const locked = m.balls >= 102;
  const manual = events.length > 0 && !started;
  const runs = total(m.lastOver);
  const result = runs < 6 ? 0 : runs < 11 ? 1 : 2;
  return (
    <section className="panel prediction">
      <div className="row">
        <h2>
          <Target />
          Predict the over
        </h2>
        {!locked && !manual && <Countdown start={started} />}
      </div>
      {manual ? (
        <>
          <p>
            Manual delivery preview active. Reset to play the over 18
            prediction.
          </p>
          <Button variant="outline" onClick={reset}>
            Reset preview
          </Button>
        </>
      ) : (
        <>
          <p>
            How many runs in <b>over 18</b>?
          </p>
          <div className="choices">
            {buckets.map((v) => (
              <button
                key={v}
                disabled={!!started}
                aria-pressed={pick === v}
                onClick={() => usePreview.setState({ pick: v })}
              >
                <b>{v.replace("-", "–")}</b> runs
              </button>
            ))}
          </div>
          {m.done && pick ? (
            <>
              <p role="status">
                Over 18 · {runs} runs · +
                {[10, 3, 0][Math.abs(result - buckets.indexOf(pick))]} points
              </p>
              <Button variant="outline" onClick={reset}>
                Replay prediction
              </Button>
            </>
          ) : started ? (
            <p role="status" className="flex items-center gap-2">
              <LockKeyhole size={16} />
              {locked
                ? "Locked · Over 18 in progress"
                : "Pick submitted · Playing preview"}
            </p>
          ) : pick ? (
            <Button
              className="w-full mt-4"
              variant="accent"
              onClick={() => usePreview.setState({ started: Date.now() })}
            >
              Play prediction preview
            </Button>
          ) : (
            <div className="reward">
              <Trophy size={15} />
              Win up to <b>10 pts</b>
            </div>
          )}
        </>
      )}
    </section>
  );
}
export function Ask({ m }: { m: Match }) {
  const [q, set] = useState(-1);
  const questions = [
    "Who leads the scoring?",
    "What is the target?",
    "How many runs are left?",
  ];
  const top = m.players.reduce((a, b) => (a.runs > b.runs ? a : b));
  return (
    <section className="panel ask">
      <h2>
        <Sparkles />
        Ask the match
      </h2>
      <Modal
        title="Ask the match"
        description="Try a sample question using this scorecard. Free-form AI questions are coming later."
        trigger={
          <Button className="askbox">
            Ask about this match… <ArrowUpRight size={19} />
          </Button>
        }
      >
        {questions.map((v, i) => (
          <Button key={v} onClick={() => set(i)} variant="outline">
            {v}
          </Button>
        ))}
        {q >= 0 && (
          <p role="status">
            {
              [
                top.name + " leads with " + top.runs + " runs.",
                "Australia scored 182. India’s target is 183.",
                m.needed + " runs needed from " + m.left + " balls.",
              ][q]
            }
          </p>
        )}
      </Modal>
    </section>
  );
}
