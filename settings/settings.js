/**
 * Settings Page - 多标签式设置 + AI 高级参数配置
 */

import {
  FREE_PROVIDERS,
  FREE_DEFAULT_PROVIDER_ID,
  FREE_DEFAULT_MODEL
} from '../src/config/free-providers.js';

// 免费模型下拉选项，value 形如 providerId::modelId
const FREE_MODEL_OPTIONS = FREE_PROVIDERS.flatMap((p) =>
  p.models.map((m) => ({ id: `${p.id}::${m}`, name: `${p.label} · ${m}` }))
);
const FALLBACK_MODELS = FREE_MODEL_OPTIONS;

function parseModelValue(value) {
  const raw = String(value || '');
  const i = raw.indexOf('::');
  if (i < 0) return { providerId: '', model: raw };
  return { providerId: raw.slice(0, i), model: raw.slice(i + 2) };
}

function modelValue(providerId, model) {
  return `${providerId}::${model}`;
}

function findProvider(id) {
  return FREE_PROVIDERS.find((p) => p.id === id) || FREE_PROVIDERS[0];
}

// 当前各通道的用户覆盖 Key（按 providerId 分开存，避免把 A 通道的 Key 发给 B 通道）
let savedFreeProviderKeys = {};
let shownProviderId = '';

// ==================== 初始化 ====================
document.addEventListener('DOMContentLoaded', async () => {
  initTabs();
  await loadSettings();
  bindEvents();
  fetchModels();
  updateStorageInfo();
});

// ==================== 标签切换 ====================
function initTabs() {
  const tabBtns = document.querySelectorAll('.tab-btn');
  const tabPanes = document.querySelectorAll('.tab-pane');

  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      
      // 更新按钮状态
      tabBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      
      // 更新内容显示
      tabPanes.forEach(pane => {
        pane.classList.toggle('active', pane.id === 'tab-' + target);
      });
    });
  });
}

// ==================== 加载设置 ====================
async function loadSettings() {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'getSettings' });
    const s = response?.settings || {};

    // 模型模式
    const mode = s.modelMode || 'free';
    const modeRadio = document.querySelector(`input[name="model-mode"][value="${mode}"]`);
    if (modeRadio) modeRadio.checked = true;
    toggleMode(mode);

    // 免费模型：Key 输入框只回显当前通道的覆盖 Key，空=用该通道内置 Key
    savedFreeProviderKeys = (s.freeProviderKeys && typeof s.freeProviderKeys === 'object')
      ? { ...s.freeProviderKeys }
      : {};
    shownProviderId = s.freeProviderId || FREE_DEFAULT_PROVIDER_ID;
    document.getElementById('free-api-key').value = savedFreeProviderKeys[shownProviderId] || '';
    
    // 自定义模型
    document.getElementById('custom-base-url').value = s.customBaseURL || '';
    document.getElementById('custom-model').value = s.customModel || '';
    document.getElementById('custom-api-key').value = s.customApiKey || '';

    // AI 参数
    document.getElementById('enable-thinking').checked = s.enableThinking !== false; // 默认开启
    document.getElementById('temperature').value = s.temperature ?? 0.1;
    document.getElementById('temp-value').textContent = s.temperature ?? 0.1;
    document.getElementById('max-tokens').value = s.maxTokens || 32768;
    document.getElementById('top-p').value = s.topP || 1.0;
    document.getElementById('top-p-value').textContent = s.topP || 1.0;

    // 教练设置
    document.getElementById('default-hint-level').value = s.defaultHintLevel || 2;
    document.getElementById('coach-style-select').value = s.coachStyle || 'default';
    renderCoachStylePreview(s.coachStyle || 'default');
    document.getElementById('auto-detect-code').checked = s.autoDetectCode !== false; // 默认开启

    // 语音设置
    document.getElementById('tts-enabled').checked = !!s.ttsEnabled;
    document.getElementById('tts-rate').value = s.ttsRate ?? 1.2;
    document.getElementById('tts-rate-value').textContent = s.ttsRate ?? 1.2;
    // 语音列表在刷新时填充，但先尝试加载已保存的音色
    populateVoiceList(s.ttsVoice || '');

    // 模型列表来自内置通道目录
    populateModelSelect(FREE_MODEL_OPTIONS, modelValue(
      s.freeProviderId || FREE_DEFAULT_PROVIDER_ID,
      s.freeModel || FREE_DEFAULT_MODEL
    ));

    // 滑块实时显示
    bindSliderEvents();
  } catch (e) { /* ignore */ }
}

