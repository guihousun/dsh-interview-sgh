/**
 * 导出运行时缓存（AI 引导 / 参考解法 / 专题笔记）到仓库，便于携带与审阅。
 * 只导出「题目级」内容：不含作答、点评、评分等个人记录。
 *
 * 用法：node scripts/export-learning-cache.mjs [数据库路径]
 * 默认读取 DSH 的数据目录（可用 DSH_INTERVIEW_DB 覆盖）。
 */
import { DatabaseSync } from 'node:sqlite'
import { writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const databasePath = process.argv[2] || process.env.DSH_INTERVIEW_DB
  || join(process.env.USERPROFILE || process.env.HOME || '.', '.dsh', 'profiles', 'web', 'data', 'dsh-interview', 'interview.sqlite')

if (!existsSync(databasePath)) {
  console.error('找不到数据库：' + databasePath)
  process.exit(2)
}

const database = new DatabaseSync(databasePath, { readOnly: true })
const rows = database.prepare(
  "SELECT cache_key, slug, language, kind, variant, fingerprint, payload_json FROM leetcode_learning_cache WHERE request_status = 'ready' ORDER BY slug, kind, language",
).all()

const entries = rows.map((row) => {
  let payload = null
  try { payload = JSON.parse(row.payload_json) } catch { payload = null }
  return { key: row.cache_key, slug: row.slug, language: row.language, kind: row.kind, variant: row.variant, fingerprint: row.fingerprint, payload }
}).filter((entry) => entry.payload)

const guidance = entries.filter((entry) => entry.kind === 'guidance')
const solutions = entries.filter((entry) => entry.kind === 'solution')
const topics = database.prepare('SELECT category, core, topics_json, pitfalls_json FROM leetcode_topic_notes ORDER BY category').all()
  .map((row) => ({
    category: row.category,
    core: row.core,
    topics: JSON.parse(row.topics_json || '[]'),
    pitfalls: JSON.parse(row.pitfalls_json || '[]'),
  }))

mkdirSync(join(ROOT, 'src', 'data'), { recursive: true })
writeFileSync(join(ROOT, 'src', 'data', 'leetcode-guidance-cache.json'),
  JSON.stringify({ version: 1, exportedAt: new Date().toISOString().slice(0, 10), guidance, solutions }, null, 2) + '\n', 'utf8')
writeFileSync(join(ROOT, 'src', 'data', 'leetcode-topic-notes.json'),
  JSON.stringify({ version: 1, exportedAt: new Date().toISOString().slice(0, 10), topics }, null, 2) + '\n', 'utf8')

console.log(`已导出：引导 ${guidance.length} 条、参考解法 ${solutions.length} 条、专题笔记 ${topics.length} 条`)
