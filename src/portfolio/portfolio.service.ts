import { ForbiddenException, HttpException, Injectable } from '@nestjs/common';
import { Prisma, PortfolioBlockType } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { isUniqueConstraintViolation } from 'src/common/prisma.helpers';
import {
  CreatePortfolioBlockDTO,
  CreatePortfolioDTO,
  ReorderPortfolioBlocksDTO,
  UpdatePortfolioBlockDTO,
  UpdatePortfolioDTO,
} from './dto';

const BLOCK_SELECT = {
  id: true,
  type: true,
  content: true,
  order: true,
} as const;

export type PublicPortfolioBlock = {
  id: string;
  type: PortfolioBlockType;
  content: Record<string, unknown>;
  order: number;
};

export type PublicPortfolio = {
  id: string;
  title: string;
  blocks: PublicPortfolioBlock[];
};

const MAX_TEXT_LENGTH = 2000;
const MAX_LABEL_LENGTH = 200;
const MAX_URL_LENGTH = 500;

function isBoundedString(v: unknown, maxLength: number): v is string {
  return typeof v === 'string' && v.trim().length > 0 && v.length <= maxLength;
}

// Only http(s) links -- these are rendered back to any visitor on the
// unauthenticated GET /portfolio/:username endpoint, so a scheme like
// `javascript:` must never be accepted into a PROJECT_LINK/EMBED url.
function isHttpUrl(v: unknown): v is string {
  return isBoundedString(v, MAX_URL_LENGTH) && /^https?:\/\//i.test(v);
}

// Required/validated fields per block type -- enforced here rather than by
// the schema (`content` is a flexible Json column, see the schema comment)
// or a class-validator discriminated union (this project's dependencies
// don't include support for one).
function validateBlockContent(type: PortfolioBlockType, content: Record<string, unknown>): void {
  switch (type) {
    case 'TEXT':
      if (!isBoundedString(content.text, MAX_TEXT_LENGTH)) {
        throw new HttpException('A TEXT block needs a non-empty "text" field', 400);
      }
      return;
    case 'IMAGE':
      if (!isHttpUrl(content.imageUrl)) {
        throw new HttpException('An IMAGE block needs a valid http(s) "imageUrl" field', 400);
      }
      if (content.caption !== undefined && !isBoundedString(content.caption, MAX_TEXT_LENGTH)) {
        throw new HttpException('An IMAGE block\'s "caption", if set, must be a non-empty string', 400);
      }
      return;
    case 'PROJECT_LINK':
      if (!isBoundedString(content.label, MAX_LABEL_LENGTH) || !isHttpUrl(content.url)) {
        throw new HttpException(
          'A PROJECT_LINK block needs a non-empty "label" and a valid http(s) "url"',
          400,
        );
      }
      return;
    case 'EMBED':
      if (!isHttpUrl(content.url)) {
        throw new HttpException('An EMBED block needs a valid http(s) "url" field', 400);
      }
      return;
    default:
      throw new HttpException(`Unsupported block type: ${type}`, 400);
  }
}

@Injectable()
export class PortfolioService {
  constructor(private prisma: PrismaService) {}

