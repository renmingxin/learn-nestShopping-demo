-- 普通账号拥有安全的默认角色。已有注册用户在迁移后也都是普通用户。
CREATE TYPE "UserRole" AS ENUM ('CUSTOMER', 'ADMIN');
ALTER TABLE "User" ADD COLUMN "role" "UserRole" NOT NULL DEFAULT 'CUSTOMER';
