# Prompt Master

Adds a **✨ Prompt Master** button above the prompt box, and a `/prompt-master` command. Type a rough prompt, press the button, and the draft is replaced with a clearer, more specific prompt (goal, context, constraints, definition of done) written by Sonnet. Your intent and every concrete detail are kept. Review it, then send. If you keep typing while it works, your draft is left untouched.

## Install

At the prompt of a Claude Code session:

```
/plugin install prompt-master --marketplace Sohiben/prompt-master
```

Answer `y` to add the marketplace, then pick a scope. Or from a shell:

```
claude plugin install prompt-master --marketplace Sohiben/prompt-master
```

## Develop

Run the tests with `claude plugin test .` and type-check with `tsc -p .`.

## License

MIT
