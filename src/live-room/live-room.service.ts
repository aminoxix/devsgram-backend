import { ForbiddenException, HttpException, Injectable } from '@nestjs/common';
import { LiveRoom, LiveRoomRole } from '@prisma/client';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import { PrismaService } from 'src/prisma/prisma.service';
import { PUBLIC_USER_SELECT } from 'src/common/public-user.select';
import { isUniqueConstraintViolation } from 'src/common/prisma.helpers';
import { CommunityService } from 'src/community/community.service';
import { CreateLiveRoomDTO } from './dto';

const TOKEN_TTL = '4h';

export type PublicUser = {
  id: string;
  username: string | null;
  avatarUrl: string | null;
};

export type JoinResult = {
  roomId: string;
  token: string;
  url: string;
  role: LiveRoomRole;
};

export type PublicLiveRoom = {
  id: string;
  communityId: string;
  title: string | null;
  startedAt: Date;
  host: PublicUser;
  speakerCount: number;
  listenerCount: number;
  myRole: LiveRoomRole | null;
};

export type RosterEntry = PublicUser & {
  role: LiveRoomRole;
  raisedHand: boolean;
};

function requireLiveKitConfig() {
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const url = process.env.LIVEKIT_URL;
  if (!apiKey || !apiSecret || !url) {
    throw new HttpException('Live Rooms are not configured', 503);
  }
  // The server SDK talks to LiveKit's HTTP API; LIVEKIT_URL is the one
  // wss:// value clients also connect with, so the http(s) host it needs is
  // derived here rather than asking for a second, easy-to-typo env var.
  const apiHost = url.replace(/^ws/, 'http');
  return { apiKey, apiSecret, url, apiHost };
}

@Injectable()
export class LiveRoomService {
  // LiveKit credentials never change at runtime, so the client built from
  // them is built once and reused rather than on every call.
  private _roomServiceClient?: RoomServiceClient;

  constructor(
    private prisma: PrismaService,
    private communityService: CommunityService,
  ) {}

  private roomServiceClient(apiHost: string, apiKey: string, apiSecret: string): RoomServiceClient {
    if (!this._roomServiceClient) {
      this._roomServiceClient = new RoomServiceClient(apiHost, apiKey, apiSecret);
    }
    return this._roomServiceClient;
  }

  private async findActiveRoomOrThrow(roomId: string) {
    const room = await this.prisma.liveRoom.findUnique({ where: { id: roomId } });
    if (!room || room.endedAt) {
      throw new HttpException('Live room not found', 404);
    }
    return room;
  }

  // The one place that defines "which roles can publish audio" -- reused by
  // grantFor (the LiveKit permission grant) and by getActive's speakerCount
  // below, so the two can't drift apart.
  private isSpeakerRole(role: LiveRoomRole): boolean {
    return role === 'HOST' || role === 'SPEAKER';
  }

  private grantFor(role: LiveRoomRole) {
    return { canPublish: this.isSpeakerRole(role), canSubscribe: true };
  }

  private async mintToken(roomId: string, userId: string, role: LiveRoomRole): Promise<JoinResult> {
    const { apiKey, apiSecret, url } = requireLiveKitConfig();
    const token = new AccessToken(apiKey, apiSecret, { identity: userId, ttl: TOKEN_TTL });
    token.addGrant({ roomJoin: true, room: roomId, ...this.grantFor(role) });
    return { roomId, token: await token.toJwt(), url, role };
  }

