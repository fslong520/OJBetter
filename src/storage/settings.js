/**
 * 设置存储
 */
import { DEFAULT_API_CONFIG } from '../config/models.js';
import { FREE_DEFAULT_MODEL, FREE_DEFAULT_PROVIDER_ID } from '../config/free-providers.js';

const SETTINGS_KEY = 'tutor_settings';

const DEFAULT_SETTINGS = {
  ...DEFAULT_API_CONFIG,
  defaultHintLevel: 2,
  coachStyle: 'default'
};

async function getSettings() {
  const result = await chrome.storage.local.get(SETTINGS_KEY);
  const stored = result[SETTINGS_KEY] || {};
  const merged = { ...DEFAULT_SETTINGS, ...stored };

  // 旧版（OpenCode Zen / 单通道 Agnes）存储的免费通道字段对多通道不适用，迁移一次。
  // 判据看原始存储版本号（merged 已合入默认值，不能用 merged 判断）。
  if (stored.freeProviderVersion !== 'multi-1') {
    merged.freeProviderVersion = 'multi-1';
    merged.freeProviderId = FREE_DEFAULT_PROVIDER_ID;
    merged.freeModel = FREE_DEFAULT_MODEL;
    // 旧 zenApiKey 是 Agnes/Zen 的 Key，不能带到 OpenRouter 上；清空，改用所选通道内置 Key
    merged.zenApiKey = '';
    merged.freeProviderKeys = {};
    merged.cachedModels = [];
  }
  if (!merged.freeProviderId) merged.freeProviderId = FREE_DEFAULT_PROVIDER_ID;
  if (!merged.freeModel) merged.freeModel = FREE_DEFAULT_MODEL;
  if (!merged.freeProviderKeys || typeof merged.freeProviderKeys !== 'object' || Array.isArray(merged.freeProviderKeys)) {
    merged.freeProviderKeys = {};
  }
  return merged;
}

async function saveSettings(settings) {
  const current = await getSettings();
  const merged = { ...current, ...settings };
  await chrome.storage.local.set({ [SETTINGS_KEY]: merged });
  return merged;
}

export { getSettings, saveSettings, DEFAULT_SETTINGS };
