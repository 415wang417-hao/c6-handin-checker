/**
 * 运行配置
 * ---------------------------------------------------------------
 * 这里的三个值来自托管云服务下发的 publicConfig，都是「可以被前端看到」的
 * 公开配置：publishableKey 只用来标识「是哪个应用」，本身不含任何权限，
 * 服务端还会校验请求来源 Origin。真正的模型密钥始终在服务端，前端拿不到。
 * 所以这里不写任何 API Key，也不允许写。
 */
window.APP_CONFIG = {
  cloud: {
    endpoint: 'https://handin-check.app.workbuddy.host',
    publishableKey: 'wbpk_5DYA8v4s2tGqgAT98fWFKk_YyHkj1x0mUu5Fe136kXNQ6YShVjiyQfP',
    oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth'
  },
  // 单次分析允许的最大材料长度（字符）。超出会截断，并在提示里告知模型。
  maxSubmissionChars: 14000,
  // 追问时最多带上的历史轮数
  maxChatHistory: 6
};
