const timezone = "Asia/Kolkata";
export const dayKey = (date: Date) =>
  date.toLocaleDateString("en-CA", { timeZone: timezone });
export const moment = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: timezone,
  }) + " IST";
export const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: timezone,
  });
