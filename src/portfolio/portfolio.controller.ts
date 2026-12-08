import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { PortfolioService, PublicPortfolio, PublicPortfolioBlock } from './portfolio.service';
import {
  CreatePortfolioBlockDTO,
  CreatePortfolioDTO,
  ReorderPortfolioBlocksDTO,
  UpdatePortfolioBlockDTO,
  UpdatePortfolioDTO,
} from './dto';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { CurrentUser } from 'src/auth/current-user.decorator';
import { SafeUser } from 'src/auth/jwt.strategy';

@Controller('portfolio')
export class PortfolioController {
  constructor(private readonly portfolioService: PortfolioService) {}

  @Get('me')
  @UseGuards(JwtAuthGuard)
  getOwn(@CurrentUser() user: SafeUser): Promise<PublicPortfolio | null> {
    return this.portfolioService.getOwn(user.id);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  create(@Body() dto: CreatePortfolioDTO, @CurrentUser() user: SafeUser): Promise<PublicPortfolio> {
    return this.portfolioService.create(dto, user.id);
  }

  @Patch()
  @UseGuards(JwtAuthGuard)
  updateTitle(@Body() dto: UpdatePortfolioDTO, @CurrentUser() user: SafeUser): Promise<string> {
    return this.portfolioService.updateTitle(dto, user.id);
  }

  @Post('blocks')
  @UseGuards(JwtAuthGuard)
  addBlock(
    @Body() dto: CreatePortfolioBlockDTO,
    @CurrentUser() user: SafeUser,
  ): Promise<PublicPortfolioBlock> {
    return this.portfolioService.addBlock(dto, user.id);
  }

  @Patch('blocks/reorder')
  @UseGuards(JwtAuthGuard)
  reorder(@Body() dto: ReorderPortfolioBlocksDTO, @CurrentUser() user: SafeUser): Promise<string> {
    return this.portfolioService.reorder(dto, user.id);
  }

  @Patch('blocks/:blockId')
  @UseGuards(JwtAuthGuard)
  updateBlock(
    @Param('blockId') blockId: string,
    @Body() dto: UpdatePortfolioBlockDTO,
    @CurrentUser() user: SafeUser,
  ): Promise<PublicPortfolioBlock> {
    return this.portfolioService.updateBlock(blockId, dto, user.id);
  }

  @Delete('blocks/:blockId')
  @UseGuards(JwtAuthGuard)
  deleteBlock(@Param('blockId') blockId: string, @CurrentUser() user: SafeUser): Promise<string> {
    return this.portfolioService.deleteBlock(blockId, user.id);
  }

  // Unguarded, like GET /user/:username -- a portfolio is public-facing
  // content linked from the profile screen, same visibility as the profile
  // itself. Declared last so it doesn't swallow the static routes above
  // (NestJS matches route order; "me", "blocks/reorder", etc. would
  // otherwise be parsed as a :username value).
  @Get(':username')
  getPublic(@Param('username') username: string): Promise<PublicPortfolio> {
    return this.portfolioService.getPublic(username);
  }
}
