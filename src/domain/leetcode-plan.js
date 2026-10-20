import { DomainError } from './errors.js'

// 刷题清单的序号是用户自己排的顺序，与力扣官方题号无关：官方题号（1/49/128）是题目的身份，
// 清单序号（1/2/3…）只回答「我打算第几个刷它」，所以换一个顺序不该改动题目本身的任何数据。
export const LEETCODE_SEQUENCE_LIMIT = 999

export function normalizeSequence(value) {
  if (value === null || value === undefined || value === '') return null
  const sequence = Number(value)
  if (!Number.isInteger(sequence) || sequence < 1 || sequence > LEETCODE_SEQUENCE_LIMIT) {
    throw new DomainError('LEETCODE_SEQUENCE_INVALID', `刷题序号必须是 1 到 ${LEETCODE_SEQUENCE_LIMIT} 之间的整数`)
  }
  return sequence
}

// 新加入的题优先补最小的空位：删掉第 2 题后再加一道，它还是第 2 题，清单始终是连续的 1、2、3…。
// 返回 null 表示清单已满，由调用方决定是拒绝还是隐藏入口。
export function nextSequence(problems) {
  const used = new Set((problems || [])
    .map((problem) => problem?.sequence)
    .filter((sequence) => Number.isInteger(sequence) && sequence > 0))
  for (let sequence = 1; sequence <= LEETCODE_SEQUENCE_LIMIT; sequence += 1) if (!used.has(sequence)) return sequence
  return null
}

export function planProblems(problems) {
  return (problems || [])
    .filter((problem) => Number.isInteger(problem?.sequence) && problem.sequence > 0)
    .sort((left, right) => left.sequence - right.sequence)
}

export function starredProblems(problems) {
  return (problems || []).filter((problem) => problem?.starred === true)
}

export function planSummary(problems) {
  const planned = planProblems(problems)
  return {
    count: planned.length,
    starredCount: starredProblems(problems).length,
    nextSequence: nextSequence(planned),
  }
}
