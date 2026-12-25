import { create } from "zustand";
import { QueryClient } from "@tanstack/react-query";
import { recordedBall, type Scorecard, type Replay } from "@kb/shared";
import {
  createGame,
  applyDelivery,
  type GameState,
  type DeliveryInput,
  type Runs,
} from "@kb/cricket-engine";

export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});
export const base = import.meta.env.VITE_API_ORIGIN || locationOrigin();
function locationOrigin() {
  return typeof location === "undefined"
    ? "http://localhost:5173"
    : location.origin;
}
export async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(new URL("/api/" + path, base), {
    signal,
    cache: "no-store",
  });
  if (!res.ok) throw Error("Request failed (" + res.status + ")");
  return res.json();
}
export type Frame = Replay["balls"][number] & { replay?: boolean };
export type Centre = Scorecard & {
  teams: GameState["config"]["teams"];
  maxLegalBalls: number;
  deliveries: number;
  recent: Frame[];
};
type Status = "Connecting" | "Live" | "Reconnecting" | "Recovering" | "Offline";
type Session = {
  card?: Centre;
  status: Status;
  attempt: number;
  animate: number;
};
export const useStream = create<Session>(() => ({
  status: "Connecting",
  attempt: 0,
  animate: 0,
}));
export function advance(card: Centre, f: Frame): Centre {
  if (f.seq <= card.lastSeq) return card;
  if (f.seq !== card.lastSeq + 1 || f.matchId !== card.matchId)
    throw Error("Refresh checkpoint");
  if (f.gameId !== card.gameId) {
    if (!card.result) throw Error("Unexpected game");
    const fresh = createGame({
      teams: card.teams,
      seed: 0,
      maxLegalBalls: card.maxLegalBalls,
    });
    card = {
      ...card,
      gameId: f.gameId,
      periods: fresh.innings,
      deliveries: 0,
      recent: [],
      result: null,
    };
  }
  const prior = card.periods.at(-1)!;
  if (
    prior.batting[prior.partner].id !== f.partnerId ||
    prior.number !== f.innings ||
    prior.batting[prior.striker].id !== f.batterId ||
    prior.bowling[prior.bowler].id !== f.bowlerId ||
    prior.legalBalls !== f.legalBallsBefore
  )
    throw Error("State disagreement");
  const input: DeliveryInput = f.dismissal
    ? { kind: "WICKET", dismissal: f.dismissal }
    : f.delivery === "WIDE"
      ? { kind: "WIDE", completed: f.completed }
      : f.extraDetails.byes || f.extraDetails.legByes
        ? {
            kind: f.extraDetails.byes ? "BYE" : "LEG_BYE",
            completed: f.completed,
          }
        : {
            kind: f.delivery === "NO_BALL" ? "NO_BALL" : "BAT",
            runs: f.batRuns as Runs,
          };
  // Project a confirmed outcome only. The browser has no server random seed or delivery timer.
  const { state, event } = applyDelivery(
    {
      version: 1,
      config: { teams: card.teams, maxLegalBalls: card.maxLegalBalls, seed: 0 },
      deliveries: card.deliveries,
      innings: card.periods,
      result: card.result,
    },
    input,
  );
  if (
    event.score.runs !== f.score.runs ||
    event.score.legalBalls !== f.score.legalBalls ||
    event.score.wickets !== f.score.wickets
  )
    throw Error("Score disagreement");
  const s = state.innings.at(-1)!;
  return {
    ...card,
    deliveries: state.deliveries,
    periods: state.innings,
    result: state.result,
    status: state.result ? "FINISHED" : "LIVE",
    lastSeq: f.seq,
    score: { runs: s.runs, wickets: s.wickets, legalBalls: s.legalBalls },
    innings: s.number,
    recent: [...card.recent.slice(-47), f],
  };
}
export function connect() {
  const { getState, setState } = useStream;
  let active = true,
    generation = 0,
    ws: WebSocket | undefined,
    last = Date.now(),
    retry: number | undefined,
    attempt = 0,
    refresh = false;
  function cancel() {
    generation++;
    clearTimeout(retry);
    ws?.close();
    ws = undefined;
  }
  function reconnect(force = false, now = false) {
    if (!active) return;
    cancel();
    refresh ||= force;
    const online = navigator.onLine;
    setState({
      status: online ? "Reconnecting" : "Offline",
      animate: 0,
      attempt: ++attempt,
    });
    if (online && !document.hidden)
      retry = window.setTimeout(
        open,
        now
          ? 0
          : Math.random() * Math.min(10000, 400 * 2 ** Math.min(attempt, 5)) +
              150,
      );
  }
  async function open() {
    const current = ++generation;
    if (!navigator.onLine) return reconnect();
    last = Date.now();
    try {
      if (refresh || !getState().card) {
        setState({ status: attempt ? "Recovering" : "Connecting", animate: 0 });
        const card = await queryClient.fetchQuery({
          queryKey: ["centre"],
          queryFn: () =>
            get<Centre>("matches/demo/centre", AbortSignal.timeout(6000)),
          retry: false,
          staleTime: 0,
        });
        if (current !== generation) return;
        if (!card.gameId || !card.periods.length)
          throw Error("Waiting for simulation");
        setState({ card });
        refresh = false;
      }
      const url = new URL("/ws", base);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      url.searchParams.set("matchId", "demo");
      url.searchParams.set("since", String(getState().card!.lastSeq));
      const socket = (ws = new WebSocket(url));
      socket.onopen = () => {
        if (current === generation)
          setState({ status: attempt ? "Recovering" : "Connecting" });
      };
      socket.onclose = (e) => {
        if (current === generation)
          reconnect(e.code === 1011 || e.code === 1013 || attempt >= 3);
      };
      socket.onerror = () => socket.close();
      socket.onmessage = (message) => {
        if (current !== generation) return;
        try {
          const raw = JSON.parse(message.data);
          if (raw.type !== "ball") return;
          const frame = recordedBall.parse(raw);
          const prev = getState().card!;
          const card = advance(prev, frame);
          if (prev === card) return;
          last = Date.now();
          attempt = 0;
          setState({
            card,
            attempt,
            status: raw.replay ? "Recovering" : "Live",
            animate: raw.replay ? 0 : frame.seq,
          });
        } catch {
          reconnect(true, true);
        }
      };
    } catch {
      if (current === generation) reconnect(true);
    }
  }
  const wake = () => reconnect(false, true);
  const restored = (e: PageTransitionEvent) => {
    if (e.persisted) wake();
  };
  const check = window.setInterval(() => {
    if (!document.hidden && navigator.onLine && Date.now() - last > 8500 && ws)
      reconnect(true);
  }, 1500);
  window.addEventListener("online", wake);
  window.addEventListener("offline", wake);
  document.addEventListener("visibilitychange", wake);
  window.addEventListener("pageshow", restored);
  void open();
  return () => {
    active = false;
    cancel();
    clearInterval(check);
    window.removeEventListener("online", wake);
    window.removeEventListener("offline", wake);
    document.removeEventListener("visibilitychange", wake);
    window.removeEventListener("pageshow", restored);
    setState({ status: "Connecting", animate: 0 });
  };
}