  // Serializes every mutation of a user's portfolio (title, blocks, order)
  // behind a row lock on that one Portfolio -- addBlock's "next order is
  // the current count" and reorder's "these are exactly the existing
  // block ids" checks are both read-then-write-elsewhere-in-the-request
  // races without it, and there's no DB uniqueness constraint on
  // (portfolioId, order) to catch the result (see the schema comment).
  private async withOwnPortfolio<T>(
    userId: string,
    fn: (tx: Prisma.TransactionClient, portfolio: { id: string; title: string }) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      const portfolio = await tx.portfolio.findUnique({
        where: { userId },
        select: { id: true, title: true },
      });
      if (!portfolio) {
        throw new HttpException('Create a portfolio first', 404);
      }
      await tx.$executeRaw`SELECT id FROM "portfolios" WHERE id = ${portfolio.id} FOR UPDATE`;
      return fn(tx, portfolio);
    });
  }

  // A completed portfolio grants the portfolio badge directly, no payment
  // or admin step -- but only ever from NONE. Never re-checked on delete
  // (no revocation in this pass -- see the schema's VerificationTier
  // comment), so this is a one-way grant: strictly additive, never a
  // surprise downgrade of a tier a user already had. A single conditional
  // `updateMany` (not a read then a write) so the grant itself can't race
  // with another tier change.
  private async grantPortfolioTierIfEligible(
    tx: Prisma.TransactionClient,
    userId: string,
    title: string,
    blockCount: number,
  ) {
    if (title.trim().length === 0 || blockCount === 0) return;
    await tx.user.updateMany({
      where: { id: userId, verificationTier: 'NONE' },
      data: { verificationTier: 'PORTFOLIO' },
    });
  }

  async getOwn(userId: string): Promise<PublicPortfolio | null> {
    const portfolio = await this.prisma.portfolio.findUnique({
      where: { userId },
      include: { blocks: { select: BLOCK_SELECT, orderBy: { order: 'asc' } } },
    });
    return portfolio as PublicPortfolio | null;
  }

  async getPublic(username: string): Promise<PublicPortfolio> {
    const portfolio = await this.prisma.portfolio.findFirst({
      where: { user: { username } },
      include: { blocks: { select: BLOCK_SELECT, orderBy: { order: 'asc' } } },
    });
    if (!portfolio) {
      throw new HttpException('Portfolio not found', 404);
    }
    return portfolio as PublicPortfolio;
  }

  async create(dto: CreatePortfolioDTO, userId: string): Promise<PublicPortfolio> {
    try {
      const portfolio = await this.prisma.portfolio.create({
        data: { userId, title: dto.title },
        include: { blocks: { select: BLOCK_SELECT } },
      });
      return portfolio as PublicPortfolio;
    } catch (error) {
      if (isUniqueConstraintViolation(error, 'userId')) {
        throw new HttpException('You already have a portfolio', 409);
      }
      throw error;
    }
  }

  async updateTitle(dto: UpdatePortfolioDTO, userId: string): Promise<string> {
    await this.withOwnPortfolio(userId, async (tx, portfolio) => {
      await tx.portfolio.update({ where: { id: portfolio.id }, data: { title: dto.title } });
      const blockCount = await tx.portfolioBlock.count({ where: { portfolioId: portfolio.id } });
      await this.grantPortfolioTierIfEligible(tx, userId, dto.title, blockCount);
    });
    return 'Portfolio updated successfully';
  }

  async addBlock(dto: CreatePortfolioBlockDTO, userId: string): Promise<PublicPortfolioBlock> {
    validateBlockContent(dto.type, dto.content);
    return this.withOwnPortfolio(userId, async (tx, portfolio) => {
      // Locked by withOwnPortfolio, so this count can't race another
      // concurrent addBlock for the same portfolio into the same order.
      const order = await tx.portfolioBlock.count({ where: { portfolioId: portfolio.id } });
      const block = await tx.portfolioBlock.create({
        data: {
          portfolioId: portfolio.id,
          type: dto.type,
          content: dto.content as Prisma.InputJsonValue,
          order,
        },
        select: BLOCK_SELECT,
      });
      await this.grantPortfolioTierIfEligible(tx, userId, portfolio.title, order + 1);
      return block as PublicPortfolioBlock;
    });
  }

  private async findOwnBlockOrThrow(blockId: string, userId: string) {
    const block = await this.prisma.portfolioBlock.findUnique({
      where: { id: blockId },
      select: { id: true, type: true, portfolio: { select: { userId: true } } },
    });
    if (!block) {
      throw new HttpException('Block not found', 404);
    }
    if (block.portfolio.userId !== userId) {
      throw new ForbiddenException('You do not own this portfolio block');
    }
    return block;
  }

  async updateBlock(
    blockId: string,
    dto: UpdatePortfolioBlockDTO,
    userId: string,
  ): Promise<PublicPortfolioBlock> {
    const block = await this.findOwnBlockOrThrow(blockId, userId);
    validateBlockContent(block.type, dto.content);
    const updated = await this.prisma.portfolioBlock.update({
      where: { id: blockId },
      data: { content: dto.content as Prisma.InputJsonValue },
      select: BLOCK_SELECT,
    });
    return updated as PublicPortfolioBlock;
  }

  async deleteBlock(blockId: string, userId: string): Promise<string> {
    await this.withOwnPortfolio(userId, async (tx, portfolio) => {
      const block = await tx.portfolioBlock.findUnique({
        where: { id: blockId },
        select: { portfolioId: true, order: true },
      });
      if (!block || block.portfolioId !== portfolio.id) {
        throw new HttpException('Block not found', 404);
      }
      await tx.portfolioBlock.delete({ where: { id: blockId } });
      // Close the gap left in `order` so later reads/reorders stay dense
      // (0..n-1) instead of accumulating holes over time.
      await tx.portfolioBlock.updateMany({
        where: { portfolioId: portfolio.id, order: { gt: block.order } },
        data: { order: { decrement: 1 } },
      });
    });
    return 'Block deleted successfully';
  }

  async reorder(dto: ReorderPortfolioBlocksDTO, userId: string): Promise<string> {
    await this.withOwnPortfolio(userId, async (tx, portfolio) => {
      const blocks = await tx.portfolioBlock.findMany({
        where: { portfolioId: portfolio.id },
        select: { id: true },
      });
      const existingIds = new Set(blocks.map((b) => b.id));
      // Length check first: a Set built from dto.blockIds would silently
      // dedup a client-sent duplicate id, which would otherwise still
      // pass the size/membership check below against a shorter array
      // than the portfolio actually has and leave a gap in `order`.
      const isSameSet =
        dto.blockIds.length === existingIds.size && dto.blockIds.every((id) => existingIds.has(id));
      if (!isSameSet) {
        throw new HttpException('blockIds must be exactly this portfolio\'s existing block ids', 400);
      }
      await Promise.all(
        dto.blockIds.map((id, order) => tx.portfolioBlock.update({ where: { id }, data: { order } })),
      );
    });
    return 'Blocks reordered successfully';
  }
}
