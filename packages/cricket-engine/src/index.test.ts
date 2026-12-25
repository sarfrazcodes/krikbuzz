import { test, expect } from "vitest";
import { overs } from "./index";
test("formats legal delivery counts", () => {
  expect([0, 5, 6, 98, 120].map(overs)).toEqual([
    "0.0",
    "0.5",
    "1.0",
    "16.2",
    "20.0",
  ]);
  expect(() => overs(16.2)).toThrow();
});
