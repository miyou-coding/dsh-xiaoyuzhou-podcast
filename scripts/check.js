#!/usr/bin/env node
/**
 * Syntax check for the persistent bundle halves.
 *
 * - src/host.js and src/client.js are *function bodies* (the dynamic
 *   `code.host` / `code.client` values). They are not standalone modules, so
 *   we compile each one with `new Function` (parse-only, never executed).
 * - lib/index.js and lib/client.js are the generated ESM adapters that the
 *   bundle loads at runtime (regenerated from src/ by `npm run build` /
 *   `node build.mjs`). They are real modules, so we validate them with
 *   `node --check` (parse-only, never executed).
 *
 * Usage: node scripts/check.js
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const bodies = ['src/host.js', 'src/client.js']
const modules = ['lib/index.js', 'lib/client.js']
let failed = false

for (const rel of bodies) {
  const file = join(root, rel)
  if (!existsSync(file)) {
    console.error(`✗ 缺少文件: ${rel}`)
    failed = true
    continue
  }
  const source = readFileSync(file, 'utf8')
  try {
    new Function(source) // compile only — the body references sandbox globals at runtime
    console.log(`✓ ${rel} 语法通过 (${source.length} bytes)`)
  } catch (err) {
    failed = true
    console.error(`✗ ${rel} 语法错误:`)
    console.error(err.stack || String(err))
  }
}

for (const rel of modules) {
  const file = join(root, rel)
  if (!existsSync(file)) {
    console.error(`✗ 缺少文件: ${rel}（先运行 npm run build）`)
    failed = true
    continue
  }
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'ignore' })
    console.log(`✓ ${rel} 语法通过 (${statSync(file).size} bytes)`)
  } catch {
    failed = true
    console.error(`✗ ${rel} 语法错误:`)
    try {
      execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' })
    } catch {
      /* error already printed */
    }
  }
}

if (failed) {
  process.exit(1)
}
console.log('全部通过。')
