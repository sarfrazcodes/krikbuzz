import { createRoot } from "react-dom/client";
import { lazy, Suspense, useEffect, useState } from "react";
import { BrowserRouter, Link, useLocation } from "react-router";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { motion, MotionConfig } from "motion/react";
import {
  ChevronDown,
  UserRound,
  Wifi,
  WifiOff,
  LoaderCircle,
  Radio,
  RefreshCw,
} from "lucide-react";
import { matches } from "@kb/shared";
import { usePreview } from "./preview/store";
import { fixture } from "./preview/fixture";
import { Score } from "./Score";
import { Scorecard, Live } from "./Live";
import { Prediction, Ask, Playback } from "./Side";
import { Modal } from "./Modal";
import { Button } from "./components/ui/button";
import "./style.css";
const Controls = import.meta.env.DEV
  ? lazy(() =>
      import("./preview/Controls").then((m) => ({ default: m.Controls })),
    )
  : null;
function MatchList() {
  const query = useQuery({
    queryKey: ["matches"],
    queryFn: async () => {
      const res = await fetch("/api/matches");
      if (!res.ok) throw Error();
      return matches.parse(await res.json());
    },
    retry: false,
  });
  if (query.isPending) return <p>Loading matches…</p>;
  if (query.isError)
    return (
      <>
        <p>Match list unavailable.</p>
        <Button onClick={() => query.refetch()}>Retry</Button>
      </>
    );
  if (!query.data.matches.length) return <p>No matches scheduled.</p>;
  return query.data.matches.map((m) => (
    <p key={m.id}>
      {m.home.name} vs {m.away.name} · {m.status.toLowerCase()} · {m.id}
    </p>
  ));
}
function Header() {
  const status = usePreview((s) => s.connection);
  const Icon = {
    Connected: Wifi,
    Connecting: LoaderCircle,
    Reconnecting: RefreshCw,
    Offline: WifiOff,
  }[status];
  return (
    <header>
      <div className="wrap bar">
        <Link to="/" className="brand">
          <img src="/mark.svg" alt="" />
          Krikbuzz <em>LIVE</em>
        </Link>
        <Modal
          title="Matches"
          description="India vs Australia is the only preview. Database schedule below."
          trigger={
            <Button className="selector" aria-label="Select match">
              <span>IND vs AUS</span> <ChevronDown size={15} />
            </Button>
          }
        >
          <MatchList />
        </Modal>
        <div className="ml-auto flex items-center gap-2">
          <span className={"connection " + status} title={"Preview: " + status}>
            <Icon size={17} aria-label={"Simulated connection: " + status} />
            {status !== "Connected" && <span>{status}</span>}
          </span>
          {Controls ? (
            <Suspense fallback="Preview">
              <Controls />
            </Suspense>
          ) : (
            <span className="preview">Preview</span>
          )}
        </div>
        <Modal
          title="Sign in"
          description="Accounts are coming in a later phase. You can explore the entire preview as a guest."
          trigger={
            <Button aria-label="Sign in" variant="outline" className="signin">
              <UserRound size={16} />
              <span>Sign in</span>
            </Button>
          }
        />
      </div>
    </header>
  );
}
const tabs = ["Live", "Scorecard", "Predictions", "Rankings", "Chat"];
function App() {
  const m = fixture(usePreview((s) => s.events));
  const path = useLocation().pathname;
  const active = tabs.find((v) => "/" + v.toLowerCase() === path) || "Live";
  const [compact, set] = useState(false);
  useEffect(() => {
    const update = () => set(window.scrollY > 260);
    update();
    window.addEventListener("scroll", update);
    return () => window.removeEventListener("scroll", update);
  }, []);
  return (
    <>
      <Header />
      <Playback />
      <main className="wrap">
        <Score m={m} />
        <div className="stickybar">
          {compact && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="compact"
            >
              <b>
                IND {m.runs}/{m.wickets} ({m.over})
              </b>
              <span>
                {m.needed} off {m.left} · Preview
              </span>
            </motion.div>
          )}
          <nav>
            {tabs.map((v) => (
              <Link
                key={v}
                aria-current={v === active ? "page" : undefined}
                to={v === "Live" ? "/" : "/" + v.toLowerCase()}
                onClick={() => {
                  if (window.scrollY > 260) window.scrollTo(0, 261);
                }}
              >
                {v === "Live" && <Radio size={17} />}
                {v}
                {active === v && (
                  <motion.span layoutId="tab" transition={{ duration: 0.22 }} />
                )}
              </Link>
            ))}
          </nav>
        </div>
        <div className="columns">
          <div>
            {active === "Live" ? (
              <Live m={m} />
            ) : active === "Scorecard" ? (
              <Scorecard m={m} />
            ) : active === "Predictions" ? (
              <Prediction m={m} />
            ) : (
              <section className="panel p-6">
                <h2>{active}</h2>
                <p className="mt-3 text-muted">
                  {active === "Chat"
                    ? "Fan chat will open when moderation is connected."
                    : "Rankings will appear once official predictions are scored."}{" "}
                  Preview mode is local to your browser.
                </p>
                <Button asChild variant="outline" className="mt-4">
                  <Link to="/">Back to live</Link>
                </Button>
              </section>
            )}
          </div>
          <aside>
            {active !== "Predictions" && <Prediction m={m} />}
            <Ask m={m} />
          </aside>
        </div>
      </main>
    </>
  );
}
const queryClient = new QueryClient();
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </MotionConfig>
  </QueryClientProvider>,
);
