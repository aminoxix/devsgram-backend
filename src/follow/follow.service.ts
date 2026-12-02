import { HttpException, Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { PUBLIC_USER_SELECT } from 'src/common/public-user.select';

const MAX_LIST_SIZE = 100;

@Injectable()
export class FollowService {
  constructor(private prisma: PrismaService) {}

  async follow(followerId: string, followingId: string) {
    if (followerId === followingId) {
      throw new HttpException('You cannot follow yourself', 400);
    }
    const target = await this.prisma.user.findUnique({ where: { id: followingId } });
    if (!target) {
      throw new HttpException('User not found', 404);
    }
    await this.prisma.follow.upsert({
      where: { followerId_followingId: { followerId, followingId } },
      update: {},
      create: { followerId, followingId },
    });
    return { following: true };
  }

  async unfollow(followerId: string, followingId: string) {
    await this.prisma.follow.deleteMany({
      where: { followerId, followingId },
    });
    return { following: false };
  }

  async followers(userId: string) {
    const rows = await this.prisma.follow.findMany({
      where: { followingId: userId },
      include: { follower: { select: PUBLIC_USER_SELECT } },
      take: MAX_LIST_SIZE,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => r.follower);
  }

  async following(userId: string) {
    const rows = await this.prisma.follow.findMany({
      where: { followerId: userId },
      include: { following: { select: PUBLIC_USER_SELECT } },
      take: MAX_LIST_SIZE,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => r.following);
  }
}
