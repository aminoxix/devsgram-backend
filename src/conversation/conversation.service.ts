import { ForbiddenException, HttpException, Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { PUBLIC_USER_SELECT } from 'src/common/public-user.select';
import { SendMessageDTO } from './dto';

const PARTICIPANT_INCLUDE = {
  user: { select: PUBLIC_USER_SELECT },
} as const;

@Injectable()
export class ConversationService {
  constructor(private prisma: PrismaService) {}

  private async getConversationOrThrow(conversationId: string) {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
    });
    if (!conversation) {
      throw new HttpException('Conversation not found', 404);
    }
    return conversation;
  }

  private async assertParticipant(conversationId: string, userId: string) {
    await this.getConversationOrThrow(conversationId);
    const membership = await this.prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
    });
    if (!membership) {
      throw new ForbiddenException('You are not part of this conversation');
    }
  }

  async findOrCreate(userId: string, participantIds: string[]) {
    const allParticipants = Array.from(new Set([userId, ...participantIds]));
    if (allParticipants.length < 2) {
      throw new HttpException('A conversation needs at least one other participant', 400);
    }

    const existingUserCount = await this.prisma.user.count({
      where: { id: { in: allParticipants } },
    });
    if (existingUserCount !== allParticipants.length) {
      throw new HttpException('One or more participants do not exist', 404);
    }

    // Note: this check-then-create isn't fully race-proof -- two concurrent
    // calls with the same participant set could both miss the match and
    // create duplicate conversations. A transaction narrows the window; a
    // true fix needs a DB-level uniqueness guarantee over participant sets,
    // which is a bigger schema change than this phase needs for a feature
    // with no real concurrent traffic yet.
    return this.prisma.$transaction(async (tx) => {
      const candidates = await tx.conversation.findMany({
        where: {
          AND: allParticipants.map((id) => ({ participants: { some: { userId: id } } })),
          participants: { every: { userId: { in: allParticipants } } },
        },
        include: { participants: { include: PARTICIPANT_INCLUDE } },
      });
      const exact = candidates.find((c) => c.participants.length === allParticipants.length);
      if (exact) return exact;

      return tx.conversation.create({
        data: {
          participants: { create: allParticipants.map((id) => ({ userId: id })) },
        },
        include: { participants: { include: PARTICIPANT_INCLUDE } },
      });
    });
  }

  async listMine(userId: string) {
    return this.prisma.conversation.findMany({
      where: { participants: { some: { userId } } },
      include: {
        participants: { include: PARTICIPANT_INCLUDE },
        // Known N+1: Prisma issues one extra query per conversation to get
        // its latest message. Fine at today's scale; revisit (denormalized
        // lastMessageAt, or raw SQL) if conversation lists grow large.
        messages: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listMessages(conversationId: string, userId: string) {
    await this.assertParticipant(conversationId, userId);
    return this.prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'asc' },
      include: { sender: { select: PUBLIC_USER_SELECT } },
    });
  }

  async sendMessage(conversationId: string, userId: string, dto: SendMessageDTO) {
    await this.assertParticipant(conversationId, userId);
    return this.prisma.message.create({
      data: { conversationId, senderId: userId, content: dto.content },
      include: { sender: { select: PUBLIC_USER_SELECT } },
    });
  }
}
