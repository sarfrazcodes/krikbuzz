import { create } from "zustand";
import { fixture, type Outcome, script } from "./fixture";
import { buckets } from "@kb/shared";
export const connections = [
  "Connected",
  "Connecting",
  "Reconnecting",
  "Offline",
] as const;
type State = {
  events: Outcome[];
  connection: (typeof connections)[number];
  pick?: (typeof buckets)[number];
  started?: number;
  historical: boolean;
  add: (result: Outcome) => void;
  reset: () => void;
};
export const usePreview = create<State>((set) => ({
  events: [],
  connection: "Connected",
  historical: false,
  add: (result) =>
    set((s) =>
      s.started || fixture(s.events).done
        ? s
        : { events: [...s.events, result], historical: false },
    ),
  reset: () =>
    set({
      events: [],
      started: undefined,
      pick: undefined,
      historical: false,
      connection: "Connected",
    }),
}));
export function playStep(start: number) {
  const step = Math.min(script.length, Math.floor((Date.now() - start) / 2500));
  if (step !== usePreview.getState().events.length)
    usePreview.setState({ events: script.slice(0, step) });
}
