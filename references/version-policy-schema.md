# 商店更新与强制更新：公开标准 JSON 协议与判断规则

本协议不绑定任何特定后端语言或云厂商，并且与配套开源 Skill `app-remote-config-and-crash-alert` 保持**完全同构的字段命名**，方便项目从最简静态文件平滑演进到统一模块化远程配置。

---

## 1. 两种接入形态（同一套公开字段协议）

### 形态 A：独立静态版本策略 JSON（最简入门，无后端即可用）

可直接存为静态文件放到 Cloudflare R2 / AWS S3 / OSS / CDN，或由任意后端接口直接返回（示例见 [assets/version-policy.example.json](../assets/version-policy.example.json)）：

```json
{
  "schema_version": 1,
  "updated_at": "2026-01-15T08:00:00Z",
  "platforms": {
    "ios": {
      "latest_version": "2.2.0",
      "min_supported_version": "2.0.0",
      "force_update": false,
      "store_url": "https://apps.apple.com/app/id0000000000",
      "release_notes": {
        "zh-Hans": "1. 优化了启动速度\n2. 修复了部分机型偶发闪退的问题",
        "en": "1. Faster cold start\n2. Fixed occasional crashes on some devices"
      },
      "ota_urgent_update_ids": []
    },
    "android": {
      "latest_version": "2.2.0",
      "min_supported_version": "2.0.0",
      "force_update": false,
      "store_url": "https://play.google.com/store/apps/details?id=com.example.app",
      "release_notes": {
        "zh-Hans": "1. 优化了启动速度\n2. 修复了部分机型偶发闪退的问题",
        "en": "1. Faster cold start\n2. Fixed occasional crashes on some devices"
      },
      "ota_urgent_update_ids": []
    }
  }
}
```

### 形态 B：嵌入统一模块化远程配置（推荐与 `app-remote-config-and-crash-alert` 联动）

如果项目已经使用统一远程配置 JSON，直接把上面的 `platforms` 对象作为 `sections.release_notes.data` 嵌入即可，无需再单独开一个版本检查接口：

```json
{
  "schema_version": 1,
  "app": "my-app",
  "version": 12,
  "updated_at": "2026-01-15T08:00:00Z",
  "mode": "full",
  "sections": {
    "release_notes": {
      "updated_at": "2026-01-15T08:00:00Z",
      "data": {
        "platforms": {
          "ios": {
            "latest_version": "2.2.0",
            "min_supported_version": "2.0.0",
            "force_update": false,
            "store_url": "https://apps.apple.com/app/id0000000000",
            "release_notes": {
              "zh-Hans": "1. 优化了启动速度",
              "en": "1. Faster cold start"
            },
            "ota_urgent_update_ids": []
          }
        }
      }
    }
  }
}
```

> **已有项目兼容说明**：如果你的老后端已经使用了不同字段名（例如 `version` / `min_version` / `content`），**不要强改线上老接口破坏老版本客户端**；只需在客户端适配层将旧字段映射成下方的统一模型即可。若老接口的 `content` 是纯字符串而非多语言对象，适配层可将其包装为默认语言条目，或让 `resolveLocalizedNotes` 同时兼容 `string | Record<string, string>`。

### 公开标准字段说明

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `latest_version` | `string` | 当前应用商店已**正式审核通过并全量可见**的最新原生版本号（切勿在提审中提前填写） |
| `min_supported_version` | `string` | 允许继续使用的最低原生版本号；低于此版本的客户端一律触发**强制更新** |
| `force_update` | `boolean` | 紧急开关：设为 `true` 时，所有低于 `latest_version` 的旧版一律按强更处理（用于线上严重兼容性止损） |
| `store_url` | `string` | 对应平台的商店升级链接（客户端须校验平台官方商店域名/scheme 及目标 App 身份，绝不放行任意 `https:` 地址） |
| `release_notes` | `Record<locale, string>` | 按语言分发的更新说明；当前语言缺失时回退英文或默认文案，允许为空字符串 |
| `ota_urgent_update_ids` | `string[]`（可选） | 仅 RN / Expo 且用 EAS Update 时需要：列出要按「紧急止损补丁」处理的热更补丁 ID（取 `eas update --json` 输出里对应平台的 update ID）。自建 Manifest 服务可改用 manifest `metadata` 标记 |

