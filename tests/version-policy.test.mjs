// 直接测试 references/version-policy-schema.md 里的参考实现，避免文档代码与测试各写一份。
// 运行：node --test（需要 Node.js 22.13 或更高版本，无需安装依赖）
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const markdown = read('references/version-policy-schema.md');
const source = [...markdown.matchAll(/^```ts\n([\s\S]*?)^```$/gm)].map((match) => match[1]).join('\n');
const js = stripTypeScriptTypes(source);
const { compareSemver, resolveLocalizedNotes, isValidStoreUrl, evaluateStoreUpdate } = new Function(
  'URL',
  `${js}\nreturn { compareSemver, resolveLocalizedNotes, isValidStoreUrl, evaluateStoreUpdate };`,
)(undefined); // 传入 undefined 确认实现不依赖全局 URL

const ios = { platform: 'ios', iosAppId: '123' };
const android = { platform: 'android', androidPackage: 'com.example.app' };
const evaluate = (policy = {}, params = {}) =>
  evaluateStoreUpdate({
    installedNativeVersion: '2.1.0',
    remotePolicy: {
      latest_version: '2.2.0',
      min_supported_version: '2.0.0',
      force_update: false,
      store_url: 'https://apps.apple.com/cn/app/name/id123?mt=8',
      release_notes: { en: 'Fixes' },
      ...policy,
    },
    identity: ios,
    policySource: 'live',
    dismissedVersion: null,
    locale: 'en',
    ...params,
  }).kind;

test('版本比较', () => {
  assert.equal(compareSemver('2.10.0', '2.2.0'), 1);
  assert.equal(compareSemver('2.1', '2.1.0'), 0);
  assert.equal(compareSemver('2.1.1', '2.1'), 1);
  assert.equal(compareSemver('v2.1.0', '2.1.0'), 0);
  assert.equal(compareSemver('2.1.0-beta.1', '2.1.0'), 0);
  assert.equal(compareSemver('', '2.1.0'), 0);
  assert.equal(compareSemver('invalid', '2.1.0'), 0);
  assert.equal(compareSemver('9'.repeat(310), '2.1.0'), 0);
});

test('可选更新与强更', () => {
  assert.equal(evaluate(), 'optional');
  assert.equal(evaluate({ latest_version: '2.1.0' }), 'none');
  assert.equal(evaluate({ min_supported_version: '2.2.0' }), 'force');
  assert.equal(evaluate({ force_update: true }), 'force');
  assert.equal(evaluate({ force_update: 'true' }), 'optional');
  assert.equal(evaluate({ min_supported_version: null }), 'optional');
});

test('断网、错配和系统过低都不锁死用户', () => {
  assert.equal(evaluate({ force_update: true }, { policySource: 'cache' }), 'optional');
  assert.equal(evaluate({ min_supported_version: '2.3.0' }), 'none');
  assert.equal(evaluate({ min_supported_version: 'abc' }), 'none');
  for (const wrongType of [false, 0, 17, {}]) {
    assert.equal(evaluate({ force_update: true, min_supported_version: wrongType }), 'none');
    assert.equal(evaluate({ force_update: true, min_os_version: wrongType }, { installedOsVersion: '17.0' }), 'none');
  }
  for (const unset of [undefined, null, '']) assert.equal(evaluate({ force_update: true, min_os_version: unset }), 'force');
  assert.equal(evaluate({ force_update: true, latest_version: '2.1.0' }), 'none');
  assert.equal(evaluate({ force_update: true, min_os_version: '17.0' }, { installedOsVersion: '16.7' }), 'none');
  assert.equal(evaluate({ force_update: true, min_os_version: '17.0' }), 'none');
  assert.equal(evaluate({ force_update: true, min_os_version: '17.0' }, { installedOsVersion: '17.0.1' }), 'force');
  assert.equal(evaluate({}, { policyAppId: 'other', identity: { ...ios, appId: 'mine' } }), 'none');
});

test('忽略过的版本只在出现更高版本时再提示', () => {
  assert.equal(evaluate({}, { dismissedVersion: '2.2.0' }), 'none');
  assert.equal(evaluate({ latest_version: '2.2' }, { dismissedVersion: '2.2.0' }), 'none');
  assert.equal(evaluate({ latest_version: '2.1.5' }, { dismissedVersion: '2.2.0' }), 'none');
  assert.equal(evaluate({ latest_version: '2.3.0' }, { dismissedVersion: '2.2.0' }), 'optional');
  assert.equal(evaluate({}, { dismissedVersion: 'broken' }), 'optional');
});

