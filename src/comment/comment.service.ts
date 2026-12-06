import { ForbiddenException, HttpException, Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { findPublishedPostOrThrow } from 'src/common/post.helpers';
import { PUBLIC_USER_SELECT } from 'src/common/public-user.select';
import { CreateCommentDTO } from './dto';

@Injectable()
export class CommentService {
  constructor(private prisma: PrismaService) {}

  async create(postId: string, userId: string, dto: CreateCommentDTO) {
    await findPublishedPostOrThrow(this.prisma, postId, userId);
    return this.prisma.comment.create({
      data: { postId, userId, content: dto.content },
      include: { user: { select: PUBLIC_USER_SELECT } },
    });
  }

  async listForPost(postId: string, userId?: string) {
    await findPublishedPostOrThrow(this.prisma, postId, userId);
    return this.prisma.comment.findMany({
      where: { postId },
      orderBy: { createdAt: 'asc' },
      include: { user: { select: PUBLIC_USER_SELECT } },
    });
  }

  async delete(commentId: string, userId: string) {
    const comment = await this.prisma.comment.findUnique({ where: { id: commentId } });
    if (!comment) {
      throw new HttpException('Comment not found', 404);
    }
    if (comment.userId !== userId) {
      throw new ForbiddenException('You do not own this comment');
    }
    await this.prisma.comment.delete({ where: { id: commentId } });
    return { deleted: true };
  }
}