  async create(communityId: string, dto: CreateLiveRoomDTO, userId: string): Promise<JoinResult> {
    await this.communityService.requireRole(communityId, userId, ['OWNER', 'MODERATOR']);
    const { apiKey, apiSecret, apiHost } = requireLiveKitConfig();

    // The findFirst check below is a fast, friendly 409 for the common case
    // (no concurrency); it can't close the race on its own under Postgres's
    // default READ COMMITTED isolation (two concurrent creates can both see
    // "no existing room"). The actual guarantee is the partial unique index
    // on (communityId) WHERE endedAt IS NULL added in this model's
    // migration -- the catch below turns the resulting P2002 into the same
    // 409 a racing caller would otherwise see as a raw 500.
    let room: LiveRoom;
    try {
      room = await this.prisma.$transaction(async (tx) => {
        const existing = await tx.liveRoom.findFirst({
          where: { communityId, endedAt: null },
        });
        if (existing) {
          throw new HttpException('This community already has a live room', 409);
        }
        return tx.liveRoom.create({
          data: { communityId, hostId: userId, title: dto.title },
        });
      });
    } catch (e) {
      if (isUniqueConstraintViolation(e)) {
        throw new HttpException('This community already has a live room', 409);
      }
      throw e;
    }

    // Independent of each other: the LiveKit room and the host's own
    // participant row don't depend on one another's result.
    const [, participant] = await Promise.all([
      this.roomServiceClient(apiHost, apiKey, apiSecret).createRoom({ name: room.id }).catch(() => {
        // Rooms auto-create on first participant join, so a failure to
        // pre-create one here (e.g. a transient LiveKit API hiccup) isn't
        // fatal -- the host's own join below still works.
      }),
      this.prisma.liveRoomParticipant.create({
        data: { roomId: room.id, userId, role: 'HOST' },
      }),
    ]);
    return this.mintToken(participant.roomId, userId, 'HOST');
  }

  async getActive(communityId: string, userId: string): Promise<PublicLiveRoom | null> {
    if (!(await this.communityService.isMember(communityId, userId))) {
      throw new ForbiddenException('Join this community to see its live room');
    }
    const room = await this.prisma.liveRoom.findFirst({
      where: { communityId, endedAt: null },
      include: {
        host: { select: PUBLIC_USER_SELECT },
        participants: { where: { leftAt: null }, select: { userId: true, role: true } },
      },
    });
    if (!room) {
      return null;
    }
    const { participants, host, ...rest } = room;
    return {
      ...rest,
      host,
      speakerCount: participants.filter((p) => this.isSpeakerRole(p.role)).length,
      listenerCount: participants.filter((p) => p.role === 'LISTENER').length,
      myRole: participants.find((p) => p.userId === userId)?.role ?? null,
    };
  }

  // Polled by the room screen while open rather than pushed over a
  // websocket -- this project has no realtime transport anywhere else
  // (chat, Stories, etc. are all focus-refetch/poll), so raised hands and
  // role changes surface the same way everything else here already does.
  async getRoster(roomId: string, userId: string): Promise<RosterEntry[]> {
    const room = await this.findActiveRoomOrThrow(roomId);
    if (!(await this.communityService.isMember(room.communityId, userId))) {
      throw new ForbiddenException('Join this community to see its live room');
    }
    const participants = await this.prisma.liveRoomParticipant.findMany({
      where: { roomId, leftAt: null },
      select: { role: true, raisedHandAt: true, user: { select: PUBLIC_USER_SELECT } },
    });
    const rank: Record<LiveRoomRole, number> = { HOST: 0, SPEAKER: 1, LISTENER: 2 };
    return participants
      .map(({ user, role, raisedHandAt }) => ({ ...user, role, raisedHand: raisedHandAt !== null }))
      .sort((a, b) => rank[a.role] - rank[b.role] || Number(b.raisedHand) - Number(a.raisedHand));
  }

  async join(roomId: string, userId: string): Promise<JoinResult> {
    const room = await this.findActiveRoomOrThrow(roomId);
    if (!(await this.communityService.isMember(room.communityId, userId))) {
      throw new ForbiddenException('Join this community to join its live room');
    }

    const existing = await this.prisma.liveRoomParticipant.findUnique({
      where: { roomId_userId: { roomId, userId } },
    });
    // Rejoining keeps whatever role was last granted (e.g. a promoted
    // speaker who dropped connection and reconnects) rather than resetting
    // everyone to LISTENER on every join.
    const role: LiveRoomRole = userId === room.hostId ? 'HOST' : (existing?.role ?? 'LISTENER');
    await this.prisma.liveRoomParticipant.upsert({
      where: { roomId_userId: { roomId, userId } },
      update: { leftAt: null },
      create: { roomId, userId, role },
    });
    return this.mintToken(roomId, userId, role);
  }