test('商店链接校验', () => {
  const accepted = [
    ['https://apps.apple.com/app/id123', ios],
    ['itms-apps://apps.apple.com/app/id123', ios],
    ['https://apps.apple.com/us/app/id123', ios],
    ['https://itunes.apple.com/cn/app/idle-game/id123?mt=8', ios],
    ['https://apps.apple.com/jp/app/アプリ/id123?uo=4', ios],
    ['market://details?id=com.example.app', android],
    ['https://play.google.com/store/apps/details?id=com.example.app&hl=en', android],
  ];
  const rejected = [
    ['https://evil.com/a@apps.apple.com/app/id123', ios],
    ['https://apps.apple.com@evil.com/app/id123', ios],
    ['https://evil.com\\@apps.apple.com/app/id123', ios],
    ['https://apps.apple.com:8443/app/id123', ios],
    ['https://apps.apple.com/app/id123/../id999', ios],
    ['https://apps.apple.com/app/id1234', ios],
    ['https://apps.apple.com/us/developer/example/id123', ios],
    ['https://apps.apple.com/not-an-app/id123', ios],
    ['https://apps.apple.com/us/app/id999/id123', ios],
    ['http://apps.apple.com/app/id123', ios],
    ['javascript:alert(1)', ios],
    ['https://play.google.com/store/apps/details?id=com.example.app2', android],
    ['https://play.google.com/store/apps/details?id=com.example.app&id=com.evil', android],
    ['https://play.google.com/store/apps/details?%69d=com.other&id=com.example.app', android],
    ['market://details?id=com.example.app&i%64=com.other', android],
    ['https://play.google.com/store/apps/details?id=%E0%A4%A', android],
    ['https://unknown.example.com/details?id=com.example.app', android],
    [null, ios],
  ];
  for (const [url, identity] of accepted) assert.equal(isValidStoreUrl(url, identity), true, String(url));
  for (const [url, identity] of rejected) assert.equal(isValidStoreUrl(url, identity), false, String(url));

  const query = { ...android, extraAndroidStoreRules: [{ host: 'app.mi.com', pathPrefix: '/details', packageQueryParam: 'id' }] };
  assert.equal(isValidStoreUrl('https://app.mi.com/details?id=com.example.app', query), true);
  assert.equal(isValidStoreUrl('https://app.mi.com/details?id=com.example.app.evil', query), false);
  const path = { ...android, extraAndroidStoreRules: [{ host: 'store.example.com', packagePathPattern: /^\/app\/([^/]+)$/ }] };
  assert.equal(isValidStoreUrl('https://store.example.com/app/com.example.app', path), true);
});

test('更新说明按语言回退', () => {
  const notes = { 'zh-Hans': '简', 'zh-Hant': '繁', 'pt-BR': 'pt', en: 'en' };
  assert.equal(resolveLocalizedNotes(notes, 'zh-CN'), '简');
  assert.equal(resolveLocalizedNotes(notes, 'zh_TW'), '繁');
  assert.equal(resolveLocalizedNotes(notes, 'pt-PT'), 'pt');
  assert.equal(resolveLocalizedNotes(notes, 'fr'), 'en');
  assert.equal(resolveLocalizedNotes('纯文本', 'en'), '纯文本');
  assert.equal(resolveLocalizedNotes(null, 'en'), '');
  assert.equal(evaluate({}, { locale: undefined }), 'optional');
});

test('文档与示例 JSON 合法，策略字段一致', () => {
  const blocks = [...markdown.matchAll(/^```json\n([\s\S]*?)^```$/gm)].map((match) => JSON.parse(match[1]));
  const example = JSON.parse(read('assets/version-policy.example.json'));
  const fields = (policy) => Object.keys(policy).sort();
  const expected = fields(example.platforms.ios);
  assert.deepEqual(fields(example.platforms.android), expected);
  assert.deepEqual(fields(blocks[0].platforms.ios), expected);
  assert.deepEqual(fields(blocks[1].sections.release_notes.data.platforms.ios), expected);
});
