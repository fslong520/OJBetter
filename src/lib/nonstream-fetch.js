/**
 * 非流式 Chat Completion 请求
 * 免费通道失败时按 config.fallbacks 顺序换通道重试。
 */

const USER_AGENT = 'OJBetter/1.1.3 (Chrome Extension)';
const REQUEST_TIMEOUT_MS = 120_000; // 单次请求 2 分钟超时

function isRetryableStatus(status) {
  return status === 401 || status === 403 || status === 429 || status >= 500;
}

function httpError(response, errText) {
  let errMsg = '';
  try { errMsg = JSON.parse(errText)?.error?.message || ''; } catch (_) {}
  const fallback = response.status === 401
    ? 'Key 无效或已失效，请检查设置里的 API 配置'
    : response.status === 429
      ? '请求过快或额度受限，请稍后再试，或到设置里切换模型/供应商'
      : `HTTP ${response.status}`;
  return new Error(errMsg || fallback);
}

/**
 * @param {object} config { baseURL, model, apiKey, temperature?, maxTokens?, topP?, fallbacks? }
 * @param {Array} messages OpenAI 消息数组
 * @param {object} options { temperature?, maxTokens?, topP?, userAgent? }
 * @returns {Promise<object>} 解析后的 JSON 响应
 */
export async function fetchChatCompletion(config, messages, options = {}) {
  const chain = [config, ...(Array.isArray(config.fallbacks) ? config.fallbacks : [])];
  const userAgent = options.userAgent || USER_AGENT;
  let lastError = null;

  for (const cfg of chain) {
    const url = `${cfg.baseURL}/chat/completions`;
    const headers = {
      'Content-Type': 'application/json',
      'User-Agent': userAgent
    };
    if (cfg.apiKey) headers['Authorization'] = `Bearer ${cfg.apiKey}`;

    const body = {
      model: cfg.model,
      messages,
      stream: false,
      temperature: options.temperature ?? cfg.temperature ?? 0.1,
      max_tokens: options.maxTokens ?? cfg.maxTokens ?? 32768
    };
    const topP = options.topP ?? cfg.topP;
    if (topP !== undefined && topP < 1.0) body.top_p = topP;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal
      });
      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        const err = httpError(response, errText);
        if (!isRetryableStatus(response.status)) {
          err.nonRetryable = true;
          throw err;
        }
        lastError = err;
        continue;
      }
      return await response.json();
    } catch (e) {
      if (e && e.nonRetryable) throw e;
      lastError = e;
    } finally {
      clearTimeout(timeout);
    }
  }

  throw lastError || new Error('请求失败');
}
