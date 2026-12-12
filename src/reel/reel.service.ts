import { ForbiddenException, HttpException, Injectable } from '@nestjs/common';
import { Reel as ReelModel, VerificationTier } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { PUBLIC_USER_SELECT } from 'src/common/public-user.select';
import { attachLikedByMe } from 'src/common/post.helpers';
import { CreateReelDTO } from './dto';

const REEL_WITH_AUTHOR_SELECT = {
  id: true,
  videoUrl: true,
  thumbnailUrl: true,
  caption: true,
  authorId: true,
  createdAt: true,
  Author: { select: PUBLIC_USER_SELECT },
  _count: { select: { likes: true } },
} as const;

export type PublicReelDTO = ReelModel & {
  Author: { id: string; username: string | null; avatarUrl: string | null; verificationTier: VerificationTier };
  _count: { likes: number };
  likedByMe: boolean;
};

@Injectable()
export class ReelService {
  constructor(private prisma: PrismaService) {}

  // Arrow property (not a method) so it keeps its `this` binding when passed
  // as a bare callback to attachLikedByMe.
  private fetchLikedReelIds = async (reelIds: string[], userId: string): Promise<string[]> => {
    const likes = await this.prisma.reelLike.findMany({
      where: { userId, reelId: { in: reelIds } },
      select: { reelId: true },
    });
    return likes.map((like) => like.reelId);
  };

  async create(dto: CreateReelDTO, authorId: string): Promise<string> {
    await this.prisma.reel.create({
      data: {
        videoUrl: dto.videoUrl,
        thumbnailUrl: dto.thumbnailUrl ?? null,
        caption: dto.caption ?? null,
        authorId,
      },
    });
    return 'Reel created successfully';
  }

  // Newest-first is the MVP ranking -- a real "for you" ranking needs
  // engagement signals this project doesn't track yet (watch time, replay
  // rate), same "infra this doesn't have" reasoning Phase 6 (Live Rooms)
  // and the challenge judge call out elsewhere in the plan.
  async feed(currentUserId?: string): Promise<PublicReelDTO[]> {
    const reels = await this.prisma.reel.findMany({
      orderBy: { createdAt: 'desc' },
      select: REEL_WITH_AUTHOR_SELECT,
    });
    return (await attachLikedByMe(reels, currentUserId, this.fetchLikedReelIds)) as PublicReelDTO[];
  }

  // A user's own reels for their Profile screen, same shape as feed() --
  // there's no draft/published distinction on Reel the way Post has one, so
  // unlike PostService.getAll() this is just feed() filtered to one author.
  async mine(userId: string): Promise<PublicReelDTO[]> {
    const reels = await this.prisma.reel.findMany({
      where: { authorId: userId },
      orderBy: { createdAt: 'desc' },
      select: REEL_WITH_AUTHOR_SELECT,
    });
    return (await attachLikedByMe(reels, userId, this.fetchLikedReelIds)) as PublicReelDTO[];
  }

  private async findReelOrThrow(id: string) {
    const reel = await this.prisma.reel.findUnique({ where: { id } });
    if (!reel) {
      throw new HttpException('Reel not found', 404);
    }
    return reel;
  }

  async delete(id: string, userId: string): Promise<string> {
    const reel = await this.findReelOrThrow(id);
    if (reel.authorId !== userId) {
      throw new ForbiddenException('You do not own this reel');
    }
    await this.prisma.reel.delete({ where: { id } });
    return 'Reel deleted successfully';
  }

  // Idempotent, same reasoning as LikeService.like(): a no-op success on a
  // repeat like, race-safe via an atomic upsert instead of find-then-create.
  async like(id: string, userId: string): Promise<{ liked: boolean }> {
    await this.findReelOrThrow(id);
    await this.prisma.reelLike.upsert({
      where: { reelId_userId: { reelId: id, userId } },
      update: {},
      create: { reelId: id, userId },
    });
    return { liked: true };
  }

  async unlike(id: string, userId: string): Promise<{ liked: boolean }> {
    await this.prisma.reelLike.deleteMany({ where: { reelId: id, userId } });
    return { liked: false };
  }
}
