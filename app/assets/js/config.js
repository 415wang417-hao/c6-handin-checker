/**
 * 运行配置
 * ---------------------------------------------------------------
 * 支持三种模型调用模式（按优先级自动探测）：
 *   1. proxy     —— 同源后端代理（/api/chat，Vercel 或本地 Node 服务，API Key 存在环境变量）
 *   2. workbuddy —— WorkBuddy 托管云数据面（publishableKey 仅标识应用，不含密钥）
 *   3. direct    —— 浏览器直连兼容 OpenAI 接口（默认通义千问 DashScope，由用户自填 Key 并仅存 localStorage）
 *
 * 任何 API Key 都严禁写死在前端源码中。
 */
window.APP_CONFIG = {
  cloud: {
    endpoint: 'https://handin-check.app.workbuddy.host',
    publishableKey: 'wbpk_5DYA8v4s2tGqgAT98fWFKk_YyHkj1x0mUu5Fe136kXNQ6YShVjiyQfP',
    oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth'
  },
  presets: {
    qwen: {
      id: 'qwen',
      label: '通义千问（阿里云百炼）',
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      defaultModel: 'qwen-plus',
      models: [
        { id: 'qwen-plus', name: 'Qwen-Plus（推荐 · 均衡）' },
        { id: 'qwen-turbo', name: 'Qwen-Turbo（极速）' },
        { id: 'qwen-max', name: 'Qwen-Max（旗舰）' },
        { id: 'qwen3-max', name: 'Qwen3-Max' }
      ],
      keyHint: '以 sk- 或 sk-ws- 开头的阿里云百炼 API Key（浏览器支持跨域直连）'
    },
    deepseek: {
      id: 'deepseek',
      label: 'DeepSeek',
      baseUrl: 'https://api.deepseek.com/v1',
      defaultModel: 'deepseek-chat',
      models: [
        { id: 'deepseek-chat', name: 'DeepSeek-V3 (chat)' },
        { id: 'deepseek-reasoner', name: 'DeepSeek-R1 (reasoner)' }
      ],
      keyHint: 'DeepSeek 开放平台 API Key（sk-...）'
    },
    openai: {
      id: 'openai',
      label: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1',
      defaultModel: 'gpt-4o-mini',
      models: [
        { id: 'gpt-4o-mini', name: 'GPT-4o-mini' },
        { id: 'gpt-4o', name: 'GPT-4o' }
      ],
      keyHint: 'OpenAI API Key（sk-...）'
    },
    custom: {
      id: 'custom',
      label: '自定义 OpenAI 兼容接口',
      baseUrl: '',
      defaultModel: '',
      models: [],
      keyHint: '任意兼容 /v1/chat/completions 的服务端点与密钥'
    }
  },
  // 单次分析允许的最大材料长度（字符）。超出会截断，并在提示里告知模型。
  maxSubmissionChars: 14000,
  // 追问时最多带上的历史轮数
  maxChatHistory: 6
};
