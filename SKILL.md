---
name: app-ota-and-force-update
description: >-
  Design, implement, audit, and verify production-ready App OTA hot updates and
  App Store / Google Play force-update (version management) mechanisms. Use when
  adding over-the-air updates (Expo Updates / React Native), building optional or
  forced store update prompts, checking whether a release can ship via OTA or
  requires a store review, designing safe reload guards, or auditing an app's
  update architecture before launch. 适用于为移动 App 设计、接入、排查和验收热更新（OTA）与商店强更/版本管理机制。
---

# App 热更新（OTA）与商店强更标准实施指南

本 Skill 帮助 AI 编程助手为移动 App 从零搭出一套**稳、合规、不打断用户、上线不翻车**的「热更新 + 强更（版本管理）」体系。

核心理念：
- **热更新（OTA）**负责解决「小改动/修 Bug/UI 与业务逻辑迭代」时，绕过不可控的商店审核等待与拒审成本；
- **商店强更 / 版本管理**负责兜住「原生层变更、后端接口协议大改、数据架构升级」的底线，避免老版本客户端静默报错导致用户流失；
- **两者互补，且必须从 v1.0 上架前就埋好**——没有内置更新检查的老版本，未来永远收不到你的任何更新提示。

---

## 第 0 步：先摸底技术栈与合规红线（动手写代码前必做）

在设计方案前，先检查当前项目结构并向用户确认以下信息（能从代码库直接看出的不要重复问）：

1. **客户端技术栈**：
   - **React Native / Expo**：同时支持 **商店强更** + **JS 层热更新（OTA）**。
   - **纯原生 Swift / UIKit / SwiftUI 或 Kotlin / Jetpack Compose**：支持 **商店强更**；**严禁**尝试动态下发可执行原生代码（违反 App Review Guidelines 2.5.2，有拒审或下架风险），如需动态调整内容应走远程配置或 Server-Driven UI。
   - **Flutter**：支持 **商店强更**；如确需热更须评估合规补丁方案，默认先落地商店版本管理。
2. **后端 / 配置托管条件**：
   - 已有自建后端 API，还是纯客户端 App（可用 Cloudflare R2 / OSS / Supabase / GitHub Pages 托管一个轻量的静态 JSON 即可实现强更）？
   - 纯客户端 iOS App 连静态 JSON 都不想托管时，可只做「推荐更新」：直接查苹果公开的 iTunes Lookup 接口拿商店最新版本。它有缓存延迟、表达不了最低支持版本，**不能用来做强制更新**，细节见 [references/version-policy-schema.md](references/version-policy-schema.md) 第 5 节。
3. **热更新托管选型（仅 RN / Expo）**：
   - **个人起步 / 快速上线（默认推荐）**：使用 **Expo EAS Update**，零运维 10 分钟跑通，先专注把客户端护栏做稳。
   - **多 App 矩阵 / 成本敏感 / 完全自主可控（进阶）**：按 `expo-updates` 开放协议自建 Manifest 服务端 + 对象存储 + 代码签名证书。

> **合规红线（向用户明确说明并严格遵守）**：
> - 热更新仅用于修复线上 Bug、优化 UI 文案与常规体验迭代；
> - **绝对禁止**用于“审核期间隐藏功能、过审后通过热更新切出违规/未审核心功能”，有拒审或下架风险。
> - 依据：App Review Guidelines 2.5.2 禁止下载可执行代码；JS 热更新能用，是因为 Apple 开发者协议（Apple Developer Program License Agreement）允许下载**解释型代码**，前提是不改变 App 已提审的主要用途、不做应用商店、不绕过系统签名与沙盒等安全机制。

---

## 第 1 步：落地「商店强更与版本管理」（全技术栈通用，v1.0 必配）

详细协议模板、字段定义与版本比较边界见 [references/version-policy-schema.md](references/version-policy-schema.md)。

### 1.1 架构设计要点
1. **统一拉取策略**：
   - 冷启动后延迟拉取（避免阻塞首屏渲染），切回前台按合理节流间隔（如 15–30 分钟）静默刷新；
   - 支持本地持久化缓存做离线兜底，但遵循下方「强更防锁死铁律」。
