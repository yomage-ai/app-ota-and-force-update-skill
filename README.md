# App 热更新（OTA）与商店强更 AI Skill

[简体中文](./README.md) | [English](./README.en.md)

这是一份面向移动 App 开发者（支持 Claude Code、Cursor、Codex、Antigravity 等 AI 编程助手）的开源实战 Skill，用来在**严格遵守应用商店审核规范**的前提下，为你的 App 从第一版就搭好一套**合规边界清晰、防闪退、不打断用户、可三层验证**的「热更新（OTA）+ 商店强更 / 版本管理」体系。

> **配套推荐（App 上线基建开源双件套）**
> 本 Skill 负责 **更新与止损通道**；如果你还需要为 App 搭好 **统一模块化 JSON 远程配置（遥控器）+ 两层崩溃与业务卡点告警（警报器）**，建议配合使用兄弟仓库 [`app-remote-config-and-crash-alert-skill`](https://github.com/yomage-ai/app-remote-config-and-crash-alert-skill)。
> 两者组合，完整跑通上线后最关键的四步闭环：**发现问题（告警）→ 临时止损（远程配置开关）→ 修复问题（热修/发版）→ 验证恢复**。

## 它能帮你做什么

1. **先守住苹果审核合规边界（双维度门禁 + 绿 / 黄 / 红分级）**：
   - 明确区分**「技术上能不能热更」**与**「合规上该不该提审」**，对照 **App Store Review Guidelines 2.5.2 / 2.5.19** 与 **Apple Developer Program License Agreement 3.3.1(B)**，划清绿（相对低风险可考虑热更）、黄（重新提审 / 重新打包提审）、红（隐藏功能过审后开启等封号红线）三档边界，附经典情景对照。
2. **落地商店强更与版本管理（全技术栈通用，支持独立静态 JSON 或接入统一远程配置）**：
   - 公开标准协议采用 `latest_version / min_supported_version / force_update / store_url / release_notes`，与统一远程配置协议完全同构；
   - 四条硬防线：永远读原生二进制版本号、强更只认实时核对成功（失败降级防锁死 + 缓存向后兼容）、商店更新优先于 OTA、仅在安全落脚页弹出。
3. **落地热更新安全护栏（React Native / Expo）**：
   - 新商店版本隔离 `runtimeVersion` 与原生指纹比对、发商店包前防热修回退（覆盖合并与 cherry-pick/squash 场景）；
   - 启动零阻塞且不重复检查、保护态守卫（覆盖活跃任务、栈底未保存草稿、进行中的内购/恢复交易）、只认 `background` 的后台重启计时、明确 UI 反馈的重启封装、基于匿名 `device_id` 的灰度分桶、长按版本号排查短补丁 ID；
   - 进阶提供本地 QA 样式预览与归档包防泄露哨兵扫描方案。
4. **三层分离真机验收清单与排错速查**：
   - 将「安装包内嵌配置」「线上签名与文件哈希」「真机冷启动实际运行态」分开核对，杜绝“签名通过却没真跑起来”的盲区。

## 目录结构

```text
.
├── LICENSE
├── README.md                                   # 中文使用说明（给人看）
├── README.en.md                                # English README
├── SKILL.md                                    # 核心指令（给 AI Agent 看，支持中英文调用）
├── assets/
│   └── version-policy.example.json             # 强更版本策略静态 JSON 示例（可直接托管）
└── references/
    ├── version-policy-schema.md                # 商店强更与版本管理公开协议、兼容映射与边界逻辑
    └── ota-decision-and-qa-checklist.md        # 绿/黄/红合规决策表 + 三层真机验收清单 + 排错速查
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
- **Cursor 用户**：克隆至 `.cursor/skills/app-ota-and-force-update` 或项目 `.agents/skills/app-ota-and-force-update`。

### 方式三：零门槛直接拖给 AI（不用装任何插件）

直接下载本仓库的 `SKILL.md` 和 `references/` 下的两份 Markdown 文件，拖进你的 AI 对话框中即可使用。

## 使用示例

安装完成后，直接对你的 AI 编程助手说：

> “请使用 `app-ota-and-force-update` Skill，先检查我当前 App 的技术栈，帮我设计并接入商店强更（版本管理）和热更新安全护栏。”

在每次发版前让 AI 帮你做双维度把关：

> “请按 `app-ota-and-force-update` 检查我这次的代码改动，从合规（2.5.2 / 2.5.19 / 3.3.1(B)）和原生指纹两个维度判断，能不能走热更新，还是必须提审。”

## 合规与风险声明

本 Skill 倡导在应用商店规则框架内规范开发：
- 热更新仅作为跨端框架（如 React Native / Expo）修复既有线上故障、文案与布局微调的合规止损手段；**技术上能热更不代表审核规则允许热更**，新增业务功能与支付机制改动仍须走商店提审；
- **严禁**用于审核期隐藏未披露功能待过审后开启（App Store Review Guidelines 2.5.19）或绕过平台审核政策；
- 苹果官方条款并未对所有 Bug 修复热更给予书面豁免，审核实践中存在灰区；本仓库内容为对照官方条款整理的自查参考边界，不构成法律意见或 100% 零风险保证。

## License

[MIT](./LICENSE)
