import React from 'react'
import {
  CompactResultCard,
  PracticeSummaryCard,
  QuestionResourceCard,
  ReviewResourceCard,
  ToolErrorCard,
} from './features/live-interview.js'
import { InsightsCard, PracticeLibrary } from './features/practice-library.js'
import { PracticeSetupCard } from './features/practice-config.js'
import { TimelinePanel } from './features/timeline.js'
import { LeetcodeCatalog } from './features/leetcode.js'
import { MissingDependencyEntry, WorkspacePanel, WorkspaceSidebarEntry } from './features/workspace-dock.js'
import { INTERVIEW_TOOL_NAMES } from '../protocol/interview-tool-names.js'
import { installStyles } from './shared/styles.js'
import { h, parseInteractionResult, toolCallState, toolErrorAudience, toolErrorMessage } from './shared/ui.js'

export const name = 'dsh-interview'
export const inject = ['slots']

export function resolveToolView(toolName, block) {
  const state = toolCallState(block)
  if (state === 'running') return { kind: 'hidden' }
  if (state === 'error' && toolErrorAudience(block) === 'agent') return { kind: 'hidden' }
  if (state === 'error') return { kind: 'error', message: toolErrorMessage(block) }
  const result = parseInteractionResult(block)
  if (!result || result.error?.audience === 'agent' || !result.artifact) return { kind: 'hidden' }
  return { ...result.artifact, revision: result.revision, toolName }
}

function ToolResourceView({ toolName, sessionId, block }) {
  const view = resolveToolView(toolName, block)
  switch (view.kind) {
    case 'error': return h(ToolErrorCard, { message: view.message })
    case 'practice-setup': return h(PracticeSetupCard, { key: view.presentationId, sessionId })
    case 'question': return h(QuestionResourceCard, { key: view.presentationId, artifact: view, revision: view.revision, sessionId })
    case 'review': return h(ReviewResourceCard, { key: view.presentationId, artifact: view, revision: view.revision, sessionId })
    case 'library': return h(PracticeLibrary, { sessionId, initialPracticeId: view.practiceId })
    case 'insights': return h(InsightsCard)
    case 'leetcode-catalog': return h(LeetcodeCatalog, { sessionId })
    case 'deleted': return h(CompactResultCard, { title: '练习已删除', detail: '档案和对应会话游标已经清理。' })
    case 'exported': return h(CompactResultCard, { title: 'Markdown 已生成', detail: '打开练习档案可以下载本次导出。' })
    case 'finished': return h(PracticeSummaryCard, { artifact: view, revision: view.revision })
    default: return null
  }
}

export function apply(ctx) {
  installStyles()
  const slots = ctx.get('slots')
  if (!slots) return

  for (const toolName of INTERVIEW_TOOL_NAMES) {
    slots.inject('tool.call.toolview', () => slots.register(
      { name: 'tool.call.toolview', key: toolName },
      (props) => h(ToolResourceView, { toolName, sessionId: props.sessionId, block: props.block }),
    ))
  }

  // 优先挂到右侧栏（better-sidebar 的页签），页面常驻、不遮挡会话。
  // 注意时序：better-sidebar 在本插件的 bundle 之后加载，所以不能只靠 ctx.get，
  // 要用 ctx.inject 等它的服务就绪；两个入口都指向同一个 registeredTab 状态，
  // 页签一旦注册成功，左栏底部入口就不再渲染。
  let registeredTab = false
  let attempts = 0

  // better-sidebar 的 client 半边在本插件之后加载，服务出现的时间不确定，
  // 所以用「立即试 → 短轮询 → 侧栏渲染时再试」三条路径，谁先成就谁。
  function registerRightTab() {
    if (registeredTab) return true
    try {
      const service = ctx.get('betterSidebar')
      if (service && typeof service.registerTab === 'function') {
        const dispose = service.registerTab({
          id: 'dsh-interview:workspace',
          title: '面试训练',
          description: '进行中的练习、练习档案与力扣题库',
          order: 40,
          single: true,
          component: (props) => h(WorkspacePanel, { sessionId: props && props.scope && props.scope.sessionId }),
        })
        if (typeof dispose === 'function' && typeof ctx.effect === 'function') ctx.effect(() => dispose)
        registeredTab = true
        console.info("[dsh-interview] 已注册右侧栏页签：面试训练")
        return true
      }
    } catch (error) {
      console.warn('dsh-interview: 右侧栏页签注册失败', error)
    }
    return false
  }

  function retryRegister() {
    if (registerRightTab()) return
    if (attempts >= 25) return
    attempts += 1
    setTimeout(retryRegister, 200)
  }

  retryRegister()

  // 兜底入口：首次渲染时服务一定已就绪，先尝试注册再决定自己是否需要显示。
  slots.inject('sidebar.footer.action', () => slots.register(
    { name: 'sidebar.footer.action', id: 'interview-workspace', order: 20 },
    (props) => {
      registerRightTab()
      if (registeredTab) return null
      // 强依赖：没有 better-sidebar 时不提供降级界面，只提示安装。
      return h(MissingDependencyEntry, { wide: props.wide })
    },
  ))

  slots.inject('conversation.input.dock', () => slots.register(
    { name: 'conversation.input.dock', id: 'interview-timeline', order: 25 },
    (props) => {
      const revisionSignal = typeof props.useSession === 'function'
        ? props.useSession((snapshot) => {
            const order = snapshot?.chat?.order || []
            return `${order.length}:${order.at(-1) || ''}`
          })
        : ''
      return h(TimelinePanel, { sessionId: props.sessionId, revisionSignal })
    },
  ))
}

export { ToolResourceView }
