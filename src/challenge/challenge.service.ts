import { HttpException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { daysBeforeUtc, effectiveStreak, startOfUtcDay } from 'src/common/date.helpers';

const LEADERBOARD_SIZE = 50;

@Injectable()
export class ChallengeService {
  constructor(private prisma: PrismaService) {}

  async today(userId: string) {
    const date = startOfUtcDay();
    const challenge = await this.prisma.dailyChallenge.findUnique({ where: { date } });
    if (!challenge) {
      throw new HttpException('No challenge is available for today yet', 404);
    }
    const [submission, user] = await Promise.all([
      this.prisma.challengeSubmission.findUnique({
        where: { challengeId_userId: { challengeId: challenge.id, userId } },
      }),
      this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { currentStreak: true, lastActiveDate: true },
      }),
    ]);
    return {
      ...challenge,
      submitted: !!submission,
      passed: submission?.passed ?? null,
      currentStreak: effectiveStreak(user),
    };
  }

  async submit(challengeId: string, userId: string, code: string) {
    // These three reads are independent of each other (the dupe-check only
    // needs the challengeId/userId already in hand, not the challenge row
    // itself), so they run as one round-trip instead of three sequential
    // ones.
    const [challenge, existing, user] = await Promise.all([
      this.prisma.dailyChallenge.findUnique({ where: { id: challengeId } }),
      this.prisma.challengeSubmission.findUnique({
        where: { challengeId_userId: { challengeId, userId } },
      }),
      this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { currentStreak: true, longestStreak: true, lastActiveDate: true },
      }),
    ]);
    if (!challenge) {
      throw new HttpException('Challenge not found', 404);
    }
    // Wordle-style: only today's challenge is open. Backfilling a past day
    // would let someone pad their streak retroactively.
    const today = startOfUtcDay();
    if (challenge.date.getTime() !== today.getTime()) {
      throw new HttpException('This challenge is no longer open', 400);
    }
    if (existing) {
      throw new HttpException("You already submitted today's challenge", 409);
    }

    const yesterday = daysBeforeUtc(today, 1);
    const streakContinues =
      user.lastActiveDate !== null && startOfUtcDay(user.lastActiveDate).getTime() === yesterday.getTime();
    const newStreak = streakContinues ? user.currentStreak + 1 : 1;

    // There's no code-execution sandbox in this project -- "passed" means
    // "submitted something today", not real correctness grading. A proper
    // judge is its own infra-heavy phase, not a bolt-on here.
    //
    // The create+update run as one transaction so a crash between them
    // can never record a submission with no XP/streak credit (or vice
    // versa). The findUnique check above is just a fast path for the
    // common case -- two requests racing past it both reach the create,
    // and the DB's unique constraint is what actually prevents a double
    // submission; that violation is caught below and reported as the same
    // 409 the fast path would have given a non-racing second request.
    try {
      const [submission] = await this.prisma.$transaction([
        this.prisma.challengeSubmission.create({
          data: { challengeId, userId, code, passed: true },
        }),
        this.prisma.user.update({
          where: { id: userId },
          data: {
            xp: { increment: challenge.xpReward },
            currentStreak: newStreak,
            longestStreak: Math.max(user.longestStreak, newStreak),
            lastActiveDate: today,
          },
        }),
      ]);
      return {
        submissionId: submission.id,
        passed: true,
        xpAwarded: challenge.xpReward,
        currentStreak: newStreak,
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new HttpException("You already submitted today's challenge", 409);
      }
      throw error;
    }
  }

  async leaderboard() {
    const users = await this.prisma.user.findMany({
      orderBy: { xp: 'desc' },
      take: LEADERBOARD_SIZE,
      // No avatarUrl -- the frontend's Avatar component is a static
      // placeholder today and doesn't render one; add it back if/when
      // that changes.
      select: {
        id: true,
        username: true,
        xp: true,
        currentStreak: true,
        longestStreak: true,
        lastActiveDate: true,
      },
    });
    return users.map(({ lastActiveDate, currentStreak, ...rest }) => ({
      ...rest,
      currentStreak: effectiveStreak({ currentStreak, lastActiveDate }),
    }));
  }
}