// ==================== 滑块事件 ====================
function bindSliderEvents() {
  const tempSlider = document.getElementById('temperature');
  const tempValue = document.getElementById('temp-value');
  tempSlider.addEventListener('input', () => {
    tempValue.textContent = tempSlider.value;
  });

  const topPSlider = document.getElementById('top-p');
  const topPValue = document.getElementById('top-p-value');
  topPSlider.addEventListener('input', () => {
    topPValue.textContent = topPSlider.value;
  });

  const ttsRateSlider = document.getElementById('tts-rate');
  const ttsRateValue = document.getElementById('tts-rate-value');
  if (ttsRateSlider) {
    ttsRateSlider.addEventListener('input', () => {
      ttsRateValue.textContent = ttsRateSlider.value;
    });
  }
}

// ==================== 模型列表 ====================
// ==================== 模型列表 ====================
/**
 * 免费模型列表来自内置通道目录（OpenRouter / Agnes）。
 * 每个通道的 Key 与可用模型都在本地配置里，不再逐个联网探测。
 */
function fetchModels() {
  const statusEl = document.getElementById('models-status');
  const select = document.getElementById('free-model-select');
  const savedModel = select.value || modelValue(FREE_DEFAULT_PROVIDER_ID, FREE_DEFAULT_MODEL);
  populateModelSelect(FREE_MODEL_OPTIONS, savedModel);
  const missing = FREE_PROVIDERS.filter((p) => !p.apiKey).map((p) => p.label);
  if (missing.length > 0) {
    statusEl.textContent = `已加载 ${FREE_MODEL_OPTIONS.length} 个免费模型（${missing.join('、')} 未内置 Key：可在此下方填入，或写入 src/config/free-provider.js）`;
    statusEl.style.color = '#f59e0b';
  } else {
    statusEl.textContent = `已加载 ${FREE_MODEL_OPTIONS.length} 个免费模型（OpenRouter / Agnes）`;
    statusEl.style.color = '#10b981';
  }
}

function populateModelSelect(models, selectedId) {
  const select = document.getElementById('free-model-select');
  select.innerHTML = models.map(m =>
    `<option value="${escAttr(m.id)}" ${m.id === selectedId ? 'selected' : ''}>${escAttr(m.name || m.id)}</option>`
  ).join('');

  if (models.length === 0) {
    select.innerHTML = '<option value="">无可用模型</option>';
  }
}

// ==================== 模式切换 ====================
function toggleMode(mode) {
  document.getElementById('free-section').style.display = mode === 'free' ? 'block' : 'none';
  document.getElementById('custom-section').style.display = mode === 'custom' ? 'block' : 'none';
}

// ==================== 事件绑定 ====================
function bindEvents() {
  // 模型模式切换
  document.querySelectorAll('input[name="model-mode"]').forEach(radio => {
    radio.addEventListener('change', (e) => toggleMode(e.target.value));
  });

  // 切换通道时，Key 输入框跟着换成该通道的覆盖 Key（不跨通道沿用）
  document.getElementById('free-model-select').addEventListener('change', (e) => {
    const { providerId } = parseModelValue(e.target.value);
    if (providerId && providerId !== shownProviderId) {
      shownProviderId = providerId;
      document.getElementById('free-api-key').value = savedFreeProviderKeys[providerId] || '';
    }
  });

  // 保存按钮
  document.getElementById('save-btn').addEventListener('click', saveSettings);

  // 刷新模型列表
  document.getElementById('refresh-models-btn').addEventListener('click', fetchModels);

  // 测试模型
  document.getElementById('test-model-btn').addEventListener('click', testModel);
  document.getElementById('test-custom-btn').addEventListener('click', testCustomModel);

  // 刷新语音列表
  const refreshVoicesBtn = document.getElementById('refresh-voices-btn');
  if (refreshVoicesBtn) refreshVoicesBtn.addEventListener('click', populateVoiceList);

  // 清除历史
  document.getElementById('clear-history-btn').addEventListener('click', async () => {
    if (confirm('确定要清除所有提问记录吗？此操作不可撤销。')) {
      await chrome.storage.local.remove('question_history');
      setStatus('提问记录已清除', 'success');
      updateStorageInfo();
    }
  });

  // 刷新存储信息
  document.getElementById('refresh-storage-btn').addEventListener('click', updateStorageInfo);

  // 教练风格预览
  document.getElementById('coach-style-select').addEventListener('change', (e) => {
    renderCoachStylePreview(e.target.value);
  });
}

