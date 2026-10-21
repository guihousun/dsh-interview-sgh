import test from 'node:test'
import assert from 'node:assert/strict'
import { LEETCODE_STARRED_CATEGORY, isStarredCategory, matchesLeetcodeCategory } from '../../src/domain/leetcode-starred.js'

const starred = { slug: 'two-sum', category: '哈希', starred: true }
const plain = { slug: 'group-anagrams', category: '哈希', starred: false }
const huaweiOnly = { slug: 'move-zeroes', category: '双指针', starred: false }

test('星标专题只匹配 starred 的题，且不影响其它专题判定', () => {
  assert.equal(isStarredCategory('星标'), true)
  assert.equal(isStarredCategory(' 星标 '), true)
  assert.equal(isStarredCategory(''), false)
  assert.equal(isStarredCategory('哈希'), false)
  assert.equal(isStarredCategory(undefined), false)

  assert.equal(matchesLeetcodeCategory(starred, LEETCODE_STARRED_CATEGORY), true)
  assert.equal(matchesLeetcodeCategory(plain, LEETCODE_STARRED_CATEGORY), false)
  // 题库里的静态对象没有 starred 字段时按未标星处理，不会误收。
  assert.equal(matchesLeetcodeCategory({ slug: 'x', category: '哈希' }, LEETCODE_STARRED_CATEGORY), false)

  // 其它专题仍走官方分组规则（华为专题按 slug 归并）。
  assert.equal(matchesLeetcodeCategory(starred, '哈希'), true)
  assert.equal(matchesLeetcodeCategory(huaweiOnly, '双指针'), true)
  assert.equal(matchesLeetcodeCategory(huaweiOnly, '哈希'), false)
  assert.equal(matchesLeetcodeCategory(huaweiOnly, '华为专题'), true)
  assert.equal(matchesLeetcodeCategory(plain, ''), true)
})
