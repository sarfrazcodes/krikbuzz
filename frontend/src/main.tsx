import { createRoot } from "react-dom/client";
import { lazy, Suspense, useEffect } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  NavLink,
  Link,
  useLocation,
} from "react-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { motion, MotionConfig } from "motion/react";
import { Radio } from "lucide-react";
import { connect, queryClient } from "./lib/stream";
import { Match } from "./pages/Match";
import { Home, Past, History, External } from "./pages/Discovery";
import "./styles/style.css";
import "./styles/sports.css";
const Preview = import.meta.env.DEV
  ? lazy(() => import("./pages/Preview"))
  : null;
function App() {
  const { pathname } = useLocation();
  const watch = pathname === "/" || pathname === "/matches/demo";
  useEffect(() => {
    if (watch) return connect();
  }, [watch]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  if (Preview && pathname.startsWith("/preview"))
    return (
      <Suspense fallback="Loading preview…">
        <Preview />
      </Suspense>
    );
  return (
    <>
      <header>
        <div className="wrap topbar">
          <Link to="/" className="brand">
            <img src="/mark.svg" alt="" />
            Krikbuzz <em>LIVE</em>
          </Link>
          <nav aria-label="Main">
            {[
              ["/", "Matches"],
              ["/history", "History"],
              ["/matches/demo", "Demo Match"],
            ].map(([to, label]) => (
              <NavLink key={to} to={to}>
                {({ isActive }) => (
                  <>
                    {to === "/matches/demo" && <Radio size={16} />}
                    {label}
                    {isActive && <motion.span layoutId="toplink" />}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="wrap sports">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/matches/demo" element={<Match />} />
          <Route path="/history" element={<History />} />
          <Route path="/history/:gameId" element={<Past />} />
          <Route path="/matches/external/:id" element={<External />} />
          <Route
            path="*"
            element={
              <Link to="/" className="more">
                Return to matches
              </Link>
            }
          />
        </Routes>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <MotionConfig reducedMotion="user" transition={{ duration: 0.2 }}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </MotionConfig>
  </QueryClientProvider>,
);
