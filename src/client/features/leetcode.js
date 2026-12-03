import React from 'react'
import { interviewApi } from '../shared/api.js'
import { useCommand, useInterviewQuery } from '../shared/hooks.js'
import { Button, Empty, ErrorNotice, h, Loading, Markdown, Select } from '../shared/ui.js'
import { leetcodeLanguageLabel } from '../../domain/leetcode-languages.js'
import { LEETCODE_GUIDANCE_LEVELS } from '../../domain/leetcode-guidance.js'
import { isCardActive } from '../shared/card-activity.js'
import { useCardTransition } from '../shared/card-transition.js'
import { PracticeConfigForm } from './practice-config.js'
import { materialsSourceLine } from '../../application/leetcode-materials-fence.js'
import { CodeAnswerEditor } from './code-answer.js'
import { QuestionLearningPanel } from './question-learning.js'
import { QuestionSolutionPanel } from './question-solution.js'
import { DifficultyBadge, DifficultyTags } from '../shared/difficulty-tags.js'
import { leetcodeDifficultyTagsLabel } from '../../domain/leetcode-problems.js'
import { LEETCODE_STARRED_CATEGORY, matchesLeetcodeCategory } from '../../domain/leetcode-starred.js'
import { LEETCODE_PASS_LIMIT, passCounts, problemsInPass } from '../../domain/leetcode-passes.js'

function catalogProblems(catalog) {
  return catalog?.groups?.flatMap((group) => group.problems) || []
}

function catalogProblem(catalog, slug) {
  return catalogProblems(catalog).find((problem) => problem.slug === slug) || null
}

function matchesKeyword(problem, keyword) {
  if (!keyword) return true
  const haystack = `${problem.id} ${problem.title} ${problem.slug} ${problem.category}`.toLowerCase()
  return keyword.toLowerCase().split(/\s+/).filter(Boolean).every((part) => haystack.includes(part))
}

function filterProblems(problems, { keyword, difficulties = [], category }) {
  return problems
    .filter((problem) => !difficulties.length || difficulties.includes(problem.difficulty))
    .filter((problem) => matchesLeetcodeCategory(problem, category))
    .filter((problem) => matchesKeyword(problem, keyword))
}

function GuidanceBadge({ guidance }) {
  const definition = LEETCODE_GUIDANCE_LEVELS.find((item) => item.id === guidance)
  if (!definition) return null
  return h('span', { className: `di-guidance-badge is-${definition.id}`, title: definition.detail }, definition.label)
}

function CompletionButton({ problem, pending, onToggle }) {
  return h('button', {
    type: 'button',
    className: `di-lc-check${problem.completed ? ' is-complete' : ''}`,
    disabled: pending,
    'aria-pressed': problem.completed,
    'aria-label': problem.completed ? `将${problem.title}标记为未完成` : `将${problem.title}标记为完成`,
    onClick: () => onToggle(problem),
  }, problem.completed ? '✓' : '')
}

function LeetcodeStartButton({ problem, busy, disabled, onStart }) {
  return h('button', {
    type: 'button',
    className: 'di-lc-start',
    disabled: disabled || busy,
    'aria-label': `开始做${problem.title}`,
    onClick: () => onStart(problem),
  }, busy ? '准备中…' : '做这题')
}

function StarButton({ problem, pending, disabled, onMark }) {
  return h('button', {
    type: 'button',
    className: `di-lc-star${problem.starred ? ' is-starred' : ''}`,
    disabled: pending || disabled,
    'aria-pressed': problem.starred,
    title: problem.starred ? '取消星标' : '标星：这题还值得再看',
    'aria-label': problem.starred ? `取消 ${problem.title} 的星标` : `给 ${problem.title} 标星`,
    onClick: () => onMark(problem, { starred: !problem.starred }),
  }, problem.starred ? '★' : '☆')
}

function PassButton({ problem, pending, disabled, onMark }) {
  const pass = Number.isInteger(problem.pass) ? problem.pass : null
  const label = pass ? String(pass) : '＋'
  const hint = pass
    ? (pass >= LEETCODE_PASS_LIMIT ? `第 ${pass} 遍（最后一档），点击清空` : `第 ${pass} 遍，点击记为第 ${pass + 1} 遍`)
    : '记为第 1 遍'
  return h('button', {
    type: 'button',
    className: `di-lc-pass${pass ? ' is-passed' : ''}`,
    disabled: pending || disabled,
    'aria-pressed': Boolean(pass),
    title: hint,
    'aria-label': `${problem.title}：${hint}`,
    onClick: () => onMark(problem, pass ? { advance: true } : { pass: 1 }),
  }, label)
}