客户端遇到未知字段直接忽略，缺少可选字段按空值处理，确保协议向前演进不破坏旧版本。

---

## 2. 客户端判定参考实现（含配置合法性、商店域名与应用身份校验）

```ts
type PolicySource = 'none' | 'cache' | 'live';
type StorePlatform = 'ios' | 'android';

interface AndroidStoreRule {
  host: string;                 // 允许的第三方商店域名，如 "app.mi.com"
  pathPrefix?: string;          // 可选路径前缀，如 "/details"
  packageQueryParam?: string;   // 若包名在 query 参数中（如 "id" / "pkgName"），按精确相等校验
  packagePathPattern?: RegExp;  // 若包名在路径段中（如 /^\/app\/([^/]+)$/），第 1 捕获组精确等于包名
}

interface StoreIdentity {
  appId?: string;          // 期望的业务 app 标识（若策略带 app 字段则强校验）
  platform: StorePlatform;
  iosAppId?: string;       // 如 "1234567890"（纯数字，不含 id 前缀）
  androidPackage?: string; // 如 "com.example.app"
  extraAndroidStoreRules?: AndroidStoreRule[]; // 国内第三方商店必须显式提供精确提取规则，严禁子串包含匹配
}

type UpdatePromptAction =
  | { kind: 'none' }
  | { kind: 'force'; latestVersion: string; storeUrl: string; notes: string }
  | { kind: 'optional'; latestVersion: string; storeUrl: string; notes: string };

const SEMVER_CORE_RE = /^\d+(?:\.\d+)*$/;

function parseSemver(raw: unknown): number[] | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const core = trimmed.replace(/^v/i, '').split(/[-+]/, 1)[0];
  if (!SEMVER_CORE_RE.test(core)) return null;
  const parts = core.split('.').map((part) => Number.parseInt(part, 10));
  return parts.every((n) => Number.isFinite(n) && n >= 0) ? parts : null;
}

function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

function isValidStoreUrl(rawUrl: unknown, identity: StoreIdentity): boolean {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  const trimmed = rawUrl.trim();
  // 注：部分旧版裸 React Native 的 URL polyfill 仅解析 http(s) 的 hostname/pathname，
  // 对 itms-apps:// 或 market:// 做兼容性正则兜底可避免被误判拒绝
  const customScheme = trimmed.match(/^(itms-apps|market):\/\/([^/?#]+)([^?#]*)(?:\?([^#]*))?/i);
  let protocol: string;
  let host: string;
  let pathname: string;
  let searchParams: URLSearchParams;
  if (customScheme) {
    protocol = `${customScheme[1].toLowerCase()}:`;
    host = customScheme[2].toLowerCase();
    pathname = customScheme[3] || '';
    searchParams = new URLSearchParams(customScheme[4] || '');
  } else {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return false;
    }
    protocol = parsed.protocol.toLowerCase();
    host = parsed.hostname.toLowerCase();
    pathname = parsed.pathname;
    searchParams = parsed.searchParams;
  }

  if (identity.platform === 'ios') {
    if (protocol !== 'https:' && protocol !== 'itms-apps:') return false;
    if (host !== 'apps.apple.com' && host !== 'itunes.apple.com') return false;
    if (!identity.iosAppId || !/^\d+$/.test(identity.iosAppId)) return false;
    return new RegExp(`/id${identity.iosAppId}(?:$|/)`).test(pathname);
  }

  if (identity.platform === 'android') {
    if (!identity.androidPackage) return false;
    if (protocol === 'market:') {
      return host === 'details' && searchParams.get('id') === identity.androidPackage;
    }
    if (protocol === 'https:') {
      if (host === 'play.google.com') {
        return pathname === '/store/apps/details' && searchParams.get('id') === identity.androidPackage;
      }
      // 第三方安卓商店必须按显式链接结构提取包名并做精确相等校验；无法可靠提取的一律拒绝，严禁使用字符串 includes
      const rules = identity.extraAndroidStoreRules ?? [];
      return rules.some((rule) => {
        if (rule.host.toLowerCase() !== host) return false;
        if (rule.pathPrefix && !pathname.startsWith(rule.pathPrefix)) return false;
        if (rule.packageQueryParam) {
          return searchParams.get(rule.packageQueryParam) === identity.androidPackage;
        }
        if (rule.packagePathPattern) {
          const matched = pathname.match(rule.packagePathPattern);
          return matched?.[1] === identity.androidPackage;
        }
        return false;
      });
    }
  }
  return false;
}

function evaluateStoreUpdate(params: {
  installedNativeVersion: string;      // 必须来自原生二进制，绝非 JS bundle 版本
  remotePolicy: PlatformPolicy | null;
  policyAppId?: string;                // 若策略外层含 app 字段，传入此处做跨 App 校验
  identity: StoreIdentity;
  policySource: PolicySource;          // live：最近一次实时核对成功；失败时须降回 cache
  dismissedVersion: string | null;     // 用户点击“稍后再说”时记录的 latest_version
}): UpdatePromptAction {
  const { installedNativeVersion, remotePolicy, policyAppId, identity, policySource, dismissedVersion } = params;

  // 0. 身份、类型与目标版本合法性前置校验（任一异常直接返回 none，绝不锁死用户）
  if (policyAppId !== undefined && identity.appId && policyAppId !== identity.appId) {
    return { kind: 'none' };
  }
  if (!remotePolicy || typeof remotePolicy !== 'object') return { kind: 'none' };
  if (!parseSemver(installedNativeVersion)) return { kind: 'none' };
  if (!parseSemver(remotePolicy.latest_version)) return { kind: 'none' };
  if (!isValidStoreUrl(remotePolicy.store_url, identity)) return { kind: 'none' };

  const latestVersion = remotePolicy.latest_version.trim();
  const hasMinVersion = typeof remotePolicy.min_supported_version === 'string' && remotePolicy.min_supported_version.trim() !== '';
  if (remotePolicy.min_supported_version !== undefined && remotePolicy.min_supported_version !== '' && !parseSemver(remotePolicy.min_supported_version)) {
    return { kind: 'none' };
  }
  // 关键防错配：若后台误填 min_supported_version > latest_version（商店根本没有满足最低要求的版本），严禁强更锁死用户
  if (hasMinVersion && compareSemver(remotePolicy.min_supported_version!, latestVersion) > 0) {
    return { kind: 'none' };
  }

  const belowLatest = compareSemver(installedNativeVersion, latestVersion) < 0;
  // 没有真实可升级的更高商店版本时，绝不弹出更新或强更
  if (!belowLatest) return { kind: 'none' };

  const belowMin = hasMinVersion && compareSemver(installedNativeVersion, remotePolicy.min_supported_version!) < 0;
  const forceFlag = remotePolicy.force_update === true;

  // 1. 强更判定：仅在实时核对成功（live）且商店确有新版可升时生效；断网或同步失败降回 cache 后暂停强更
  // （注：非 live 时落入下方 optional 属于有意设计——不锁死用户，但允许在未忽略过该版本时温和提示；如希望离线完全静默，可同样限制 optional 仅在 live 弹出）
  if (policySource === 'live' && (belowMin || forceFlag)) {
    return {
      kind: 'force',
      latestVersion,
      storeUrl: remotePolicy.store_url.trim(),
      notes: resolveLocalizedNotes(remotePolicy.release_notes),
    };
  }

  // 2. 可选更新判定：若用户已忽略过该版本，则不再反复弹出
  if (dismissedVersion !== latestVersion) {
    return {
      kind: 'optional',
      latestVersion,
      storeUrl: remotePolicy.store_url.trim(),
      notes: resolveLocalizedNotes(remotePolicy.release_notes),
    };
  }

  return { kind: 'none' };
}
```

