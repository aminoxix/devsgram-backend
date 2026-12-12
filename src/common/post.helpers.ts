import { HttpException } from '@nestjs/common';
import { Post as PostModel, VerificationTier } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { PUBLIC_USER_SELECT } from './public-user.select';

// Shared by any feature that lets users interact with a post (likes,
// comments, explain, ...) so an unpublished draft can't be liked/commented
// on/listed by anyone but its author -- matches the same privacy rule
// post.service.ts already enforces for drafts.
//
// A post with a channelId is community content, gated the same way
// CommunityService.get()/channelPosts() gate it: only a member of that
// channel's community may interact with it. Pass userId whenever the
// caller might be looking at a channel post (anonymous callers can never
// satisfy this, since there's no identity to check membership against).
export async function findPublishedPostOrThrow(
  prisma: PrismaService,
  postId: string,
  userId?: string,
) {
  const post = await prisma.post.findUnique({ where: { id: postId } });
  if (!post || !post.published) {
    throw new HttpException('Post not found', 404);
  }
  if (post.channelId) {
    const membership = userId
      ? await prisma.membership.findFirst({
          where: { userId, community: { channels: { some: { id: post.channelId } } } },
        })
      : null;
    // Same "Post not found" a non-member gets browsing the channel itself
    // -- doesn't confirm to a non-member that a post with this id exists.
    if (!membership) {
      throw new HttpException('Post not found', 404);
    }
  }
  return post;
}

// Shared by any list endpoint that renders posts through the same PostCard
// component on the frontend (public feed, profile, community channels):
// one select shape, one type, so they can never drift from each other.
// aiExplanation is deliberately excluded -- it's a potentially-long text
// field nobody needs until "Explain this code" is tapped on one specific
// post.
export const POST_WITH_AUTHOR_SELECT = {
  id: true,
  title: true,
  content: true,
  assets: true,
  tags: true,
  published: true,
  authorId: true,
  language: true,
  aiSummary: true,
  aiTags: true,
  channelId: true,
  createdAt: true,
  updatedAt: true,
  Author: { select: PUBLIC_USER_SELECT },
  _count: { select: { likes: true, comments: true } },
} as const;

export type PublicPostDTO = Omit<PostModel, 'aiExplanation'> & {
  Author: { id: string; username: string | null; avatarUrl: string | null; verificationTier: VerificationTier };
  _count: { likes: number; comments: number };
  likedByMe: boolean;
};

// Annotates each item with whether currentUserId has liked it (false for
// every item when currentUserId is omitted, e.g. an anonymous feed view).
// Not hardcoded to Post/Like -- the caller supplies how to fetch its own
// liked ids (Reel/ReelLike reuses this the same way Post/Like does) rather
// than this helper re-querying a specific table/field pair itself.
export async function attachLikedByMe<T extends { id: string }>(
  items: T[],
  currentUserId: string | undefined,
  fetchLikedIds: (itemIds: string[], userId: string) => Promise<string[]>,
): Promise<(T & { likedByMe: boolean })[]> {
  let likedIds = new Set<string>();
  if (currentUserId && items.length > 0) {
    likedIds = new Set(await fetchLikedIds(items.map((item) => item.id), currentUserId));
  }
  return items.map((item) => ({ ...item, likedByMe: likedIds.has(item.id) }));
}
