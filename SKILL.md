---
name: app-ota-and-force-update
description: >-
  Design, implement, audit, and verify production-ready App OTA hot updates and
  App Store / Google Play force-update (version management) mechanisms. Use when
  adding over-the-air updates (Expo Updates / React Native), building optional or
  forced store update prompts, checking whether a change can ship via OTA under
  Apple App Store Review Guidelines 2.5.2 / 2.5.19 and License Agreement 3.3.1(B)
  or requires a store submission, designing safe reload guards, or auditing an
  app's update architecture before launch. 适用于为移动 App 设计、接入、排查和验收热更新（OTA）与商店强更/版本管理机制，以及依据苹果 2.5.2 / 2.5.19 / 3.3.1(B) 判断改动能否热更或必须提审。
---

# App 热更新（OTA）与商店强更标准实施指南

> 语言约定：请始终使用**用户当前提问的语言**回复（如用户用英文提问则全程用英文回复，用中文提问则用中文回复）。

本 Skill 帮助 AI 编程助手为移动 App 设计并落地一套**守住合规边界、防闪退、不打断用户、上线可验证**的「热更新（OTA）+ 商店强更 / 版本管理」体系。

**阅读约定（硬原则 vs 推荐值）**：
- 文中标注为**铁律 / 红线 / 必须**的内容属于核心判断框架，不可妥协；
- 文中的具体时间间隔、百分比等数字（如 15 分钟节流、30 分钟后台自动重启、10% 起始灰度）均为**推荐起始示例**，应按业务体量与使用场景调整。

核心定位：
- **热更新（OTA）**：用于在遵守平台审核规则的前提下，快速抢修线上已有功能的 Bug、样式错位与紧急止损，降低等待审核期间的线上损失；
- **商店强更 / 版本管理**：用于兜住原生层变更、后端接口协议不兼容、数据结构升级或重大功能迭代的底线，避免老版本客户端静默报错；
- **两者互补，且必须从 v1.0 上架前就埋好**——没有内置更新检查逻辑的老版本，未来永远收不到你的任何更新提示。

---

## 第 0 步：先摸底技术栈与合规红线（动手写代码前必做）

在设计方案前，先检查当前项目结构并向用户确认以下信息（能从代码库直接看出的不要重复问）：

1. **客户端技术栈**：
   - **React Native / Expo**：支持 **商店强更** + 在合规边界内的 **JS 层热更新（OTA）**。
   - **纯原生 Swift / UIKit / SwiftUI 或 Kotlin / Jetpack Compose**：支持 **商店强更**；**严禁**尝试动态下发可执行原生代码（iOS 违反 App Review Guidelines 2.5.2；Google Play 禁止从 Play 以外下载 dex / JAR / .so，也禁止 App 绕过 Play 自我更新），有拒审或下架风险，如需动态调整内容与入口开关应走远程配置或 Server-Driven UI。
   - **Flutter**：支持 **商店强更**；如确需热更须单独评估合规补丁方案，默认先落地商店版本管理。
2. **版本策略配置托管方式**：
   - **独立静态 JSON（最简入门）**：无自建后端时，可将一份静态版本策略 JSON 托管在 Cloudflare R2 / OSS / S3 / Supabase / GitHub Pages。
   - **统一模块化远程配置（推荐与后端联动）**：若项目已接入或计划接入统一远程配置（见配套 Skill `app-remote-config-and-crash-alert`），直接将版本策略作为其中的 `release_notes` 分组，与独立静态 JSON 保持**完全同构的字段协议**（详见 [references/version-policy-schema.md](references/version-policy-schema.md)）。
   - **纯客户端 iOS 零托管兜底（仅推荐更新）**：连静态 JSON 都不想托管时，可查询苹果公开的 iTunes Lookup 接口拿商店最新版本；但它有缓存延迟且无法表达最低支持版本，**不能用来做强制更新**。
3. **热更新托管选型（仅 RN / Expo）**：
   - **个人起步 / 快速上线（默认推荐）**：使用 **Expo EAS Update**，零运维快速跑通，先专注把客户端护栏做稳。
   - **多 App 矩阵 / 成本敏感 / 自主可控（进阶）**：按 `expo-updates` 开放协议自建 Manifest 服务端 + 对象存储 + 代码签名证书。

### 合规红线与三项苹果官方条款（必须向用户说清）

**核心判断：技术上能不能热更，跟合规上该不该提审，是两码事。** 哪怕一个新功能全部用 JS 实现、一行原生代码都没动，合规上依然应当走商店提审。

