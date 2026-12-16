/**
 * API 配置
 * 免费模式：OpenRouter / Agnes（内置 Key，可在设置切换）
 * 自定义模式：任意 OpenAI 兼容接口
 */
import {
  FREE_DEFAULT_MODEL,
  FREE_BASE_URL,
  FREE_DEFAULT_PROVIDER_ID
} from './free-providers.js';

const DEFAULT_API_CONFIG = {
  modelMode: 'free',
  freeProviderVersion: 'multi-1',
  freeProviderId: FREE_DEFAULT_PROVIDER_ID,
  freeModel: FREE_DEFAULT_MODEL,
  freeProviderKeys: {},
  customBaseURL: '',
  customModel: '',
  customApiKey: '',
  cachedModels: [],
  // AI 高级参数
  enableThinking: true,    // 是否开启思考过程（部分模型支持）
  temperature: 0.1,        // 温度参数（0-1，越高越随机）
  maxTokens: 32768,         // 最大输出 token 数
  topP: 1.0                // Top-P 采样（可选）
};

export { DEFAULT_API_CONFIG, FREE_BASE_URL, FREE_DEFAULT_MODEL };
