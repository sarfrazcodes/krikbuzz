import { useState, useEffect } from "react";
import { Link, useParams } from "react-router";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  CalendarDays,
  SatelliteDish,
  History as HistoryIcon,
  RotateCw,
} from "lucide-react";
import { motion } from "motion/react";
import type { Discovery, Fixture, InningsState, MatchResult } from "@kb/shared";
import { overs } from "@kb/cricket-engine";
import { Board, Cards, Flag, team, resultText } from "./Match";
import { get } from "../lib/stream";
import { dayKey, moment, clock } from "../lib/dates";

type Game = {
  id: string;
  createdAt: string;
  result: MatchResult;
  innings: InningsState[];
};
type Games = { games: Game[]; next: number | null };
function Loading() {
  return (
    <div className="loading" role="status">
      Loading matches…
    </div>
  );
}
function Problem({ retry }: { retry: () => void }) {
  return (
    <div className="notice" role="alert">
      Data unavailable. <button onClick={retry}>Try again</button>
    </div>
  );
}
function Back() {
  return (
    <Link className="more" to="/">
      <ArrowLeft size={17} /> Today’s Matches
    </Link>
  );
}
export function History({ recent = false }: { recent?: boolean }) {
  const q = useInfiniteQuery({
    queryKey: ["history"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      get<Games>("history" + (pageParam ? "?before=" + pageParam : "")),
    getNextPageParam: (p) => p.next ?? undefined,
    refetchInterval: recent ? 20000 : false,
  });
  const games = q.data?.pages.flatMap((p) => p.games) ?? [];
  return (
    <section className={recent ? "recent" : "archive"}>
      {recent ? (
        <div className="row">
          <h2>
            <HistoryIcon />
            Recent simulations
          </h2>
          <Link className="more" to="/history">
            View all <ArrowRight size={15} />
          </Link>
        </div>
      ) : (
        <>
          <Back />
          <h1>Simulation history</h1>
          <p className="muted">Completed T20 games · India vs Australia</p>
        </>
      )}
      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <Problem retry={q.refetch} />
      ) : !games.length ? (
        <p className="notice">
          The first result will appear when the simulation ends.
        </p>
      ) : (
        <div className="result-grid">
          {games.slice(0, recent ? 3 : undefined).map((g) => (
            <motion.div layout="position" key={g.id}>
              <Link className="result-card panel" to={"/history/" + g.id}>
                <div className="row">
                  <time>{moment(g.createdAt)}</time>
                  <ChevronRight size={16} />
                </div>
                {g.innings.map((p) => (
                  <div key={p.teamId} className="result-team">
                    <Flag id={p.teamId} />
                    {team(p.teamId)}
                    <strong>
                      {p.runs}/{p.wickets}
                    </strong>
                    <span>({overs(p.legalBalls)})</span>
                  </div>
                ))}
                <p>{resultText(g.result)}</p>
                {!recent && <small>{g.id}</small>}
              </Link>
            </motion.div>
          ))}
        </div>
      )}
      {!recent && q.hasNextPage && (
        <button
          className="more"
          disabled={q.isFetchingNextPage}
          onClick={() => q.fetchNextPage()}
        >
          Load older games
        </button>
      )}
    </section>
  );
}
export function Past() {
  const { gameId } = useParams();
  const q = useQuery({
    queryKey: ["game", gameId],
    queryFn: () => get<Game>("history/" + encodeURIComponent(gameId!)),
    staleTime: Infinity,
  });
  const g = q.data;
  return (
    <section className="single">
      <Link to="/history" className="more">
        <ArrowLeft size={16} />
        Simulation history
      </Link>
      {q.isPending ? (
        <Loading />
      ) : !g ? (
        <Problem retry={q.refetch} />
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <h1>India vs Australia</h1>
          <p className="muted">
            {moment(g.createdAt)} · Game {g.id}
          </p>
          <h2 className="verdict">{resultText(g.result)}</h2>
          <Cards periods={g.innings} />
        </motion.div>
      )}
    </section>
  );
}
function ProviderState({ data: d }: { data: Discovery }) {
  return (
    <div className="muted source">
      {d.issue === "quota"
        ? "Daily request limit reached. "
        : d.issue === "unavailable"
          ? "Some data is unavailable. "
          : ""}
      {d.updatedAt && (
        <>
          CricketData ·{" "}
          {d.source === "stale"
            ? "Stale cache"
            : d.source === "cached"
              ? "Cached"
              : "Delayed scores"}{" "}
          · Updated {moment(d.updatedAt)}
        </>
      )}
    </div>
  );
}
function FixtureTeams({ m }: { m: Fixture }) {
  return (
    <>
      {m.teams.map((t) => (
        <div className="result-team" key={t.name}>
          {t.name} <span>{t.code}</span>
          <strong>
            {m.scores
              .filter((s) =>
                s.inning.toLowerCase().startsWith(t.name.toLowerCase() + " "),
              )
              .map(
                (s) =>
                  s.r +
                  (s.w == null ? "" : "/" + s.w) +
                  (s.o == null ? "" : " (" + s.o + ")"),
              )
              .join(" & ")}
          </strong>
        </div>
      ))}
    </>
  );
}
export function External() {
  const { id } = useParams();
  const q = useQuery({
    queryKey: ["external", id],
    queryFn: () =>
      get<Discovery>("discovery/matches/" + encodeURIComponent(id!)),
  });
  const d = q.data,
    m = d?.matches[0];
  return (
    <section className="single">
      <Back />
      {q.isPending ? (
        <Loading />
      ) : !m || !d ? (
        <Problem retry={q.refetch} />
      ) : (
        <>
          <h1>{m.name}</h1>
          <p className="muted">
            {[m.competition, m.format, m.venue, moment(m.start)]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <div className="panel details my-5">
            <div className="row">
              <span className="phase-pill">{m.phase}</span>
            </div>
            <FixtureTeams m={m} />
            <p className="verdict">{m.status}</p>
            {m.scores.map((s) => (
              <div className="row" key={s.inning}>
                {s.inning}{" "}
                <b>
                  {s.r}
                  {s.w != null && "/" + s.w} {s.o != null && "(" + s.o + ")"}
                </b>
              </div>
            ))}
            <ProviderState data={d} />
            <p className="muted mt-2">
              Ball-by-ball commentary is not generated from external snapshot
              data.
            </p>
          </div>
        </>
      )}
      <Link className="more" to="/matches/demo">
        Enter Demo Match <ArrowRight size={16} />
      </Link>
    </section>
  );
}
const filters = ["All", "Live", "Upcoming", "Completed"];
export function Home() {
  const [offset, select] = useState(0);
  const [filter, setFilter] = useState("All");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const [calendar, setCalendar] = useState("");
  const day = calendar
    ? new Date(calendar + "T00:00:00+05:30")
    : new Date(now + offset * 86400000);
  const q = useQuery({
    queryKey: ["directory"],
    queryFn: () => get<Discovery>("discovery/matches"),
    refetchInterval: 120000,
    staleTime: 60000,
  });
  const d = q.data;
  const availableDates =
    d?.matches.map((m) => dayKey(new Date(m.start))).sort() ?? [];
  const selected =
    d?.matches
      .filter(
        (m) =>
          dayKey(new Date(m.start)) === dayKey(day) &&
          (filter === "All" || m.phase === filter),
      )
      .sort((a, b) => a.start.localeCompare(b.start)) ?? [];
  const groups: Record<string, Fixture[]> = Object.create(null);
  for (const m of selected)
    (groups[m.competition || m.format || "Cricket"] ??= []).push(m);
  return (
    <>
      <div className="page-title">
        <div>
          <h1>
            {calendar
              ? "Scheduled"
              : ["Yesterday’s", "Today’s", "Tomorrow’s"][offset + 1]}{" "}
            Matches
          </h1>
          <div className="day">
            {availableDates.length ? (
              <input
                type="date"
                className="schedule-date"
                aria-label="Schedule date in India"
                min={availableDates[0]}
                max={availableDates.at(-1)}
                value={dayKey(day)}
                onChange={(e) => setCalendar(e.target.value)}
              />
            ) : (
              <CalendarDays size={15} />
            )}
            {day.toLocaleDateString("en-IN", {
              timeZone: "Asia/Kolkata",
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}{" "}
            · IST
          </div>
        </div>
        <div className="dates" role="group" aria-label="Date range">
          {["Yesterday", "Today", "Tomorrow"].map((v, i) => (
            <button
              key={v}
              aria-pressed={!calendar && offset === i - 1}
              onClick={() => {
                setCalendar("");
                select(i - 1);
              }}
            >
              {!calendar && offset === i - 1 && <motion.span layoutId="day" />}
              <b>{v}</b>
            </button>
          ))}
        </div>
      </div>
      <Board featured />
      <div className="discovery">
        <section className="directory">
          <div className="section-head">
            <h2>Match schedule</h2>
            <div className="filters" role="group" aria-label="Match status">
              {filters.map((v) => (
                <button
                  key={v}
                  aria-pressed={filter === v}
                  onClick={() => setFilter(v)}
                >
                  {v}
                  {filter === v && <motion.i layoutId="filter" />}
                </button>
              ))}
            </div>
          </div>
          {q.isPending ? (
            <Loading />
          ) : !d ? (
            <Problem retry={q.refetch} />
          ) : (
            <>
              {d.source === "unavailable" ? (
                <motion.div
                  key={offset + filter}
                  className="unavailable panel"
                  initial={{ opacity: 0.6 }}
                  animate={{ opacity: 1 }}
                >
                  <SatelliteDish size={30} />
                  <div>
                    <h3>
                      {d.issue === "quota"
                        ? "Score updates paused"
                        : "Schedule unavailable"}
                    </h3>
                    <p>
                      {d.issue === "disabled"
                        ? "Real-world scores aren’t connected yet."
                        : d.issue === "quota"
                          ? "The provider’s daily limit has been reached."
                          : "The score provider is temporarily unavailable."}{" "}
                      The simulation is still available.
                    </p>
                  </div>
                  {d.issue !== "disabled" && (
                    <button
                      aria-label="Retry schedule"
                      onClick={() => q.refetch()}
                    >
                      <RotateCw size={18} />
                    </button>
                  )}
                </motion.div>
              ) : (
                <>
                  <ProviderState data={d} />
                  {!selected.length && (
                    <p className="notice">
                      No {filter === "All" ? "" : filter.toLowerCase()} matches
                      in the available schedule for this date.
                    </p>
                  )}
                  {Object.entries(groups).map(([group, rows]) => (
                    <section key={group}>
                      <h3>{group}</h3>
                      {rows?.map((m) => (
                        <motion.div layout="position" key={m.id}>
                          <Link
                            className="result-card panel"
                            to={"/matches/external/" + m.id}
                          >
                            <div className="row">
                              {m.phase} · {clock(m.start)} IST{" "}
                              <ChevronRight size={16} />
                            </div>
                            <FixtureTeams m={m} />
                            <p>{m.status}</p>
                            <small>{m.venue}</small>
                          </Link>
                        </motion.div>
                      ))}
                    </section>
                  ))}
                </>
              )}
            </>
          )}
        </section>
        <History recent />
      </div>
    </>
  );
}
