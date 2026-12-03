import { assertModeCapability } from '../../domain/mode-capabilities.js'
import { assertDomain } from '../../domain/errors.js'
import { listLeetcodeProblems } from '../../domain/leetcode-problems.js'
import { isStarredCategory } from '../../domain/leetcode-starred.js'
import { learningHints } from '../../domain/question-learning.js'

function practiceInput(payload) {
  return { mode: payload.mode, config: payload.config }
}

// 自由选题：题号、题名、slug 是「就做这道题」，题型和难度是「按条件抽一道」。
function selectionOf(payload) {
  if (!payload) return null
  if (!payload.slug && !payload.number && !payload.title) return null
  return { slug: payload.slug, number: payload.number, title: payload.title }
}

function filtersOf(payload) {
  if (!payload) return null
  if (payload.category === undefined && !payload.difficulty && payload.difficulties === undefined) return null
  return { category: payload.category, difficulty: payload.difficulty, ...(payload.difficulties === undefined ? {} : { difficulties: payload.difficulties }) }
}

function leetcodeRequestOf(payload) {
  const source = payload?.problem || payload?.selection || payload
  return { selection: selectionOf(source), filters: filtersOf(source), ...(payload.selectionMode ? { selectionMode: payload.selectionMode } : {}) }
}

function validateLeetcodeStart(request, config = {}) {
  assertDomain(['random', 'ordered'].includes(request.selectionMode || 'random'), 'INVALID_LEETCODE_SELECTION_MODE', '请选择按专题顺序或随机出题')
  if (request.selection) return
  const filters = request.filters || {}
  const category = filters.category === undefined ? config?.category : filters.category
  // 「星标」的题数属于用户数据，这里没有进度可查；交给应用层抽题时的报错说明。
  if (isStarredCategory(category)) return
  const problems = listLeetcodeProblems({ category,
    difficulty: filters.difficulty, difficulties: filters.difficulties !== undefined ? filters.difficulties : filters.difficulty ? undefined : config?.difficulties, limit: 1 })
  assertDomain(problems.length, 'LEETCODE_PROBLEM_NOT_FOUND', '所选专题和难度没有题目，请调整训练范围')
}

function guidanceOf(practice) {
  return practice?.config?.guidance || null
}

function dispatchAgent(eventBridge, sessionId, event) {
  return eventBridge?.dispatch(sessionId, event)
}

function refreshAgentTools(eventBridge, sessionId) {
  void eventBridge?.refresh?.(sessionId)
}

async function selected(application, sessionId) {
  const result = await application.readAtomicSession(sessionId)
  const data = result.resource.data
  if (!data.selected) throw new TypeError('当前会话未选择练习')
  return { result, data, practiceId: data.practice.id, questionId: data.currentQuestionId }
}

async function consumeCard(application, sessionId, payload) {
  return application.consumeAtomicPresentation(sessionId, {
    presentationId: payload.presentationId,
    practiceId: payload.practiceId,
    questionId: payload.questionId,
    sessionRevision: payload.sessionRevision,
  })
}

export const UI_COMMANDS = Object.freeze([
  'session.start', 'session.continue', 'session.select', 'session.reopen', 'session.finish',
  'practice.update', 'question.open', 'question.focus', 'question.update', 'question.delete', 'question.next',
  'question.retry', 'question.reveal', 'question.hint', 'question.materials',
  'question.code-open', 'question.code-submit', 'question.code-review', 'question.code-review.retry', 'question.learning-hint', 'question.guidance-generate', 'question.solution-generate',
  'leetcode.select', 'leetcode.set-completion', 'leetcode.set-mark', 'library.delete', 'library.export',
  'leetcode.train', 'leetcode.practice-next',
])

