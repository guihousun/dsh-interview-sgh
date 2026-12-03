import React from 'react'
import { PracticeCurrent, PracticeLibrary } from './practice-library.js'
import { LeetcodeCatalog } from './leetcode.js'
import { interviewApi } from '../shared/api.js'
import { useCommand } from '../shared/hooks.js'
import { useInterviewQuery } from '../shared/hooks.js'
import { h, Icon } from '../shared/ui.js'
import { currentInterviewSession } from '../shared/current-session.js'

const WORKSPACE_TABS = Object.freeze([
  { id: 'current', label: '进行中', icon: 'clock' },
  { id: 'active', label: '练习', icon: 'grid' },
  { id: 'leetcode', label: '题库', icon: 'flame' },
])

function WorkspaceContent({ tab, sessionId, practiceId, currentPracticeId, onOpenPractice, boundPracticeId, onBind, onUnbind, preview, onAdvanced }) {
  if (tab === 'current') return h(PracticeCurrent, { practiceId: currentPracticeId, sessionId, boundPracticeId, onBind, onUnbind, preview, onAdvanced })
  if (tab === 'active') return h(PracticeLibrary, {
    sessionId, initialPracticeId: practiceId, statusScope: 'active', title: '练习', allowCreate: true, onOpenPractice,
  })
  if (tab === 'leetcode') return h(LeetcodeCatalog, { sessionId })
  return null
}

const INSTALL_HINT = [
  '面试训练需要 dsh-better-sidebar 插件才能使用。',
  '',
  '安装方式：',
  '· 插件市场搜索 dsh-better-sidebar 安装，然后重启 DSH；',
  '· 或命令行：dsh plugin --profile <你的 profile> add dsh-better-sidebar',
  '',
  '装好后「面试训练」会出现在右侧栏的面板列表里。',
].join('\n')

// 缺少 better-sidebar 时的提示入口：只告诉用户怎么装，不提供降级界面。
export function MissingDependencyEntry({ wide = true }) {
  return h('button', {
    type: 'button',
    className: 'di-workspace-entry',
    title: '需要安装 dsh-better-sidebar',
    'aria-label': '面试训练需要安装 dsh-better-sidebar',
    onClick: () => { try { window.alert(INSTALL_HINT) } catch {} },
  }, h(Icon, { name: 'alert', size: wide ? 16 : 18 }), wide ? h('span', null, '面试训练 · 需装 better-sidebar') : null)
}

export function WorkspaceSidebarEntry({ wide = true, useSessions }) {
  const sessionId = useSessions(currentInterviewSession)
  return h(WorkspaceDock, { sessionId, wide })
}

