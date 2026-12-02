import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { PUBLIC_USER_SELECT } from 'src/common/public-user.select';

@Injectable()
export class SearchService {
  constructor(private prisma: PrismaService) {}

  async search(query: string) {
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

    return { users, posts };
  }
}
