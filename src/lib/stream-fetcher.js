/**
 * 流式 Chat Completion 获取器
 * 统一 SSE 流式解析，从 3 处重复实现提取为共享模块。
 *
 * 用法:
 *   import { streamChatCompletion } from '../lib/stream-fetcher.js';
 *   await streamChatCompletion(config, messages, {
 *     onThinking(text) {},
 *     onContent(text) {},
 *     onDone(fullText) {},
 *     onError(err) {},
 *     getCancelled() { return false; }  // 可选
 *   });
 *
 * config: { baseURL, model, apiKey, temperature, maxTokens, topP, enableThinking, fallbacks? }
 *   fallbacks: [{ baseURL, model, apiKey }] 可选：主通道失败且尚未输出任何内容时，按顺序换通道重试
 * messages: [{ role, content }] 标准 OpenAI 消息格式
 * callbacks: { onThinking, onContent, onDone, onError, getCancelled }
 *   - getCancelled() 可选，每次迭代检查，返回 true 则提前终止
 *   - 所有回调均为可选
 */

const USER_AGENT = 'OJBetter/1.1.5 (Chrome Extension)';
const FETCH_TIMEOUT_MS = 1_800_000;  // 30 min
const READ_TIMEOUT_MS = 1_800_000;   // 30 min

function httpError(response, errText) {
  let errMsg = '';
  try { errMsg = JSON.parse(errText)?.error?.message || ''; } catch (_) {}
  const fallback = response.status === 401
    ? 'Key 无效或已失效，请检查设置里的 API 配置'
    : response.status === 429
      ? '请求过快或额度受限，请稍后再试，或到设置里切换模型/供应商'
      : `连接出问题了（${response.status}），检查一下设置里的 API 配置？`;
  return new Error(errMsg || fallback);
}

function toFriendlyError(e) {
  if (e?.name === 'AbortError') return new Error('小智想太久了，点一下重新试试吧');
  if (
    e?.message?.includes('CORS') ||
    e?.message?.includes('address space') ||
    e?.message?.includes('blocked')
  ) {
    return new Error('网络不通畅，去设置里换个连接方式试试？');
  }
  if (e?.message === 'Failed to fetch') {
    return new Error('暂时连不上小智的脑子，检查一下网络，或者去设置里换个方式连接');
  }
  return e;
}

/**
 * 单次流式请求。失败时抛出错误并带上 started 标记：
 * started=false 表示还没输出任何内容，调用方可以换通道重试。
 */
async function streamOnce(config, messages, callbacks) {
  const { onThinking, onContent, onDone, getCancelled } = callbacks;
  const url = `${config.baseURL}/chat/completions`;
  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': USER_AGENT
  };
  if (config.apiKey) {
    headers['Authorization'] = `Bearer ${config.apiKey}`;
  }

  const body = {
    model: config.model,
    messages,
    stream: true,
    temperature: config.temperature ?? 0.1,
    max_tokens: config.maxTokens || 32768
  };
  if (config.topP !== undefined && config.topP < 1.0) {
    body.top_p = config.topP;
  }

  const controller = new AbortController();
  const fetchTimeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  let readTimeout = null;
  let started = false;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify(body)
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw httpError(response, errText);
    }

    // 检测非 SSE 响应（如验证码页面 / HTML 页面）
    const contentType = response.headers.get('content-type') || '';
    if (
      !contentType.includes('text/event-stream') &&
      !contentType.includes('application/json')
    ) {
      const text = await response.text().catch(() => '');
      if (
        text.includes('captcha') ||
        text.includes('验证码') ||
        text.includes('<html')
      ) {
        throw new Error('小智被验证码拦住了，等一会儿再试试？');
      }
      throw new Error('小智收到了看不懂的回复，换个模型试试？');
    }

    if (!response.body) {
      throw new Error('小智没有收到回复，检查一下网络再试试');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let full = '';
    let buf = '';

    // 读取超时：长时间未收到数据时终止
    const resetReadTimeout = () => {
      clearTimeout(readTimeout);
      readTimeout = setTimeout(() => controller.abort(), READ_TIMEOUT_MS);
    };
    resetReadTimeout();

    while (true) {
      if (getCancelled && getCancelled()) break;

      const { done, value } = await reader.read();
      if (done) break;

      resetReadTimeout();
      buf += decoder.decode(value, { stream: true });

      const lines = buf.split('\n');
      buf = lines.pop() || '';

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;

        const data = line.slice(6).trim();
        if (data === '[DONE]') continue;

        try {
          const parsed = JSON.parse(data);
          const delta = parsed.choices?.[0]?.delta;
          if (!delta) continue;

          // 思考过程（仅当 enableThinking 未禁用时输出）
          if (
            config.enableThinking !== false &&
            (delta.reasoning_content || delta.reasoning)
          ) {
            started = true;
            if (onThinking) onThinking(delta.reasoning_content || delta.reasoning);
          }

          if (delta.content) {
            started = true;
            full += delta.content;
            if (onContent) onContent(delta.content);
          }
        } catch (_) {
          // 忽略无法解析的 SSE 行
        }
      }
    }

    clearTimeout(readTimeout);
    if (onDone) onDone(full);
  } catch (e) {
    clearTimeout(readTimeout);
    e.started = started;
    throw e;
  } finally {
    clearTimeout(fetchTimeout);
  }
}

/**
 * 流式调用 Chat Completion API，通过回调输出结果。
 * 内部处理所有错误，调用 onError 后不再抛出（回调可安全 await）。
 * 主通道在输出任何内容前失败时，会按 config.fallbacks 顺序换通道重试。
 */
export async function streamChatCompletion(config, messages, callbacks = {}) {
  const { onError } = callbacks;
  const inherited = {
    temperature: config.temperature,
    maxTokens: config.maxTokens,
    topP: config.topP,
    enableThinking: config.enableThinking
  };
  const chain = [
    config,
    ...(Array.isArray(config.fallbacks) ? config.fallbacks.map((fb) => ({ ...inherited, ...fb })) : [])
  ];
  let lastError = null;

  for (const cfg of chain) {
    try {
      await streamOnce(cfg, messages, callbacks);
      return;
    } catch (e) {
      lastError = e;
      if (e.started) break; // 已经输出过内容，不能再换通道
    }
  }

  console.error('[OJBetter Fetch Error]', {
    errorName: lastError?.name,
    errorMessage: lastError?.message
  });
  if (onError) onError(toFriendlyError(lastError));
}
