import { HttpException } from '@nestjs/common';
import { Post as PostModel } from '@prisma/client';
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
  Author: { id: string; username: string | null; avatarUrl: string | null };
  _count: { likes: number; comments: number };
  likedByMe: boolean;
};

// Annotates each post with whether currentUserId has liked it (false for
// every post when currentUserId is omitted, e.g. an anonymous feed view).
export async function attachLikedByMe<T extends { id: string }>(
  prisma: PrismaService,
  posts: T[],
  currentUserId: string | undefined,
): Promise<(T & { likedByMe: boolean })[]> {
  let likedPostIds = new Set<string>();
  if (currentUserId && posts.length > 0) {
    const myLikes = await prisma.like.findMany({
      where: { userId: currentUserId, postId: { in: posts.map((p) => p.id) } },
      select: { postId: true },
    });
    likedPostIds = new Set(myLikes.map((l) => l.postId));
  }
  return posts.map((post) => ({ ...post, likedByMe: likedPostIds.has(post.id) }));
}