export async function dispatchCommand({ application, eventBridge }, sessionId, command, payload = {}) {
  switch (command) {
    case 'session.start': {
      if (payload.mode === 'leetcode') validateLeetcodeStart(leetcodeRequestOf(payload), payload.config)
      await application.createAtomicPractice(sessionId, practiceInput(payload))
      let session = await application.readAtomicSession(sessionId)
      if (payload.mode === 'leetcode') {
        const request = leetcodeRequestOf(payload)
        const question = await application.drawAtomicLeetcode(sessionId, request)
        dispatchAgent(eventBridge, sessionId, {
          type: 'leetcode.present', practiceId: question.references.practiceId, questionId: question.references.questionId,
          mode: payload.mode, guidance: guidanceOf(session.resource.data.practice), includeModeContext: true,
        })
        session = await application.readAtomicSession(sessionId)
      } else {
        dispatchAgent(eventBridge, sessionId, {
          type: 'question.generate', practiceId: session.resource.data.practice.id, mode: session.resource.data.practice.mode,
          includeModeContext: true,
        })
      }
      return session
    }
    case 'leetcode.select': {
      // 「做这题」= 为这道题单独建一条练习，并以题名命名（旧练习保持原状，可在列表里手动结束）。
      const request = leetcodeRequestOf(payload)
      const current = (await application.readAtomicSession(sessionId)).resource.data
      const inherited = current.selected ? current.practice.config : null
      const config = {
        language: (payload.config && payload.config.language) || (inherited && inherited.language) || 'python',
        guidance: (payload.config && payload.config.guidance) || (inherited && inherited.guidance) || 'standard',
        ...(payload.config || {}),
      }
      validateLeetcodeStart(request, config)
      await application.createAtomicPractice(sessionId, { mode: 'leetcode', config })
      const question = await application.drawAtomicLeetcode(sessionId, request)
      let session = await application.readAtomicSession(sessionId)
      const practiceId = session.resource.data.practice.id
      const drawn = session.resource.data.currentQuestion || question.resource.data
      const title = (drawn && (drawn.leetcode?.title || drawn.prompt)) || null
      if (title) {
        await application.renamePractice(practiceId, title)
        session = await application.readAtomicSession(sessionId)
      }
      dispatchAgent(eventBridge, sessionId, {
        type: 'leetcode.present', practiceId, questionId: question.references.questionId,
        mode: 'leetcode', guidance: guidanceOf(session.resource.data.practice), includeModeContext: true,
      })
      refreshAgentTools(eventBridge, sessionId)
      return session
    }
    case 'leetcode.train': {
      // 「按专题顺序/随机下一道」= 在当前这条力扣练习里追加下一题，不新建、不唤起对话。
      const request = leetcodeRequestOf(payload)
      const current = (await application.readAtomicSession(sessionId)).resource.data
      const activeLeetcode = current.selected && current.practice.mode === 'leetcode' && current.practice.status === 'active'
      if (!activeLeetcode) {
        validateLeetcodeStart(request, payload.config)
        await application.createAtomicPractice(sessionId, { mode: 'leetcode', config: payload.config })
      }
      const question = activeLeetcode
        ? await application.drawNextAtomicLeetcode(sessionId, { ...request, config: payload.config || null })
        : await application.drawAtomicLeetcode(sessionId, request)
      refreshAgentTools(eventBridge, sessionId)
      return await application.readAtomicSession(sessionId)
    }
    case 'leetcode.practice-next': {
      const result = await application.advanceLeetcodePractice(sessionId, payload.practiceId, leetcodeRequestOf(payload))
      refreshAgentTools(eventBridge, sessionId)
      return result
    }
    case 'session.continue': {
      const current = await selected(application, sessionId)
      dispatchAgent(eventBridge, sessionId, {
        type: 'practice.continue', practiceId: current.practiceId, mode: current.data.practice.mode,
      })
      return current.result
    }
    case 'session.unbind':
      return application.unbindAtomicPractice(sessionId)
    case 'session.select': {
      const result = await application.bindAtomicPractice(sessionId, payload.practiceId)
      dispatchAgent(eventBridge, sessionId, {
        type: 'practice.selected', practiceId: result.resource.data.practice.id,
        mode: result.resource.data.practice.mode, guidance: guidanceOf(result.resource.data.practice), includeModeContext: true,
      })
      return result
    }
    case 'session.reopen': {
      const result = await application.reopenAtomicPractice(sessionId, payload.practiceId)
      dispatchAgent(eventBridge, sessionId, {
        type: 'practice.continue', practiceId: result.resource.data.practice.id, mode: result.resource.data.practice.mode,
        guidance: guidanceOf(result.resource.data.practice), includeModeContext: true,
      })
      return result
    }
    case 'session.finish': {
      const current = await selected(application, sessionId)
      await consumeCard(application, sessionId, payload)
      if (current.data.practice.mode === 'leetcode' || current.data.practice.mode === 'mock') {
        const result = await application.completeAtomicPractice(sessionId)
        refreshAgentTools(eventBridge, sessionId)
        return result
      }
      dispatchAgent(eventBridge, sessionId, {
        type: 'practice.summarize', practiceId: current.practiceId, mode: current.data.practice.mode,
      })
      return current.result
    }
    case 'practice.rename': {
      const result = await application.renamePractice(payload.practiceId, payload.title)
      refreshAgentTools(eventBridge, sessionId)
      return result
    }
    case 'practice.update': {
      const result = await application.updatePractice(payload.practiceId, practiceInput(payload))
      refreshAgentTools(eventBridge, sessionId)
      return result
    }
    case 'question.open':
      return application.getQuestion(payload.practiceId, payload.questionId)
    case 'question.focus': {
      await application.bindAtomicPractice(sessionId, payload.practiceId)
      const result = await application.focusAtomicQuestion(sessionId, payload.questionId)
      const session = await application.readAtomicSession(sessionId)
      dispatchAgent(eventBridge, sessionId, {
        type: 'question.show', practiceId: result.references.practiceId, questionId: result.references.questionId,
        mode: session.resource.data.practice.mode, guidance: guidanceOf(session.resource.data.practice), includeModeContext: true,
      })
      return result
    }
    case 'question.update':
      return application.updateQuestion(payload.practiceId, payload.questionId, { prompt: payload.prompt })
    case 'question.delete':
      return application.deleteQuestion(payload.practiceId, payload.questionId)
    case 'question.retry': {
      await consumeCard(application, sessionId, payload)
      const result = await application.focusAtomicQuestion(sessionId, payload.questionId)
      dispatchAgent(eventBridge, sessionId, {
        type: 'question.show', practiceId: result.references.practiceId, questionId: result.references.questionId,
      })
      return result
    }
    case 'question.learning-hint':
      return application.revealQuestionLearningHint(payload.practiceId, payload.questionId)
    case 'question.guidance-generate':
      return application.generateQuestionGuidance(sessionId, payload, (event) => dispatchAgent(eventBridge, sessionId, event))
    case 'question.solution-generate': {
      return application.generateQuestionSolution(sessionId, payload, (event) => dispatchAgent(eventBridge, sessionId, event))
    }
    case 'question.code-open': {
      const practice = await application.getPractice(payload.practiceId)
      if (practice.resource.data.status !== 'active') throw new TypeError('请先重新打开这条练习，再写代码')
      if (!practice.resource.data.questions.some((item) => item.id === payload.questionId)) throw new TypeError('找不到题目')
      await application.bindAtomicPractice(sessionId, payload.practiceId)
      await application.focusAtomicQuestion(sessionId, payload.questionId)
      refreshAgentTools(eventBridge, sessionId)
      return application.readAtomicSession(sessionId)
    }
    case 'question.code-submit': {
      const result = await application.submitAtomicCodeAnswer(sessionId, payload, { markCompleted: true })
      refreshAgentTools(eventBridge, sessionId)
      return { ...result, savedOnly: true, analysisQueued: false }
    }
    case 'question.code-review': {
      const current = await selected(application, sessionId)
      const result = await application.submitAtomicCodeAnswer(sessionId, payload)
      const reference = await application.prepareCodeReviewReference(current.practiceId, payload.questionId)
      const queued = dispatchAgent(eventBridge, sessionId, {
        type: 'code.review', practiceId: current.practiceId, questionId: payload.questionId,
        attemptId: result.references.attemptId, language: payload.language,
        mode: current.data.practice.mode, guidance: guidanceOf(current.data.practice),
        ...reference,
      })
      if (!queued) await application.failCodeReviewReference(payload.questionId, reference.requestId)
      return { ...result, analysisQueued: Boolean(queued) }
    }
    case 'question.code-review.retry': {
      const current = await selected(application, sessionId)
      if (current.practiceId !== payload.practiceId || current.questionId !== payload.questionId) {
        throw new TypeError('当前题目已经改变，请回到这道题再分析')
      }
      const question = current.data.practice.questions.find((item) => item.id === payload.questionId)
      const { parseCodeAnswer } = await import('../../domain/code-answer.js')
      const attempt = [...(question?.attempts || [])].reverse().find((item) => parseCodeAnswer(item.answer))
      if (!attempt || attempt.id !== payload.attemptId) throw new TypeError('只能分析本题最近一次提交的代码')
      const codeAnswer = parseCodeAnswer(attempt.answer)
      if (!codeAnswer) throw new TypeError('找不到代码作答')
      const reference = await application.prepareCodeReviewReference(current.practiceId, payload.questionId)
      const queued = dispatchAgent(eventBridge, sessionId, {
        type: 'code.review', practiceId: current.practiceId, questionId: payload.questionId,
        attemptId: attempt.id, language: codeAnswer.language,
        mode: current.data.practice.mode, guidance: guidanceOf(current.data.practice),
        ...reference,
      })
      if (!queued) await application.failCodeReviewReference(payload.questionId, reference.requestId)
      return { ...current.result, analysisQueued: Boolean(queued) }
    }
    case 'question.reveal': {
      const current = await selected(application, sessionId)
      const questionId = payload.questionId || current.questionId
      const question = current.data.practice.questions.find((item) => item.id === questionId)
      if (!question) throw new TypeError(`找不到题目：${String(questionId)}`)
      assertModeCapability(current.data.practice, 'explanation.create', 'REVEAL_NOT_ALLOWED', '当前模式不提供看答案')
      await consumeCard(application, sessionId, payload)
      const solution = (await application.getQuestionSolution(current.practiceId, questionId)).resource.data
      if (!solution.available) return application.generateQuestionSolution(sessionId, { practiceId: current.practiceId, questionId },
        (event) => dispatchAgent(eventBridge, sessionId, event))
      dispatchAgent(eventBridge, sessionId, {
        type: 'review.show',
        practiceId: current.practiceId,
        questionId,
        mode: current.data.practice.mode,
        guidance: guidanceOf(current.data.practice),
      })
      return application.readAtomicSession(sessionId)
    }
    case 'question.next': {
      const current = await selected(application, sessionId)
      await consumeCard(application, sessionId, payload)
      if (current.data.practice.mode === 'leetcode') {
        const question = await application.drawNextAtomicLeetcode(sessionId, leetcodeRequestOf(payload))
        dispatchAgent(eventBridge, sessionId, {
          type: 'leetcode.present', practiceId: question.references.practiceId, questionId: question.references.questionId,
          mode: 'leetcode', guidance: guidanceOf(current.data.practice),
        })
        return application.readAtomicSession(sessionId)
      }
      dispatchAgent(eventBridge, sessionId, {
        type: 'question.generate', practiceId: current.practiceId, mode: current.data.practice.mode,
      })
      return application.readAtomicSession(sessionId)
    }
    case 'question.hint': {
      const current = await selected(application, sessionId)
      const questionId = payload.questionId || current.questionId
      const question = current.data.practice.questions.find((item) => item.id === questionId)
      if (!question) throw new TypeError(`找不到题目：${String(questionId)}`)
      assertModeCapability(current.data.practice, 'materials.reveal', 'HINTS_NOT_ALLOWED', '当前模式不提供提示阶梯')
      if (!learningHints(current.data.practice, question).length) {
        const result = await application.generateQuestionGuidance(sessionId, { practiceId: current.practiceId, questionId },
          (event) => dispatchAgent(eventBridge, sessionId, event))
        return { ...result, resource: { kind: 'materials-pending', data: { questionId } } }
      }
      return application.revealAtomicHint(sessionId, questionId)
    }
    case 'question.materials': {
      const current = await selected(application, sessionId)
      const questionId = payload.questionId || current.questionId
      const question = current.data.practice.questions.find((item) => item.id === questionId)
      if (!question) throw new TypeError(`找不到题目：${String(questionId)}`)
      assertModeCapability(current.data.practice, 'materials.create', 'MATERIALS_NOT_ALLOWED', '当前模式不提供题目材料')
      if (!payload.force && learningHints(current.data.practice, question).length) {
        dispatchAgent(eventBridge, sessionId, { type: 'question.show', practiceId: current.practiceId, questionId,
          mode: current.data.practice.mode, guidance: guidanceOf(current.data.practice) })
        return application.getQuestion(current.practiceId, questionId)
      }
      return application.generateQuestionGuidance(sessionId, { practiceId: current.practiceId, questionId, force: payload.force === true },
        (event) => dispatchAgent(eventBridge, sessionId, event))
    }
    case 'leetcode.set-completion':
      return application.setLeetcodeProblemCompletion(payload.slug, payload.completed)
    case 'leetcode.set-mark': {
      // 用户自己的「第几遍」与星标，只写本地题库标记；不结束练习，也不请求模型。
      const mark = { advance: payload.advance === true }
      if (typeof payload.starred === 'boolean') mark.starred = payload.starred
      if (Object.hasOwn(payload, 'pass')) mark.pass = payload.pass
      return application.setLeetcodeMark(payload.slug, mark)
    }
    case 'library.delete': {
      const result = await application.deletePractice(payload.practiceId, sessionId)
      refreshAgentTools(eventBridge, sessionId)
      return result
    }
    case 'library.export':
      return application.exportPractices({ practiceIds: payload.practiceIds, scope: payload.scope, include: payload.include })
    default:
      throw new TypeError(`不支持的 UI command：${String(command)}`)
  }
}