2. **分级更新语义（两档区分）**：
   - **可选更新（推荐更新）**：当 `installed_native_version < latest_version` 且 `>= min_supported_version` 时弹出，展示本版更新亮点，提供「立即更新」和「暂不更新 / 稍后再说」；用户关闭后本地记录已忽略的 `latest_version`，同一版本不再反复弹窗骚扰，直到服务端发布更新的版本号。
   - **强制更新（硬底线）**：当 `installed_native_version < min_supported_version`（或命中针对当前版本的强制标记）时弹出，**不提供关闭按钮，不允许点击遮罩或返回键跳过**，仅提供直跳应用商店的主按钮。

### 1.2 四条绝对不能踩的硬红线
1. **铁律一：永远对比“已安装的原生二进制版本号”**
   - 必须从原生系统 API 读取（如 Expo 使用 `expo-application` 的 `nativeApplicationVersion`；iOS 原生读 `CFBundleShortVersionString`；Android 读 `versionName`）。
   - **严禁**读取打包在 JS Bundle 里的 `app.json` / `expoConfig.version`！否则一次热更新就会把客户端版本号“冒充”成新版本，彻底击穿强更机制。
2. **铁律二：强更只认“本次运行实时核对成功”的配置（防断网锁死）**
   - 绝不能在冷启动断网、拉取失败时，拿很久以前的本地旧缓存触发强更锁死用户；
   - 强更弹窗必须基于本次运行成功从服务端拉取的最新结果（或启动/手动重试拉取到的完整配置）。
3. **铁律三：商店更新永远优先于热更新（OTA）**
   - 当同时检测到商店新版本（尤其是强更）和 OTA 补丁时，**优先处理商店更新**，不要在用户已经需要换原生大包时再弹热更提示。
4. **铁律四：只在安全落脚页弹出，绝不打断核心任务**
   - 必须等待冷启动动画、首屏初始化、配置读取完成后，且用户处于安全落脚页（如首页、关于页）才展示更新弹窗；
   - 禁止在录制、编辑草稿、支付、表单提交、训练计时等活跃任务过程中突然弹出遮挡。

---

## 第 2 步：落地「热更新（OTA）」安全护栏（React Native / Expo）

完整“能不能热更”判断表与真机验收清单见 [references/ota-decision-and-qa-checklist.md](references/ota-decision-and-qa-checklist.md)。

### 2.1 边界隔离：`runtimeVersion` 原生指纹对齐
热更新最大的生产事故就是**把依赖新版原生模块的 JS 补丁发给了旧原生包，导致老用户打开即闪退**。必须强制执行：
- **能热更的内容**：纯 JS/TS 业务逻辑、UI 布局与样式、多语言文案、纯 JS 引用的普通图片/配置资产。
- **绝不能热更（必须重打原生包提审）**：
  - 修改 Swift / Objective-C / Kotlin / Java 原生代码；
  - 新增、删除或升级包含原生代码的依赖包（`ios/`、`android/`、Podfile、Gradle 变动）；
  - 修改系统权限声明（`Info.plist` / `AndroidManifest.xml`）、App 图标、启动图、URL Scheme、推送/内购等原生能力配置；
  - 升级 Expo SDK / React Native 大版本；
  - 修改会被 `app.config.js` 静态读取并注入原生工程的构建脚本或内嵌原生资源。
- **工程落地要求**：
  - 明确配置 `runtimeVersion`（固定按原生兼容代际递增，如 `"2.1"`，或使用原生指纹策略 `@expo/fingerprint`）；
  - 只要触碰上述原生边界，**必须提升 `runtimeVersion` 并重新提审商店包**；旧 `runtimeVersion` 的热更通道继续只服务旧包，互不串扰；
  - 强烈建议在项目中加一条 `release:check` 脚本，在发补丁前通过原生指纹自动校验“本次改动是否只动了 JS 层”，**用机器判定代替人工凭感觉猜**。可用命令：
    - 自建或任意项目：`npx @expo/fingerprint .` 生成当前指纹，与上一次提审包记录的指纹比较；
    - EAS 项目：`eas fingerprint:generate -p ios` 生成，`eas fingerprint:compare --build-id <线上包的构建 ID>` 与线上包对比。

