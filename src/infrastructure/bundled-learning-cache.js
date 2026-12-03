import snapshot from '../data/leetcode-guidance-cache.json' with { type: 'json' }

/**
 * 发布包自带「各题 AI 引导/参考解法」快照：首次启动时补齐缺失的缓存行。
 * 缓存键是内容指纹，题目参考内容变化后旧键自然失效，不会被误用。
 */
export async function initializeBundledLearningCache(repository, now = Date.now()) {
  const entries = [...(snapshot.guidance || []), ...(snapshot.solutions || [])]
    .filter((entry) => entry.key && entry.fingerprint && entry.payload)
    .map((entry) => ({
      key: entry.key,
      slug: entry.slug,
      language: entry.language,
      kind: entry.kind,
      variant: entry.variant,
      fingerprint: entry.fingerprint,
      payload: entry.payload,
      originQuestionId: null,
      createdAt: now,
      updatedAt: now,
    }))
  if (!entries.length) return 0
  await repository.commit({ learningCache: entries })
  return entries.length
}

export const bundledLearningCacheInfo = Object.freeze({
  guidance: (snapshot.guidance || []).length,
  solutions: (snapshot.solutions || []).length,
})
