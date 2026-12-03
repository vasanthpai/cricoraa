/** Overs as cricket shows them: 22 balls with 6-ball overs → "3.4". */
export function formatOvers(legalBalls: number, ballsPerOver: number): string {
  return `${Math.floor(legalBalls / ballsPerOver)}.${legalBalls % ballsPerOver}`;
}

/** Runs per over. */
export function runRate(runs: number, legalBalls: number, ballsPerOver: number): number {
  return legalBalls === 0 ? 0 : (runs / legalBalls) * ballsPerOver;
}