| 官方条款 | 实际约束 |
| --- | --- |
| **App Store Review Guidelines 2.5.2** | 禁止通过下载、安装或执行代码来**引入或更改** App 的特性或功能 |
| **Apple Developer Program License Agreement 3.3.1(B)** | 有条件允许下载**解释型代码**（如 JS），前提是：① 不引入与原有用途和宣传不符的功能、不改变 App 主要用途；② 不绕过代码签名、沙盒等系统安全机制；③ 不借此为其他 App 开设应用商店 |
| **App Store Review Guidelines 2.5.19** | 禁止在安装包中**故意隐藏、休眠或未披露**功能（例如提前写进包里、送审时藏起入口、过审后通过远程开关打开）——哪怕一行热更代码都没下发，同样可能导致 App 下架甚至开发者账号被终止 |

> **Google Play 同样有边界**：Play 允许解释型代码（如 JS）在运行时加载，但下发内容不得违反 Play 政策；通过 Play 分发的 App 只能跳 Play 更新，不能自行下载安装 APK。

> **灰区与风险声明**：苹果官方条款并未对“所有 Bug 修复走热更新”给予书面豁免。本 Skill 中的“🟢 可考虑热更”只代表**对照官方条款后相对低风险的自查边界**，不代表 100% 零风险；遇到拿不准的改动，一律保守走商店提审。完整绿 / 黄 / 红分级与「保存稿子」三情景对照见 [references/ota-decision-and-qa-checklist.md](references/ota-decision-and-qa-checklist.md)。

---

## 第 1 步：落地「商店强更与版本管理」（全技术栈通用，v1.0 必配）

详细公开协议、字段定义、独立/集成两种形态与版本比较边界见 [references/version-policy-schema.md](references/version-policy-schema.md)。

### 1.1 架构设计要点
1. **拉取与缓存策略**：
   - 冷启动后异步拉取（不阻塞首屏渲染），启动与用户手动重查默认拉**全量**策略；切回前台按合理间隔（推荐起始值如 15–30 分钟，按需调整）静默刷新；强更弹窗正在显示时不节流，回前台立即核对，否则断网或撤销强更后用户仍被锁住；
   - 支持本地持久化缓存用于离线展示可选更新与兜底，但严格遵守下方铁律二；
   - 演进本地配置缓存结构时保持**向后兼容**（若发生 OTA 回滚到旧版内置包，旧代码仍须能读懂更新策略，不能因字段改名导致强更提示丢失）。
2. **分级更新语义（两档区分）**：
   - **可选更新（推荐更新）**：当 `installed_native_version < latest_version` 且 `>= min_supported_version` 时弹出，展示更新亮点，提供「立即更新」和「稍后再说」；用户关闭后本地记录已忽略的 `latest_version`，只有服务端版本**高于**已忽略版本才再次提示。
   - **强制更新（硬底线）**：当 `installed_native_version < min_supported_version`（或 `force_update === true` 且 `< latest_version`）时弹出，**不提供关闭按钮，不允许点击遮罩或返回键跳过**，仅提供直跳应用商店的主按钮；用户切去商店未更新又切回 App 时，弹窗仍须保持锁定态（仅当回前台核对明确失败或后台撤销强更时才改为可关闭，见铁律二）。
3. **强更不是安全边界**：断网即可绕过。旧版本会写坏数据或接口已不兼容时，服务端必须同时拒绝旧版本请求。

### 1.2 四条绝对不能踩的硬红线
1. **铁律一：永远对比“已安装的原生二进制版本号”**
   - 必须从原生系统 API 读取（Expo 使用 `expo-application` 的 `nativeApplicationVersion`；iOS 原生读 `CFBundleShortVersionString`；Android 读 `versionName`）。
   - **严禁**读取打包在 JS Bundle 里的 `app.json` / `expoConfig.version`！否则一次热更新就会把客户端版本号“冒充”成新版本，彻底击穿强更机制。
