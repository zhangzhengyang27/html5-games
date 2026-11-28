import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * 图标引用扫描辅助（仅供测试使用）：从源码中提取实际使用的 ms: 图标名。
 * 用于 iconPaths 的「双向防漂移」守卫——新增图标漏生成、或图标闲置都会让测试变红。
 */

/** 剥离块注释 / HTML 注释 / 整行行注释（防止文档注释里的图标名被当成实际使用） */
export function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^[ \t]*\/\/.*$/gm, '')
}

/** 提取源码中实际使用的 ms: 图标名（去重） */
export function extractMsIcons(source: string): string[] {
  const found = new Set<string>()
  for (const match of stripComments(source).matchAll(/\bms:([a-z0-9_]+)/g)) {
    found.add(match[1])
  }
  return [...found]
}

/** 收集需要扫描图标引用的运行时源码文件（src 递归 + index.html，跳过测试目录） */
export function collectIconUsageFiles(cwd: string = process.cwd()): string[] {
  const out: string[] = []
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name === '__tests__') continue
        walk(full)
      } else if (/\.(vue|ts)$/.test(entry.name)) {
        out.push(full)
      }
    }
  }
  walk(join(cwd, 'src'))
  const indexHtml = join(cwd, 'index.html')
  if (existsSync(indexHtml)) out.push(indexHtml)
  return out
}

/** 扫描全站源码，返回实际使用的 ms: 图标名集合 */
export function scanUsedIconNames(cwd: string = process.cwd()): Set<string> {
  const used = new Set<string>()
  for (const file of collectIconUsageFiles(cwd)) {
    for (const name of extractMsIcons(readFileSync(file, 'utf8'))) {
      used.add(name)
    }
  }
  return used
}
