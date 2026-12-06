import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import type { ModelCompleteResult } from 'claude-code'

// Hooks in a test stand for the engine: a call on `$` answers { value }, an event its own result.
type On = Parameters<TestBody>[1]
type Ok = ModelCompleteResult
const ok = (text: string) => ({ isAnswered: true, text, usage: {}, model: 'sonnet' }) as unknown as Ok

function engine(on: On, opts: {
  drafts: string[]                       // what each successive prompt.read returns
  reply?: () => Promise<Ok> | Ok // model.complete's value
  isFilled?: boolean
}) {
  const log = { fills: [] as string[], prompts: [] as unknown[], status: [] as unknown[], toasts: [] as string[], models: 0 }
  let reads = 0
  on('prompt.read', () => {
    const text = opts.drafts[Math.min(reads++, opts.drafts.length - 1)] ?? ''
    return { value: { text, cursor: text.length } }
  })
  on('model.complete', async (_, e) => {
    log.models++
    log.prompts.push(e)
    return { value: await (opts.reply ?? (() => ok('  Better prompt.\n')))() }
  })
  on('prompt.fill', (_, e) => {
    log.fills.push(e.text)
    return opts.isFilled === false
      ? { isFilled: false, refusal: 'dialog', text: '', cursor: 0 }
      : { isFilled: true, text: e.text, cursor: e.text.length }
  })
  on('ui.status', (_, e) => (log.status.push(e.text), { value: undefined }))
  on('ui.toast', (_, e) => (log.toasts.push(String(e.text)), { value: undefined }))
  return log
}

const run = ($: any) =>
  $.command.run({ command: 'prompt-master', args: '', origin: { kind: 'composer' }, presentation: 'inline' })

test('happy path: rewrites the draft and replaces it, trimmed', async ($, on) => {
  const log = engine(on, { drafts: ['fix the bug pls'] })
  const r = await run($)
  expect(r.text).toBe('Prompt rewritten. Review it, then send.')
  expect(log.fills).toEqual(['Better prompt.'])
  expect(log.models).toBe(1)
  expect(JSON.stringify(log.prompts[0])).toContain('fix the bug pls')
  expect(log.status.at(-1)).toBeUndefined() // status cleared
})

test('empty or whitespace draft: no model call, no fill', async ($, on) => {
  const opts = { drafts: [''] }
  const log = engine(on, opts)
  for (const draft of ['', '   \n\t']) {
    opts.drafts = [draft]
    const r = await run($)
    expect(r.text).toBe('Type a rough prompt first, then press Prompt Master.')
  }
  expect(log.models).toBe(0)
  expect(log.fills).toEqual([])
})

test('model api error: reports it and leaves the draft alone', async ($, on) => {
  const log = engine(on, { drafts: ['x'], reply: () => ({ isAnswered: false, reason: 'api-error', status: 529, error: 'overloaded' }) as unknown as Ok })
  const r = await run($)
  expect(r.text).toBe('Prompt Master failed: api-error')
  expect(log.fills).toEqual([])
  expect(log.status.at(-1)).toBeUndefined()
})

test('draft edited while rewriting: the person\'s text is kept', async ($, on) => {
  const log = engine(on, { drafts: ['first', 'first and more'] })
  const r = await run($)
  expect(r.text).toBe('Draft changed while rewriting; left it as is.')
  expect(log.fills).toEqual([])
})

test('fill refused (a dialog holds the box): says so', async ($, on) => {
  engine(on, { drafts: ['x'], isFilled: false })
  expect((await run($)).text).toBe('Could not put the rewrite in the prompt box.')
})

test('model call throws: busy flag and status are released', async ($, on) => {
  let fail = true
  const log = engine(on, {
    drafts: ['x'],
    reply: () => { if (fail) throw new Error('boom'); return ok('ok') },
  })
  let threw = false
  try { await run($) } catch { threw = true }
  expect(threw).toBe(true)
  expect(log.status.at(-1)).toBeUndefined()
  fail = false
  expect((await run($)).text).toBe('Prompt rewritten. Review it, then send.')
})

test('a second click while busy does not start another rewrite', async ($, on) => {
  let release!: () => void
  const gate = new Promise<void>(r => (release = r))
  const log = engine(on, { drafts: ['x'], reply: async () => (await gate, ok('ok')) })
  const first = run($)
  const second = run($) // both start before either finishes, like a double click
  release()
  const texts = (await Promise.all([first, second])).map(r => r.text)
  expect(log.models).toBe(1)
  expect(texts).toContain('Prompt Master is already rewriting.')
})

const BAND = (surface: 'terminal' | 'desktop', extra: object = {}) => ({
  plugin: 'prompt-master', surface, component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 10 }, view: {}, ...extra },
}) as const

test('the button rewrites in one click and toasts the outcome, on each surface', async ($, on) => {
  const log = engine(on, { drafts: ['rough'] })
  for (const surface of ['terminal', 'desktop'] as const) {
    log.fills.length = 0; log.toasts.length = 0
    const ui = await $.ui.mount(BAND(surface) as any)
    await ui.press({ key: 'pm' })
    expect(log.fills).toEqual(['Better prompt.'])
    expect(log.toasts).toEqual(['Prompt rewritten. Review it, then send.'])
    await ui.unmount()
  }
})

test('the button hides while Claude works or a survey shows', async ($, on) => {
  on('ui.render', ($, e) => { const { Text } = $.ui.resolve(e); return <Text>engine</Text> })
  for (const extra of [{ isWorking: true }, { hasSurvey: true }]) {
    const ui = await $.ui.mount(BAND('desktop', extra) as any)
    expect(await ui.find({ type: 'Button' })).toBeUndefined()
    await ui.unmount()
  }
})
