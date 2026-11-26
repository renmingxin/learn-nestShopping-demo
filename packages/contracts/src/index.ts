/** 定义 HTTP 可公开的数据形状，供浏览器和服务端用 import type 共享。 */
export interface Health {
  status: 'ok';
  service: 'nest-shopping-api';
}
