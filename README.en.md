# App OTA Hot Update & Store Force-Update AI Skill

[简体中文](./README.md) | [English](./README.en.md)

An open-source, production-tested AI Agent Skill (compatible with Claude Code, Cursor, Codex, Antigravity, and other Agent Skills tools) that helps mobile developers design, implement, audit, and verify a **policy-compliant, crash-safe, non-disruptive OTA hot update + App Store / Google Play force-update** architecture from v1.0.

> **Companion Skill (Production Readiness Duo)**
> This skill covers **updates & release guardrails**. For **unified modular JSON remote configuration + two-layer crash & business-blocker alerting**, pair it with [`app-remote-config-and-crash-alert-skill`](https://github.com/yomage-ai/app-remote-config-and-crash-alert-skill).
> Together they close the four-step post-launch operational loop: **Detect (alerts) → Mitigate (remote kill switches) → Fix (OTA / store release) → Verify (three-layer acceptance)**.

## What It Helps Your Agent Build

1. **App Store Compliance First (Dual-Gate Check + Green / Yellow / Red Matrix)**:
   - Separates **"technically possible via OTA"** from **"compliant without store review"** based on **Apple App Store Review Guidelines 2.5.2 & 2.5.19** and **Apple Developer Program License Agreement 3.3.1(B)**.
   - Classifies changes into Green (lower-risk bug/layout/copy fixes — not a blanket Apple exemption), Yellow (requires store submission or native rebuild), and Red (prohibited patterns such as hiding unreleased features behind remote flags for review).
2. **Store Force-Update & Version Management (All Mobile Stacks)**:
   - Uses a clean public JSON contract (`latest_version`, `min_supported_version`, `force_update`, `store_url`, `release_notes`) that works standalone as a static JSON file or plugs directly into `sections.release_notes.data` of a unified remote config.
   - Enforces four non-negotiable guardrails: always compare against the installed native binary version, allow force-update only from live verified responses (with failure downgrade and backward-compatible cache evolution), prioritize store updates over OTA, and prompt only on safe routes without interrupting active work.
3. **Production OTA Safety Guardrails (React Native / Expo)**:
   - Isolates store releases with explicit `runtimeVersion` + automated native fingerprint checks, and verifies that live hotfixes are not lost on the next store build (supporting merge history, cherry-pick, and squash workflows).
   - Prevents duplicate startup checks (`ON_ERROR_RECOVERY`), protects unsaved drafts across the navigation stack and in-flight purchases/restores (`hasProtectedWork`), counts long-background reload time from true `background` transitions only, requires explicit UI feedback when a wrapped reload is blocked, buckets rollouts by anonymous `device_id`, and keeps version numbers honest with long-press short patch ID inspection.
   - Includes an optional advanced section for local QA update-dialog previewing and archive bundle sentinel scanning.
4. **Three-Layer On-Device Verification & Troubleshooting**:
   - Verifies **embedded binary config**, **live signed manifest & asset SHA-256**, and **cold-launched runtime state** separately so a signed manifest is never mistaken for a verified device rollout.

## Repository Layout

```text
.
├── LICENSE
├── README.md                                   # Chinese README
├── README.en.md                                # English README (this file)
├── SKILL.md                                    # Core instructions for AI Agents (bilingual trigger; replies in user's language)
├── assets/
│   └── version-policy.example.json             # Ready-to-host static version policy JSON example
└── references/
    ├── version-policy-schema.md                # Public JSON contract, adapter mapping & edge cases
    └── ota-decision-and-qa-checklist.md        # Green/Yellow/Red decision matrix, 3-layer QA checklist & troubleshooting
```

## Installation

### Option 1: CLI One-Command Install (Recommended)

```bash
npx skills add yomage-ai/app-ota-and-force-update-skill
```

### Option 2: Git Clone into Project or Global Skills Folder

- **Project-level (recommended)**:
  ```bash
  # For Antigravity / Codex / generic Agent Skills
  git clone https://github.com/yomage-ai/app-ota-and-force-update-skill.git .agents/skills/app-ota-and-force-update

  # Or for Claude Code
  git clone https://github.com/yomage-ai/app-ota-and-force-update-skill.git .claude/skills/app-ota-and-force-update
  ```
- **Cursor**: Clone into `.cursor/skills/app-ota-and-force-update` or `.agents/skills/app-ota-and-force-update`.

### Option 3: Zero-Setup Drag & Drop

Download `SKILL.md` and the two Markdown files under `references/` and drop them directly into your AI coding assistant conversation.

> **Language Note:** `SKILL.md` and `references/*.md` are written primarily in Simplified Chinese with English technical terminology and bilingual triggers. AI coding assistants read them natively and automatically respond in English when you prompt in English.

## Example Prompts

After installing, prompt your AI coding assistant:

> "Use the `app-ota-and-force-update` skill to inspect my app's tech stack, design, and implement store force-update and safe OTA update guardrails."

Or audit a release before shipping:

> "Using `app-ota-and-force-update`, audit my current diff for both App Store compliance (2.5.2 / 2.5.19 / 3.3.1(B)) and native fingerprint changes, and tell me whether this can go out via OTA or needs a store submission."

## Compliance & Risk Notice

- OTA updates are intended only for compliant interpreted-layer bug fixes, copy tweaks, and layout repairs in cross-platform frameworks (such as React Native / Expo). **Being technically deliverable via OTA does not mean a feature is exempt from store review.** New features and billing/payment changes should go through store review.
- **Never** hide undisclosed features behind remote flags during App Review to enable them later (Apple App Store Review Guidelines 2.5.19).
- Apple's guidelines do not grant a written blanket exemption for all bug-fix OTA updates, and review enforcement involves grey areas. This skill provides a practical self-audit boundary derived from official terms—not legal advice or a 100% risk-free guarantee.

## License

[MIT](./LICENSE)
