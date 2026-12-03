import { Post as PostModel } from '@prisma/client';
import { PostDTO } from './dto';
import { ForbiddenException, HttpException, Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { PUBLIC_USER_SELECT } from 'src/common/public-user.select';
import { AiService } from 'src/ai/ai.service';

// aiExplanation is deliberately excluded from this shape -- it's a
// potentially-long text field nobody needs until "Explain this code" is
// tapped on one specific post, so list endpoints select around it instead
// of shipping it on every feed/profile/search response.
export type PublicPostDTO = Omit<PostModel, 'aiExplanation'> & {
  Author: { id: string; username: string | null; avatarUrl: string | null };
  _count: { likes: number; comments: number };
  likedByMe: boolean;
};

const POST_WITH_AUTHOR_SELECT = {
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
  createdAt: true,
  updatedAt: true,
  Author: { select: PUBLIC_USER_SELECT },
  _count: { select: { likes: true, comments: true } },
} as const;

@Injectable()
export class PostService {
  constructor(
    private prisma: PrismaService,
    private aiService: AiService,
  ) {}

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

  // Annotates each post with whether currentUserId has liked it (false for
  // every post when currentUserId is omitted, e.g. an anonymous feed view).
  private async attachLikedByMe<T extends { id: string }>(
    posts: T[],
    currentUserId: string | undefined,
  ): Promise<(T & { likedByMe: boolean })[]> {
    let likedPostIds = new Set<string>();
    if (currentUserId && posts.length > 0) {
      const myLikes = await this.prisma.like.findMany({
        where: { userId: currentUserId, postId: { in: posts.map((p) => p.id) } },
        select: { postId: true },
      });
      likedPostIds = new Set(myLikes.map((l) => l.postId));
    }
    return posts.map((post) => ({ ...post, likedByMe: likedPostIds.has(post.id) }));
  }

  // create post -- AI fields (language/summary/tags) are always computed
  // server-side on publish, never taken from client input, so a post can't
  // be made to lie about its own analysis.
  async create(
    { title, assets, content, tags, published }: PostDTO,
    authorId: string,
  ): Promise<string> {
    try {
      const ai = published ? await this.aiService.analyzePost({ title, content }) : null;
      await this.prisma.post.create({
        data: {
          title,
          assets,
          content,
          tags: tags ?? [],
          published,
          language: ai?.language ?? null,
          aiSummary: ai?.aiSummary ?? null,
          aiTags: ai?.aiTags ?? [],
          Author: {
            connect: {
              id: authorId,
            },
          },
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
        where: { authorId: userId },
        orderBy: { createdAt: 'desc' },
        select: POST_WITH_AUTHOR_SELECT,
      });
      return (await this.attachLikedByMe(posts, userId)) as PublicPostDTO[];
    } catch (error) {
      throw new HttpException(`Something went wrong: ${error}`, 500);
    }
  }
  // get all published posts (public feed); when called by a logged-in user,
  // each post is annotated with whether they've liked it
  async getAllPublished(currentUserId?: string): Promise<PublicPostDTO[]> {
    try {
      const posts = await this.prisma.post.findMany({
        where: { published: true },
        orderBy: { createdAt: 'desc' },
        select: POST_WITH_AUTHOR_SELECT,
      });
      return (await this.attachLikedByMe(posts, currentUserId)) as PublicPostDTO[];
    } catch (error) {
      throw new HttpException(`Something went wrong: ${error}`, 500);
    }
  }
  // get current user's draft posts
  async getAllDrafts(userId: string): Promise<PostDTO[]> {
    try {
      const posts = await this.prisma.post.findMany({
        where: { published: false, authorId: userId },
        orderBy: { createdAt: 'desc' },
      });
      return posts;
    } catch (error) {
      throw new HttpException(`Something went wrong: ${error}`, 500);
    }
  }
}