function CustomProblemForm({ disabled, busy, onStart }) {
  const [number, setNumber] = React.useState('')
  const [title, setTitle] = React.useState('')
  const [slug, setSlug] = React.useState('')
  const valid = Boolean(title.trim() || slug.trim())
  const submit = () => {
    if (!valid || disabled) return
    onStart({ number: number.trim(), title: title.trim(), slug: slug.trim(), custom: true })
  }
  return h('section', { className: 'di-lc-custom' },
    h('div', { className: 'di-lc-custom-head' },
      h('div', null,
        h('div', { className: 'di-lc-custom-title' }, '热题 100 里没有？直接点名一道'),
        h('div', { className: 'di-meta' }, '填写题号、题名，或者力扣的英文 slug（例如 sliding-window-maximum）。')),
    ),
    h('div', { className: 'di-lc-custom-fields' },
      h('input', { className: 'di-input', value: number, disabled, placeholder: '题号，例如 300', onChange: (event) => setNumber(event.target.value), 'aria-label': '力扣题号' }),
      h('input', { className: 'di-input', value: title, disabled, placeholder: '题名，例如 最长递增子序列', onChange: (event) => setTitle(event.target.value), 'aria-label': '力扣题名' }),
      h('input', { className: 'di-input', value: slug, disabled, placeholder: 'slug（可选）', onChange: (event) => setSlug(event.target.value), 'aria-label': '力扣题目 slug' }),
      h(Button, { tone: 'primary', disabled: disabled || !valid, busy, onClick: submit }, '开始这道题')))
}

function CatalogRow({ problem, pendingSlug, disabled = false, onToggle, onStart, onMark }) {
  return h('div', { className: `di-lc-row is-selectable${problem.completed ? ' is-complete' : ''}` },
    h(CompletionButton, { problem, pending: pendingSlug === problem.slug, onToggle }),
    h(StarButton, { problem, pending: pendingSlug === problem.slug, disabled, onMark }),
    h(PassButton, { problem, pending: pendingSlug === problem.slug, disabled, onMark }),
    h('a', { className: 'di-lc-problem-link', href: problem.url, target: '_blank', rel: 'noreferrer' },
      h('span', { className: 'di-lc-problem-id' }, problem.id),
      h('span', null, problem.title),
      h('span', { className: 'di-lc-open', 'aria-hidden': 'true' }, '↗')),
    h(DifficultyBadge, { difficulty: problem.difficulty }),
    h(LeetcodeStartButton, {
      problem,
      busy: pendingSlug === problem.slug,
      disabled: disabled || (Boolean(pendingSlug) && pendingSlug !== problem.slug),
      onStart,
    }))
}

function CatalogGroup({ group, pendingSlug, disabled = false, onToggle, onStart, onMark }) {
  const completed = group.problems.filter((problem) => problem.completed).length
  return h('section', { className: 'di-lc-group' },
    h('div', { className: 'di-lc-group-head' },
      h('h3', null, group.category),
      h('span', null, `${completed}/${group.problems.length}`)),
    h('div', { className: 'di-lc-problems' }, group.problems.map((problem) => h(CatalogRow, {
      key: problem.slug,
      problem,
      pendingSlug,
      disabled,
      onToggle,
      onStart,
      onMark,
    }))))
}

