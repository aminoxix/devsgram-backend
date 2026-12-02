import { HttpException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';

// Shared by any feature that lets users interact with a post (likes,
// comments, ...) so an unpublished draft can't be liked/commented on/listed
// by anyone but its author -- matches the same privacy rule post.service.ts
// already enforces for drafts.
export async function findPublishedPostOrThrow(prisma: PrismaService, postId: string) {
  const post = await prisma.post.findUnique({ where: { id: postId } });
  if (!post || !post.published) {
    throw new HttpException('Post not found', 404);
  }
  return post;
}
