import { ArrayMinSize, IsArray, IsString } from 'class-validator';

// The full ordered list of this portfolio's block ids, in the desired
// order -- PortfolioService.reorder() rewrites every block's `order` to
// match this array's index rather than taking a single move/swap
// operation, since that's what a drag-and-drop reorder UI naturally
// produces in one call.
export class ReorderPortfolioBlocksDTO {
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  blockIds: string[];
}