// ==================== 测试模型 ====================
async function testModel() {
  const statusEl = document.getElementById('test-status');
  const { providerId, model } = parseModelValue(document.getElementById('free-model-select').value);

  if (!model) {
    statusEl.textContent = '⚠️ 请先选择一个模型';
    statusEl.style.color = '#f59e0b';
    return;
  }

  const provider = findProvider(providerId);
  const apiKey = document.getElementById('free-api-key').value.trim() || provider.apiKey || '';

  statusEl.textContent = '测试中...';
  statusEl.style.color = '';

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

    const resp = await fetch(`${provider.baseURL}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'hi' }],
        max_tokens: 10
      })
    });

    if (resp.ok) {
      const data = await resp.json();
      const reply = data?.choices?.[0]?.message?.content || '(空响应)';
      statusEl.textContent = `✅ 可用！模型回复: "${reply.slice(0, 30)}"`;
      statusEl.style.color = '#10b981';
    } else {
      const err = await resp.json().catch(() => ({}));
      statusEl.textContent = `❌ HTTP ${resp.status}: ${err.error?.message || '请求失败'}`;
      statusEl.style.color = '#ef4444';
    }
  } catch (e) {
    statusEl.textContent = `❌ 网络错误: ${e.message}`;
    statusEl.style.color = '#ef4444';
  }
}

async function testCustomModel() {
  const statusEl = document.getElementById('test-custom-status');
  const baseURL = document.getElementById('custom-base-url').value.trim();
  const model = document.getElementById('custom-model').value.trim();
  const apiKey = document.getElementById('custom-api-key').value.trim();

  if (!baseURL || !model) {
    statusEl.textContent = '⚠️ 请填写 API 地址和模型名称';
    statusEl.style.color = '#f59e0b';
    return;
  }

  statusEl.textContent = '测试中...';
  statusEl.style.color = '';

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

    const resp = await fetch(`${baseURL}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'hi' }],
        max_tokens: 10
      })
    });

    if (resp.ok) {
      const data = await resp.json();
      const reply = data?.choices?.[0]?.message?.content || '(空响应)';
      statusEl.textContent = `✅ 可用！模型回复: "${reply.slice(0, 30)}"`;
      statusEl.style.color = '#10b981';
    } else {
      const err = await resp.json().catch(() => ({}));
      statusEl.textContent = `❌ HTTP ${resp.status}: ${err.error?.message || '请求失败'}`;
      statusEl.style.color = '#ef4444';
    }
  } catch (e) {
    statusEl.textContent = `❌ 网络错误: ${e.message}`;
    statusEl.style.color = '#ef4444';
  }
}

// ==================== 保存设置 ====================
async function saveSettings() {
  const mode = document.querySelector('input[name="model-mode"]:checked')?.value || 'free';
  const { providerId, model } = parseModelValue(document.getElementById('free-model-select').value);
  const targetProviderId = providerId || FREE_DEFAULT_PROVIDER_ID;
  const freeKeyInput = document.getElementById('free-api-key').value.trim();
  const nextFreeProviderKeys = { ...savedFreeProviderKeys };
  if (freeKeyInput) nextFreeProviderKeys[targetProviderId] = freeKeyInput;
  else delete nextFreeProviderKeys[targetProviderId];

  const settings = {
    modelMode: mode,
    // 标记免费通道版本：缺了它下次 getSettings 会把这次保存当成旧版设置再迁移一次
    freeProviderVersion: 'multi-1',
    freeProviderId: targetProviderId,
    freeModel: model || FREE_DEFAULT_MODEL,
    // 覆盖 Key 按通道分别保存；该通道留空 = 用它的内置 Key
    freeProviderKeys: nextFreeProviderKeys,
    customBaseURL: document.getElementById('custom-base-url').value.trim(),
    customModel: document.getElementById('custom-model').value.trim(),
    customApiKey: document.getElementById('custom-api-key').value.trim(),
    // AI 参数
    enableThinking: document.getElementById('enable-thinking').checked,
    temperature: parseFloat(document.getElementById('temperature').value),
    maxTokens: parseInt(document.getElementById('max-tokens').value),
    topP: parseFloat(document.getElementById('top-p').value),
    // 教练设置
    defaultHintLevel: parseInt(document.getElementById('default-hint-level').value),
    coachStyle: document.getElementById('coach-style-select').value || 'default',
    autoDetectCode: document.getElementById('auto-detect-code').checked,
    // 语音设置
    ttsEnabled: document.getElementById('tts-enabled').checked,
    ttsRate: parseFloat(document.getElementById('tts-rate').value),
    ttsVoice: document.getElementById('tts-voice').value || ''
  };

  try {
    await chrome.runtime.sendMessage({ type: 'saveSettings', settings });
    savedFreeProviderKeys = nextFreeProviderKeys;
    shownProviderId = targetProviderId;
    setStatus('设置已保存 ✓', 'success');
  } catch (e) {
    setStatus('保存失败: ' + e.message, 'error');
  }
}

