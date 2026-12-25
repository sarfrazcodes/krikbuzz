import { motion, AnimatePresence, useReducedMotion } from "motion/react";
export function Digits({
  score,
  historical = false,
}: {
  score: string;
  historical?: boolean;
}) {
  const reduce = useReducedMotion();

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
