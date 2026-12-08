export const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export function startOfUtcDay(date: Date = new Date()): Date {
  const d = new Date(date);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

export function daysBeforeUtc(date: Date, days: number): Date {
  return startOfUtcDay(new Date(date.getTime() - days * ONE_DAY_MS));
}

// A streak only survives if the user was last active today or yesterday --
// anything older means they missed a day and it's effectively dead, even
// though the DB column isn't reset until their next submission re-evaluates
// it (see ChallengeService.submit()). Shared by both the challenge feature
// (today/leaderboard) and auth (SafeUser), so there's exactly one
// definition of "is this streak still alive" -- without this, /auth/me
// could show a stale, un-reset streak while the Today screen (which does
// apply this) shows the correct, decayed one for the same user.
export function effectiveStreak(user: { currentStreak: number; lastActiveDate: Date | null }): number {
  if (!user.lastActiveDate) return 0;
  const today = startOfUtcDay();
  const yesterday = daysBeforeUtc(today, 1);
  const lastActive = startOfUtcDay(user.lastActiveDate);
  const isStillAlive = lastActive.getTime() === today.getTime() || lastActive.getTime() === yesterday.getTime();
  return isStillAlive ? user.currentStreak : 0;
}
