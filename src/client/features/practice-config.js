import React from 'react'
import { LEETCODE_LANGUAGES, leetcodeLanguageLabel } from '../../domain/leetcode-languages.js'
import { LEETCODE_GUIDANCE_LEVELS, leetcodeGuidanceLabel } from '../../domain/leetcode-guidance.js'
import { useCommand } from '../shared/hooks.js'
import { useCardLifecycle } from '../shared/card-transition.js'
import { Button, ErrorNotice, h, Icon, Select } from '../shared/ui.js'
import { DOCUMENT_LIMITS } from '../../domain/practice-attachments.js'
import { ReferenceDocumentsField, ResumeDocumentField } from './practice-documents.js'
import { LEETCODE_CATEGORIES, leetcodeDifficultyTagsLabel, listLeetcodeProblems } from '../../domain/leetcode-problems.js'
import { LEETCODE_STARRED_CATEGORY, isStarredCategory } from '../../domain/leetcode-starred.js'
import { DifficultyTags } from '../shared/difficulty-tags.js'

export const PRACTICE_MODE_OPTIONS = Object.freeze([
  { value: 'bagu', label: '背八股' },
  { value: 'mock', label: '模拟面试' },
  { value: 'resume_drill', label: '简历押题' },
  { value: 'scenario', label: '场景题' },
  { value: 'leetcode', label: '刷力扣' },
])

function modeLabel(mode) {
  return PRACTICE_MODE_OPTIONS.find((option) => option.value === mode)?.label || ''
}

const CODING_OPTIONS = Object.freeze([
  { value: 'true', label: '是' },
  { value: 'false', label: '否' },
])

const JD_OPTIONS = Object.freeze([
  { value: 'true', label: '提供 JD' },
  { value: 'false', label: '不提供 JD' },
])

const DIFFICULTY_OPTIONS = Object.freeze([
  { value: 'junior', label: '初级' },
  { value: 'intermediate', label: '中级' },
  { value: 'senior', label: '高级' },
])

function completedConfigText(payload) {
  if (!payload) return ''
  if (payload.mode === 'mock') {
    const difficulty = DIFFICULTY_OPTIONS.find((option) => option.value === payload.config.difficulty)?.label || ''
    const jd = payload.config.jobDescriptionProvided ? '含 JD' : '未提供 JD'
    return `${modeLabel(payload.mode)} · ${payload.config.targetRole} · ${difficulty}难度 · ${jd}`
  }
  if (payload.mode === 'resume_drill') {
    const difficulty = DIFFICULTY_OPTIONS.find((option) => option.value === payload.config.difficulty)?.label || ''
    const jd = payload.config.jobDescriptionProvided ? '含 JD' : '未提供 JD'
    return `${modeLabel(payload.mode)} · ${payload.config.targetRole} · ${difficulty}难度 · ${jd}`
  }
  if (payload.mode === 'leetcode') {
    return `${modeLabel(payload.mode)} · ${leetcodeLanguageLabel(payload.config.language)} · ${leetcodeGuidanceLabel(payload.config.guidance)} · ${payload.config.category || '全部专题'} · ${leetcodeDifficultyTagsLabel(payload.config.difficulties)}`
  }
  return `${modeLabel(payload.mode)} · ${payload.config.topic}`
}