export function LeetcodeCatalog({ sessionId }) {
  const query = useInterviewQuery('leetcode-catalog', () => interviewApi.leetcodeCatalog(), [], { cache: false })
  const sessionQuery = useInterviewQuery(`lc-session:${sessionId}`, () => interviewApi.session(sessionId), [sessionId], { cache: false })
  const command = useCommand(sessionId)
  const [pendingSlug, setPendingSlug] = React.useState('')
  const [pendingProblem, setPendingProblem] = React.useState(null)
  const [keyword, setKeyword] = React.useState('')
  const [difficulties, setDifficulties] = React.useState([])
  const [category, setCategory] = React.useState('')
  const [customOpen, setCustomOpen] = React.useState(false)
  const [view, setView] = React.useState('official')
  const catalogReload = React.useRef(query.reload)
  catalogReload.current = query.reload
  // AI 点评在后台保存；题库打开时仅轮询本地进度，不请求模型。
  React.useEffect(() => {
    let stopped = false
    let timer
    const refresh = async () => {
      try { await catalogReload.current() } finally { if (!stopped) timer = setTimeout(refresh, 5000) }
    }
    timer = setTimeout(refresh, 5000)
    return () => { stopped = true; clearTimeout(timer) }
  }, [])

  if (query.loading && !query.data) return h('div', { className: 'di-lc-catalog' }, h(Loading, { label: '正在读取力扣题库…' }))
  if (query.error) return h('div', { className: 'di-lc-catalog' }, h(ErrorNotice, null, query.error))
  const catalog = query.data?.resource?.data
  if (!catalog) return null
  const session = sessionQuery.data?.resource?.data
  const activePractice = session?.selected && session.practice?.mode === 'leetcode' ? session.practice : null
  const activeLeetcode = Boolean(activePractice && activePractice.status === 'active')
  // difficulties/categories 是 0.6.0 后端才有的字段，passes 是 0.8.0 才有的：缺失说明 dsh web 仍是旧进程，新命令会被拒绝。
  const hostOutdated = !Array.isArray(catalog.difficulties) || catalog.difficulties.length === 0 || !catalog.difficultyTags || !catalog.passes
  // 遍数与星标是用户自己的标注：按遍数的统计由服务端算好，客户端只负责显示与发命令。
  const passes = catalog.passes || { total: 0, starredCount: 0, counts: [] }
  // 后端是否已经认识「星标」这个专题：它由服务端在 categories 里公布，也是「能不能当训练范围」的判据。
  // 只影响开练，不影响浏览——筛选星标是本地过滤，旧后端也能用。
  const starredSupported = (catalog.categories || []).includes(LEETCODE_STARRED_CATEGORY)
  // 0.6.0 之前建的练习只存了 language：换题会用旧配置创建新练习，必须先让用户补选引导强度。
  const needsConfig = !activeLeetcode || !activePractice.config?.guidance

  const toggle = async (problem) => {
    setPendingSlug(problem.slug)
    try {
      await command.run('leetcode.set-completion', { slug: problem.slug, completed: !problem.completed })
      await query.reload()
    } catch {
      // useCommand 已保存可展示错误。
    } finally {
      setPendingSlug('')
    }
  }
  // 星标与清单序号都是本地标记：写完只刷新题库，不结束练习，也不请求模型。
  const mark = async (problem, patch) => {
    setPendingSlug(problem.slug)
    try {
      await command.run('leetcode.set-mark', { slug: problem.slug, ...patch })
      await query.reload()
    } catch {
      // useCommand 已保存可展示错误。
    } finally {
      setPendingSlug('')
    }
  }
  const start = async (problem, selectionMode = 'random') => {
    // 旧后端不认识「星标」专题：开练会被判成非法专题，不如这里就拦住并说明原因。
    if (category === LEETCODE_STARRED_CATEGORY && !starredSupported) return
    const prepared = { ...problem, category, difficulties, selectionMode }
    if (needsConfig) {
      setPendingProblem(prepared)
      return
    }
    setPendingSlug(problem.slug || problem.title || 'training-pool')
    try {
      const payload = {
        problem: prepared, selectionMode, config: { ...activePractice.config, category, difficulties },
      }
      const result = await (problem.trainingPool ? command.run('leetcode.train', payload) : command.run('leetcode.select', payload))
      await Promise.all([query.reload(), sessionQuery.reload()])
      interviewApi.navigateWorkspace('active', { practiceId: result.resource.data.practice.id })
    } catch {
      // useCommand 已保存可展示错误。
    } finally {
      setPendingSlug('')
    }
  }
  const startWithConfig = async (payload) => {
    if (!pendingProblem) return
    try {
      const problem = { ...pendingProblem, category: payload.config.category || '', difficulties: payload.config.difficulties || [] }
      const request = { problem, config: payload.config, selectionMode: pendingProblem.selectionMode }
      const result = await (pendingProblem.trainingPool ? command.run('leetcode.train', request) : command.run('leetcode.select', request))
      setPendingProblem(null)
      await Promise.all([query.reload(), sessionQuery.reload()])
      interviewApi.navigateWorkspace('active', { practiceId: result.resource.data.practice.id })
    } catch {
      // useCommand 已保存可展示错误。
    }
  }

  if (pendingProblem) {
    return h('section', { className: 'di-lc-catalog', 'aria-label': '为指定题目创建刷力扣练习' },
      h('header', { className: 'di-lc-catalog-head' },
        h('div', { className: 'di-lc-heading' },
          h('h2', { className: 'di-lc-title' }, pendingProblem.trainingPool ? '开始专题训练' : '开始这道题'),
          h('span', { className: 'di-lc-source' }, pendingProblem.trainingPool ? `${pendingProblem.category || '全部专题'} · ${leetcodeDifficultyTagsLabel(pendingProblem.difficulties)}` : `${pendingProblem.id ? `${pendingProblem.id}. ` : ''}${pendingProblem.title}`))),
      h('div', { className: 'di-lc-catalog-config' },
        activeLeetcode
          ? h('div', { className: 'di-meta di-lc-config-note' }, '这条力扣练习是升级前创建的，只记录了编程语言；补选引导强度后会归档旧练习并开始这道题。')
          : null,
        h(PracticeConfigForm, {
          initial: { mode: 'leetcode', config: { ...(activePractice ? activePractice.config : {}), category: pendingProblem.category, difficulties: pendingProblem.difficulties } },
          busy: command.busy === 'leetcode.select' || command.busy === 'leetcode.train',
          starredEnabled: starredSupported,
          onSubmit: startWithConfig,
          onCancel: () => setPendingProblem(null),
          submitLabel: '开始练习',
        })),
      h(ErrorNotice, null, command.error))
  }

  const problems = catalogProblems(catalog)
  const eligible = filterProblems(problems, { keyword: '', difficulties, category })
  const counts = Object.fromEntries(['easy', 'medium', 'hard'].map((id) => [id, problems.filter((problem) => matchesLeetcodeCategory(problem, category) && problem.difficulty === id).length]))
  const filtered = filterProblems(problems, { keyword, difficulties, category })
  // 按遍数看时，每个「第 N 遍」是一条分组；分组头自带这一遍的题目数，就是按遍数统计。
  const filteredPasses = passCounts(filtered)
  const visibleGroups = view === 'passes'
    ? filteredPasses.map(({ pass }) => ({ category: `第 ${pass} 遍`, problems: problemsInPass(filtered, pass) }))
    : catalog.groups
      .map((group) => ({ ...group, problems: group.problems.filter((problem) => filtered.includes(problem)) }))
      .filter((group) => group.problems.length > 0)
  const progress = catalog.total ? Math.round((catalog.completedCount / catalog.total) * 100) : 0
  const filtering = Boolean(keyword.trim() || difficulties.length || category)
  const passActionable = !hostOutdated
  const passStats = passes.counts.map(({ pass, count }) => `第 ${pass} 遍 ${count}`).join(' · ')
  const starredOnly = category === LEETCODE_STARRED_CATEGORY
  // 星标专题由服务端公布在 categories 末尾；下拉宽度有限，标签保持短，避免换行把工具栏撑高。
  const categoryOptions = [
    { value: '', label: '全部专题' },
    ...(catalog.categories || []).map((item) => ({
      value: item,
      label: item === LEETCODE_STARRED_CATEGORY ? `★ ${item}` : item,
    })),
  ]
  // 旧后端还没公布「星标」时（芯片可以先把 category 切过去），补一个当前值，避免下拉显示成未选中。
  if (category && !categoryOptions.some((option) => option.value === category)) {
    categoryOptions.push({ value: category, label: category === LEETCODE_STARRED_CATEGORY ? `★ ${category}` : category })
  }
  const emptyState = () => {
    if (view === 'passes') {
      if (passes.total === 0) return h(Empty, { title: '还没有标注遍数', detail: '点题目左侧的 ＋ 记为第 1 遍，之后每点一次数字就进到下一遍。' })
      return h(Empty, { title: '这些遍数里没有匹配的题目', detail: '清空搜索、难度、专题条件，或者切回「全部专题」再看。' })
    }
    if (starredOnly) return h(Empty, { title: '还没有星标题目', detail: '点题目左侧的 ☆ 把重点题标起来，「星标」专题会自动收集它们。' })
    return h(Empty, { title: '没有匹配的题目', detail: '换个关键字，或者用「自定义题目」点名一道热题 100 之外的题。' })
  }
  // 星标能筛选但还不能开练：旧后端不认识这个专题，开练会被判成非法专题。
  const starredBlocked = starredOnly && !starredSupported
  const blocked = hostOutdated || starredBlocked

  return h('section', { className: 'di-lc-catalog', 'aria-label': '力扣题库' },
    h('header', { className: 'di-lc-catalog-head' },
      h('div', { className: 'di-lc-heading' },
        h('h2', { className: 'di-lc-title' }, '题库'),
        h('a', { className: 'di-lc-source', href: catalog.source.url, target: '_blank', rel: 'noreferrer' }, '热题 100 · 官方题单 ↗')),
      h('div', { className: 'di-lc-catalog-summary' },
        h('span', { className: 'di-lc-progress-label' }, '完成进度'),
        h('div', { className: 'di-lc-progress-copy' },
          h('span', { className: 'di-lc-progress-value' }, catalog.completedCount),
          h('span', null, `/ ${catalog.total}`)),
        h('div', { className: 'di-lc-progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': catalog.total, 'aria-valuenow': catalog.completedCount },
          h('i', { style: { width: `${progress}%` } })))),
    h('div', { className: 'di-lc-toolbar' },
      h('input', {
        className: 'di-input di-lc-search',
        value: keyword,
        placeholder: '搜题号、题名或题型，例如 33 / 二分 / two-sum',
        'aria-label': '搜索力扣题目',
        onChange: (event) => setKeyword(event.target.value),
      }),
      h(Select, {
        className: 'di-lc-filter-select',
        value: category,
        options: categoryOptions,
        onChange: setCategory,
        'aria-label': '按题型筛选',
      }),
      h(Button, { onClick: () => setCustomOpen((value) => !value), disabled: hostOutdated }, customOpen ? '收起自定义' : '自定义题目')),
    // 遍数与星标是两种不同的标注：遍数回答「这题刷到第几遍」，星标回答「哪些题还要再看」。
    // 「★ 只看星标」是专题下拉里「星标」的快捷入口，两者共用同一个 category，不会出现两套口径。
    h('div', { className: 'di-lc-toolbar di-lc-marks' },
      h('button', {
        type: 'button',
        className: `di-lc-chip${view === 'passes' ? ' is-on' : ''}`,
        'aria-pressed': view === 'passes',
        title: view === 'passes' ? '回到官方题单分组' : '按第几遍分组成，每遍一组',
        onClick: () => setView((value) => (value === 'passes' ? 'official' : 'passes')),
      }, '按遍数看', h('span', { className: 'di-lc-chip-count' }, passes.total)),
      h('button', {
        type: 'button',
        className: `di-lc-chip${starredOnly ? ' is-on' : ''}`,
        'aria-pressed': starredOnly,
        title: starredOnly ? '回到全部专题' : '只看我标过星的题（等同专题选「星标」）',
        onClick: () => setCategory((value) => (value === LEETCODE_STARRED_CATEGORY ? '' : LEETCODE_STARRED_CATEGORY)),
      }, '★ 只看星标', h('span', { className: 'di-lc-chip-count' }, passes.starredCount))),
    h('div', { className: 'di-meta di-lc-pass-stats' }, passes.total
      ? `已标注 ${passes.total} 题：${passStats}`
      : passes.starredCount
        ? `还没有标注遍数；已标星 ${passes.starredCount} 题，点题目左侧的 ＋ 记为第 1 遍。`
        : '还没有标注遍数：点题目左侧的 ＋ 记为第 1 遍。'),
    hostOutdated
      ? h('div', { className: 'di-notice' }, '检测到插件后端仍是旧版本：搜索选题、提示阶梯和材料卡需要重启 dsh web 后生效。')
      : null,
    starredBlocked
      ? h('div', { className: 'di-notice' }, '「星标」当前只能筛选：后端还不认识这个专题，开练会被拒绝。重启 dsh web 后就能直接按星标开练。')
      : null,
    customOpen
      ? h(CustomProblemForm, { disabled: blocked || command.busy === 'leetcode.select', busy: false, onStart: start })
      : null,
    h(DifficultyTags, { value: difficulties, onChange: setDifficulties, counts, label: '按难度筛选', disabled: hostOutdated || Boolean(command.busy) }),
    h('div', { className: 'di-training-catalog-actions' },
      h('span', { className: 'di-meta', role: 'status' }, `${category || '全部专题'} · ${leetcodeDifficultyTagsLabel(difficulties)} · ${eligible.length} 道题`),
      h(Button, { tone: 'primary', disabled: blocked || !sessionId || !eligible.length || Boolean(command.busy), onClick: () => start({ trainingPool: true }, 'ordered') }, '按专题顺序训练'),
      h(Button, { disabled: blocked || !sessionId || !eligible.length || Boolean(command.busy), onClick: () => start({ trainingPool: true }, 'random') }, '随机训练')),
    h('div', { className: 'di-lc-toolbar-note' },
      h('span', { className: 'di-meta' }, filtering
        ? `筛选出 ${filtered.length} 道题${view === 'passes' ? `，已标注 ${filteredPasses.reduce((sum, item) => sum + item.count, 0)} 道` : ''}`
        : '点「做这题」会为这道题单独新建一条练习（以题名命名）并跳到「进行中」，不会向对话发消息；「按专题顺序/随机」会先结束当前这条练习、再新建一条继续。')),
    h('div', { className: 'di-meta di-lc-toolbar-note' }, '提交代码、收到 AI 点评，或结束已有作答的练习后自动打勾；勾选表示练习过，可手动调整。'),
    h('div', { className: 'di-meta di-lc-toolbar-note' }, passActionable
      ? `点 ☆ 标星；点题目左侧的 ＋ 记为第 1 遍，再点数字进到第 2 遍、第 3 遍……到第 ${LEETCODE_PASS_LIMIT} 遍再点就清空。`
      : '遍数与星标需要重启 dsh web 后才能保存。'),
    h(ErrorNotice, null, command.error),
    !visibleGroups.length
      ? emptyState()
      : h('div', { className: 'di-lc-groups' }, visibleGroups.map((group) => h(CatalogGroup, {
        key: group.category,
        group,
        pendingSlug,
        disabled: blocked,
        onToggle: toggle,
        onStart: start,
        onMark: mark,
      }))))
}

