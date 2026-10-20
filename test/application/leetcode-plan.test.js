import test from 'node:test'
import assert from 'node:assert/strict'
import { applicationFixture } from '../support/application-fixture.js'

function catalogProblem(catalog, slug) {
  return catalog.groups.flatMap((group) => group.problems).find((problem) => problem.slug === slug)
}

async function leetcodePractice(f, slug = 'two-sum') {
  await f.application.createAtomicPractice('s1', { mode: 'leetcode', config: { language: 'python', guidance: 'guided' } })
  const references = (await f.application.drawAtomicLeetcode('s1', { selection: { slug } })).references
  return { ...references, slug }
}

test('清单按最小空位编号：新题补空位，清单始终是连续的 1、2、3', async () => {
  const f = applicationFixture()
  const { slug } = await leetcodePractice(f)
  await f.application.setLeetcodeMark(slug, { append: true })
  await f.application.setLeetcodeMark('group-anagrams', { append: true })
  await f.application.setLeetcodeMark('longest-consecutive-sequence', { append: true })

  let catalog = (await f.application.getLeetcodeCatalog()).resource.data
  assert.deepEqual(catalog.plan, { count: 3, starredCount: 0, nextSequence: 4 })
  assert.equal(catalogProblem(catalog, 'group-anagrams').sequence, 2)

  // 移出第 2 题后，下一道题补这个空位，不留下 4 号断档。
  const removed = (await f.application.setLeetcodeMark('group-anagrams', { sequence: null })).resource.data
  assert.equal(removed.sequence, null)
  const added = (await f.application.setLeetcodeMark('move-zeroes', { append: true })).resource.data
  assert.equal(added.sequence, 2)

  catalog = (await f.application.getLeetcodeCatalog()).resource.data
  assert.deepEqual(catalog.plan, { count: 3, starredCount: 0, nextSequence: 4 })
  const plan = (await f.application.getLeetcodePlan()).resource.data
  assert.deepEqual(plan.entries.map((item) => [item.slug, item.sequence]), [
    [slug, 1], ['move-zeroes', 2], ['longest-consecutive-sequence', 3],
  ])
  assert.equal(plan.entries[0].number, '1')
  assert.equal(plan.entries[0].title, '两数之和')
  assert.deepEqual(plan.stars, [])
})

test('序号可以显式指定，非法序号与不存在的题目被拒绝', async () => {
  const f = applicationFixture()
  const { slug } = await leetcodePractice(f)
  assert.equal((await f.application.setLeetcodeMark(slug, { sequence: 7 })).resource.data.sequence, 7)
  const catalog = (await f.application.getLeetcodeCatalog()).resource.data
  assert.equal(catalog.plan.count, 1)
  // 序号 7 已占用，下一个空位仍是 1。
  assert.equal(catalog.plan.nextSequence, 1)

  for (const sequence of [0, -1, 1000, 1.5, 'abc']) {
    await assert.rejects(f.application.setLeetcodeMark(slug, { sequence }), /刷题序号必须是 1 到 999 之间的整数/)
  }
  await assert.rejects(f.application.setLeetcodeMark('not-a-problem', { append: true }), /力扣热题 100 中不存在题目/)
  // 已经在清单里的题再加一次是误操作，明确报错而不是悄悄改号。
  await assert.rejects(f.application.setLeetcodeMark(slug, { append: true }), /已经在刷题清单里/)
})

test('星标与完成标记互不覆盖，AI 点评自动打勾也不清掉星标', async () => {
  const f = applicationFixture()
  const { slug, questionId } = await leetcodePractice(f)
  await f.application.setLeetcodeMark(slug, { starred: true, append: true })

  const attempt = await f.application.createAtomicAttempt('s1', { questionId, answer: '我的解法' })
  await f.application.createAtomicEvaluation('s1', { questionId, attemptId: attempt.resource.data.id, score: 8, feedback: '边界处理正确' })
  let problem = catalogProblem((await f.application.getLeetcodeCatalog()).resource.data, slug)
  assert.equal(problem.completed, true)
  assert.equal(problem.starred, true)
  assert.equal(problem.sequence, 1)

  // 手动取消完成只改完成位。
  await f.application.setLeetcodeProblemCompletion(slug, false)
  problem = catalogProblem((await f.application.getLeetcodeCatalog()).resource.data, slug)
  assert.equal(problem.completed, false)
  assert.equal(problem.starred, true)

  // 不带任何标记字段的调用不该改动已有标注。
  const untouched = (await f.application.setLeetcodeMark(slug, {})).resource.data
  assert.equal(untouched.starred, true)
  assert.equal(untouched.sequence, 1)

  const unstarred = (await f.application.setLeetcodeMark(slug, { starred: false })).resource.data
  assert.equal(unstarred.starred, false)
  assert.equal(unstarred.sequence, 1)
  assert.equal(catalogProblem((await f.application.getLeetcodeCatalog()).resource.data, slug).sequence, 1)
})
