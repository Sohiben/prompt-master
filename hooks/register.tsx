import type { EngineInterface, Register } from 'claude-code'

const SYSTEM = `You rewrite a user's rough prompt for an AI coding assistant into a better prompt.
Keep the user's intent, language and every concrete detail (names, paths, numbers, code).
Make it clear and specific: state the goal, relevant context, constraints, and what "done" looks like.
Do not invent requirements or answer the prompt. Output ONLY the rewritten prompt, no preamble or quotes.`

let isBusy = false

async function rewrite($: EngineInterface): Promise<string> {
  if (isBusy) return 'Prompt Master is already rewriting.'
  isBusy = true // set before any await, so a double click can't slip past the check
  try {
    const { text } = await $.prompt.read()
    if (!text.trim()) return 'Type a rough prompt first, then press Prompt Master.'
    $.ui.status('✨ Rewriting prompt…')
    const r = await $.model.complete({ model: 'sonnet', system: SYSTEM, prompt: text, timeoutMs: 60_000 })
    if (!r.isAnswered) return `Prompt Master failed: ${r.reason}`
    // replace only if the person didn't keep typing meanwhile, so nothing they wrote is lost
    const now = await $.prompt.read()
    if (now.text !== text) return 'Draft changed while rewriting; left it as is.'
    const filled = await $.prompt.fill({ text: r.text.trim(), mode: 'replace' })
    return filled.isFilled ? 'Prompt rewritten. Review it, then send.' : 'Could not put the rewrite in the prompt box.'
  } finally {
    isBusy = false
    $.ui.status(undefined)
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'prompt-master', description: 'Rewrite the draft in the prompt box into a better prompt' })
    return next(e)
  })

  on('command.run', { command: 'prompt-master' }, async $ => ({ text: await rewrite($) }))

  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => {
    if (e.props.hasSurvey || e.props.isWorking) return next(e)
    const { Box, Button } = $.ui.resolve(e)
    return (
      <Box>
        <Button key="pm" label="✨ Prompt Master" onPress={async () => $.ui.toast(await rewrite($))} />
      </Box>
    )
  })
}
