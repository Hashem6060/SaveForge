# SaveForge — Master Prompt

> Paste this whole file into a fresh AI coding agent (Claude Code / Codex / Cursor / omp / etc.) in an empty git repo. Work phase by phase. Do not skip verification.

---

## 1. What we are building

**SaveForge** — an open-source, **local-first** save-file editor, like [SaveEditOnline](https://www.saveeditonline.com/), but better: no server upload, no single-game lock-in, and a raw-hex fallback for unknown formats.

Tagline: *Open any save. Forge it into whatever you want.*

### Name & theme (locked)

- **Name:** SaveForge
- **Theme:** "Midnight Forge" — dark charcoal-navy `#0E1116`, panels `#171C24`, border `#262E3A`, primary accent forge-amber `#FFB020`, data/hex accent cyan `#22D3EE`, success `#34D399`, danger `#F87171`. UI font: Space Grotesk / Inter. Data & hex font: JetBrains Mono. Light mode ("Blueprint"): paper `#F4F1EA`, ink `#1A1D23`, same accents. Sharp, angular logo: anvil + `</>`. No gradients everywhere, no purple/blue generic SaaS look.

### Who it's for

Players and modders who want to edit gold, items, stats, variables, text, flags — in games whose save format they don't know. Must never silently corrupt a save.

## 2. The gap we win on

SaveEditOnline is closed-source and server-side (upload → edit → download). Single-game editors (PKHeX, NHSE) are perfect but for one game only. SaveForge wins on: **breadth + trust** — local-first, plugin-based formats, hex fallback, checksum auto-fix, diff, auto-backup.

## 3. Tech stack (locked — don't substitute without asking)

| Layer | Choice | Why |
|---|---|---|
| Language | **TypeScript** (strict) | One language for core + UI + desktop shell |
| Core engine | **Pure TS package, zero DOM / zero Node APIs** | Testable, portable to desktop & future CLI |
| Web app | **Vite + React 19 + TS** | Fast, boring, standard |
| Styling | **Tailwind CSS v4** (theme tokens from §1) | Fast theming |
| Desktop | **Tauri 2** (Phase 3 only — wrap the same web app) | Small binary, real file I/O, no Electron bloat |
| Package manager | **pnpm** (Corepack, pinned in `package.json`) | Fast, strict |
| Tests | **Vitest** | Unit + round-trip fixtures |
| Lint/format | **Biome** (single tool) | No ESLint+Prettier split |
| Backend | **None in v1.** No server, no upload, no accounts | Privacy is the selling point |

Monorepo layout:

```
saveforge/
  packages/core/      # detect, parse, edit, serialize, checksums, diff, hex
  apps/web/           # React UI, Midnight Forge theme
  apps/desktop/       # Tauri 2 shell (Phase 3)
  docs/formats/       # ONE .md per format, evidence-based (see §5)
  fixtures/           # REAL sample saves + expected JSON, per format
  PROMPT.md           # this file
```

## 4. Core engine contract

Every format implements one interface (in `packages/core/src/formats/`):

```ts
interface SaveFormat {
  id: string;            // e.g. "rpgmaker-mv"
  name: string;          // e.g. "RPG Maker MV (.rpgsave)"
  extensions: string[];
  detect(bytes: Uint8Array): number; // confidence 0-100, by MAGIC BYTES / structure, never extension alone
  parse(bytes: Uint8Array): SaveDocument;
  serialize(doc: SaveDocument): Uint8Array;
  fixChecksums?(bytes: Uint8Array): Uint8Array;
}
```

Rules:

1. **Detection by content first** (magic bytes, structure, decompression success), extension only as tie-breaker.
2. **Round-trip invariant:** `serialize(parse(bytes))` is byte-identical to `bytes` for unmodified docs, except where a format's checksum field legitimately changes — then `fixChecksums` must restore validity. Test this for every fixture.
3. **Never guess offsets.** If a field's offset/type is unknown, record it as unknown in `docs/formats/<id>.md` — do not hardcode a guess into the parser.
4. **Edits are data, not string surgery.** Parse → structured `SaveDocument` → edit fields → serialize. Raw hex editor is a separate fallback mode operating on bytes directly.
5. **Undo/redo + diff** are core, not UI: keep an edit history and a byte/field diff between original and edited.
6. **Auto-backup:** before any save-over, write `<name>.bak` (keep last 5, timestamped). Never overwrite without it.

## 5. Tools — use the right tool for the job

**REA (Reverse Engineer Anything, MCP) — RESEARCH ONLY. Never a runtime dependency of the app.**

Use REA *before* writing a parser, only when a claim depends on a shipped artifact:

- `analyze_javascript_application` / `capture_browser_scenario` — inspect how SaveEditOnline detects/edits a format.
- `inspect_managed_artifact` — decompile .NET / Unity assemblies.
- `inspect_il2cpp_metadata` — Unity IL2CPP `global-metadata.dat` (field names/types).
- `open_binary` + native/Ghidra tools — only if a game binary itself must be traced.
- Output: `docs/formats/<id>.md` citing REA Evidence IDs, with confidence + unknowns. Parser code must reference that doc.

**codebase-memory-mcp — after the codebase exists.** Use `search_graph` / `trace_path` before refactoring or adding a format: who calls `detect`, what breaks if the interface changes. Not needed in Phase 0.

**Plain tools:** `xxd` / HxD for manual hex inspection, `git`, `pnpm`, `vitest`. Python 3 is allowed for one-off fixture *generation* scripts only — never in the shipped app.

## 6. Phases — do them in order, verify each

### Phase 0 — Scaffold
pnpm monorepo, TS strict, Biome, Vitest, Vite+React+Tailwind, CI (`.github/workflows/ci.yml`: lint + typecheck + test). Empty core with the `SaveFormat` interface + registry. `git init`, first commit. **Verify:** `pnpm install && pnpm check && pnpm test` green.

### Phase 1 — Core + first 3 formats
1. Plain JSON / text saves (incl. Base64 & pasted save-codes).
2. gzip-compressed JSON.
3. SQLite saves (read/write tables generically, preserve schema).

Use real fixtures. **Verify:** round-trip tests pass; `detect` picks the right format from shuffled extensions.

### Phase 2 — UI (Midnight Forge)
Drag-and-drop / file picker / paste-code input → auto-detect → field editor (numbers, strings, booleans, lists, nested) → diff view → undo/redo → download / save-over with auto-backup → raw hex editor fallback → search values by name/value. Keyboard-first, accessible labels. **Verify:** manual pass on each Phase 1 fixture + screenshots.

### Phase 3 — More formats (one PR per format, REA first)
Ren'Py `.save` (pickle), RPG Maker MV/MZ `.rpgsave` / `.rmmzsave`, Unity `.dat` / ES3 `.es3`, Unreal GVAS `.sav`, Godot. Each: REA research → `docs/formats/<id>.md` → parser → fixtures → round-trip tests. **Verify:** per format, byte-identical round-trip + checksum fix.

### Phase 4 — Desktop
Tauri 2 shell around `apps/web`: native file dialogs, save-over with backup, recent files, OS file associations. **Verify:** builds + runs on Windows (user's OS) and macOS.

## 7. Features beyond SaveEditOnline (v1 must-have)

- [ ] 100% local — no upload, no server, no account
- [ ] Auto-detect by magic bytes, not extension
- [ ] Raw hex editor fallback for unknown formats
- [ ] Checksum auto-fix on save
- [ ] Before/after diff view
- [ ] Undo/redo, auto-backup (last 5)
- [ ] Batch edit multiple saves with one rule
- [ ] Plugin registry: a new format = one new module + one doc + fixtures
- [ ] Paste Base64 / save-code input

## 8. Working rules

1. One phase at a time. Report phase, files changed, and the exact verification command + result before moving on.
2. No placeholders, stubs, `TODO`s, or fake parsers. If a format isn't researched yet, don't write its parser.
3. No new dependencies without a one-line justification in the PR/commit message.
4. Run `pnpm check && pnpm test` after every edit batch, not at the end.
5. Keep the UI in `apps/web`, the logic in `packages/core`. If UI code touches bytes directly, it's a bug.
6. Commit after each verified phase. Conventional commits.

## 9. Start now

Do Phase 0 only. Scaffold the monorepo, the `SaveFormat` interface, registry, and CI — then stop and report: directory tree, commands, and green `pnpm check && pnpm test` output.
