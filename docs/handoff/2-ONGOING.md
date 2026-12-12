# 2. Ongoing (ginagawa pa)

Nothing is in progress. All 11 steps are done (see `1-DONE.md`). The user commits and deploys themself.
For new work, see the ideas in `3-FUTURE.md` and ask the user first.

## Environment notes for the next session

- Windows. In Bash, end commands back in the repo root. Use `C:/...` paths inside node or python scripts.
- Very long Bash commands get refused: write a script file first.
- Preview servers (`.claude/launch.json`): `api` (port 4000), `web` (dev, 5173), `web-built` (vite preview, 5173).
  Only one can use 5173 at a time. Stop only the servers you started.
- On 2026-12-12 another session's Vite dev server (not started by the step 9 session) held port 5173. Do not stop it; ask the user.
- Prettier is NOT used in this project. ESLint plus `.editorconfig` set the style; ignore prettier output.
- Tagalog style: natural campus Filipino with "mo/ka", keeping English academic terms.
  Examples: "I-edit", "Alisin", "Sine-save…", "Nasuri na".
- Each English text is the dictionary key. A key must not be in both dictionaries, no key may be unused,
  and `{blanks}` and `<tags>` must match in both languages.
