import { DomainError } from './errors.js'

// 「第几遍」记录这道题当前刷到第几遍，是用户自己的标注，与力扣官方题号和练习记录都无关：
// 官方题号（1/49/128）是题目的身份，遍数（1、2、3…）只回答「这题我打算/已经刷第几遍」。
export const LEETCODE_PASS_LIMIT = 12

// null 表示清空（未标注），1..LIMIT 表示第几遍；其余一律拒绝，避免出现第 0 遍或第 -1 遍。
export function normalizePass(value) {
  if (value === null || value === undefined || value === '') return null
  const pass = Number(value)
  if (!Number.isInteger(pass) || pass < 1 || pass > LEETCODE_PASS_LIMIT) {
    throw new DomainError('LEETCODE_PASS_INVALID', `第几遍必须是 1 到 ${LEETCODE_PASS_LIMIT} 之间的整数`)
  }
  return pass
}

// 点一下序号就进下一遍；已经是最后一遍时再点回到未标注，单按钮就能完成「标一遍 → 进到下一遍 → 清空」。
export function nextPass(pass) {
  const current = Number.isInteger(pass) && pass >= 1 ? pass : 0
  return current >= LEETCODE_PASS_LIMIT ? null : current + 1
}

export function isPassed(problem) {
  return Number.isInteger(problem?.pass) && problem.pass >= 1
}

// 按遍数统计：每遍各有多少题。只统计标注过的题，未标注的不占任何一遍。
export function passCounts(problems) {
  const counts = new Map()
  for (const problem of problems || []) {
    if (!isPassed(problem)) continue
    counts.set(problem.pass, (counts.get(problem.pass) || 0) + 1)
  }
  return [...counts.entries()]
    .sort((left, right) => left[0] - right[0])
    .map(([pass, count]) => ({ pass, count }))
}

export function passSummary(problems) {
  const counts = passCounts(problems)
  return {
    total: counts.reduce((sum, item) => sum + item.count, 0),
    starredCount: (problems || []).filter((problem) => problem?.starred === true).length,
    counts,
  }
}

// 归到某一遍时按官方题号排，同一遍里的阅读顺序与题库一致。
export function problemsInPass(problems, pass) {
  return (problems || [])
    .filter((problem) => isPassed(problem) && problem.pass === pass)
    .sort((left, right) => Number(left.id) - Number(right.id))
}