### 缓存与回滚兼容要点
- **启动与手动重查走全量**：如果使用动态接口，冷启动和手动重查默认拉全量策略，避免因历史缓存过旧而漏掉后台删除或回退的变更；
- **同步失败即时降级**：当网络超时、断网或返回异常时，把 `policySource` 从 `'live'` 降回 `'cache'`（有缓存）或 `'none'`（无缓存）；
- **缓存格式向后兼容**：热更新升级时如果调整本地缓存结构，保留对旧字段的读写兼容，防止回滚到旧版内置包后读不到版本策略。

---

## 3. 语义化版本对比的常见边界坑

编写 `compareSemver(a, b)` 时务必覆盖以下单测用例并锁定一致语义：

1. **数字比较而非字符串比较**：`compareSemver("2.10.0", "2.2.0") > 0`（字符串比较会把 `"2.10.0"` 误判为小于 `"2.2.0"`）。
2. **分段长度不一致**：`compareSemver("2.1", "2.1.0") === 0`，且 `compareSemver("2.1.1", "2.1") > 0`。
3. **前导 `v` 前缀**：剥离前导 `v`/`V` 后正常比较，如 `compareSemver("v2.1.0", "2.1.0") === 0`。
4. **预发布后缀规则（二选一保持全项目一致）**：App Store 原生 `CFBundleShortVersionString` 不含 `-beta` 后缀，最简策略是剥离 `-` / `+` 后缀仅比数字主段（`compareSemver("2.1.0-beta.1", "2.1.0") === 0`）；若项目面向带预发布号的 Android/内测分发，可改按 SemVer 2.0 规定 `2.1.0-beta.1 < 2.1.0`。无论选哪一种，都须写单测锁定且绝不抛异常。
5. **非法或空字符串容错**：`compareSemver("", "2.1.0") === 0`、`compareSemver("invalid", "2.1.0") === 0`（安全返回 `0`，不触发误强更，绝不抛出未捕获异常）。
6. **切忌把 Build 号混进主版本比对**：主版本用 `major.minor.patch` 对比即可；除非确有按 build 精确控制需求，否则保持语义清晰。