function MaterialsBlock({ question }) {
  const materials = question.materials
  if (!materials) return null
  const revealed = question.hintTotal ? Math.min(question.hintLevel || 0, question.hintTotal) : 0
  return h('div', { className: 'di-lc-materials' },
    h('div', { className: 'di-lc-material-block' },
      h('div', { className: 'di-lc-material-label' }, '题意'),
      h(Markdown, null, materials.statement)),
    materials.examples?.length ? h('div', { className: 'di-lc-material-block' },
      h('div', { className: 'di-lc-material-label' }, '示例'),
      h('div', { className: 'di-lc-examples' }, materials.examples.map((example, index) => h('div', { className: 'di-lc-example', key: index },
        h('div', null, h('span', null, '输入'), h('code', null, example.input)),
        h('div', null, h('span', null, '输出'), h('code', null, example.output)),
        example.note ? h('div', null, h('span', null, '说明'), h('span', null, example.note)) : null)))) : null,
    materials.constraints?.length ? h('div', { className: 'di-lc-material-block' },
      h('div', { className: 'di-lc-material-label' }, '数据范围'),
      h('ul', { className: 'di-lc-chips' }, materials.constraints.map((item, index) => h('li', { key: index }, h('code', null, item))))) : null,
    materials.knowledge?.length ? h('div', { className: 'di-lc-material-block' },
      h('div', { className: 'di-lc-material-label' }, '前置知识'),
      materials.knowledge.map((item) => h('div', { className: 'di-lc-knowledge', key: item.title },
        h('div', { className: 'di-lc-knowledge-title' }, item.title),
        h(Markdown, null, item.detail)))) : null,
    materials.hints?.length ? h('div', { className: 'di-lc-material-block' },
      h('div', { className: 'di-lc-material-label' }, `提示阶梯 ${revealed}/${materials.hints.length}`),
      h('ol', { className: 'di-lc-hints' }, materials.hints.map((hint, index) => h('li', {
        key: index,
        className: index < revealed ? 'is-revealed' : 'is-locked',
      }, index < revealed ? h(Markdown, null, hint) : '未解锁，点「提示」逐步打开')))) : null,
    materials.pitfalls?.length ? h('div', { className: 'di-lc-material-block' },
      h('div', { className: 'di-lc-material-label' }, '常见误区'),
      h('ul', null, materials.pitfalls.map((item, index) => h('li', { key: index }, item)))) : null,
    materials.related?.length ? h('div', { className: 'di-lc-material-block' },
      h('div', { className: 'di-lc-material-label' }, '相似题'),
      h('ul', { className: 'di-lc-related' }, materials.related.map((item) => h('li', { key: `${item.id}-${item.title}` },
        h('a', { className: 'di-link', href: item.url, target: '_blank', rel: 'noreferrer' }, `${item.id ? `${item.id}. ` : ''}${item.title}`))))) : null,
    materialsSourceLine(materials.source)
      ? h('div', { className: 'di-lc-material-source' }, materialsSourceLine(materials.source))
      : null)
}

