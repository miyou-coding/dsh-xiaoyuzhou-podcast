#!/usr/bin/env node
/**
 * Syntax check for the dynamic Cordis Plugin halves.
 *
 * src/host.js and src/client.js are *function bodies* (the `code.host` /
 * `code.client` values that a dynamic Cordis Plugin definition receives).
 * They are not standalone modules, so we compile each one with `new Function`
 * (parse-only, never executed) to validate the syntax before publishing.
 *
 * Usage: node scripts/check.js
 */
'use strict'

const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..')
const files = ['src/host.js', 'src/client.js']
let failed = false

for (const rel of files) {
  const file = path.join(root, rel)
  if (!fs.existsSync(file)) {
    console.error(`✗ 缺少文件: ${rel}`)
    failed = true
    continue
  }
  const source = fs.readFileSync(file, 'utf8')
  try {
    new Function(source) // compile only — the body references sandbox globals at runtime
    console.log(`✓ ${rel} 语法通过 (${source.length} bytes)`)
  } catch (err) {
    failed = true
    console.error(`✗ ${rel} 语法错误:`)
    console.error(err.stack || String(err))
  }
}

if (failed) {
  process.exit(1)
}
console.log('全部通过。')
