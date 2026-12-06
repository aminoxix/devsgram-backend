import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { PUBLIC_USER_SELECT } from 'src/common/public-user.select';

@Injectable()
export class SearchService {
  constructor(private prisma: PrismaService) {}

  async search(query: string, currentUserId?: string) {
    const q = (query ?? '').trim();
    if (!q) {
      return { users: [], posts: [] };
    }

    const [users, posts] = await Promise.all([
      this.prisma.user.findMany({
        where: { username: { contains: q, mode: 'insensitive' } },
        select: { ...PUBLIC_USER_SELECT, bio: true },
        take: 20,
      }),
      this.prisma.post.findMany({
        where: {
          published: true,
          // Community-channel posts are only visible to members browsing
          // their channel directly -- global search is a public surface
          // (OptionalJwtAuthGuard, no membership context) and must not
          // leak them, same boundary post.service.ts's getAllPublished()
          // enforces for the public feed.
          channelId: null,
          OR: [
            { title: { contains: q, mode: 'insensitive' } },
            { language: { contains: q, mode: 'insensitive' } },
            { tags: { has: q } },
          ],
        },
        orderBy: { createdAt: 'desc' },
        include: {
          Author: { select: PUBLIC_USER_SELECT },
          _count: { select: { likes: true, comments: true } },
        },
        take: 20,
      }),
    ]);

    let likedPostIds = new Set<string>();
    if (currentUserId && posts.length > 0) {
      const myLikes = await this.prisma.like.findMany({
        where: { userId: currentUserId, postId: { in: posts.map((p) => p.id) } },
        select: { postId: true },
      });
      likedPostIds = new Set(myLikes.map((l) => l.postId));
    }

    return {
      users,
      posts: posts.map((post) => ({ ...post, likedByMe: likedPostIds.has(post.id) })),
    };
  }
}
