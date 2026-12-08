import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ReelService, PublicReelDTO } from './reel.service';
import { CreateReelDTO } from './dto';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from 'src/auth/optional-jwt-auth.guard';
import { CurrentUser } from 'src/auth/current-user.decorator';
import { SafeUser } from 'src/auth/jwt.strategy';

@Controller('reel')
export class ReelController {
  constructor(private readonly reelService: ReelService) {}

  @UseGuards(JwtAuthGuard)
  @Post('create')
  create(@Body() dto: CreateReelDTO, @CurrentUser() user: SafeUser): Promise<string> {
    return this.reelService.create(dto, user.id);
  }

  @UseGuards(OptionalJwtAuthGuard)
  @Get('feed')
  feed(@CurrentUser() user: SafeUser | false): Promise<PublicReelDTO[]> {
    return this.reelService.feed(user ? user.id : undefined);
  }

  @UseGuards(JwtAuthGuard)
  @Get('mine')
  mine(@CurrentUser() user: SafeUser): Promise<PublicReelDTO[]> {
    return this.reelService.mine(user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Delete(':id')
  delete(@Param('id') id: string, @CurrentUser() user: SafeUser): Promise<string> {
    return this.reelService.delete(id, user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/like')
  like(@Param('id') id: string, @CurrentUser() user: SafeUser): Promise<{ liked: boolean }> {
    return this.reelService.like(id, user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Delete(':id/like')
  unlike(@Param('id') id: string, @CurrentUser() user: SafeUser): Promise<{ liked: boolean }> {
    return this.reelService.unlike(id, user.id);
  }
}
