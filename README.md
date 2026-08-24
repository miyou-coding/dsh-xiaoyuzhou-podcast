# 小宇宙播客节目清单 (dsh-xiaoyuzhou-podcast)

> 一个运行在 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）Web GUI 上的 **持久 profile bundle**（同时也保留了动态 Cordis 插件安装方式）：配置你关注的小宇宙（[xiaoyuzhoufm.com](https://www.xiaoyuzhoufm.com)）播客主播列表，每天自动抓取一次各主播的节目清单，在**设置页**与**聊天界面右侧栏**中展示，并支持内嵌播放、倍速与拖拽。

![license](https://img.shields.io/badge/license-MIT-green) ![platform](https://img.shields.io/badge/platform-DSH%20%2F%20Cordis-blue)

---

## 功能特性

- **每日自动抓取**：按本地日历日自动抓取一次各主播的节目清单（标题、节目链接、发布日期、时长、播放量、音频直链），无需手动干预。
- **设置页管理**（`设置 → 小宇宙`）：
  - 粘贴播客页链接 / 节目链接 / 播客 ID 即可添加主播；
  - 一键「立即刷新」、移除主播；
  - 每个主播可折叠 / 全部收起 / 全部展开；
  - 每条节目可直接 **▶ 播放**（新标签页打开音频）。
- **聊天右侧栏**（`shell.overlay`）：
  - 每个主播展示**最新 3 期**节目，含发布日期与时长；
  - **内嵌播放器**：直接在侧边栏播放，支持 **0.75x / 1x / 1.25x / 1.5x / 2x 倍速**；
  - 播放器**可拖拽移动**到任意位置；
  - 面板**宽度可拖拽调整**（240px ~ 760px）；
  - 右侧**常驻收起标签**（`»` / `«`），收起/展开随时可用；
  - 小字体的「小宇宙」品牌标 + 精致卡片式 UI。
- **配置持久化**：主播列表与抓取结果自动保存到 `<工作区>/xiaoyuzhou-state.json`，插件更新 / 重启后自动恢复，不再丢失。

## 环境要求

- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（作为持久 profile bundle 安装时，需要支持 `dsh plugin --profile <name> add` 的版本；也可作为动态 Cordis 插件安装）
- Host 端需要可用的 `shell`（curl）服务（用于抓取小宇宙数据）与 `fs`（持久化）、`timer`（定时）、`sandboxPolicy`（工作区定位与沙箱策略）；
- Client 端需要 `slots`（设置页与 overlay 挂载）与 `timer`（轮询刷新），浏览器端需提供 `react`（由 DSH Web 前端注入）。

> 该插件的网络抓取**不依赖** `web fetch provider`——通过 `shell` 服务执行 curl 读取响应到 stdout，因此在没有注册 web fetch provider 的部署中也能开箱即用。

## 安装

### 方式一：持久 profile bundle（推荐，跨重启保留）

将本仓库安装为 profile 的持久 bundle。bundle 由 `dsh.bundle.patch` 声明，写入 profile 的 `package.json` 的 `dsh.profile.bundles`，每次启动自动从磁盘加载——**重启后仍然存在**，与动态插件不同。

```bash
# 在 DSH 安装目录（含 apps/cli）执行；以 web profile 为例
dsh plugin --profile web add link:/path/to/dsh-xiaoyuzhou-podcast
# 或从 git 安装
dsh plugin --profile web add git+https://github.com/miyou-coding/dsh-xiaoyuzhou-podcast.git
# 或发布到 npm 后
dsh plugin --profile web add dsh-xiaoyuzhou-podcast
```

然后**重启** `dsh web`，进入 **设置 → 小宇宙** 粘贴你要关注的主播链接并「添加」。

> 安装后 loader 通过 node_modules 解析该包：`cordis.patch.yml` 组合进 profile 的补丁层，宿主半区从 `lib/index.js`（ESM）加载，客户端半区从 `lib/client.js`（module-loader factory）加载。`src/host.js` / `src/client.js` 是原始动态函数体，`lib/` 由 `npm run build` 生成——改动 `src/` 后请重新生成并重启生效。

### 方式二：动态 Cordis 插件（进程内临时）

DSH 动态插件是进程内临时的 Cordis 插件，通过 Web GUI 的动态插件编辑器定义（**重启后消失**，适合临时试用）。

1. 在 DSH Web GUI 中打开动态插件面板，**新建插件**（`kind: new`，id 前缀建议 `xyzh`，名称「小宇宙播客节目清单」）。
2. 将 [`src/host.js`](src/host.js) 的**全部内容**粘贴到 **code.host** 输入框。
3. 将 [`src/client.js`](src/client.js) 的**全部内容**粘贴到 **code.client** 输入框。
4. 运行插件并在 UI 中授权。
5. 进入 **设置 → 小宇宙**，粘贴你要关注的主播链接并「添加」。

> `src/host.js` 与 `src/client.js` 分别是插件定义中 `code.host` / `code.client` 的函数体（`return { ... }`），原样复制即可。完整定义示例见 [`define.example.json`](define.example.json)。

### 本地校验

```bash
npm run build   # 由 src/ 重新生成 lib/ 适配层（持久 bundle 需要）
npm run check   # 语法校验 src/ 函数体 + lib/ ESM 模块
npm run test    # 宿主半区冒烟测试（mock ctx / webServer 路由 / RPC JSON）
```

## Windows 兼容性

在 Windows 上会遇到两个叠加问题，插件已内置逐级回退：

1. **PowerShell 5.1 的 `curl` 别名**：DSH 的 shell 执行器回退到 PS 5.1 时，裸 `curl` 被解析为 `Invoke-WebRequest` 的别名，网络命令直接以参数绑定错误失败（报错形如 `Cannot bind parameter 'WebSession'...`）。插件检测到后自动改用显式 `curl.exe`（Windows 10+ 系统自带）。
2. **DSH Windows ACL 沙箱破坏 TLS**：受限令牌会使 Schannel 无法获取凭据，任何 HTTPS 都会报 `curl: (35) schannel: AcquireCredentialsHandle failed: SEC_E_NO_CREDENTIALS`。插件检测到该特征后，对这条**纯网络读**的 curl 命令改用 `danger-full-access` 模式重试一次（命令只把响应写到 stdout、不写任何文件，无安全降级面）。

Linux / macOS 与 PowerShell 7 环境不受影响，两个回退都不会触发额外请求。

## 使用说明

### 添加主播

支持三种输入，任选其一：

| 输入 | 示例 |
| --- | --- |
| 播客页链接 | `https://www.xiaoyuzhoufm.com/podcast/5e7cc741418a84a046b0c2bd` |
| 播客 ID | `5e7cc741418a84a046b0c2bd` |
| 节目链接 | `https://www.xiaoyuzhoufm.com/episode/...`（自动反查所属播客） |

### 侧边栏

- 播放某期节目后，播放器出现在右下角；按住**标题栏**可拖拽到任意位置；
- 拖动面板**左缘**可调整侧边栏宽度；点面板头部的「收起」或右侧标签可收起；
- 播放器内点倍速按钮（0.75x ~ 2x）切换播放速度。

## 工作原理

小宇宙官方**没有公开的 JSON API**。插件采用以下方式抓取公开页面数据：

1. 请求播客页 `https://www.xiaoyuzhoufm.com/podcast/<pid>`，从 HTML 中解析：
   - `og:title` 作为播客标题兜底；
   - `/_next/static/<buildId>/_buildManifest.js` 提取 Next.js 的 **buildId**（每次部署都会变化，因此动态解析、绝不硬编码）。
2. 请求 Next.js 数据路由 `/_next/data/<buildId>/podcast/<pid>.json`（约 105KB），拿到完整播客对象。
3. 使用**容错的正则解析**：先扫描所有 `"eid"`，再按片段提取每期的标题、发布日期、时长、播放量、`enclosure.url`（音频直链）与节目链接。
4. 抓取结果写入 `<工作区>/xiaoyuzhou-state.json` 持久化；启动时自动读回。

### 架构

```
┌──────────────────────────┐   shell(curl) ──► 小宇宙公开页面 / _next/data
│ Host 半区 (lib/index.js)  │        ▲
│  └─ 载入 src/host.js 函数体│        └── 解析、状态、每日定时、持久化
│  harness.handle 收集 RPC   │
└──────────┬───────────────┘
           │ 同源 HTTP 路由 /dsh-xyzh/*（webServer.register）
           │ (getState / getSidebar / addHost / removeHost / refreshNow)
┌──────────▼───────────────┐
│ Client 半区 (lib/client.js)│  settings.section「小宇宙」+ shell.overlay 侧边栏
│  └─ 载入 src/client.js 函数体│  内嵌播放器 / 倍速 / 拖拽（指针事件 + setPointerCapture）
└──────────────────────────┘
```

> 动态插件依赖的专属符号（`harness` / `host` / `styles` / `React`）在持久 bundle 中由 `lib/` 适配层提供：Host 侧把 `harness.handle(...)` 映射为同源 HTTP 路由，Client 侧把 `host.call(...)` 映射为对这些路由的 fetch、`styles.insert` 映射为 `<style>` 注入、`React` 由前端注入的 `require('react')` 提供。

### 目录结构

```
xiaoyuzhou-podcast/
├── src/
│   ├── host.js          # 插件 Host 半区函数体（动态 code.host，原样）
│   └── client.js        # 插件 Client 半区函数体（动态 code.client，原样）
├── lib/                 # 持久 bundle 适配层（由 build.mjs 生成，提交仓库）
│   ├── index.js         #   Host 适配：harness.handle → /dsh-xyzh/* HTTP 路由
│   └── client.js        #   Client 适配：module-loader factory（React/styles/host shims）
├── scripts/
│   └── check.js         # 语法校验（src 函数体 + lib ESM）
├── build.mjs            # 由 src/ 生成 lib/ 的构建脚本
├── test-host.mjs        # 宿主半区冒烟测试
├── cordis.patch.yml     # bundle 补丁层（loader 组合用）
├── define.example.json  # 动态插件定义（cordis_define 输入）示例
├── package.json         # dsh.bundle.patch 声明（持久 bundle 关键字段）
├── README.md
├── LICENSE              # MIT
└── .gitignore
```

## 数据与隐私

- 插件抓取的节目数据来自小宇宙**公开**网页，仅供个人学习与使用，请遵守小宇宙平台相关条款。
- 状态文件 `xiaoyuzhou-state.json` 仅包含你主动添加的播客 ID 与公开节目信息，不含任何账号凭据；该文件已加入 `.gitignore`，不会被提交。

## 免责声明

本项目与「小宇宙 / Xiaoyuzhou FM」无关，未获其官方授权或背书。抓取逻辑依赖其前端页面结构，可能因网站改版而失效，欢迎提交 Issue / PR 修复。

## 作者

- GitHub：[米佑Coding](https://github.com/miyou-coding)
- 社交媒体：wechat: miyou-coding


## License

[MIT](LICENSE) © 2026
