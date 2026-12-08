import { Controller, Param, Post, UseGuards } from '@nestjs/common';
import { Post as PostModel } from '@prisma/client';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { CurrentUser } from 'src/auth/current-user.decorator';
import { SafeUser } from 'src/auth/jwt.strategy';
import { PrismaService } from 'src/prisma/prisma.service';
import { findPublishedPostOrThrow } from 'src/common/post.helpers';
import { AiService } from './ai.service';

@Controller('post/:postId/explain')
@UseGuards(JwtAuthGuard)
export class AiController {
  constructor(
    private readonly aiService: AiService,
    private readonly prisma: PrismaService,
  ) {}

  // Deduped per-postId across concurrent requests (two viewers, or a
  // double-tap) so an uncached post only ever triggers one Claude call --
  // in-flight requests all await the same promise instead of racing to
  // write the same cache slot. Membership is checked per caller BEFORE
  // joining this shared promise, so an unauthorized caller's request can
  // never ride along on (or poison) an authorized one's in-flight slot.
  private readonly inFlight = new Map<string, Promise<{ explanation: string }>>();

  @Post()
  async explain(
    @Param('postId') postId: string,
    @CurrentUser() user: SafeUser,
  ): Promise<{ explanation: string }> {
    const post = await findPublishedPostOrThrow(this.prisma, postId, user.id);
    const existing = this.inFlight.get(postId);
    if (existing) {
      return existing;
    }
    const task = this.resolveExplanation(post).finally(() => this.inFlight.delete(postId));
    this.inFlight.set(postId, task);
    return task;
  }

  private async resolveExplanation(post: PostModel): Promise<{ explanation: string }> {
    if (post.aiExplanation) {
      return { explanation: post.aiExplanation };
    }
    const result = await this.aiService.explainCode({
      title: post.title,
      content: post.content,
      language: post.language,
    });
    // Only a real Claude explanation is worth caching -- caching a
    // heuristic placeholder would make a transient outage (or a missing
    // key) the permanent answer for this post.
    if (result.source === 'claude') {
      await this.prisma.post.update({
        where: { id: post.id },
        data: { aiExplanation: result.text },
      });
    }
    return { explanation: result.text };
  }
}