export function PracticeConfigForm({
  initial = null,
  busy = false,
  disabled = false,
  onSubmit,
  onCancel = null,
  submitLabel = '',
  // 后端还不认识「星标」这个专题时，不把它列进选项——否则选了也会被服务端判成非法专题。
  starredEnabled = true,
}) {
  const [mode, setMode] = React.useState(initial?.mode || '')
  const [step, setStep] = React.useState(initial ? 'config' : 'mode')
  const [topic, setTopic] = React.useState(initial?.config?.topic || '')
  const [resume, setResume] = React.useState(initial?.config?.resume || '')
  const [resumeFile, setResumeFile] = React.useState(initial?.config?.resumeFile || null)
  const [referenceMaterials, setReferenceMaterials] = React.useState(initial?.config?.referenceMaterials || [])
  const [uploadsPending, setUploadsPending] = React.useState(0)
  const [targetRole, setTargetRole] = React.useState(initial?.config?.targetRole || '')
  const [jobDescriptionProvided, setJobDescriptionProvided] = React.useState(typeof initial?.config?.jobDescriptionProvided === 'boolean' ? String(initial.config.jobDescriptionProvided) : '')
  const [jobDescription, setJobDescription] = React.useState(initial?.config?.jobDescription || '')
  const [focus, setFocus] = React.useState(initial?.config?.focus || '')
  const [interviewerStyle, setInterviewerStyle] = React.useState(initial?.config?.interviewerStyle || '')
  const [coding, setCoding] = React.useState(typeof initial?.config?.coding === 'boolean' ? String(initial.config.coding) : '')
  const [difficulty, setDifficulty] = React.useState(initial?.config?.difficulty || '')
  const [language, setLanguage] = React.useState(initial?.config?.language || '')
  const [guidance, setGuidance] = React.useState(initial?.config?.guidance || '')
  const [leetcodeCategory, setLeetcodeCategory] = React.useState(initial?.config?.category || '')
  const [leetcodeDifficulties, setLeetcodeDifficulties] = React.useState(initial?.config?.difficulties || [])
  const topicMode = mode === 'bagu' || mode === 'scenario'
  // 「星标」的题数取决于用户标注，表单里没有题库数据，不能当成空范围把提交按钮锁死。
  const starredCategory = isStarredCategory(leetcodeCategory)
  const starredOption = starredEnabled ? [{ value: LEETCODE_STARRED_CATEGORY, label: `★ ${LEETCODE_STARRED_CATEGORY}` }] : []
  const trainingCount = mode === 'leetcode' && !starredCategory ? listLeetcodeProblems({ category: leetcodeCategory, difficulties: leetcodeDifficulties, limit: 100 }).length : 0
  const trainingReady = mode !== 'leetcode' || starredCategory || trainingCount > 0
  const configurationValid = topicMode
    ? Boolean(topic.trim())
    : mode === 'leetcode'
      ? Boolean(language && guidance)
      : (mode === 'mock' && Boolean(
          resume.trim() && targetRole.trim() && jobDescriptionProvided !== ''
          && (jobDescriptionProvided !== 'true' || jobDescription.trim())
          && interviewerStyle.trim() && coding !== '' && difficulty,
        ))
        || (mode === 'resume_drill' && Boolean(
          resume.trim() && targetRole.trim() && jobDescriptionProvided !== ''
          && (jobDescriptionProvided !== 'true' || jobDescription.trim())
          && focus.trim() && difficulty,
        ))
  const valid = configurationValid && trainingReady && referenceMaterials.every((item) => item.text.trim())
    && referenceMaterials.reduce((sum, item) => sum + item.text.length, 0) <= DOCUMENT_LIMITS.referenceText
  const formDisabled = disabled || busy || uploadsPending > 0
  const pendingChanged = (delta) => setUploadsPending((count) => Math.max(0, count + delta))
  const submit = () => {
    if (step !== 'config' || !valid || formDisabled) return
    const payload = mode === 'mock'
      ? {
          mode,
          config: {
            resume: resume.trim(),
            targetRole: targetRole.trim(),
            jobDescriptionProvided: jobDescriptionProvided === 'true',
            jobDescription: jobDescriptionProvided === 'true' ? jobDescription.trim() : '',
            interviewerStyle: interviewerStyle.trim(),
            coding: coding === 'true',
            difficulty,
          },
        }
      : mode === 'resume_drill'
        ? {
            mode,
            config: {
              resume: resume.trim(),
              targetRole: targetRole.trim(),
              jobDescriptionProvided: jobDescriptionProvided === 'true',
              jobDescription: jobDescriptionProvided === 'true' ? jobDescription.trim() : '',
              focus: focus.trim(),
              difficulty,
            },
          }
        : mode === 'leetcode' ? { mode, config: { language, guidance,
            ...(leetcodeCategory ? { category: leetcodeCategory } : {}), ...(leetcodeDifficulties.length ? { difficulties: leetcodeDifficulties } : {}),
          } } : { mode, config: { topic: topic.trim() } }
    onSubmit({ ...payload, config: { ...payload.config,
      ...((mode === 'mock' || mode === 'resume_drill') && resumeFile ? { resumeFile } : {}),
      ...(referenceMaterials.length ? { referenceMaterials } : {}),
    } })
  }
  const chooseMode = (value) => {
    if (disabled) return
    setMode(value)
    setStep('config')
  }

  return h('div', { className: 'di-practice-form' },
    h('ol', { className: 'di-config-progress', 'aria-label': '新建练习进度' },
      h('li', { className: step === 'mode' ? 'is-current' : 'is-complete' }, h('span', null, '1'), '选择模式'),
      h('li', { className: step === 'config' ? 'is-current' : '' }, h('span', null, '2'), '填写配置')),
    step === 'mode'
      ? h('section', { className: 'di-config-stage di-field-wide', 'aria-label': '选择练习模式' },
          h('div', { className: 'di-mode-options' }, PRACTICE_MODE_OPTIONS.map((option) => h('button', {
            type: 'button',
            className: `di-mode-option is-${option.value}`,
            disabled,
            key: option.value,
            onClick: () => chooseMode(option.value),
          }, option.label))))
      : h('section', { className: 'di-config-stage di-config-fields di-field-wide', 'aria-label': `${modeLabel(mode)}配置` },
          h('div', { className: 'di-config-mode' }, h('span', null, '练习模式'), h('span', { className: `di-mode-badge is-${mode}` }, modeLabel(mode))),
          topicMode ? h('label', { className: 'di-field' }, h('span', null, '主题'),
            h('input', { className: 'di-input', disabled, value: topic, onChange: (event) => setTopic(event.target.value) })) : null,
          mode === 'leetcode' ? h(React.Fragment, null,
            h('label', { className: 'di-field' }, h('span', null, '编程语言'),
              h(Select, { value: language, options: LEETCODE_LANGUAGES.map((item) => ({ value: item.id, label: item.label })), disabled, onChange: setLanguage, 'aria-label': '选择编程语言' })),
            h('label', { className: 'di-field' }, h('span', null, '引导强度'),
              h(Select, {
                value: guidance,
                options: LEETCODE_GUIDANCE_LEVELS.map((item) => ({ value: item.id, label: item.label })),
                disabled,
                onChange: setGuidance,
                'aria-label': '选择引导强度',
              })),
            guidance ? h('div', { className: 'di-guidance-hint di-field-wide' }, LEETCODE_GUIDANCE_LEVELS.find((item) => item.id === guidance)?.detail || '') : null,
            h('label', { className: 'di-field di-field-wide' }, h('span', null, '训练专题'),
              h(Select, { value: leetcodeCategory, options: [{ value: '', label: '全部专题' }, ...LEETCODE_CATEGORIES.map((name) => ({ value: name, label: name })), ...starredOption], disabled: formDisabled, onChange: setLeetcodeCategory, 'aria-label': '选择训练专题' })),
            h('div', { className: 'di-field di-field-wide' }, h('span', null, '训练难度标签'),
              h(DifficultyTags, { value: leetcodeDifficulties, onChange: setLeetcodeDifficulties, disabled: formDisabled }),
              h('div', { className: 'di-meta', role: 'status' }, starredCategory
                ? '训练范围是「星标」：只从你标过星的题里出题，范围随你的星标实时变化，后续各题沿用。'
                : `可以多选。所选范围有 ${trainingCount} 道题，后续按专题顺序或随机出题都会沿用。`),
              !trainingReady ? h('div', { className: 'di-notice' }, '所选专题和难度没有题目，请调整训练范围。') : null)) : null,
          mode === 'mock' ? h(React.Fragment, null,
            h(ResumeDocumentField, { value: resume, file: resumeFile, disabled: formDisabled, onChange: setResume, onFileChange: setResumeFile, onPendingChange: pendingChanged }),
            h('label', { className: 'di-field' }, h('span', null, '目标岗位'),
              h('input', { className: 'di-input', disabled, value: targetRole, onChange: (event) => setTargetRole(event.target.value) })),
            h('label', { className: 'di-field' }, h('span', null, '岗位描述'),
              h(Select, { value: jobDescriptionProvided, options: JD_OPTIONS, disabled, onChange: setJobDescriptionProvided, 'aria-label': '选择是否提供岗位描述' })),
            jobDescriptionProvided === 'true' ? h('label', { className: 'di-field di-field-wide' }, h('span', null, 'JD'),
              h('textarea', { className: 'di-input di-textarea', disabled, value: jobDescription, onChange: (event) => setJobDescription(event.target.value) })) : null,
            h('label', { className: 'di-field' }, h('span', null, '面试官风格'),
              h('input', { className: 'di-input', disabled, value: interviewerStyle, onChange: (event) => setInterviewerStyle(event.target.value) })),
            h('label', { className: 'di-field' }, h('span', null, '是否手撕代码'),
              h(Select, { value: coding, options: CODING_OPTIONS, disabled, onChange: setCoding, 'aria-label': '选择是否手撕代码' })),
            h('label', { className: 'di-field' }, h('span', null, '面试难度'),
              h(Select, { value: difficulty, options: DIFFICULTY_OPTIONS, disabled, onChange: setDifficulty, 'aria-label': '选择面试难度' }))) : null,
          mode === 'resume_drill' ? h(React.Fragment, null,
            h(ResumeDocumentField, { value: resume, file: resumeFile, disabled: formDisabled, onChange: setResume, onFileChange: setResumeFile, onPendingChange: pendingChanged }),
            h('label', { className: 'di-field' }, h('span', null, '目标岗位'),
              h('input', { className: 'di-input', disabled, value: targetRole, onChange: (event) => setTargetRole(event.target.value) })),
            h('label', { className: 'di-field' }, h('span', null, '岗位描述'),
              h(Select, { value: jobDescriptionProvided, options: JD_OPTIONS, disabled, onChange: setJobDescriptionProvided, 'aria-label': '选择是否提供岗位描述' })),
            jobDescriptionProvided === 'true' ? h('label', { className: 'di-field di-field-wide' }, h('span', null, 'JD'),
              h('textarea', { className: 'di-input di-textarea', disabled, value: jobDescription, onChange: (event) => setJobDescription(event.target.value) })) : null,
            h('label', { className: 'di-field di-field-wide' }, h('span', null, '押题范围'),
              h('input', { className: 'di-input', disabled, value: focus, onChange: (event) => setFocus(event.target.value), placeholder: '例如：项目难点、技术选型、并发与稳定性' })),
            h('label', { className: 'di-field' }, h('span', null, '面试难度'),
              h(Select, { value: difficulty, options: DIFFICULTY_OPTIONS, disabled, onChange: setDifficulty, 'aria-label': '选择面试难度' }))) : null,
          h(ReferenceDocumentsField, { materials: referenceMaterials, disabled: formDisabled, onChange: setReferenceMaterials, onPendingChange: pendingChanged })),
    h('div', { className: 'di-actions di-field-wide' },
      onCancel ? h(Button, { disabled: formDisabled, onClick: onCancel }, '取消') : null,
      step === 'config' ? h(Button, { disabled: formDisabled, onClick: () => setStep('mode') }, '上一步') : null,
      step === 'config' ? h(Button, { tone: 'primary', disabled: formDisabled || !valid, busy, onClick: submit }, submitLabel || (initial ? '保存配置' : '开始练习')) : null))
}

