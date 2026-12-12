import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { getJwtSecret } from './jwt.constants';
import { effectiveStreak } from 'src/common/date.helpers';
import { VerificationTier } from '@prisma/client';

export type JwtPayload = { sub: string; email: string };

const SAFE_USER_SELECT = {
  id: true,
  email: true,
  username: true,
  avatarUrl: true,
  bio: true,
  xp: true,
  currentStreak: true,
  longestStreak: true,
  lastActiveDate: true,
  verificationTier: true,
  createdAt: true,
  updatedAt: true,
} as const;

export type SafeUser = {
  id: string;
  email: string;
  username: string | null;
  avatarUrl: string | null;
  bio: string | null;
  xp: number;
  currentStreak: number;
  longestStreak: number;
  lastActiveDate: Date | null;
  verificationTier: VerificationTier;
  createdAt: Date;
  updatedAt: Date;
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: getJwtSecret(),
    });
  }

  async validate(payload: JwtPayload): Promise<SafeUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: SAFE_USER_SELECT,
    });
    if (!user) {
      throw new UnauthorizedException();
    }
    // So /auth/me (and every @CurrentUser() consumer) shows the same
    // "is the streak actually still alive" number the Today screen and
    // leaderboard show, rather than the raw, possibly-stale DB column.
    return { ...user, currentStreak: effectiveStreak(user) };
  }
}
