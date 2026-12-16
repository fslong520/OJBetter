/**
 * 免费模型通道目录（OpenRouter / Agnes）
 * 各通道 Key 来自本地 free-provider.js（已 .gitignore）。
 */
import { FREE_KEYS } from './free-provider.js';

const FREE_PROVIDERS = [
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseURL: 'https://openrouter.ai/api/v1',
    defaultModel: 'recursive/flint-v1.1:free',
    models: [
      'recursive/flint-v1.1:free',
      'nvidia/nemotron-3.5-lightning:free'
    ]
  },
  {
    id: 'agnes',
    label: 'Agnes',
    baseURL: 'https://apihub.agnes-ai.com/v1',
    defaultModel: 'agnes-3.0-flash',
    models: ['agnes-3.0-flash']
  }
].map((p) => ({ ...p, apiKey: FREE_KEYS[p.id] || '' }));

const FREE_DEFAULT_PROVIDER_ID = FREE_PROVIDERS[0].id;
const FREE_DEFAULT_MODEL = FREE_PROVIDERS[0].defaultModel;
const FREE_BASE_URL = FREE_PROVIDERS[0].baseURL;

function getFreeProvider(id) {
  return FREE_PROVIDERS.find((p) => p.id === id) || FREE_PROVIDERS[0];
}

/** 当前设置选中的免费通道 → 请求配置 */
function resolveFreeConfig(settings = {}) {
  const provider = getFreeProvider(settings.freeProviderId);
  // 覆盖 Key 按通道分别存，绝不能把 A 通道的 Key 发给 B 通道
  const overrides = (settings.freeProviderKeys && typeof settings.freeProviderKeys === 'object')
    ? settings.freeProviderKeys
    : {};
  const override = overrides[provider.id];
  return {
    baseURL: provider.baseURL,
    model: settings.freeModel || provider.defaultModel,
    apiKey: (typeof override === 'string' && override) || provider.apiKey || '',
    providerId: provider.id
  };
}

/** 选中通道优先，其余配了 Key 的通道按目录顺序做兜底（用各自默认模型） */
function getFreeFallbackConfigs(settings = {}) {
  const selected = getFreeProvider(settings.freeProviderId);
  return FREE_PROVIDERS
    .filter((p) => p.id !== selected.id && p.apiKey)
    .map((p) => ({ baseURL: p.baseURL, model: p.defaultModel, apiKey: p.apiKey, providerId: p.id }));
}

export {
  FREE_PROVIDERS,
  FREE_DEFAULT_PROVIDER_ID,
  FREE_DEFAULT_MODEL,
  FREE_BASE_URL,
  getFreeProvider,
  resolveFreeConfig,
  getFreeFallbackConfigs
};
