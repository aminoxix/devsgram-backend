import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { findPublishedPostOrThrow } from 'src/common/post.helpers';

@Injectable()
export class LikeService {
  constructor(private prisma: PrismaService) {}

  // Idempotent: liking an already-liked post is a no-op success, not an
  // error -- safe to retry on a dropped connection, and race-safe against a
  // concurrent duplicate request (upsert is atomic at the DB level, unlike
  // a separate find-then-create).
  async like(postId: string, userId: string): Promise<{ liked: boolean }> {
    await findPublishedPostOrThrow(this.prisma, postId, userId);
    await this.prisma.like.upsert({
      where: { postId_userId: { postId, userId } },
      update: {},
      create: { postId, userId },
    });
    return { liked: true };
  }

  // Idempotent: unliking an already-unliked (or never-liked) post is a
  // no-op success -- deleteMany matching zero rows is not an error.
  async unlike(postId: string, userId: string): Promise<{ liked: boolean }> {
    await this.prisma.like.deleteMany({ where: { postId, userId } });
    return { liked: false };
  }
}
