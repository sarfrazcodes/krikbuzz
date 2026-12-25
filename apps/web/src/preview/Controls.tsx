import { connections, usePreview } from "./store";
import { outcomes, fixture, script } from "./fixture";
import { Button } from "../components/ui/button";
import { useState } from "react";
import { X, SlidersHorizontal } from "lucide-react";

export function Controls() {
  const [open, set] = useState(false);
  const { add, events, reset, connection, started } = usePreview();
  const done = fixture(events).done;
  return (
    <>
      <Button
        onClick={() => set(!open)}
        aria-expanded={open}
        className="preview"
      >
        Preview <SlidersHorizontal size={14} />
      </Button>
      {open && (
        <section className="controls panel" aria-label="Event controls">
          <div className="row">
            <b>Event preview</b>
            <Button aria-label="Close controls" onClick={() => set(false)}>
              <X size={16} />
            </Button>
          </div>
          <p>
            {done
              ? "Preview complete. Reset to continue."
              : started
                ? "Prediction playback active."
                : "Choose a delivery to update the score."}
          </p>
          <div className="grid grid-cols-5 gap-1">
            {outcomes.map((v) => (
              <Button
                variant="outline"
                key={v}
                disabled={done || !!started}
                onClick={() => {
                  add(v);
                  if (window.innerWidth < 930) set(false);
                }}
              >
                {v}
              </Button>
            ))}
          </div>
          <label>
            Status{" "}
            <select
              value={connection}
              onChange={(e) =>
                usePreview.setState({
                  connection: connections[e.target.selectedIndex],
                })
              }
            >
              {connections.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <div className="row">
            <Button
              variant="outline"
              onClick={() => {
                reset();
                usePreview.setState({
                  events: script.slice(0, 4),
                  historical: true,
                });
              }}
            >
              Replay to 17.0
            </Button>
            <Button variant="accent" onClick={reset}>
              Reset
            </Button>
          </div>
        </section>
      )}
    </>
  );
}