function ProblemPicker({ catalog, busy, consumedBy, onPick, onClose, initialCategory = '', initialDifficulties = [] }) {
  const [keyword, setKeyword] = React.useState('')
  const [category, setCategory] = React.useState(initialCategory)
  const [difficulties, setDifficulties] = React.useState(initialDifficulties)
  const problems = filterProblems(catalogProblems(catalog), { keyword, difficulties, category })
  const eligible = filterProblems(catalogProblems(catalog), { keyword: '', difficulties, category })
  const visible = problems.slice(0, 8)
  return h('section', { className: 'di-lc-picker', 'aria-label': '换一道题' },
    h('div', { className: 'di-lc-toolbar' },
      h('input', {
        className: 'di-input di-lc-search',
        value: keyword,
        placeholder: '搜题号、题名或题型',
        'aria-label': '搜索要做的题目',
        onChange: (event) => setKeyword(event.target.value),
      }),
      h(Select, { className: 'di-lc-filter-select', value: category, options: [{ value: '', label: '全部专题' }, ...(catalog?.categories || []).map((name) => ({ value: name, label: name }))], onChange: setCategory, disabled: busy, 'aria-label': '选择下一题专题' }),
      h(Button, { disabled: busy, onClick: onClose }, '收起')),
    h(DifficultyTags, { value: difficulties, onChange: setDifficulties, disabled: busy, label: '选择下一题难度标签' }),
    visible.length
      ? h('div', { className: 'di-lc-picker-list' }, visible.map((problem) => h('button', {
        type: 'button',
        className: 'di-lc-picker-row',
        key: problem.slug,
        disabled: busy,
        onClick: () => onPick({ slug: problem.slug, category, difficulties }),
      },
      h('span', { className: 'di-lc-problem-id' }, problem.id),
      h('span', { className: 'di-lc-picker-title' }, problem.title),
      h(DifficultyBadge, { difficulty: problem.difficulty }))))
      : h('div', { className: 'di-empty' }, h('div', { className: 'di-empty-title' }, '没有匹配的题目')),
    h('div', { className: 'di-lc-picker-foot' },
      h(Button, {
        disabled: busy || !eligible.length,
        onClick: () => onPick({ category, difficulties, selectionMode: 'ordered' }),
      }, consumedBy === 'question.next' ? '已出下一题' : '按专题顺序下一道'),
      h(Button, { disabled: busy || !eligible.length, onClick: () => onPick({ category, difficulties, selectionMode: 'random' }) }, '随机下一道'),
      problems.length > visible.length ? h('span', { className: 'di-meta' }, `还有 ${problems.length - visible.length} 道题，继续输入缩小范围`) : null))
}

