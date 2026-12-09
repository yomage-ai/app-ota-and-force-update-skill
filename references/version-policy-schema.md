# 商店更新与强制更新：标准 JSON 协议与判断规则

本协议不绑定任何特定后端语言或云厂商。你可以直接把它存成静态 JSON 文件放到 Cloudflare R2 / AWS S3 / OSS / CDN，也可以由 Supabase / Node / Go / Python 接口动态返回。

---

## 1. 推荐 JSON 响应结构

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
      }
    },
    "android": {
      "latest_version": "2.2.0",
      "min_supported_version": "2.0.0",
      "force_update": false,
      "store_url": "https://play.google.com/store/apps/details?id=com.example.app",
      "release_notes": {
        "zh-Hans": "1. 优化了启动速度\n2. 修复了部分机型偶发闪退的问题",
        "en": "1. Faster cold start\n2. Fixed occasional crashes on some devices"
      }
    }
  }
}
```

### 字段说明

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `latest_version` | `string` | 当前应用商店已**正式审核通过并上架**的最新原生版本号（**切勿在提审中提前填写**，否则用户跳进商店看不到新版本按钮） |
| `min_supported_version` | `string` | 允许继续使用的最低原生版本号；凡是低于此版本的客户端一律触发**强制更新** |
| `force_update` | `boolean` | 紧急开关：设为 `true` 时，所有低于 `latest_version` 的旧版一律按强更处理（适合线上刚发现严重数据兼容问题时紧急止损） |
| `store_url` | `string` | 对应平台的商店升级链接 |
| `release_notes` | `Record<locale, string>` | 按语言分发的更新说明；当前语言缺失时回退英文或默认文案，允许为空字符串（为空时弹窗仍可展示默认提示） |

---

## 2. 客户端判定伪代码（核心逻辑）

```ts
type UpdatePromptAction =
  | { kind: 'none' }
  | { kind: 'force'; latestVersion: string; storeUrl: string; notes: string }
  | { kind: 'optional'; latestVersion: string; storeUrl: string; notes: string };

function evaluateStoreUpdate(params: {
  installedNativeVersion: string;      // 必须来自原生二进制，绝非 JS bundle 版本
  remotePolicy: PlatformPolicy | null;
  fetchedFreshThisSession: boolean;    // 本次启动是否实时拉取成功
  dismissedVersion: string | null;     // 用户点击“稍后再说”时记录的 latest_version
}): UpdatePromptAction {
  const { installedNativeVersion, remotePolicy, fetchedFreshThisSession, dismissedVersion } = params;
  if (!remotePolicy || !remotePolicy.store_url) return { kind: 'none' };

  const belowMin = compareSemver(installedNativeVersion, remotePolicy.min_supported_version) < 0;
  const belowLatest = compareSemver(installedNativeVersion, remotePolicy.latest_version) < 0;

  // 1. 强更判定：仅在本次运行实时核对服务端成功后生效，防止断网冷启动用旧缓存锁死用户
  if (fetchedFreshThisSession && (belowMin || (remotePolicy.force_update && belowLatest))) {
    return {
      kind: 'force',
      latestVersion: remotePolicy.latest_version,
      storeUrl: remotePolicy.store_url,
      notes: resolveLocalizedNotes(remotePolicy.release_notes),
    };
  }

  // 2. 可选更新判定：若用户已忽略过该版本，则不再反复弹出
  if (belowLatest && dismissedVersion !== remotePolicy.latest_version) {
    return {
      kind: 'optional',
      latestVersion: remotePolicy.latest_version,
      storeUrl: remotePolicy.store_url,
      notes: resolveLocalizedNotes(remotePolicy.release_notes),
    };
  }

  return { kind: 'none' };
}
```

---

## 3. 语义化版本对比的常见边界坑

编写 `compareSemver(a, b)` 时务必覆盖以下单测用例：

1. **数字比较而非字符串比较**：`"2.10.0" > "2.2.0"`（字符串比较会把 `"2.10.0"` 误判为小于 `"2.2.0"`）。
2. **分段长度不一致**：`"2.1"` 应等价于 `"2.1.0"`，且 `"2.1.1" > "2.1"`。
3. **带后缀或非法字符串容错**：如 `"2.1.0-beta.1"` 或空字符串，解析失败时安全返回 `0`（不触发误强更，绝不抛出未捕获异常导致闪退）。
4. **切忌把 Build 号混进主版本比对**：主版本用 `major.minor.patch` 对比即可；除非确有按 build 精确控制需求，否则保持语义清晰。

---

## 4. 商店跳转链接建议

- **iOS**：优先尝试 `itms-apps://apps.apple.com/app/id<APP_ID>`，若打开失败回退 `https://apps.apple.com/app/id<APP_ID>`。
- **Android**：优先尝试 `market://details?id=<PACKAGE_NAME>`，失败回退 `https://play.google.com/store/apps/details?id=<PACKAGE_NAME>`。
- **强更弹窗返回态**：用户点击「前往更新」切出到商店后，如果没更新又直接切回 App，强更弹窗必须依然保持锁定状态，直到用户真正安装新版本。
