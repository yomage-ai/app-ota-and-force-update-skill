# App 热更新（OTA）与商店强更 AI Skill

这是一份面向移动 App 开发者（支持 Claude Code、Cursor、Codex、Antigravity 等 AI 编程助手）的开源实战 Skill，用来在**严格遵守应用商店审核规范**的前提下，为你的 App 从第一版就搭好一套**防闪退、不打断用户、可安全验收**的「热更新（OTA）+ 商店强更 / 版本管理」体系。

## 它能帮你做什么

1. **先守合规与技术边界**：自动识别项目技术栈（React Native / Expo、原生 Swift / Kotlin、Flutter），明确哪些改动允许合规 JS 层热更、哪些原生层改动必须走商店提审，严格遵守 Apple App Store Review Guidelines 2.5.2。
2. **落地商店强更与版本管理（全技术栈通用，含纯客户端 App）**：内置标准 JSON 版本策略协议与可直接部署的示例文件，包含四条硬防线：
   - 永远读取已安装的原生二进制版本号（不被 JS 热更冒充）
   - 强更只认本次实时拉取成功的结果（断网冷启动不锁死用户）
   - 商店更新永远优先于 OTA 热更新
   - 仅在安全落脚页展示，绝不打断编辑/录制/支付等核心任务
3. **落地热更新安全护栏（React Native / Expo）**：接入 `runtimeVersion` 原生指纹对齐防闪退、启动零阻塞且不重复检查、保护态守卫（`hasProtectedWork`）、紧急补丁标记、灰度放量与回滚命令、长按版本号排查补丁 ID、本地 QA 样式预览（零泄露到正式包）。
4. **附带真机端到端验收清单与排错速查**：覆盖 iOS `SceneDelegate` 重启白屏、内置包时间戳顺序、提前调高未过审版本锁死用户等常见暗坑。

## 目录结构

```text
.
├── LICENSE
├── README.md                                   # 使用说明（给人看）
├── SKILL.md                                    # 核心指令（给 AI Agent 看）
├── assets/
│   └── version-policy.example.json             # 强更版本策略静态 JSON 示例（可直接托管）
└── references/
    ├── version-policy-schema.md                # 商店强更与版本管理标准协议与边界逻辑
    └── ota-decision-and-qa-checklist.md        # 能否热更决策表 + 真机验收清单 + 排错速查
```

## 安装方法

### 方式一：命令行一键安装（推荐）

如果你使用支持 Agent Skills CLI 的工具，直接运行：

```bash
npx skills add yomage-ai/app-ota-and-force-update-skill
```

### 方式二：Git Clone 到项目或全局 Skills 目录

- **项目级（仅当前 App 生效，推荐）**：
  ```bash
  # 适用于 Antigravity / Codex / 通用 Agent Skills
  git clone https://github.com/yomage-ai/app-ota-and-force-update-skill.git .agents/skills/app-ota-and-force-update

  # 或适用于 Claude Code
  git clone https://github.com/yomage-ai/app-ota-and-force-update-skill.git .claude/skills/app-ota-and-force-update
  ```
- **Cursor 用户**：可将本仓库克隆至 `.cursor/skills/app-ota-and-force-update` 或项目 `.agents/skills/app-ota-and-force-update`。

### 方式三：零门槛直接拖给 AI（不用装任何插件）

直接下载本仓库的 `SKILL.md` 和 `references/` 下的两份 Markdown 文件，拖进你的 AI 对话框中即可使用。

## 使用示例

安装完成后，直接对你的 AI 编程助手说：

> “请使用 `app-ota-and-force-update` Skill，先检查我当前 App 的技术栈，帮我设计并接入商店强更（版本管理）和热更新安全护栏。”

或者在每次发版前让 AI 帮你把关：

> “请按 `app-ota-and-force-update` 检查我这次的代码改动，判断能不能走热更新，还是必须提升 runtimeVersion 重新打包提审。”

## 合规声明

本 Skill 倡导在应用商店规则框架内规范开发：
- 热更新仅用于跨端框架（如 React Native / Expo）合规的 JS 层 Bug 修复、文案与常规体验迭代（依据 App Review Guidelines 2.5.2 与 Apple 开发者协议中关于解释型代码的条款）；
- **严禁**用于审核期隐藏违规功能或绕过平台审核政策；
- 任何涉及原生代码、系统权限或底层能力的改动必须按正常流程提交应用商店审核。

## License

[MIT](./LICENSE)