function LeetcodeQuestionCard({
  sessionId, artifact, question, catalog, language, active, command, transition,
  onRun, onNext, onExplain, onHint, onGenerateMaterials, pendingMaterials, trainingConfig,
}) {
  const problem = question.leetcode
  const materials = question.materials
  const saved = catalogProblem(catalog, problem.slug)
  const completed = saved?.completed === true
  const hintTotal = question.hintTotal || 0
  const hintLevel = question.hintLevel || 0
  const [showMaterials, setShowMaterials] = React.useState(false)
  const [pickerOpen, setPickerOpen] = React.useState(false)
  return h('article', { className: `di-card di-lc-problem-card${active ? ' is-active' : ' is-history'}`, 'aria-label': active ? '当前力扣题目' : '历史力扣题目' },
    h('div', { className: 'di-lc-problem-main' },
      h('div', { className: 'di-lc-problem-title' }, problem.id ? h('span', null, problem.id) : null, problem.title),
      h('div', { className: 'di-lc-problem-meta' },
        h('span', null, problem.category),
        h(DifficultyBadge, { difficulty: problem.difficulty, custom: Boolean(problem.custom) }),
        language ? h('span', null, leetcodeLanguageLabel(language)) : null,
        h(GuidanceBadge, { guidance: question.guidance }),
        problem.slug ? h('span', { className: completed ? 'is-complete' : '' }, completed ? '已完成' : '未完成') : null)),
    h('div', { className: 'di-lc-problem-actions' },
      h('a', { className: 'di-button is-primary', href: problem.url, target: '_blank', rel: 'noreferrer' }, '打开题目 ↗'),
      active ? h(React.Fragment, null,
        materials && hintTotal
          ? h(Button, {
            disabled: transition.locked || pendingMaterials || hintLevel >= hintTotal,
            busy: command.busy === 'question.hint',
            onClick: () => onHint(),
          }, hintLevel >= hintTotal ? `提示已用完 ${hintTotal}/${hintTotal}` : `提示 ${hintLevel}/${hintTotal}`)
          : h(Button, {
            disabled: transition.locked || pendingMaterials,
            busy: command.busy === 'question.materials' || pendingMaterials,
            onClick: () => onGenerateMaterials(),
          }, pendingMaterials ? '正在生成材料…' : '生成题目材料'),
        !question.explanation ? h(Button, {
          disabled: transition.locked,
          busy: command.busy === 'question.reveal',
          onClick: () => onExplain(question),
        }, '看答案') : null,
        h(Button, { disabled: transition.locked, onClick: () => setPickerOpen((value) => !value) }, pickerOpen ? '收起选题' : '换一题'),
        problem.slug ? h(Button, {
          disabled: transition.locked,
          busy: command.busy === 'leetcode.set-completion',
          onClick: () => onRun('leetcode.set-completion', { slug: problem.slug, completed: !completed }),
        }, completed ? '标记未完成' : '标记完成') : null) : null),
    materials ? h('div', { className: 'di-lc-material-actions' },
      h(Button, { onClick: () => setShowMaterials((value) => !value) }, showMaterials ? '收起题目材料' : '查看题目材料'),
      h('span', { className: 'di-meta' }, '材料同时以 dsh-ui 卡片展示在对话里')) : null,
    pickerOpen && active
      ? h(ProblemPicker, {
        catalog,
        busy: transition.locked || command.busy === 'question.next',
        consumedBy: transition.consumedBy,
        onPick: (selection) => onNext(selection),
        onClose: () => setPickerOpen(false),
        initialCategory: trainingConfig?.category || '', initialDifficulties: trainingConfig?.difficulties || [],
      })
      : null,
    active && pendingMaterials
      ? h('div', { className: 'di-notice' }, '正在生成题目材料与提示阶梯，完成后会自动出现在这里。')
      : null,
    active ? h(ErrorNotice, null, command.error) : null,
    h(QuestionLearningPanel, { key: `learning:${question.id}`, sessionId, practiceId: artifact.practiceId, question }),
    h(QuestionSolutionPanel, { key: `solution:${question.id}`, sessionId, practiceId: artifact.practiceId, question, canGenerate: active }),
    active || question.attempts?.length ? h(CodeAnswerEditor, {
      key: question.id, sessionId, question, artifact, language, disabled: transition.locked,
    }) : null,
    showMaterials && materials ? h('section', { className: 'di-section di-lc-material-section', 'aria-label': '题目材料' }, h(MaterialsBlock, { question })) : null)
}

