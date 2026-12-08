import { HttpException, Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { PUBLIC_USER_SELECT } from 'src/common/public-user.select';

@Injectable()
export class UserService {
  constructor(private prisma: PrismaService) {}

  async getPublicProfile(username: string) {
    const user = await this.prisma.user.findUnique({
      where: { username },
      select: {
        ...PUBLIC_USER_SELECT,
        bio: true,
        xp: true,
        currentStreak: true,
        longestStreak: true,
        createdAt: true,
        _count: {
          select: { posts: { where: { published: true } }, followers: true, following: true },
        },
        // Just existence, not the portfolio itself -- the profile screen
        // only needs to know whether to show a "View portfolio" link;
        // GET /portfolio/:username is the real fetch for its content.
        portfolio: { select: { id: true } },
      },
    });
    if (!user) {
      throw new HttpException('User not found', 404);
    }
    const { portfolio, ...rest } = user;
    return { ...rest, hasPortfolio: portfolio !== null };
  }
}
