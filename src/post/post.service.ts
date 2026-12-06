import { PostDTO } from './dto';
import { ForbiddenException, HttpException, Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { AiService } from 'src/ai/ai.service';
import { CommunityService } from 'src/community/community.service';
import {
  attachLikedByMe,
  POST_WITH_AUTHOR_SELECT,
  PublicPostDTO,
} from 'src/common/post.helpers';

export type { PublicPostDTO };

@Injectable()
export class PostService {
  constructor(
    private prisma: PrismaService,
    private aiService: AiService,
    private communityService: CommunityService,
  ) {}

  // Arrow property (not a method) so it keeps its `this` binding when passed
  // as a bare callback to attachLikedByMe.
  private fetchLikedPostIds = async (postIds: string[], userId: string): Promise<string[]> => {
    const likes = await this.prisma.like.findMany({
      where: { userId, postId: { in: postIds } },
      select: { postId: true },
    });
    return likes.map((like) => like.postId);
  };

  private async findOwnedPostOrThrow(id: string, userId: string) {
    const post = await this.prisma.post.findUnique({ where: { id } });
    if (!post) {
      throw new HttpException('Post not found', 404);
    }
    if (post.authorId !== userId) {
      throw new ForbiddenException('You do not own this post');
    }
    return post;
  }

  // A post with a channelId is a community post -- only a member of that
  // channel's community may post into it (or edit/republish one that's
  // already there, see update() below). A plain public-feed post
  // (channelId undefined) skips this entirely. Delegates the actual
  // membership check to CommunityService rather than re-querying
  // Membership here, so there's one definition of "is this user a member"
  // shared across modules instead of two that can drift apart.
  private async assertCanPostToChannel(channelId: string, authorId: string) {
    const channel = await this.prisma.channel.findUnique({
      where: { id: channelId },
      select: { communityId: true },
    });
    if (!channel) {
      throw new HttpException('Channel not found', 404);
    }
    if (!(await this.communityService.isMember(channel.communityId, authorId))) {
      throw new ForbiddenException('Join this community before posting in it');
    }
  }

  // create post -- AI fields (language/summary/tags) are always computed
  // server-side on publish, never taken from client input, so a post can't
  // be made to lie about its own analysis.
  async create(
    { title, assets, content, tags, published, channelId }: PostDTO,
    authorId: string,
  ): Promise<string> {
    if (channelId) {
      await this.assertCanPostToChannel(channelId, authorId);
    }
    try {
      const ai = published ? await this.aiService.analyzePost({ title, content }) : null;
      await this.prisma.post.create({
        data: {
          title,
          assets,
          content,
          tags: tags ?? [],
          published,
          channelId: channelId ?? null,
          language: ai?.language ?? null,
          aiSummary: ai?.aiSummary ?? null,
          aiTags: ai?.aiTags ?? [],
          authorId,
        },
      });
      return 'Post created successfully';
    } catch (error) {
      throw new HttpException('Something went wrong', 500);
    }
  }
  // update post
  async update(
    { id, title, assets, content, tags, published }: PostDTO,
    userId: string,
  ): Promise<string> {
    const existing = await this.findOwnedPostOrThrow(id, userId);
    // Re-check on every edit, not just at creation -- the author may have
    // left (or been removed from) this channel's community since the post
    // was made, and editing/republishing it shouldn't bypass that.
    if (existing.channelId) {
      await this.assertCanPostToChannel(existing.channelId, userId);
    }
    try {
      // Only pay for a fresh analysis when the post is published and its
      // text actually changed (or it's only now being published) -- re-saving
      // an unchanged, already-published post shouldn't re-run the AI call.
      const contentChanged = existing.title !== title || existing.content !== content;
      const ai =
        published && (contentChanged || !existing.published)
          ? await this.aiService.analyzePost({ title, content })
          : null;
      // A draft never carries AI fields -- same invariant create() enforces
      // for a post that's never been published -- so unpublishing clears
      // them rather than leaving stale analysis attached to edited content.
      const aiFields = !published
        ? { language: null, aiSummary: null, aiTags: [], aiExplanation: null }
        : ai
          ? {
              language: ai.language,
              aiSummary: ai.aiSummary,
              aiTags: ai.aiTags,
              // Stale once the underlying content changed; regenerated
              // lazily the next time someone asks to explain this post.
              aiExplanation: null,
            }
          : {};
      await this.prisma.post.update({
        where: { id },
        data: {
          title,
          assets,
          content,
          tags,
          published,
          ...aiFields,
        },
      });
      return 'Post updated successfully';
    } catch (error) {
      throw new HttpException('Something went wrong', 500);
    }
  }
  // delete post
  async delete(post: { id: string }, userId: string): Promise<string> {
    await this.findOwnedPostOrThrow(post.id, userId);
    try {
      await this.prisma.post.delete({
        where: { id: post.id },
      });
      return 'Post deleted successfully';
    } catch (error) {
      throw new HttpException(`Something went wrong: ${error}`, 500);
    }
  }
  // delete multiple posts (own posts only; all-or-nothing)
  async deleteMany(post: { ids: string[] }, userId: string): Promise<string> {
    const owned = await this.prisma.post.findMany({
      where: { id: { in: post.ids } },
      select: { id: true, authorId: true },
    });
    const notOwned = owned.filter((p) => p.authorId !== userId);
    if (notOwned.length > 0) {
      throw new ForbiddenException(
        `You do not own post(s): ${notOwned.map((p) => p.id).join(', ')}`,
      );
    }
    try {
      await this.prisma.post.deleteMany({
        where: {
          id: { in: post.ids },
          authorId: userId,
        },
      });
      return 'Posts deleted successfully';
    } catch (error) {
      throw new HttpException(`Something went wrong: ${error}`, 500);
    }
  }
  // get current user's posts (all, drafts included) -- includes the same
  // Author/_count/likedByMe shape as the public feed so the frontend can
  // render it with the same PostCard component in either context.
  async getAll(userId: string): Promise<PublicPostDTO[]> {
    try {
      const posts = await this.prisma.post.findMany({
        where: { authorId: userId, channelId: null },
        orderBy: { createdAt: 'desc' },
        select: POST_WITH_AUTHOR_SELECT,
      });
      return (await attachLikedByMe(posts, userId, this.fetchLikedPostIds)) as PublicPostDTO[];
    } catch (error) {
      throw new HttpException(`Something went wrong: ${error}`, 500);
    }
  }
  // get all published posts (public feed); when called by a logged-in user,
  // each post is annotated with whether they've liked it. channelId: null
  // excludes community-channel posts -- those only ever show up within
  // their own channel's listing, not the public feed.
  async getAllPublished(currentUserId?: string): Promise<PublicPostDTO[]> {
    try {
      const posts = await this.prisma.post.findMany({
        where: { published: true, channelId: null },
        orderBy: { createdAt: 'desc' },
        select: POST_WITH_AUTHOR_SELECT,
      });
      return (await attachLikedByMe(posts, currentUserId, this.fetchLikedPostIds)) as PublicPostDTO[];
    } catch (error) {
      throw new HttpException(`Something went wrong: ${error}`, 500);
    }
  }
  // get current user's draft posts. channelId: null for the same reason
  // getAll()/getAllPublished() filter it -- a channel draft surfaced here
  // would be editable/publishable through the generic draft flow with no
  // membership check (unlike create()/update(), which do check).
  async getAllDrafts(userId: string): Promise<PostDTO[]> {
    try {
      const posts = await this.prisma.post.findMany({
        where: { published: false, authorId: userId, channelId: null },
        orderBy: { createdAt: 'desc' },
      });
      return posts;
    } catch (error) {
      throw new HttpException(`Something went wrong: ${error}`, 500);
    }
  }
}