---

## 4. 商店跳转链接建议

- **iOS**：优先尝试 `itms-apps://apps.apple.com/app/id<APP_ID>`，失败回退 `https://apps.apple.com/app/id<APP_ID>`。
- **Android**：优先尝试 `market://details?id=<PACKAGE_NAME>`，失败回退 `https://play.google.com/store/apps/details?id=<PACKAGE_NAME>`。
- **强更弹窗返回态**：用户点击「前往更新」切出到商店后，若未更新直接切回 App，强更弹窗必须依然保持锁定状态，直到用户真正安装新版本。

---

## 5. 没有任何托管时的 iOS 兜底：iTunes Lookup（只能做推荐更新）

纯客户端 iOS App 不想托管 JSON 时，可以直接查苹果公开接口拿商店里的最新版本：

```text
GET https://itunes.apple.com/lookup?bundleId=<BUNDLE_ID>&country=<两位国家码，如 cn / us>
```

- 读 `results[0].version` 作为 `latest_version`，`results[0].trackViewUrl` 作为 `store_url`，`results[0].releaseNotes` 作为更新说明；`resultCount` 为 0 时当作没有新版本。
- **必须带 `country`**：App 没在美区上架时不带会查不到；按用户设备地区或主要销售地区传入。
- **有缓存延迟**：新版过审上架后，接口可能延迟数小时才返回新版本号，不能当实时数据。
- **只能做推荐更新**：接口没有「最低支持版本」，所以**不能用它触发强制更新**；需要强更时仍应托管第 1 节的标准 JSON。
- 同样遵守「只在安全落脚页弹」「用户忽略过同一版本不再弹」的规则。
