export function overs(legalBalls: number) {
  if (!Number.isSafeInteger(legalBalls) || legalBalls < 0)
    throw new RangeError("Expected a legal delivery count");
  return Math.floor(legalBalls / 6) + "." + (legalBalls % 6);
}
