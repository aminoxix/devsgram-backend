import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CommunityService } from './community.service';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { CurrentUser } from 'src/auth/current-user.decorator';
import { SafeUser } from 'src/auth/jwt.strategy';
import {
  CreateChannelDTO,
  CreateCommunityDTO,
  UpdateCommunityDTO,
  UpdateMemberRoleDTO,
} from './dto';

@Controller('community')
@UseGuards(JwtAuthGuard)
export class CommunityController {
  constructor(private readonly communityService: CommunityService) {}

  @Get()
  list(@Query('q') q: string | undefined, @CurrentUser() user: SafeUser) {
    return this.communityService.list(user.id, q);
  }

  @Post()
  create(@Body() dto: CreateCommunityDTO, @CurrentUser() user: SafeUser) {
    return this.communityService.create(dto, user.id);
  }

  @Get(':id')
  get(@Param('id') id: string, @CurrentUser() user: SafeUser) {
    return this.communityService.get(id, user.id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateCommunityDTO,
    @CurrentUser() user: SafeUser,
  ) {
    return this.communityService.update(id, user.id, dto);
  }

  @Delete(':id')
  delete(@Param('id') id: string, @CurrentUser() user: SafeUser) {
    return this.communityService.delete(id, user.id);
  }

  @Post(':id/join')
  join(@Param('id') id: string, @CurrentUser() user: SafeUser) {
    return this.communityService.join(id, user.id);
  }

  @Delete(':id/join')
  leave(@Param('id') id: string, @CurrentUser() user: SafeUser) {
    return this.communityService.leave(id, user.id);
  }

  @Get(':id/members')
  members(@Param('id') id: string, @CurrentUser() user: SafeUser) {
    return this.communityService.members(id, user.id);
  }

  @Patch(':id/members/:userId')
  setMemberRole(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Body() dto: UpdateMemberRoleDTO,
    @CurrentUser() user: SafeUser,
  ) {
    return this.communityService.setMemberRole(id, userId, user.id, dto.role);
  }

  @Delete(':id/members/:userId')
  removeMember(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @CurrentUser() user: SafeUser,
  ) {
    return this.communityService.removeMember(id, userId, user.id);
  }

  @Post(':id/channel')
  createChannel(
    @Param('id') id: string,
    @Body() dto: CreateChannelDTO,
    @CurrentUser() user: SafeUser,
  ) {
    return this.communityService.createChannel(id, user.id, dto);
  }

  @Get(':id/channel/:channelId/posts')
  channelPosts(
    @Param('id') id: string,
    @Param('channelId') channelId: string,
    @CurrentUser() user: SafeUser,
  ) {
    return this.communityService.channelPosts(id, channelId, user.id);
  }
}