export function WorkspaceDock({ sessionId, wide = true }) {
  const [open, setOpen] = React.useState(false)
  const [tab, setTab] = React.useState('current')
  const [notice, setNotice] = React.useState('')
  const [practiceId, setPracticeId] = React.useState(null)
  const closeButtonRef = React.useRef(null)
  const activeQuery = useInterviewQuery(
    `workspace-active-count:${open}`,
    () => interviewApi.practices({ status: 'active' }),
    [open],
    { cache: false },
  )
  const activeCount = activeQuery.data?.resource?.data?.length || 0

  React.useEffect(() => {
    let timer = null
    const unsubscribe = interviewApi.subscribeNotifications((message) => {
      if (timer) clearTimeout(timer)
      setNotice(message)
      timer = setTimeout(() => setNotice(''), 2600)
    })
    return () => {
      if (timer) clearTimeout(timer)
      unsubscribe()
    }
  }, [])

  React.useEffect(() => interviewApi.subscribeWorkspaceNavigation((nextTab, context) => {
    if (WORKSPACE_TABS.some((item) => item.id === nextTab)) setTab(nextTab)
    setPracticeId(context?.practiceId || null)
    setOpen(true)
  }), [])

  React.useEffect(() => {
    if (!open) return undefined
    closeButtonRef.current?.focus()
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [open])

  return h(React.Fragment, null,
    h('button', {
      type: 'button',
      className: `di-workspace-entry${wide ? '' : ' is-rail'}${open ? ' is-open' : ''}`,
      title: wide ? undefined : '面试训练',
      'aria-label': '面试训练',
      'aria-haspopup': 'dialog',
      'aria-expanded': open,
      'aria-controls': 'di-interview-workspace',
      onClick: () => setOpen(true),
    }, h(Icon, { name: 'grid', size: wide ? 16 : 18 }), wide ? h('span', { className: 'di-workspace-entry-label' }, '面试训练') : null,
    wide && activeCount > 0 ? h('span', { className: 'di-workspace-entry-count' }, activeCount) : null),
    open ? h('div', {
      className: 'di-workspace-backdrop',
      onMouseDown: (event) => {
        if (event.target === event.currentTarget) setOpen(false)
      },
    },
      h('section', {
        id: 'di-interview-workspace',
        className: 'di-workspace-panel',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': '练习工作台',
      },
      h('header', { className: 'di-workspace-head' },
        h('div', { className: 'di-workspace-brand' },
          h('span', { className: 'di-workspace-brand-icon', 'aria-hidden': 'true' }, h(Icon, { name: 'grid', size: 18 })),
          h('h2', null, '练习工作台')),
        h('button', { ref: closeButtonRef, type: 'button', onClick: () => setOpen(false), 'aria-label': '关闭练习工作台' }, h(Icon, { name: 'close', size: 20 }))),
      h('div', { className: 'di-workspace-layout' },
        h('nav', { className: 'di-workspace-tabs', 'aria-label': '工作台视图' }, WORKSPACE_TABS.map((item) => h('button', {
          type: 'button',
          key: item.id,
          className: tab === item.id ? 'is-active' : '',
          'aria-current': tab === item.id ? 'page' : undefined,
          onClick: () => setTab(item.id),
        }, h(Icon, { name: item.icon, size: 16 }), h('span', null, item.label),
        item.id === 'active' && activeCount > 0 ? h('span', { className: 'di-workspace-count' }, activeCount) : null))),
        h('main', { className: `di-workspace-content is-${tab}` }, h(WorkspaceContent, { tab, sessionId, practiceId }))))
      ) : null,
    notice ? h('div', { className: 'di-local-toast', role: 'status' }, notice) : null)
}

/**
 * 右侧栏内的常驻版本：没有遮罩、没有关闭按钮，由 better-sidebar 的页签容器承载。
 * 只复用 WorkspaceContent 与页签定义，布局改成顶部横向页签，适配窄栏。
 */
export function WorkspacePanel({ sessionId }) {
  const tabState = React.useState('current')
  const tab = tabState[0]
  const setTab = tabState[1]
  const currentState = React.useState(null)
  const currentPracticeId = currentState[0]
  const setCurrentPracticeId = currentState[1]
  const previewState = React.useState(null)
  const preview = previewState[0]
  const setPreview = previewState[1]
  const bindState = React.useState(null)
  const boundPracticeId = bindState[0]
  const setBoundPracticeId = bindState[1]
  const command = useCommand(sessionId)
  const run = (name, payload) => command.run(name, payload).catch(() => null)
  const noticeState = React.useState(null)
  const notice = noticeState[0]
  const setNotice = noticeState[1]
  const flash = (text, tone) => setNotice({ text, tone })
  React.useEffect(() => {
    if (!notice) return undefined
    const timer = setTimeout(() => setNotice(null), 4000)
    return () => clearTimeout(timer)
  }, [notice])

  // 绑定状态以会话为准，面板自己不做真相。
  const refreshBinding = React.useCallback(() => {
    interviewApi.session(sessionId).then((result) => {
      const context = result && result.resource && result.resource.data
      setBoundPracticeId(context && context.selected ? context.practice.id : null)
    }).catch(() => {})
  }, [sessionId])
  React.useEffect(() => { refreshBinding() }, [refreshBinding])

  // 「下一题」直接带回新的练习详情：立刻渲染，不再回查接口。
  const advancePractice = (next) => {
    if (!next || !next.practice || !next.practice.id) return
    setPreview(next)
    setCurrentPracticeId(next.practice.id)
    setTab('current')
    refreshBinding()
  }

  const bindPractice = async (practiceId) => {
    try {
      await command.run('session.select', { practiceId })
      setBoundPracticeId(practiceId)
      setCurrentPracticeId(practiceId)
      setTab('current')
      flash('已把这条练习绑定到当前会话', 'ok')
    } catch (error) {
      flash('绑定失败：' + ((error && error.message) || error), 'error')
    }
  }
  const unbindPractice = async () => {
    try {
      await command.run('session.unbind', {})
      setBoundPracticeId(null)
      flash('已解除当前会话的练习绑定', 'ok')
    } catch (error) {
      flash('解绑失败：' + ((error && error.message) || error), 'error')
    }
  }
  // 列表里点一条练习：切到「进行中」并展示它的详情，而不是在列表下方展开。
  const openPractice = (practice) => {
    setPreview(null)
    setCurrentPracticeId(practice.id)
    setTab('current')
  }

  // 「做这题」「下一道」等动作会发导航事件（tab=active + practiceId），
  // 右侧栏这版需要自己订阅，否则后端切了练习、界面停在原地。
  React.useEffect(() => interviewApi.subscribeWorkspaceNavigation((nextTab, context) => {
    if (nextTab === 'active') {
      if (context && context.practiceId) setCurrentPracticeId(context.practiceId)
      setTab('current')
      return
    }
    if (WORKSPACE_TABS.some((item) => item.id === nextTab)) setTab(nextTab)
  }), [])

  return h('div', { className: 'di-workspace-inline' },
    h('div', { className: 'di-workspace-inline-tabs', role: 'tablist' },
      WORKSPACE_TABS.map((item) => h('button', {
        key: item.id,
        type: 'button',
        role: 'tab',
        'aria-selected': tab === item.id,
        className: tab === item.id ? 'is-active' : '',
        onClick: () => setTab(item.id),
      }, h(Icon, { name: item.icon, size: 14 }), h('span', null, item.label)))),
    h('div', { className: 'di-workspace-inline-body' },
      h(WorkspaceContent, { tab, sessionId, practiceId: null, currentPracticeId, onOpenPractice: openPractice, boundPracticeId, onBind: bindPractice, onUnbind: unbindPractice, preview, onAdvanced: advancePractice })))
}
