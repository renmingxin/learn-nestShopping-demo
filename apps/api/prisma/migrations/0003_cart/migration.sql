-- 联合主键保证一位用户的同一商品只出现一次。数量有数据库级上下界。
CREATE TABLE "CartItem" (
    "userId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "CartItem_pkey" PRIMARY KEY ("userId","productId"),
    CONSTRAINT "CartItem_quantity_range" CHECK ("quantity" BETWEEN 1 AND 99)
);

-- 清理用户时同步清理商店可丢弃的购物车。商品需要保留其外键引用。
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
