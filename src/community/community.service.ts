import { ForbiddenException, HttpException, Injectable } from '@nestjs/common';
import { CommunityRole } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { PUBLIC_USER_SELECT } from 'src/common/public-user.select';
import { attachLikedByMe, POST_WITH_AUTHOR_SELECT, PublicPostDTO } from 'src/common/post.helpers';
import { isUniqueConstraintViolation } from 'src/common/prisma.helpers';
import { sortByMatchRank } from 'src/common/search-rank.helpers';
import { CreateChannelDTO, CreateCommunityDTO, UpdateCommunityDTO } from './dto';

const MAX_LIST_SIZE = 50;
const MAX_SLUG_ATTEMPTS = 5;

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'community';
}

@Injectable()
export class CommunityService {
  constructor(private prisma: PrismaService) {}

  private async getMembership(communityId: string, userId: string) {
    return this.prisma.membership.findUnique({
      where: { communityId_userId: { communityId, userId } },
    });
  }

  // Public (unlike getMembership/requireRole) so other modules -- e.g.
  // PostService, deciding whether someone may post into a channel -- share
  // this one definition of "is this user a member" instead of re-querying
  // Membership themselves and risking the two definitions drifting apart
  // (e.g. if a banned/suspended member state gets added later).
  async isMember(communityId: string, userId: string): Promise<boolean> {
    return (await this.getMembership(communityId, userId)) !== null;
  }

  // Public for the same reason as isMember above -- LiveRoomService reuses
  // this exact "is this user allowed to do OWNER/MODERATOR-only things"
  // check (for starting/ending a room, managing speakers) rather than
  // re-querying Membership and risking a second, drifting definition.
  async requireRole(communityId: string, userId: string, roles: CommunityRole[]) {
    const membership = await this.getMembership(communityId, userId);
    if (!membership || !roles.includes(membership.role)) {
      throw new ForbiddenException('You do not have permission to do that');
    }
    return membership;
  }

  private async requireMembership(communityId: string, userId: string) {
    const membership = await this.getMembership(communityId, userId);
    if (!membership) {
      throw new ForbiddenException('Join this community to see its channels');
    }
    return membership;
  }

  // Every new community gets a default #general channel and its creator
  // becomes its OWNER, so there's never a community with no channel to post
  // in or no one able to manage it. MODERATOR is a real schema role but
  // nothing promotes a member to it yet -- there's no endpoint for that --
  // so every requireRole(..., ['OWNER', 'MODERATOR']) check below currently
  // only ever matches OWNER in practice.
  async create(dto: CreateCommunityDTO, userId: string) {
    const baseSlug = slugify(dto.name);
    for (let attempt = 0; attempt <= MAX_SLUG_ATTEMPTS; attempt++) {
      const slug = attempt === 0 ? baseSlug : `${baseSlug}-${attempt}`;
      try {
        const community = await this.prisma.community.create({
          data: {
            name: dto.name,
            slug,
            description: dto.description,
            visibility: dto.visibility ?? 'PUBLIC',
            memberships: { create: { userId, role: 'OWNER' } },
            channels: { create: { name: 'general' } },
          },
          include: { channels: true, _count: { select: { memberships: true } } },
        });
        // Known without an extra query -- create() just made this exact
        // membership row above.
        return { ...community, myRole: 'OWNER' as const };
      } catch (error) {
        if (!isUniqueConstraintViolation(error, 'slug') || attempt === MAX_SLUG_ATTEMPTS) {
          throw error;
        }
      }
    }
    // Unreachable (the loop always returns or throws), but keeps the
    // function's return type honest for TypeScript's control-flow analysis.
    throw new HttpException('Could not create that community', 500);
  }

