/**
 * check-bundle.mjs 的类型声明（供 tsconfig 覆盖 scripts/ 后的测试文件消费）。
 * 保持与 check-bundle.mjs 的导出签名一致。
 */
export const BUDGET_BYTES: number
export function parseFirstScreenAssets(html: string): string[]
export function checkBudget(totalBytes: number, budgetBytes?: number): {
  ok: boolean
  totalBytes: number
  budgetBytes: number
}
export function ensureAssetsFound(assets: string[]): string[]
