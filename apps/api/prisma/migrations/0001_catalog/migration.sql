-- 可按版本执行的首次迁移。约束让其他数据库客户端也遵守金额与库存范围。
CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "priceCents" INTEGER NOT NULL,
    "stock" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Product_priceCents_range" CHECK ("priceCents" BETWEEN 1 AND 1000000),
    CONSTRAINT "Product_stock_nonnegative" CHECK ("stock" >= 0)
);

-- URL 从带索引的唯一 slug 定位某一件商品。
CREATE UNIQUE INDEX "Product_slug_key" ON "Product"("slug");
