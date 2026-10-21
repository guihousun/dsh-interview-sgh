import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { transformSync } from 'esbuild'
import * as leetcodeLanguages from '../../src/domain/leetcode-languages.js'
import * as leetcodeGuidance from '../../src/domain/leetcode-guidance.js'
import * as leetcodeProblems from '../../src/domain/leetcode-problems.js'
import * as leetcodeStarred from '../../src/domain/leetcode-starred.js'
import { DOCUMENT_LIMITS } from '../../src/domain/practice-attachments.js'

function componentFixture(file, modules = {}) {
  const compiled = transformSync(readFileSync(new URL(file, import.meta.url), 'utf8'), { format: 'cjs' }).code
  const module = { exports: {} }, states = []
  let cursor = 0
  const react = { useRef: (current) => ({ current }), useState(initial) {
    const index = cursor++
    if (!(index in states)) states[index] = initial
    return [states[index], (update) => { states[index] = typeof update === 'function' ? update(states[index]) : update }]
  } }
  const ui = { h: (type, props, ...children) => ({ type, props: props || {}, children }), Button: 'button', ErrorNotice: 'error', Icon: 'icon', Select: 'select' }
  vm.runInNewContext(compiled, { exports: module.exports, module, require: (name) => name === 'react' ? react : name === '../shared/ui.js' ? ui : modules[name] })
  return { render(name, props) { cursor = 0; return module.exports[name](props) } }
}
const all = (tree) => tree && typeof tree === 'object' ? [tree, ...tree.children.flat(Infinity).flatMap(all)] : []

const baseModules = () => ({
  '../../domain/leetcode-languages.js': leetcodeLanguages,
  '../../domain/leetcode-guidance.js': leetcodeGuidance,
  '../../domain/leetcode-problems.js': leetcodeProblems,
  '../../domain/leetcode-starred.js': leetcodeStarred,
  '../../domain/practice-attachments.js': { DOCUMENT_LIMITS },
  '../shared/hooks.js': {}, '../shared/card-transition.js': {}, '../shared/difficulty-tags.js': { DifficultyTags: 'tags' },
  './practice-documents.js': { ResumeDocumentField: 'resume-upload', ReferenceDocumentsField: 'reference-upload' },
})

const leetcodeProps = (category) => ({
  initial: { mode: 'leetcode', config: { language: 'python', guidance: 'guided', category } },
  onSubmit: () => {},
})

test('训练专题选「星标」时不会被本地题库计数判成空范围', () => {
  const fixture = componentFixture('../../src/client/features/practice-config.js', baseModules())
  const tree = all(fixture.render('PracticeConfigForm', leetcodeProps('星标')))
  const select = tree.find((node) => node.type === 'select' && node.props['aria-label'] === '选择训练专题')
  const option = select.props.options.at(-1)
  assert.equal(option.value, '星标')
  assert.match(option.label, /★ 星标/)
  // 星标题数取决于用户标注，表单没有题库数据：给可提交的说明，而不是锁死按钮。
  const status = tree.find((node) => String(node.children?.[0] ?? '').includes('只从你标过星的题里出题'))
  assert.ok(status, '缺少星标范围的说明')
  const save = tree.find((node) => node.type === 'button' && node.children[0] === '保存配置')
  assert.equal(save.props.disabled, false)
})

test('旧后端没公布星标时，配置表单不提供星标选项', () => {
  const fixture = componentFixture('../../src/client/features/practice-config.js', baseModules())
  const tree = all(fixture.render('PracticeConfigForm', { ...leetcodeProps(''), starredEnabled: false }))
  const select = tree.find((node) => node.type === 'select' && node.props['aria-label'] === '选择训练专题')
  assert.equal(select.props.options.some((option) => option.value === '星标'), false)
})

test('选具体专题时仍按本地题库计数给出题数', () => {
  const fixture = componentFixture('../../src/client/features/practice-config.js', baseModules())
  const tree = all(fixture.render('PracticeConfigForm', leetcodeProps('动态规划')))
  const status = tree.find((node) => /所选范围有 \d+ 道题/.test(String(node.children?.[0] ?? '')))
  assert.ok(status, '缺少题数提示')
  const save = tree.find((node) => node.type === 'button' && node.children[0] === '保存配置')
  assert.equal(save.props.disabled, false)
})