### 2.2 静默拉取与“零打扰”生效编排
推荐采用稳健的生命周期策略（不要让 `expo-updates` 在冷启动白屏死等下载）：
- **关掉自带的启动检查，由代码统一调度**：`app.json` 的 `updates` 里设 `"checkAutomatically": "ON_ERROR_RECOVERY"`（只在上次启动崩溃需要恢复时自动检查）。默认值 `ON_LOAD` 会在每次启动自动检查，再加上下面的手动检查就会重复请求、互相抢着下载；
- **开发环境保护**：所有 `Updates.checkForUpdateAsync()` / `fetchUpdateAsync()` / `reloadAsync()` 调用前先判断 `Updates.isEnabled`（开发模式和 Expo Go 里为 `false`，直接调用会报错）；
- **启动不阻塞**：`fallbackToCacheTimeout: 0`（不拖慢首屏启动），在应用启动约 `1.5s` 后后台静默检查更新；
- **回前台节流**：从后台切回前台时做节流（如 `15 分钟`内只查一次），避免用户频繁切 App 产生大量无效请求；
- **保护态守卫（`hasProtectedWork`）**：客户端必须维护一个保护态判断（例如存在未保存草稿、正在录制/播放/训练/支付中）；**只要处于保护态，严禁自动重启或弹紧急重启窗**；
- **分级生效**：
  - **常规补丁**：静默下载到本地，等用户**下次自然冷启动**生效，或在应用退至后台较长时间（如 `≥ 30 分钟`）重新回到安全页且无保护态任务时再平滑重启生效；
  - **紧急止损补丁**（如修复严重线上 Bug）：下载完成后，在用户处于安全落脚页且无保护态任务时，弹出清晰克制的提示框（「发现重要修复，重启即可生效」→「稍后 / 立即重启」）。
  - **客户端怎么知道补丁是紧急的**（必须事先定好，不要让 App 猜）：
    - 自建 Manifest 服务：发布紧急补丁时在 manifest 的 `metadata` 里写一个约定字段（如 `"forceReload": "true"`），客户端从 `checkForUpdateAsync()` / `fetchUpdateAsync()` 返回的 `manifest.metadata` 读取；
    - EAS Update：`eas update` 没有写自定义 manifest `metadata` 的参数（按 eas-cli 16.28 核对），改为在版本策略 JSON 里列出紧急补丁 ID（见 [references/version-policy-schema.md](references/version-policy-schema.md) 的 `ota_urgent_update_ids`），客户端拿已下载补丁的 `manifest.id` 去比对。不要把紧急标记写进 `app.config` 的 `extra`：使用原生指纹策略时这会改变 `runtimeVersion`，补丁反而发不到旧包。

### 2.3 面向用户的细节与排错设计
1. **版本号诚实展示**：关于页主版本号行**永远展示真实已安装的原生版本号与构建号**（如 `2.1 (18)`），绝不被 OTA JS 版本伪造。
2. **隐藏补丁号，长按可查**：不要把晦涩的 OTA 补丁哈希常驻堆在界面上吓唬普通用户；改为**长按版本号临时切换显示短补丁 ID（如 `#a1b2c3d4` 或「内置版本」）**，方便测试和客服排查。
3. **手动检查用轻反馈**：点击版本号手动检查更新时，如果结果为「已是最新版本」或「检查失败，请检查网络」，直接在版本号位置做 2 秒轻量内联提示并自动恢复，**不要弹沉重的系统 Alert 打断用户**；所有用户可见文案**严禁出现 `runtimeVersion`、`channel`、`manifest` 等工程术语**。
4. **通道隔离（`staging` vs `production`）**：任何补丁必须先发到 `staging`（或 `preview`）通道，在真机测试包上验证无闪退、功能正常后，再将**同一份已验证资产**提升至 `production`（支持灰度放量更佳，例如 10% → 50% → 100%）。EAS 常用命令：
   - 把 staging 验证过的那组补丁原样发到正式分支：`eas update:republish --group <补丁组 ID> --destination-branch production --rollout-percentage 10`；
   - 扩大灰度：`eas update:edit <补丁组 ID> --rollout-percentage 50`；
   - 灰度中发现问题，撤回灰度：`eas update:revert-update-rollout --group <补丁组 ID>`；
   - 已全量后回滚到上一组正常补丁：`eas update:republish --group <上一组正常补丁的 ID> --destination-branch production`；回到安装包内置版本：`eas update:roll-back-to-embedded --branch production --runtime-version <版本>`；
   - 自建 Manifest 服务需要自己提供同等的「推生产 / 灰度 / 回滚」能力，并在上线前演练一次；
   - 以上命令按 eas-cli 16.28 核对，执行前用 `eas <命令> --help` 确认当前版本的参数。

