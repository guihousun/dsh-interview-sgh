import assert from 'node:assert/strict'
import test from 'node:test'
import { applicationFixture } from '../support/application-fixture.js'

test('绑定与解绑练习：会话上下文随之变化', async () => {
  const fixture = applicationFixture()
  const created = await fixture.application.createAtomicPractice('session-1', {
    mode: 'bagu', config: { topic: 'JVM' },
  })
  const practiceId = created.resource.data.id

  let session = await fixture.application.readAtomicSession('session-1')
  assert.equal(session.resource.data.selected, true)
  assert.equal(session.resource.data.practice.id, practiceId)

  const unbound = await fixture.application.unbindAtomicPractice('session-1')
  assert.equal(unbound.resource.data.selected, false)
  assert.equal(unbound.resource.data.practice, null)

  session = await fixture.application.readAtomicSession('session-1')
  assert.equal(session.resource.data.selected, false, '解绑后读会话应为未绑定')

  // 再绑定一次仍然可用（解绑不破坏练习本身）
  await fixture.application.bindAtomicPractice('session-1', practiceId)
  session = await fixture.application.readAtomicSession('session-1')
  assert.equal(session.resource.data.selected, true)
})
