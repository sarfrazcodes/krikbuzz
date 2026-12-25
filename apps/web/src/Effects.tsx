import { motion } from "motion/react";
export function Celebration({ result }: { result: string }) {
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
export function Chip({
  result,
  arrive = false,
}: {
  result?: string;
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
