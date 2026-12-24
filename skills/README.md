# Skills for AI agents

Four short, self-contained skills teach a host agent how to use `midi-breakdown-kit` safely. They are plain Markdown with YAML frontmatter (`name`, `description`) — no runtime, no extra dependency.

| Skill | Use it when |
| --- | --- |
| [`midi-breakdown/SKILL.md`](midi-breakdown/SKILL.md) | The agent is about to produce a MIDI breakdown cover / still / preview / final from a spec. Full workflow, tool list and the preview → accept → 4K gate. |
| [`spec-design/SKILL.md`](spec-design/SKILL.md) | The agent needs to change theme, layout, blocks, rules, copy or motion using JSON only. |
| [`qa-checklist/SKILL.md`](qa-checklist/SKILL.md) | The agent must review a still / preview / 4K output and decide whether it is acceptable. |
| [`narration-editor/SKILL.md`](narration-editor/SKILL.md) | The user typed narration cues in Studio and the agent must render/validate the exported `spec.narration.cues` without inventing or rewriting commentary. |

## How to load them

Pick one:

1. **Skill directory (recommended):** copy this whole `skills/` folder into the host agent's skill directory (for example `.codex/skills/`, `.claude/skills/`, or wherever your host discovers skills). Each subfolder has a `SKILL.md`.
2. **System prompt:** paste the body of `midi-breakdown/SKILL.md` (and the others when relevant) into the agent's system prompt or task brief.
3. **Just-in-time:** tell the agent to read `skills/midi-breakdown/SKILL.md` before its first render.

The MCP server itself is configured separately — see [docs/AI_USAGE.md](../docs/AI_USAGE.md) and Studio → 「给 Agent 用」.

## Hard rules shared by all four skills

- The agent only edits the **JSON Spec**; it never edits component code for a design change.
- Never invent tempo, sections, lyrics, artist, album or copy. Missing data stays empty or is asked about; defaults come with warnings.
- **1080 is preview only.** `profile=preview` → 1920×1080 low bitrate. `profile=final` → 3840×2160, **≥32 Mbps, target 40–60 Mbps**.
- The 4K gate: still → inspect → preview video → inspect → user accepts → **only then** final 4K. Never render 4K before the user has approved the preview; never downgrade silently.
- **Narration is user-authored.** The Studio 「解说词」 tab writes `spec.narration.cues` in **global seconds**; the agent renders the exported spec as-is. Never invent, rewrite or silently drop cues. See [`narration-editor/SKILL.md`](narration-editor/SKILL.md).
- Deliver `artifacts` (absolute paths, bytes, dimensions/duration), `metrics`, `warnings` and any unmet items.