export function LeetcodeProblemCard({ sessionId, initialQuestion = null, artifact, language = '', resourceRevision = 0, onRefresh = null }) {
  const sessionQuery = useInterviewQuery(`session:${sessionId}:${artifact.presentationId}`, () => interviewApi.session(sessionId), [sessionId, artifact.presentationId, resourceRevision], { version: resourceRevision, cache: false })
  const catalogQuery = useInterviewQuery('leetcode-catalog-current', () => interviewApi.leetcodeCatalog(), [], { cache: false })
  const command = useCommand(sessionId)
  const session = sessionQuery.data?.resource?.data
  const current = initialQuestion
  const [pendingMaterials, setPendingMaterials] = React.useState(false)
  const [pollTick, setPollTick] = React.useState(0)
  const refreshRef = React.useRef(null)
  const artifactActive = isCardActive(session, artifact)
  const transition = useCardTransition(command.run, artifact, !artifactActive)
  refreshRef.current = () => {
    onRefresh?.()
    sessionQuery.reload()
  }

  React.useEffect(() => {
    setPendingMaterials(false)
    setPollTick(0)
  }, [current?.id])

  React.useEffect(() => {
    if (pendingMaterials && current?.materials) setPendingMaterials(false)
  }, [pendingMaterials, current?.materials])

  // 材料由模型异步生成：这里做有限次轮询，生成完成后卡片自动补上提示阶梯与材料。
  React.useEffect(() => {
    if (!pendingMaterials || current?.materials || pollTick >= 8) return undefined
    const timer = setTimeout(() => {
      refreshRef.current?.()
      setPollTick((value) => value + 1)
    }, 2500)
    return () => clearTimeout(timer)
  }, [pendingMaterials, current?.materials, pollTick])

  if (sessionQuery.loading && !current) return h('div', { className: 'di-card' }, h(Loading))
  if (!current?.leetcode) return null

  const run = async (name, payload) => {
    try {
      const result = await command.run(name, payload)
      await Promise.all([sessionQuery.reload(), catalogQuery.reload(), Promise.resolve(onRefresh?.())])
      return result
    } catch {
      // useCommand 已保存可展示错误。
      return null
    }
  }

  const explain = async () => {
    if (current.explanation) return
    await transition.run('question.reveal')
  }

  const next = (selection = null) => transition.run('question.next', selection || {})

  const hint = async () => {
    const result = await run('question.hint', { questionId: current.id })
    if (result?.resource?.kind === 'materials-pending') {
      setPollTick(0)
      setPendingMaterials(true)
    }
  }

  const generateMaterials = async () => {
    const result = await run('question.materials', { questionId: current.id })
    if (result?.resource?.kind === 'materials-pending') {
      setPollTick(0)
      setPendingMaterials(true)
    }
  }

  const catalog = catalogQuery.data?.resource?.data
  const active = artifactActive
  return h(LeetcodeQuestionCard, {
    sessionId,
    artifact,
    question: { ...current, guidance: session?.practice?.config?.guidance || null },
    catalog,
    language: language || session?.practice?.config?.language,
    active,
    command,
    transition,
    onRun: run,
    onNext: next,
    onExplain: explain,
    onHint: hint,
    onGenerateMaterials: generateMaterials,
    pendingMaterials,
    trainingConfig: session?.practice?.config,
  })
}
