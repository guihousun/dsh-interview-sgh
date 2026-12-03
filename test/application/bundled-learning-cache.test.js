import assert from 'node:assert/strict'
import test from 'node:test'
import { applicationFixture } from '../support/application-fixture.js'
import { initializeBundledLearningCache, bundledLearningCacheInfo } from '../../src/infrastructure/bundled-learning-cache.js'

test('发布包自带引导快照能在空库补齐缓存行', async () => {
  const { repository } = applicationFixture()
  assert.ok(bundledLearningCacheInfo.guidance > 0, '快照里应当有引导')

  const seeded = await initializeBundledLearningCache(repository)
  assert.equal(seeded, bundledLearningCacheInfo.guidance + bundledLearningCacheInfo.solutions)

  const snapshot = (await import('../../src/data/leetcode-guidance-cache.json', { with: { type: 'json' } })).default
  const first = snapshot.guidance[0]
  const cached = await repository.getLearningCache(first.key)
  assert.ok(cached, '按 cache_key 应能读回')
  assert.equal(cached.slug, first.slug)
  assert.deepEqual(cached.payload, first.payload)

  // 重复启动不报错、不重复插入
  const again = await initializeBundledLearningCache(repository)
  assert.equal(again, seeded)
})
