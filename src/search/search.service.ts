import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { PUBLIC_USER_SELECT } from 'src/common/public-user.select';
import { sortByMatchRank } from 'src/common/search-rank.helpers';

const USER_RESULT_LIMIT = 20;

@Injectable()
export class SearchService {
  constructor(private prisma: PrismaService) {}

  async search(query: string, currentUserId?: string) {
    const q = (query ?? '').trim();
    if (!q) {
      return { users: [], posts: [] };
    }

    const [priorityUsers, otherUsers, posts] = await Promise.all([
      // Exact/prefix matches, queried directly rather than ranked out of a
      // capped `contains` pool -- guarantees a true match is never crowded
      // out by an unrelated "contains" hit when more than USER_RESULT_LIMIT
      // rows contain the query substring.
      this.prisma.user.findMany({
        where: {
          OR: [
            { username: { equals: q, mode: 'insensitive' } },
            { username: { startsWith: q, mode: 'insensitive' } },
          ],
        },
        select: { ...PUBLIC_USER_SELECT, bio: true },
        take: USER_RESULT_LIMIT,
      }),
      // Backfill with "contains anywhere" only up to the same limit --
      // deduped against priorityUsers below, so this never needs to be
      // larger than what the final result could actually use.
      this.prisma.user.findMany({
        where: { username: { contains: q, mode: 'insensitive' } },
        select: { ...PUBLIC_USER_SELECT, bio: true },
        take: USER_RESULT_LIMIT,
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

    const seenIds = new Set(priorityUsers.map((u) => u.id));
    const candidateUsers = [...priorityUsers, ...otherUsers.filter((u) => !seenIds.has(u.id))];
    const users = sortByMatchRank(candidateUsers, q, (u) => u.username).slice(0, USER_RESULT_LIMIT);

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
