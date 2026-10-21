import { leetcodeCategoryMatches } from './leetcode-problems.js'

// 「星标」不是官方题单里的专题，而是用户自己的收藏视图：成员完全由 starred 决定，
// 所以它不进 LEETCODE_CATEGORIES（那是题库对外公布的专题清单），也不参与选题枚举，
// 由「题库」界面把它追加到专题下拉里，服务端只负责按这个类别过滤。
export const LEETCODE_STARRED_CATEGORY = '星标'

export function isStarredCategory(category) {
  return String(category ?? '').trim() === LEETCODE_STARRED_CATEGORY
}

// 题库对象带 starred 字段时按它匹配；其余专题仍交给官方分组规则（含华为专题的 slug 归并）。
export function matchesLeetcodeCategory(problem, category) {
  if (!isStarredCategory(category)) return leetcodeCategoryMatches(problem, category)
  return problem?.starred === true
}
