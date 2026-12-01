# 交卷官 · Hand-in Checker

> 交之前，先自己批一遍。

把你做的东西（README、提交说明、AI 日志、复盘……能贴的都行）贴进网页，**交卷官**会按评分标准逐维对照，给出：总分与等级、五维雷达、红牌预警、**能核对的原文证据**、以及「今天就能动手」的三条改法。缺文档？它顺手帮你把 AI 日志、AAR 复盘、拿来说明、README 的初稿写出来。

- **在线使用（GitHub Pages 主入口）**：https://415wang417-hao.github.io/c6-handin-checker/
- **演示视频**：[王艺燃2025105400102_C6_demo.mp4](https://github.com/415wang417-hao/c6-handin-checker/blob/master/%E7%8E%8B%E8%89%BA%E7%87%832025105400102_C6_demo.mp4)（38 秒真实录屏，含桌面与移动端验证）
- **运行截图**：[桌面与移动端截图](https://github.com/415wang417-hao/c6-handin-checker/tree/master/assets/screenshots)（[首页](./assets/screenshots/01-home.png) / [判决书](./assets/screenshots/04-report-top.png) / [移动端](./assets/screenshots/11-mobile-report.png)）
- **源码仓库**：https://github.com/415wang417-hao/c6-handin-checker

---

## 为什么做这个

交付物被扣分，最常见的原因不是「做得差」，而是**做的人不知道自己缺什么**：链接还是 localhost、README 没写、AI 日志只剩一句「让 AI 写了整个页面」、复盘只有「学到了很多」。

评审现场的标准是公开的（五个维度、每维多少分、哪几条是红牌），但作者手上没有一面镜子。交卷官就是那面镜子：**同一套标准、同一份材料，先自己批一遍**，再去交。

一句话：**输入你的交付物，输出一份带证据的判决书和补齐清单。**

---

## 它解决什么（功能）

| 能力 | 说明 |
|---|---|
| 三套评分标准 | C6 Web App（官方五维 + 三张红牌）、C5 开源项目、C4 技能；也可以贴自己的标准 |
| 逐维判决 | 每维给分 + 判断理由 + **原文直引证据**（找不到证据就写「未找到相关证据」并扣分） |
| 红牌预警 | 核心交付物缺失、无 AI 日志、一句话指令直接提交……这些不是扣几分，是评审会停在这里 |
| 补齐文档 | 基于你的材料生成 AI 日志 / AAR 复盘 / 拿来说明 / README 草稿，需要你确认的地方标 `[[待你确认]]`，可直接下载 `.md` |
| 追问评审官 | 记得刚才那份判决，可以问「这一维为什么只给 3 分」「给我更狠的改法」；你补了新证据它会改判 |
| 三引擎 AI 接入 | ① 服务端环境变量代理（`/api/chat`）；② 浏览器直连千问 / DeepSeek / OpenAI（自填 Key，仅存 `localStorage`）；③ 托管云数据面；另提供「免 Key 演示预览」 |
| 报告带走 | 一键复制结论 / 下载 `交卷官_体检报告_YYYYMMDD.md` |

**不需要注册登录**，打开就能用；手机浏览器（390px 实测）同样可用。

---

## AI 在这里是什么角色

AI 不是「有个按钮点了会出字」，而是整个产品的判断中枢：

1. **理解材料**：通读任意格式的交付物文本，判断「这是什么、做到哪一步」
2. **对照标准打分**：按维度逐条比对，分数要拉开差距（全部给 80% 以上算失职）
3. **给出证据**：每条判断必须直引原文，找不到证据就承认找不到——这是它敢下狠判的前提
4. **生成缺失文档**：把材料里的碎片重新组织成能交的文档，并显式标出「只有你知道」的空位
5. **持续对话**：追问时记得判决、能给具体改法、会因新证据改判

**密钥安全**：源码与前端代码中**绝不硬编码任何 API Key**。支持三种安全方式：① 通过 Vercel / 本地 `server/server.js` 读取环境变量 `DASHSCOPE_API_KEY`；② 用户在浏览器弹窗中自行填入千问 / OpenAI Key（仅存本机 `localStorage`）；③ WorkBuddy 托管云数据面（仅限登记域名）。

---

## 技术方案

```text
c6-handin-checker/
├── app/                              静态前端（无构建步骤，可直接部署 GitHub Pages）
│   ├── index.html                    三屏结构：交卷 / 批阅中 / 判决书 + API 配置弹窗
│   ├── assets/css/style.css          自写设计系统（纸面 · 墨色 · 朱红），含响应式断点
│   ├── assets/vendor/                本地打包的 WorkBuddy Cloud SDK（摆脱外部 CDN 超时）
│   └── assets/js/
│       ├── config.js                 云服务公开配置 + 千问/DeepSeek/OpenAI 预设
│       ├── cloud.js                  三引擎适配（proxy / workbuddy / direct SSE）、错误翻译
│       ├── prompts.js                评分标准数据 + 三套提示词 + 演示预览样例
│       ├── report.js                 JSON 容错解析、总分反算、SVG 雷达图与报告导出
│       ├── ui.js                     Markdown 渲染、剪贴板、下载、提示条
│       └── app.js                    状态机、批改流程、文档生成、追问、API 配置弹窗
├── api/                              Vercel Serverless Functions（读取环境变量代理）
│   ├── _shared.js                    公共请求校验与 SSE 流式转发
│   ├── health.js                     探活与模型配置状态
│   ├── models.js                     返回可用模型列表
│   └── chat.js                       流式对话代理端点
├── server/
│   └── server.js                     零依赖本地 Node 全栈服务（托管 app/ + /api/*）
├── .github/workflows/pages.yml       GitHub Pages 自动构建与部署工作流
├── vercel.json                       Vercel 静态目录与 /api 路由配置
├── .env.example                      环境变量示例（真实 .env 已写入 .gitignore）
└── docs/自检报告_交卷官批改自己.md    用交卷官批改自身完整交付物的自检报告
```

**几个刻意的取舍：**

- **不上前端构建框架**：纯静态原生 JS + 自写 CSS 变量，GitHub Pages 加载快、零打包复杂度
- **本地打包 SDK + 多引擎兜底**：v2 实测发现 `cdn.jsdelivr.net` 在部分网络环境下会超时导致 `SDK_LOAD_FAILED`，遂改为本地存放 `workbuddy-cloud-sdk.js`，并新增阿里云百炼千问直连与 `/api/chat` 环境变量代理
- **流式而非一次性**：批改阶段展示扫描动画与字数进度，写文档与追问流式输出（追问流式期 `plainize()` 去 Markdown 记号，结束后整体渲染 HTML）
- **总分由维度反算**：模型偶发「总分与维度合计矛盾」，因此总分一律由各维分数折算

---

## 本地运行与部署

### 方式一：本地全栈运行（免填 Key，环境变量代理）

需要 Node.js 18+：

```bash
cp .env.example .env
# 在 .env 中填入 DASHSCOPE_API_KEY=你的千问密钥
npm start
# 打开 http://127.0.0.1:8080

# 运行本地自检脚本（验证静态资源、本地 SDK 与 /api 探活）：
npm run verify
```

### 方式二：纯静态运行（浏览器自填 Key 或免 Key 演示预览）

```bash
cd app
python -m http.server 8080
# 打开 http://localhost:8080，点击右上角「配置 Key」填入千问/OpenAI Key，或直接点「免 Key 演示预览」
```

### 方式三：部署到 Vercel（免填 Key 公开访问）

在 Vercel 导入本仓库 `415wang417-hao/c6-handin-checker`，在 Project Settings → Environment Variables 中配置 `DASHSCOPE_API_KEY` 即可直接上线（`vercel.json` 与 `api/` 已就绪）。

---

## 目录结构（固定提交文件夹）

```text
王艺燃_C6_交卷官/
├── 00_先看这里_提交清单与使用指南.md
├── 交卷官（在线使用）.url
├── README.md
├── LICENSE
├── app/
├── api/
├── server/
├── assets/screenshots/
├── docs/
│   ├── selfcheck.png
│   └── 自检报告_交卷官批改自己.md
├── 王艺燃2025105400102_C6_app链接.md
├── 王艺燃2025105400102_C6_demo.mp4
├── 王艺燃2025105400102_C6_repo链接.md
├── 王艺燃2025105400102_C6_AI日志.md
├── 王艺燃2025105400102_C6_拿来说明.md
└── 王艺燃2025105400102_C6_AAR复盘.md
```

---

## 已知限制

- **只吃文本**：`.md / .txt / .js / .py / .json / .csv / .html` 等文本文件可直接拖入；PDF、图片里的内容需要手动粘成文字
- **材料长度上限 14000 字**，超出会截断（并在提示里告知模型）
- **没有账号与云端落库**：报告刷新即散，要留档请点击「下载报告 .md」
- **AI 判断仅供参考**：尤其是它没看到你真实线下过程的时候，分数不等于最终人工评审

---

## License

MIT
