/** 文本 DTO 共享空白规范化，保留非法类型给验证器报告。 */

/** Transform 回调在类型和长度校验前执行。 */
export function trimText({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}