2. **铁律二：强更只认“实时核对成功且配置合法”的结果（防断网与错配锁死）**
   - **防断网锁死**：绝不能在冷启动断网、拉取失败时拿历史本地缓存触发强更；强更必须基于本次运行实时核对成功的状态（`source === 'live'`，请求须绕过系统本地 HTTP 缓存，服务器返回 `304` 也算核对成功），之后若前台核对失败须降回 `cache` 暂停强更。
   - **防后台错配锁死**：触发强更前必须同时校验 ① `latest_version` 为非空合法语义化版本且**严格高于当前已安装版本**（确认商店确有新版可升）；② `min_supported_version` 不大于 `latest_version`（防止后台把最低版本误填高于最新版，把当前最新版用户锁死在无法更新的死循环里）；③ 至少满足一个触发条件：已安装版本低于 `min_supported_version`，或 `force_update` 严格为布尔 `true`；④ `store_url` 属于本平台官方商店域名/scheme 且匹配**本 App 的商店 ID / 包名**（不放行任意 `https:` 链接；**不要用 React Native 自带的 `URL` 做这项校验**，它会误读 `https://evil.com/a@apps.apple.com/...` 的域名，直接用参考实现里的严格解析）；⑤ 若策略包含 `app` 字段须与本 App 身份一致；⑥ 若策略包含 `min_os_version`，本机系统须达到要求（否则商店里装不上新版本，强更等于锁死；没有内置这项检查的已发布旧版本不受保护，处理办法见字段说明）。任一项不合法一律安全降级为不弹窗。
3. **铁律三：商店更新永远优先于热更新（OTA）**
   - 当同时检测到商店新版本（尤其是强更）和 OTA 补丁时，**优先处理商店更新**，不要在用户已经需要换原生大包时再弹热更提示或双弹冲突。
4. **铁律四：只在安全落脚页弹出，绝不打断核心任务**
   - 必须等待冷启动动画、首屏初始化、配置水合完成后，且用户处于安全落脚页（如首页、关于页）才展示更新弹窗；
   - 禁止在录制、编辑草稿、支付、表单提交、训练计时等活跃任务过程中突然弹出遮挡。

---

## 第 2 步：落地「热更新（OTA）」安全护栏（React Native / Expo）

完整双维度门禁、绿 / 黄 / 红决策表与三层真机验收清单见 [references/ota-decision-and-qa-checklist.md](references/ota-decision-and-qa-checklist.md)。

### 2.1 双维度门禁：合规门禁 + `runtimeVersion` 技术门禁
每次发版前必须**同时通过两道门禁**，才可考虑走热更新：
1. **合规门禁（先问该不该热更）**：本次改动是否仅限于修复已有功能的 Bug、布局错位、文案/样式微调？只要涉及**新增业务功能、改变会员/订阅/支付机制、或隐藏功能过审后开启**，即使零原生改动也必须走商店提审（或禁止）。
2. **技术门禁（再问能不能热更）**：是否触碰了任何原生边界——Swift/ObjC/Kotlin/Java 代码、含原生代码的依赖增删升级、系统权限声明（`Info.plist`/`AndroidManifest.xml`）、App 图标/启动图/URL Scheme/推送/内购原生配置、Expo SDK / RN 大版本升级、`app.config.js` 静态注入原生的配置或文件。只要触碰任意一项，必须重打原生包提审。

**工程隔离与防回退要求**：
- **新商店版本隔离 `runtimeVersion`**：建议每次发布新的商店版本（即使只含纯 JS 新功能）都使用独立的 `runtimeVersion`（例如「商店版本 + 修订号」`2.2.0-r1`；若用 `fingerprint` 策略，确认没有配置跳过版本号，否则纯 JS 的新商店版本会与旧包共用同一个 `runtimeVersion`），确保旧包热更通道与新包互不串扰；
- **机器指纹取代人工记忆**：在项目中增加发版前校验脚本（如 `release:check`），对比当前原生指纹与线上已归档包的基线指纹（可用 `npx @expo/fingerprint .` 或 `eas fingerprint:compare --build-id <线上包构建 ID>`）；
- **发新商店包前防热修回退**：线上旧版本如果发过紧急热更补丁，下一次发新商店包前**必须验证这些热修改动已完整保留在新包里**，防止用户升级商店新版后老 Bug“复活”。保留合并历史的仓库可用 `git merge-base --is-ancestor` 自动化校验；使用 `cherry-pick` 或 `squash merge` 的仓库提交号会变化，不能只看 Git 祖先关系，应结合补丁 diff 比对与回归测试确认修复未丢失。

