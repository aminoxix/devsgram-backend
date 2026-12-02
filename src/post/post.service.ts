import { Post as PostModel } from '@prisma/client';
import { PostDTO } from './dto';
import { ForbiddenException, HttpException, Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';

export type PublicPostDTO = PostModel & {
  Author: { id: string; username: string | null; avatarUrl: string | null };
  _count: { likes: number; comments: number };
  likedByMe: boolean;
};

@Injectable()
export class PostService {
  constructor(private prisma: PrismaService) {}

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

  // create post
  async create(
    { title, assets, content, tags, published, language, aiSummary, aiTags }: PostDTO,
    authorId: string,
  ): Promise<string> {
    try {
      await this.prisma.post.create({
        data: {
          title,
          assets,
          content,
          tags: tags ?? [],
          published,
          language,
          aiSummary,
          aiTags: aiTags ?? [],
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
    { id, title, assets, content, tags, published, language, aiSummary, aiTags }: PostDTO,
    userId: string,
  ): Promise<string> {
    await this.findOwnedPostOrThrow(id, userId);
    try {
      await this.prisma.post.update({
        where: { id },
        data: {
          title,
          assets,
          content,
          tags,
          published,
          language,
          aiSummary,
          aiTags,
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
  // get current user's posts (all, drafts included)
  async getAll(userId: string): Promise<PostDTO[]> {
    try {
      const posts = await this.prisma.post.findMany({
        where: { authorId: userId },
        orderBy: { createdAt: 'desc' },
      });
      return posts;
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
        include: {
          Author: { select: { id: true, username: true, avatarUrl: true } },
          _count: { select: { likes: true, comments: true } },
        },
      });

      let likedPostIds = new Set<string>();
      if (currentUserId) {
        const myLikes = await this.prisma.like.findMany({
          where: { userId: currentUserId, postId: { in: posts.map((p) => p.id) } },
          select: { postId: true },
        });
        likedPostIds = new Set(myLikes.map((l) => l.postId));
      }

      return posts.map((post) => ({
        ...post,
        likedByMe: likedPostIds.has(post.id),
      })) as PublicPostDTO[];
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
