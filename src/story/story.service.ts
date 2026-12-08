import { ForbiddenException, HttpException, Injectable } from '@nestjs/common';
import { Story as StoryModel, VerificationTier } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { PUBLIC_USER_SELECT } from 'src/common/public-user.select';
import { ONE_DAY_MS } from 'src/common/date.helpers';
import { CreateStoryDTO } from './dto';

const STORY_SELECT = {
  id: true,
  mediaUrl: true,
  mediaType: true,
  authorId: true,
  createdAt: true,
} as const;

export type PublicStory = Pick<StoryModel, keyof typeof STORY_SELECT> & {
  viewedByMe: boolean;
};

export type StoryGroup = {
  Author: { id: string; username: string | null; avatarUrl: string | null; verificationTier: VerificationTier };
  viewedByMe: boolean;
  stories: PublicStory[];
};

@Injectable()
export class StoryService {
  constructor(private prisma: PrismaService) {}

  async create(dto: CreateStoryDTO, authorId: string): Promise<string> {
    await this.prisma.story.create({
      data: {
        mediaUrl: dto.mediaUrl,
        mediaType: dto.mediaType,
        authorId,
        expiresAt: new Date(Date.now() + ONE_DAY_MS),
      },
    });
    return 'Story created successfully';
  }

  // Every active story from every author, grouped into one tray entry per
  // author -- not just the current user's own followed users, the same
  // "global feed, no following-gate" scope call the Home feed and Reels
  // already make. Unlike those, this still requires auth (see the
  // controller's guard): viewedByMe is meaningless without a real viewer
  // identity, so there's no useful anonymous version of this endpoint the
  // way there is for a plain content feed.
  //
  // The viewer-check is folded into this same query (`views: { where: {
  // viewerId } }`) instead of a second findMany + Set, the way
  // attachLikedByMe (src/common/post.helpers.ts) does it for Post/Reel --
  // that helper's two-query shape doesn't apply here since this is
  // group-by-author, not a flat list, and a nested `where` gets the same
  // per-item answer in the one query this already has to make.
  async feed(currentUserId: string): Promise<StoryGroup[]> {
    const stories = await this.prisma.story.findMany({
      where: { expiresAt: { gt: new Date() } },
      // Ascending so each author's stack builds up oldest-first below (the
      // order a story viewer should play them in) -- group presentation
      // order (freshest activity first) is re-sorted afterward instead.
      orderBy: { createdAt: 'asc' },
      select: {
        ...STORY_SELECT,
        Author: { select: PUBLIC_USER_SELECT },
        views: { where: { viewerId: currentUserId }, select: { id: true } },
      },
    });

    const groups = new Map<string, StoryGroup>();
    for (const { Author, views, ...rest } of stories) {
      let group = groups.get(Author.id);
      if (!group) {
        group = { Author, viewedByMe: false, stories: [] };
        groups.set(Author.id, group);
      }
      group.stories.push({ ...rest, viewedByMe: views.length > 0 });
    }

    // A stack is only "viewed" once every story in it is -- derived once
    // after grouping, from the stories actually returned, rather than
    // folded in incrementally during the loop above (which would silently
    // drift from `stories` if this method ever grows per-group filtering).
    for (const group of groups.values()) {
      group.viewedByMe = group.stories.every((s) => s.viewedByMe);
    }

    // `stories` built each group oldest-first; present the groups
    // themselves freshest-activity-first, the recency-first rule every
    // other feed in this app uses.
    return Array.from(groups.values()).sort((a, b) => {
      const aLatest = a.stories[a.stories.length - 1].createdAt;
      const bLatest = b.stories[b.stories.length - 1].createdAt;
      return bLatest.getTime() - aLatest.getTime();
    });
  }

  private isExpired(story: { expiresAt: Date }): boolean {
    return story.expiresAt <= new Date();
  }

  private async findStoryByIdOrThrow(id: string) {
    const story = await this.prisma.story.findUnique({ where: { id } });
    if (!story) {
      throw new HttpException('Story not found', 404);
    }
    return story;
  }

  // delete() deliberately doesn't route through this -- there's no cleanup
  // job for expired stories (see the schema comment), so an owner needs to
  // be able to delete their own story after its 24h window too, not just
  // while it's still live in the feed.
  private async findActiveStoryOrThrow(id: string) {
    const story = await this.findStoryByIdOrThrow(id);
    if (this.isExpired(story)) {
      throw new HttpException('Story not found', 404);
    }
    return story;
  }

  async delete(id: string, userId: string): Promise<string> {
    const story = await this.findStoryByIdOrThrow(id);
    if (story.authorId !== userId) {
      throw new ForbiddenException('You do not own this story');
    }
    await this.prisma.story.delete({ where: { id } });
    return 'Story deleted successfully';
  }

  // Idempotent and race-safe via upsert, same reasoning as ReelService.like()
  // -- advancing through a stack quickly (tap-to-advance) can fire this more
  // than once for the same story before the first response lands.
  async markViewed(id: string, viewerId: string): Promise<{ viewed: boolean }> {
    const story = await this.findActiveStoryOrThrow(id);
    // An author viewing their own story doesn't need a StoryView row -- it'd
    // be the one entry in the "who viewed my story" list (see the StoryView
    // model comment) that could never be a meaningful answer to that
    // question once that's built.
    if (story.authorId === viewerId) {
      return { viewed: true };
    }
    await this.prisma.storyView.upsert({
      where: { storyId_viewerId: { storyId: id, viewerId } },
      update: {},
      create: { storyId: id, viewerId },
    });
    return { viewed: true };
  }
}