export function PracticeSetupCard({ sessionId }) {
  const command = useCommand(sessionId)
  const lifecycle = useCardLifecycle(false)
  const [completedConfig, setCompletedConfig] = React.useState(null)
  const start = (payload) => lifecycle.enter('session.start', () => {
    setCompletedConfig(payload)
    return command.run('session.start', payload)
  })

  if (lifecycle.consumedBy) {
    return h('article', { className: 'di-card di-setup-card is-complete', 'aria-label': '练习配置已就绪' },
      h('div', { className: 'di-setup-complete', role: 'status', 'aria-live': 'polite' },
        h('span', { className: 'di-setup-complete-icon', 'aria-hidden': 'true' }, h(Icon, { name: 'check', size: 18 })),
        h('div', { className: 'di-setup-complete-copy' },
          h('div', { className: 'di-title' }, '练习配置已就绪'),
          h('div', { className: 'di-meta' }, completedConfigText(completedConfig)))),
      h(ErrorNotice, null, command.error))
  }

  return h('article', { className: 'di-card di-setup-card', 'aria-label': '新建练习配置' },
    h('header', { className: 'di-card-head' }, h('div', { className: 'di-title' }, '新建练习')),
    h(PracticeConfigForm, {
      busy: command.busy === 'session.start',
      disabled: lifecycle.locked,
      onSubmit: start,
      submitLabel: '开始练习',
    }),
    h(ErrorNotice, null, command.error))
}