### 2.2 静默拉取与“零打扰”生效编排
- **关闭重复的自带启动检查**：`app.json` 的 `updates.checkAutomatically` 设为 `"ON_ERROR_RECOVERY"`（只在上次启动崩溃需要恢复时自动检查），避免默认 `ON_LOAD` 与代码里的手动调度重复请求、互相抢下载；
- **开发环境保护**：所有 `Updates.checkForUpdateAsync()` / `fetchUpdateAsync()` / `reloadAsync()` 调用前先判断 `Updates.isEnabled`（开发模式和 Expo Go 里为 `false`）；
- **启动不阻塞 & 回前台节流**：`fallbackToCacheTimeout: 0`，启动后略作延迟（如 `~1.5s`）静默检查；切回前台按合理间隔节流（推荐起始值如 `15 分钟`），避免高频切换 App 产生无效请求；
- **保护态守卫（`hasProtectedWork`）**：客户端维护全局保护态判断，必须同时覆盖**当前活跃任务**（录制/播放/训练/表单提交）、**压在路由栈底的未保存草稿**，以及**进行中的内购/恢复交易**（防用户在交易中途或切换至关于页时被重启冲掉状态）；只要处于保护态，严禁自动重启或弹紧急重启窗；
- **分级生效与后台计时准确性**：
  - **常规补丁**：静默下载，等用户**下次自然冷启动**生效；若需支持“长后台回前台自动重启”（推荐起始值如 `≥ 30 分钟`），**只能把真正进入 `background` 记为驻留起点**，忽略下拉控制中心/系统弹窗导致的短暂 `inactive`，且仅在回到安全落脚页且无保护态任务时触发；
  - **紧急止损补丁**：下载完成后，在用户处于安全落脚页且无保护态任务时，弹出清晰克制的提示框（「发现重要修复，重启即可生效」→「稍后 / 立即重启」）；
  - **紧急补丁标记方式（提前定好，不让 App 猜）**：
    - 自建 Manifest 服务：在 manifest `metadata` 写入约定字段（如 `"forceReload": "true"`）；
    - EAS Update：`eas update` 无自定义 manifest `metadata` 参数，改在版本策略 JSON 的 `ota_urgent_update_ids` 列出紧急补丁 ID，客户端用 `manifest.id` 比对。`eas update:republish` 会生成**新的补丁 ID**，必须填推到生产那次输出的 ID，不能填 staging 测试时的 ID。不要把紧急标记写进 `app.config` 的 `extra`（使用指纹策略时会改变 `runtimeVersion`）。
  - **手动重启按钮的 UI 反馈契约**：Expo 官方 `Updates.reloadAsync()` 返回 `Promise<void>`。如果项目为了加入保护态检查而封装了重启函数（如 `tryReload()`），当因保护态或 OTA 未启用被拦截、或底层抛错时，**必须向 UI 返回明确状态并提示用户原因**，绝不能静默吞掉点击让「立即重启」像死按钮。

### 2.3 面向用户的细节、灰度分桶与排错设计
1. **版本号诚实展示**：关于页主版本号行**永远展示真实已安装的原生版本号与构建号**（如 `2.1 (18)`），绝不被 OTA JS 版本伪造。
2. **隐藏补丁号，长按可查**：不要把晦涩的补丁哈希常驻界面；改为**长按版本号临时切换显示短补丁 ID（如 `#a1b2c3d4` 或「内置版本」）**，方便测试和客服排查。
3. **手动检查用轻反馈**：点击版本号手动检查更新时，对于「已是最新版本」或「检查失败，请检查网络」这类无需决策的状态，直接在版本号行做约 2 秒的轻量内联提示并自动恢复，不弹沉重的系统 Alert；所有面向用户的文案**严禁暴露 `runtimeVersion`、`channel`、`manifest` 等工程术语**。
4. **通道隔离（`staging` vs `production`）与回滚演练**：
   - 补丁必须先发 `staging`（或 `preview`）通道，真机验证通过后，再将**同一份已验证资产**提升至 `production`（支持按比例灰度更佳，如 10% → 50% → 100%）。
   - **灰度分桶键铁律（自建服务）**：必须按客户端随机生成的匿名 `device_id` 做稳定分桶，**切忌用“当前补丁号”分桶**（同一批新装设备的当前补丁号相同，会全部落进同一组导致灰度失效）；
   - **进阶可选（定向灰度验证）**：在正式全量放量前，支持按受控灰度分组或测试通道先行验证，确认稳定后再逐步扩大放量比例；
   - **原样推到生产的补丁必须用生产环境变量打包**：发布通道决定发给谁，构建环境决定哪些变量被打进 JS；用测试环境打包的补丁提升后，测试接口地址会跟着进生产。EAS 的发布、灰度、撤回和回滚命令见 [references/ota-decision-and-qa-checklist.md](references/ota-decision-and-qa-checklist.md)。
   - 自建 Manifest 服务需具备同等的“推生产 / 灰度 / 暂停（0%）/ 回滚”能力，且在上线前真实演练一次。

