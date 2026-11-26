-- 迁移保留已有订单的初始状态，并增加支付时间和按用户查询的索引。
ALTER TYPE "OrderStatus" ADD VALUE 'PAID';
ALTER TYPE "OrderStatus" ADD VALUE 'CANCELLED';
ALTER TABLE "Order" ADD COLUMN "paidAt" TIMESTAMP(3);
CREATE INDEX "Order_userId_createdAt_idx" ON "Order"("userId", "createdAt");
