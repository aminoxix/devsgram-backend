import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { StoryService, StoryGroup } from './story.service';
import { CreateStoryDTO } from './dto';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { CurrentUser } from 'src/auth/current-user.decorator';
import { SafeUser } from 'src/auth/jwt.strategy';

@Controller('story')
@UseGuards(JwtAuthGuard)
export class StoryController {
  constructor(private readonly storyService: StoryService) {}

  @Post('create')
  create(@Body() dto: CreateStoryDTO, @CurrentUser() user: SafeUser): Promise<string> {
    return this.storyService.create(dto, user.id);
  }

  @Get('feed')
  feed(@CurrentUser() user: SafeUser): Promise<StoryGroup[]> {
    return this.storyService.feed(user.id);
  }

  @Post(':id/view')
  markViewed(
    @Param('id') id: string,
    @CurrentUser() user: SafeUser,
  ): Promise<{ viewed: boolean }> {
    return this.storyService.markViewed(id, user.id);
  }

  @Delete(':id')
  delete(@Param('id') id: string, @CurrentUser() user: SafeUser): Promise<string> {
    return this.storyService.delete(id, user.id);
  }
}