  async leave(roomId: string, userId: string): Promise<string> {
    await this.prisma.liveRoomParticipant.updateMany({
      where: { roomId, userId, leftAt: null },
      data: { leftAt: new Date() },
    });
    return 'Left the live room';
  }

  async raiseHand(roomId: string, userId: string): Promise<string> {
    await this.findActiveRoomOrThrow(roomId);
    const { count } = await this.prisma.liveRoomParticipant.updateMany({
      where: { roomId, userId, role: 'LISTENER', leftAt: null },
      data: { raisedHandAt: new Date() },
    });
    if (count === 0) {
      throw new HttpException('Join as a listener before raising your hand', 400);
    }
    return 'Hand raised';
  }

  // Same "OWNER or MODERATOR" check as end() -- not just the literal user
  // who happened to start this room. A community can have several
  // moderators; any of them should be able to manage speakers or end a
  // room that's gotten stuck, the same way any of them can already manage
  // members/channels elsewhere in CommunityService.
  private async setSpeakerRole(
    roomId: string,
    targetUserId: string,
    byUserId: string,
    role: 'SPEAKER' | 'LISTENER',
  ): Promise<string> {
    const room = await this.findActiveRoomOrThrow(roomId);
    await this.communityService.requireRole(room.communityId, byUserId, ['OWNER', 'MODERATOR']);

    const participant = await this.prisma.liveRoomParticipant.findUnique({
      where: { roomId_userId: { roomId, userId: targetUserId } },
    });
    if (!participant || participant.leftAt) {
      throw new HttpException('Participant not found in this room', 404);
    }

    // Apply the LiveKit grant before the DB write, not after: if the
    // LiveKit call fails, nothing has changed yet, so the DB and LiveKit
    // can't end up disagreeing about who's allowed to publish (the
    // opposite order -- DB first, external call second -- would leave a
    // participant marked SPEAKER with no actual publish grant if the
    // LiveKit call then failed, with no rollback). This also means that by
    // the time a client's roster poll observes the new role, the grant is
    // already live, so there's no window where a promoted client enables
    // its mic before LiveKit is ready to accept it.
    const { apiKey, apiSecret, apiHost } = requireLiveKitConfig();
    await this.roomServiceClient(apiHost, apiKey, apiSecret).updateParticipant(roomId, targetUserId, {
      permission: this.grantFor(role),
    });

    await this.prisma.liveRoomParticipant.updateMany({
      where: { roomId, userId: targetUserId, leftAt: null },
      data: { role, raisedHandAt: null },
    });
    return role === 'SPEAKER' ? 'Promoted to speaker' : 'Moved back to listener';
  }

  promote(roomId: string, targetUserId: string, byUserId: string): Promise<string> {
    return this.setSpeakerRole(roomId, targetUserId, byUserId, 'SPEAKER');
  }

  demote(roomId: string, targetUserId: string, byUserId: string): Promise<string> {
    return this.setSpeakerRole(roomId, targetUserId, byUserId, 'LISTENER');
  }

  async end(roomId: string, userId: string): Promise<string> {
    const room = await this.findActiveRoomOrThrow(roomId);
    await this.communityService.requireRole(room.communityId, userId, ['OWNER', 'MODERATOR']);
    const { apiKey, apiSecret, apiHost } = requireLiveKitConfig();

    await this.prisma.liveRoom.update({ where: { id: roomId }, data: { endedAt: new Date() } });
    try {
      await this.roomServiceClient(apiHost, apiKey, apiSecret).deleteRoom(roomId);
    } catch {
      // Already empty/gone on LiveKit's side (e.g. no one ever connected)
      // -- the room is marked ended either way.
    }
    return 'Live room ended';
  }
}