### 2.4 iOS 与打包常见暗坑自查
- **iOS `SceneDelegate` 重启白屏坑**：采用 `SceneDelegate` 时确保主 `window` 正确绑定到 `appDelegate.window`，否则 `Updates.reloadAsync()` 重启可能白屏。
- **内置包时间戳坑**：`expo-updates` 不会安装比原生安装包编译/提交时间更早的热更补丁；真机验收时**必须先装测试包，再发布热更补丁**。
- **干净工作区发版**：发布热更新前强制核查 `git status`，禁止把未提交的本地调试代码或测试开关发给线上用户。
- **错误与版本关联**：若接入了崩溃监控或业务报错上报（见配套 Skill `app-remote-config-and-crash-alert`），把真实原生版本 + OTA 短补丁 ID + 通道一并附带上去，确保线上报错能一眼分清是旧包还是新补丁引入。

---

## 第 3 步（进阶可选）：本地 QA 预览模式与归档包防泄露

> 本节适合高频发版、多版本并行或含复杂强更/活动态的 App；刚起步的最小项目可先完成第 1–2 步，后续再按需补齐。

为了避免每次测强更或紧急热更弹窗都要修改线上后台误伤用户，可内置**仅限本地开发 / 显式 QA 包可见的预览条**：
- 支持一键就地预览三种真实态：**推荐更新**、**强制更新**、**紧急热更**；
- **像素 1:1 还原**：预览强制更新时，白色弹窗卡片本体与正式生产完全一致（卡片内不塞假关闭按钮），仅在卡片外下方遮罩放轻量「退出样式预览（仅测试可见）」胶囊防止锁死；
- **零泄露四重隔离**：
  1. 预览状态仅存内存，不写持久化存储；
  2. 仅在 `__DEV__` 或显式编译期变量开启（Expo/RN 必须使用严格点访问 `process.env.EXPO_PUBLIC_QA_PREVIEW === '1'` 而非可选链，避免 Babel 在 Release 打包时不内联；原生/Flutter 替换为 `#if DEBUG`、`BuildConfig.DEBUG`、`kDebugMode`）；
  3. **React Compiler（Expo SDK 54+）兼容坑**：开启 React Compiler 时，严禁让普通函数隐式读取模块级可变预览变量（会被编译缓存导致点击预览无反应），必须收进响应式 Store（如 `useSyncExternalStore`）并显式传参；
  4. **打包隔离与哨兵扫描**：本地 QA 包仅走 Development 签名、不打 `.xcarchive`；正式归档脚本启动前显式清除残留 QA 环境变量；进阶可在 QA 模块埋编译期折叠哨兵常量（如 `__QA_PREVIEW_ENABLED__`），归档门禁扫描 `main.jsbundle`（同时检查 UTF-8 与 Hermes UTF-16LE）确认未泄露。

---

## 第 4 步：执行工作流（Agent 按此顺序推进）

当你收到用户请求为某个 App 接入、改造或审查「热更新 + 强更」时，按以下 5 步执行：

1. **勘察与定方案**：检查项目的框架类型、现有版本读取方式、路由结构、配置托管形态（独立静态 JSON 还是统一远程配置 `release_notes` 分组），明确合规边界与拟落地档位，向用户简明汇报。
2. **先落强更与版本管理**：
   - 定义公开标准版本策略类型（已有项目若字段不同则做适配映射）与语义化版本比较纯函数（含完整单元测试）；
   - 实现全量拉取、缓存向后兼容、实时核对状态与失败降级（`source === 'live'`）、安全页守卫与强更/可选更新弹窗 UI；
   - 核实版本号读取来自原生二进制接口而非 JS 配置。
3. **再落热更新与安全护栏（若为 RN / Expo）**：
   - 配置 `runtimeVersion`、更新源与通道（`staging` / `production`），`checkAutomatically` 设为 `ON_ERROR_RECOVERY`，并定好紧急补丁标记方式；
   - 实现启动延迟检查、前台节流、覆盖草稿与交易的 `hasProtectedWork`、只认 `background` 计时的长后台重启策略、以及带明确 UI 反馈的手动重启封装；
   - 改造关于页版本号（原生版本展示 + 点击手动轻检查 + 长按看短补丁 ID）；
   - 增加发版前原生指纹校验与热修防回退检查流程。
4. **补齐关键单元测试（按需接入进阶 QA 预览）**：覆盖版本比较边界、可选更新忽略记忆、断网冷启动防强更锁死、系统版本过低防锁死、伪造商店链接拦截、同步失败降级暂停强更、保护态拦截重启。
5. **输出三层真机验收清单**：对照 [references/ota-decision-and-qa-checklist.md](references/ota-decision-and-qa-checklist.md) 逐项列出「安装包内嵌配置 / 线上签名与资源哈希 / 真机冷启动运行态」的验证步骤，明确标注哪些已在本地测试通过、哪些仍需真机验证。