### 2.4 iOS 与打包常见暗坑自查
- **iOS `SceneDelegate` 重启白屏坑**：若 iOS 工程采用 `SceneDelegate`，确保主 `window` 正确关联到 `appDelegate.window`，否则调用 `Updates.reloadAsync()` 重启时可能出现白屏。
- **内置包时间戳坑**：`expo-updates` 不会安装比原生安装包编译/提交时间更早的热更补丁；真机验收时，**必须先编译安装测试包，然后再发布新的热更补丁**（顺序反了会导致设备永远停留在内置包）。
- **干净工作区发版**：发布热更新前强制检查 `git status`，禁止把本地未提交的调试代码或测试开关打包发给线上用户。
- **错误与版本关联**：若项目接入了崩溃监控或反馈系统，把当前原生版本 + OTA 短补丁 ID 一并附带上去，避免线上报错后分不清是旧包还是新补丁导致的。

---

## 第 3 步：本地 QA 验收预览模式（零泄露防线）

强更和紧急热更弹窗如果每次都要改线上后台去测，极容易误伤线上用户。建议内置一个**仅限本地开发 / 显式 QA 测试包可见的预览工具条**：
- 支持一键就地预览三种真实态：**推荐更新**、**强制更新**、**紧急热更**；
- **像素 1:1 还原**：预览强制更新时，白色弹窗卡片本体与正式生产完全一致（卡片内不塞假的关闭按钮），仅在卡片外下方遮罩放一个轻量「退出样式预览（仅测试可见）」胶囊防止锁死；
- **零泄露隔离**：
  - 预览状态只存内存，不写持久化存储；
  - 仅在 `__DEV__` 或显式构建环境变量（Expo/RN 使用严格点访问 `EXPO_PUBLIC_QA_PREVIEW === '1'` 而非可选链，确保构建期正确静态内联；非 Expo 项目替换为对应框架的编译期调试宏，如 iOS `#if DEBUG`、Android `BuildConfig.DEBUG`、Flutter `kDebugMode`）时启用；
  - 正式上架归档脚本启动前显式清除本地残留的 QA 与联调环境变量。

---

## 第 4 步：执行工作流（Agent 按此顺序推进）

当你收到用户请求为某个 App 接入或审查「热更新 + 强更」时，按以下 5 步执行：

1. **勘察与定方案**：检查项目的框架类型、现有版本读取方式、路由结构、是否有后台/静态托管，向用户简明汇报拟采用方案（技术栈边界 + 强更配置源 + 热更托管方式）。
2. **先落强更与版本管理**：
   - 定义标准版本策略类型与语义化版本比较纯函数（含完整单元测试）；
   - 实现配置拉取、缓存回退、安全页守卫与强更/可选更新弹窗 UI；
   - 核实版本号读取来自原生二进制接口而非 JS 配置。
3. **再落热更新与安全护栏（若为 RN / Expo）**：
   - 配置 `runtimeVersion`、更新源与通道（`staging` / `production`），`checkAutomatically` 设为 `ON_ERROR_RECOVERY`，并定好紧急补丁的标记方式；
   - 实现启动延迟检查、前台节流、保护态守卫（`hasProtectedWork`）、安全页重启策略；
   - 改造关于页版本号（原生版本展示 + 点击手动轻检查 + 长按看补丁号）；
   - 增加发版前原生指纹检查脚本（判断可热更 vs 必须提审）。
4. **接入本地 QA 预览与单元测试**：补齐版本比较、忽略记忆、断网防强更锁死、保护态拦截重启等关键单元测试。
5. **输出真机验收清单**：对照 [references/ota-decision-and-qa-checklist.md](references/ota-decision-and-qa-checklist.md) 逐项列出需要真机验证的步骤与当前完成状态，确保无未验证的盲区。
