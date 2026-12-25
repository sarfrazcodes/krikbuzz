import { test, expect } from "vitest";
import { parseUpgrade, overLimit } from "./hub";
test("strict native upgrade cursors and room", () => {
  expect(parseUpgrade("/ws?matchId=demo&since=012")).toBe(12);
  expect(parseUpgrade("/ws?matchId=demo")).toBe(0);
  for (const raw of ["-1", "1.2", "abc", "", "3&since=1", "99999999999999999"])
    expect(() => parseUpgrade("/ws?matchId=demo&since=" + raw)).toThrow();
  expect(() => parseUpgrade("/ws?matchId=other")).toThrow();
});
test("slow consumer budget counts encoded bytes", () => {
  expect(overLimit(511, "é", 512)).toBe(true);
  expect(overLimit(510, "é", 512)).toBe(false);
});
