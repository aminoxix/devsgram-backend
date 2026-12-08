-- DropIndex
DROP INDEX "portfolio_blocks_portfolioId_idx";

-- CreateIndex
CREATE INDEX "portfolio_blocks_portfolioId_order_idx" ON "portfolio_blocks"("portfolioId", "order");