  // Public communities are always listed; private ones only show up for
  // someone who's already a member -- browsing shouldn't leak that a
  // private community exists to everyone. This only affects discoverability
  // here; get() below still resolves a private community by direct id, so
  // joining never requires an invite step.
  async list(userId: string, q?: string) {
    const communities = await this.prisma.community.findMany({
      where: {
        AND: [
          q ? { name: { contains: q, mode: 'insensitive' } } : {},
          { OR: [{ visibility: 'PUBLIC' }, { memberships: { some: { userId } } }] },
        ],
      },
      take: MAX_LIST_SIZE,
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { memberships: true } } },
    });
    // Same exact/prefix/contains ranking search.service.ts applies to
    // usernames -- without it a community actually named "Rust" could rank
    // below "a-rust-fanclub" for the query "rust", which is exactly the
    // ranking problem that fix exists to solve, just for the other field
    // this app's search surface matches on.
    return q ? sortByMatchRank(communities, q, (c) => c.name) : communities;
  }

  async get(communityId: string, userId: string) {
    const [community, membership] = await Promise.all([
      this.prisma.community.findUnique({
        where: { id: communityId },
        include: {
          _count: { select: { memberships: true } },
          channels: { orderBy: { createdAt: 'asc' } },
        },
      }),
      this.getMembership(communityId, userId),
    ]);
    if (!community) {
      throw new HttpException('Community not found', 404);
    }
    // Channels (and by extension their posts) are only visible once you've
    // joined -- browsing shows that a public community exists, joining is
    // what unlocks its actual content. Visibility (PUBLIC/PRIVATE) is NOT
    // checked here -- it only governs list()'s browse/search -- so a direct
    // link to a private community always resolves and can always be joined.
    return {
      ...community,
      channels: membership ? community.channels : [],
      myRole: membership?.role ?? null,
    };
  }

  async join(communityId: string, userId: string) {
    const community = await this.prisma.community.findUnique({ where: { id: communityId } });
    if (!community) {
      throw new HttpException('Community not found', 404);
    }
    try {
      await this.prisma.membership.create({ data: { communityId, userId, role: 'MEMBER' } });
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw new HttpException('You are already a member', 409);
      }
      throw error;
    }
    return { joined: true };
  }

  async leave(communityId: string, userId: string) {
    const membership = await this.getMembership(communityId, userId);
    if (!membership) {
      return { joined: false };
    }
    if (membership.role === 'OWNER') {
      throw new HttpException('Transfer ownership or delete the community before leaving', 400);
    }
    await this.prisma.membership.delete({ where: { id: membership.id } });
    return { joined: false };
  }

  async update(communityId: string, userId: string, dto: UpdateCommunityDTO) {
    await this.requireRole(communityId, userId, ['OWNER', 'MODERATOR']);
    return this.prisma.community.update({
      where: { id: communityId },
      data: { name: dto.name, description: dto.description, visibility: dto.visibility },
    });
  }

  // Owner-only (not moderator): deleting the whole community -- and every
  // channel/membership/post in it via the schema's onDelete: Cascade -- is
  // a bigger action than the settings a moderator is trusted with. Also the
  // owner's only way out, since leave() refuses to let an owner leave.
  async delete(communityId: string, userId: string) {
    await this.requireRole(communityId, userId, ['OWNER']);
    await this.prisma.community.delete({ where: { id: communityId } });
    return { deleted: true };
  }

  async members(communityId: string, userId: string) {
    const [, rows] = await Promise.all([
      this.requireMembership(communityId, userId),
      this.prisma.membership.findMany({
        where: { communityId },
        include: { user: { select: PUBLIC_USER_SELECT } },
        orderBy: { joinedAt: 'asc' },
      }),
    ]);
    return rows.map(({ user, role, joinedAt }) => ({ ...user, role, joinedAt }));
  }

  // Promoting to MODERATOR is owner-only -- minting a peer moderator is a
  // bigger trust delegation than the "edit settings, remove members" a
  // moderator is already granted, same reasoning delete() uses. Demoting a
  // MODERATOR back to MEMBER is strictly milder than the outright removal
  // a moderator can already do via removeMember(), so it's allowed at that
  // same OWNER-or-MODERATOR bar instead -- otherwise a moderator could kick
  // a peer moderator entirely but couldn't perform the gentler act of just
  // demoting them, which would be an inconsistent permission model.
  async setMemberRole(
    communityId: string,
    targetUserId: string,
    actingUserId: string,
    role: CommunityRole,
  ) {
    if (role === 'OWNER') {
      throw new HttpException('Ownership transfer is not supported yet', 400);
    }
    const requiredRoles: CommunityRole[] = role === 'MODERATOR' ? ['OWNER'] : ['OWNER', 'MODERATOR'];
    await this.requireRole(communityId, actingUserId, requiredRoles);
    const target = await this.getMembership(communityId, targetUserId);
    if (!target) {
      throw new HttpException('That user is not a member', 404);
    }
    if (target.role === 'OWNER') {
      throw new HttpException("Cannot change the owner's role", 400);
    }
    await this.prisma.membership.update({ where: { id: target.id }, data: { role } });
    return { role };
  }

  async removeMember(communityId: string, targetUserId: string, actingUserId: string) {
    await this.requireRole(communityId, actingUserId, ['OWNER', 'MODERATOR']);
    const target = await this.getMembership(communityId, targetUserId);
    if (!target) {
      throw new HttpException('That user is not a member', 404);
    }
    if (target.role === 'OWNER') {
      throw new HttpException('Cannot remove the owner', 400);
    }
    await this.prisma.membership.delete({ where: { id: target.id } });
    return { removed: true };
  }

  async createChannel(communityId: string, userId: string, dto: CreateChannelDTO) {
    await this.requireRole(communityId, userId, ['OWNER', 'MODERATOR']);
    try {
      return await this.prisma.channel.create({ data: { communityId, name: dto.name } });
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw new HttpException('A channel with that name already exists', 409);
      }
      throw error;
    }
  }

  async channelPosts(
    communityId: string,
    channelId: string,
    userId: string,
  ): Promise<PublicPostDTO[]> {
    const [, channel] = await Promise.all([
      this.requireMembership(communityId, userId),
      this.prisma.channel.findFirst({ where: { id: channelId, communityId } }),
    ]);
    if (!channel) {
      throw new HttpException('Channel not found', 404);
    }
    const posts = await this.prisma.post.findMany({
      where: { channelId, published: true },
      orderBy: { createdAt: 'desc' },
      select: POST_WITH_AUTHOR_SELECT,
    });
    return (await attachLikedByMe(posts, userId, (postIds, uid) =>
      this.prisma.like
        .findMany({ where: { userId: uid, postId: { in: postIds } }, select: { postId: true } })
        .then((likes) => likes.map((like) => like.postId)),
    )) as PublicPostDTO[];
  }
}