// ==================== 存储信息 ====================
async function updateStorageInfo() {
  const infoEl = document.getElementById('storage-info');
  try {
    const data = await chrome.storage.local.get(null);
    const keys = Object.keys(data);
    let totalSize = 0;
    keys.forEach(k => {
      totalSize += JSON.stringify(data[k]).length;
    });
    
    const historyCount = (data.question_history || []).length;
    const settings = data.tutor_settings || {};
    
    infoEl.innerHTML = `
      <p>📊 历史记录：${historyCount} 条</p>
      <p>💾 存储用量：约 ${formatBytes(totalSize)}</p>
      <p>🔧 当前模型：${settings.modelMode === 'custom' ? settings.customModel || '未设置' : settings.freeModel || '未选择'}</p>
      <p>🎓 教练风格：${getStyleName(settings.coachStyle)}</p>
    `;
  } catch (e) {
    infoEl.innerHTML = '<p>加载存储信息失败</p>';
  }
}

function formatBytes(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

const COACH_STYLES = {
  default:    { name: '老周', emoji: '🧭', tagline: '沉稳靠谱的学长', desc: '话不多但每句在点。用"说白了、其实、你看"把复杂讲简单，温和直接不绕弯。' },
  encouraging: { name: '小满', emoji: '🌟', tagline: '炸裂热情的元气好友', desc: '全程 high energy，每轮先具体夸你，把 bug 当关卡。感叹号+emoji 拉满动力。' },
  humorous:   { name: '老梗', emoji: '😎', tagline: '段子手型教练', desc: '比喻狂魔+自黑+玩梗，把算法讲成脱口秀。靠语言有趣，几乎不用 emoji。' },
  direct:     { name: '阿锐', emoji: '⚡', tagline: '竞赛圈技术大佬', desc: '话极少极准，带冷幽默。做对"对。下一步。"出错直接点破。不寒暄不废话。' }
};

function getStyleName(key) {
  return COACH_STYLES[key]?.name || '老周';
}

function renderCoachStylePreview(key) {
  const el = document.getElementById('coach-style-preview');
  if (!el) return;
  const style = COACH_STYLES[key] || COACH_STYLES.default;
  el.innerHTML = `
    <div class="coach-preview-card">
      <div class="coach-preview-header">
        <span class="coach-preview-emoji">${style.emoji}</span>
        <span class="coach-preview-name">${style.name}</span>
        <span class="coach-preview-tagline">${style.tagline}</span>
      </div>
      <p class="coach-preview-desc">${style.desc}</p>
    </div>
  `;
}

// ==================== 语音列表 ====================
function populateVoiceList(selectedVoice) {
  const select = document.getElementById('tts-voice');
  if (!select) return;
  const voices = speechSynthesis.getVoices();
  // 保留默认选项
  select.innerHTML = '<option value="">系统默认</option>';
  voices.forEach(v => {
    const opt = document.createElement('option');
    opt.value = v.voiceURI;
    opt.textContent = v.name + ' (' + v.lang + ')';
    if (v.voiceURI === selectedVoice) opt.selected = true;
    select.appendChild(opt);
  });
  // 如果 speechSynthesis 还没加载完，监听 voiceschanged
  if (voices.length === 0) {
    speechSynthesis.onvoiceschanged = () => {
      populateVoiceList(selectedVoice || document.getElementById('tts-voice')?.value || '');
    };
  }
}

// ==================== 工具函数 ====================
function setStatus(message, type) {
  const el = document.getElementById('save-status');
  el.textContent = message;
  el.className = 'save-status';
  if (type) el.classList.add(type);
  setTimeout(() => { el.textContent = ''; el.className = 'save-status'; }, 3000);
}

function escAttr(text) {
  if (!text) return '';
  return String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
