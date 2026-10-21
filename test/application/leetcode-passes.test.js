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

test('遍数按「第 1 遍 → 下一遍 → … → 清空」推进，按遍数统计各遍题数', async () => {
  const f = applicationFixture()
  const { slug } = await leetcodePractice(f)
  assert.equal((await f.application.setLeetcodeMark(slug, { pass: 1 })).resource.data.pass, 1)
  assert.equal((await f.application.setLeetcodeMark('group-anagrams', { pass: 1 })).resource.data.pass, 1)
  assert.equal((await f.application.setLeetcodeMark('longest-consecutive-sequence', { pass: 2 })).resource.data.pass, 2)

  let catalog = (await f.application.getLeetcodeCatalog()).resource.data
  assert.deepEqual(catalog.passes, { total: 3, starredCount: 0, counts: [{ pass: 1, count: 2 }, { pass: 2, count: 1 }] })
  assert.equal(catalogProblem(catalog, 'group-anagrams').pass, 1)

  // advance：点一下进到下一遍，同一题从第 1 遍进第 2 遍，统计跟着变。
  await f.application.setLeetcodeMark(slug, { advance: true })
  catalog = (await f.application.getLeetcodeCatalog()).resource.data
  assert.deepEqual(catalog.passes.counts, [{ pass: 1, count: 1 }, { pass: 2, count: 2 }])
  assert.equal(catalogProblem(catalog, slug).pass, 2)

  // 清空：显式给 null。
  await f.application.setLeetcodeMark(slug, { pass: null })
  catalog = (await f.application.getLeetcodeCatalog()).resource.data
  assert.deepEqual(catalog.passes.counts, [{ pass: 1, count: 1 }, { pass: 2, count: 1 }])
  assert.equal(catalogProblem(catalog, slug).pass, null)
})

test('最后一遍再推进回到未标注，非法遍数与不存在的题目被拒绝', async () => {
  const f = applicationFixture()
  const { slug } = await leetcodePractice(f)
  for (let pass = 1; pass <= 12; pass += 1) {
    assert.equal((await f.application.setLeetcodeMark(slug, { pass })).resource.data.pass, pass)
  }
  // 第 12 遍是最后一档，advance 回到未标注而不是 13。
  assert.equal((await f.application.setLeetcodeMark(slug, { advance: true })).resource.data.pass, null)

  for (const pass of [0, -1, 13, 1.5, 'abc']) {
    await assert.rejects(f.application.setLeetcodeMark(slug, { pass }), /第几遍必须是 1 到 12 之间的整数/)
  }
  await assert.rejects(f.application.setLeetcodeMark('not-a-problem', { pass: 1 }), /力扣热题 100 中不存在题目/)
})

test('星标专题：搜索与抽题都只在我标过星的题里进行', async () => {
  const f = applicationFixture()
  await leetcodePractice(f)
  // 没标星时星标专题是空的，抽题给出可读的报错而不是随便挑一道。
  const emptySearch = (await f.application.searchLeetcodeProblems({ category: '星标' })).resource.data
  assert.equal(emptySearch.total, 0)
  await assert.rejects(f.application.drawNextAtomicLeetcode('s1', { filters: { category: '星标' } }), /没有符合条件的力扣题目：星标/)

  await f.application.setLeetcodeMark('two-sum', { starred: true })
  await f.application.setLeetcodeMark('3sum', { starred: true })
  await f.application.setLeetcodeMark('group-anagrams', { starred: false })

  const search = (await f.application.searchLeetcodeProblems({ category: '星标', limit: 100 })).resource.data
  assert.deepEqual(search.problems.map((problem) => problem.slug).sort(), ['3sum', 'two-sum'])
  assert.equal(search.total, 2)

  // 星标专题与难度、关键字叠加时仍只返回星标题。
  const filtered = (await f.application.searchLeetcodeProblems({ category: '星标', difficulty: 'medium' })).resource.data
  assert.deepEqual(filtered.problems.map((problem) => problem.slug), ['3sum'])

  // 抽题（随机）只从星标题里挑：重复抽都落在两题之内。
  const drawn = new Set()
  for (let index = 0; index < 6; index += 1) {
    const question = (await f.application.drawNextAtomicLeetcode('s1', { filters: { category: '星标' } })).resource.data
    drawn.add(question.leetcode.slug)
  }
  assert.deepEqual([...drawn].sort(), ['3sum', 'two-sum'])
})

test('按遍数返回每遍的题目清单，星标独立于遍数与完成状态', async () => {
  const f = applicationFixture()
  const { slug, questionId } = await leetcodePractice(f)
  await f.application.setLeetcodeMark(slug, { pass: 1, starred: true })

  const attempt = await f.application.createAtomicAttempt('s1', { questionId, answer: '我的解法' })
  await f.application.createAtomicEvaluation('s1', { questionId, attemptId: attempt.resource.data.id, score: 8, feedback: '边界处理正确' })

  // AI 点评自动打勾只写完成状态，遍数与星标保持不动。
  let problem = catalogProblem((await f.application.getLeetcodeCatalog()).resource.data, slug)
  assert.equal(problem.completed, true)
  assert.equal(problem.pass, 1)
  assert.equal(problem.starred, true)

  const passes = (await f.application.getLeetcodePasses()).resource.data
  assert.equal(passes.total, 1)
  assert.equal(passes.counts[0].pass, 1)
  assert.deepEqual(passes.counts[0].problems.map((item) => [item.slug, item.title, item.completed, item.starred]), [
    [slug, '两数之和', true, true],
  ])
  assert.deepEqual(passes.stars.map((item) => [item.slug, item.pass]), [[slug, 1]])

  // 只给 starred 时不碰遍数；只给 pass 时不碰星标。
  await f.application.setLeetcodeMark(slug, { pass: 2 })
  problem = catalogProblem((await f.application.getLeetcodeCatalog()).resource.data, slug)
  assert.equal(problem.pass, 2)
  assert.equal(problem.starred, true)
  await f.application.setLeetcodeMark(slug, { starred: false })
  problem = catalogProblem((await f.application.getLeetcodeCatalog()).resource.data, slug)
  assert.equal(problem.pass, 2)
  assert.equal(problem.starred, false)
})
