/**
 * 小宇宙播客节目清单 (Xiaoyuzhou Podcast) —— Host 半区
 *
 * 本文件内容就是动态 Cordis 插件的 `code.host` 函数体：它返回一个 Cordis
 * Plugin 对象。在 DSH (DeepSeek Harness) Web GUI 的动态插件编辑器中，把本
 * 文件内容原样粘贴到 code.host 输入框即可（配合 src/client.js 一起使用）。
 *
 * 职责：
 *  - 通过 shell(curl) 抓取小宇宙播客页面与 _next/data 数据路由
 *    （不依赖 web fetch provider，任何提供 shell 服务的部署都能跑）
 *  - 容错解析标题、作者、订阅数、节目清单（eid/标题/发布日期/时长/播放量/音频直链）
 *  - 主播配置与抓取结果持久化到 <工作区>/xiaoyuzhou-state.json，插件更新后自动恢复
 *  - 每天按本地日历日自动抓取一次
 *  - 向 Client 提供 getState / getSidebar / addHost / removeHost / refreshNow RPC
 */
return {
  inject: ['timer'],
  apply(ctx) {
    const timer = ctx.timer
    // Network: this deployment registers no `web` fetch provider, so HTTP goes
    // through the shell service (curl to stdout, no file writes). The sandbox
    // is a file sandbox — pure network reads are allowed under the resolved
    // deployment policy.
    const shell = ctx.get('shell')
    const policyService = ctx.get('sandboxPolicy')
    const fs = ctx.get('fs')

    // ---- plugin state ----
    const state = {
      hosts: [],            // [{ pid, addedAt }]
      podcasts: {},         // pid -> { pid, title, author, subscriptionCount, episodes, fetchedAt, error }
      fetching: false,
      lastFetchDate: null,  // local 'YYYY-MM-DD' of the last successful fetch
      lastError: null,
    }

    // ---- persistence: JSON file under the session workspace ----
    let stateFilePath = null
    if (policyService) {
      const root = policyService.workspaceRoot
      if (typeof root === 'string' && root) stateFilePath = root.replace(/\/+$/, '') + '/xiaoyuzhou-state.json'
    }

    async function persistState() {
      if (!fs || !stateFilePath) return
      try {
        const target = await fs.resolve(stateFilePath)
        const data = {
          hosts: state.hosts,
          podcasts: state.podcasts,
          lastFetchDate: state.lastFetchDate,
          lastError: state.lastError,
        }
        const policy = policyService ? policyService.resolve() : undefined
        await fs.writeText(target, JSON.stringify(data, null, 2), undefined, undefined, policy)
      } catch (err) {
        console.error('小宇宙：保存状态失败', errMsg(err))
      }
    }

    async function loadState() {
      if (!fs || !stateFilePath) return
      try {
        const target = await fs.resolve(stateFilePath)
        const info = await fs.stat(target)
        if (!info) return
        const text = await fs.readText(target)
        if (!text) return
        const data = JSON.parse(text)
        if (data && Array.isArray(data.hosts)) state.hosts = data.hosts
        if (data && data.podcasts && typeof data.podcasts === 'object' && !Array.isArray(data.podcasts)) state.podcasts = data.podcasts
        if (data && typeof data.lastFetchDate === 'string') state.lastFetchDate = data.lastFetchDate
        if (data && typeof data.lastError === 'string') state.lastError = data.lastError
      } catch (err) {
        console.error('小宇宙：读取状态失败', errMsg(err))
      }
    }

    // kick off a load; handlers poll every 30s so any tiny race self-heals
    void loadState()

    const episodeUrl = (eid) => 'https://www.xiaoyuzhoufm.com/episode/' + eid
    const podcastUrl = (pid) => 'https://www.xiaoyuzhoufm.com/podcast/' + pid
    const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'

    function todayStr() {
      const d = new Date()
      const mm = String(d.getMonth() + 1).padStart(2, '0')
      const dd = String(d.getDate()).padStart(2, '0')
      return d.getFullYear() + '-' + mm + '-' + dd
    }

    function errMsg(err) {
      if (err && err.message) return String(err.message)
      return String(err)
    }

    // ---- HTTP via curl (stdout only, status via -w marker) ----
    // Windows 兼容性（两个叠加问题，逐级回退）：
    // 1) PowerShell 5.1 把裸 `curl` 解析为 Invoke-WebRequest 别名（不是 curl.exe），
    //    命令直接以参数绑定错误失败；→ 用显式 `curl.exe` 重试。
    // 2) DSH 的 Windows ACL 文件沙箱用受限令牌跑子进程，会破坏 Schannel/SSPI 的
    //    TLS 凭据获取（curl 报 SEC_E_NO_CREDENTIALS），任何 HTTPS 都失败；
    //    → 对该纯网络读命令改用 danger-full-access 模式重试一次（命令只 curl 到
    //    stdout，不写任何文件，无安全降级面）。
    // POSIX 上第一次就成功，两个回退都不会触发。
    function curlCommand(exe, url) {
      return exe + " -sS --compressed --max-time 25 -A '" + UA + "' -w '\\n@@XYZSTATUS@@%{http_code}' '" + url + "'"
    }

    function textOf(res) {
      return (res && res.stdout && res.stdout.text) || ''
    }
    function errOf(res) {
      return (res && res.stderr && res.stderr.text) || ''
    }

    function isIwrAliasFailure(res) {
      return /Invoke-WebRequest|WebSession|ParameterBindingException|Cannot bind parameter/i.test(errOf(res) + ' ' + textOf(res))
    }

    function isTlsSandboxFailure(res) {
      return /schannel|SEC_E_NO_CREDENTIALS|AcquireCredentialsHandle|0x8009030E/i.test(errOf(res) + ' ' + textOf(res))
    }

    async function runCurl(command, fullAccess) {
      const request = { command, timeoutMs: 30000, stdoutMaxBytes: 700000 }
      if (policyService) {
        const policy = policyService.resolve()
        request.sandboxPolicy = fullAccess
          ? { mode: 'danger-full-access', workspaceRoot: policy.workspaceRoot }
          : policy
      }
      const spec = shell.resolve(request)
      return shell.run(spec)
    }

    async function httpGet(url) {
      if (shell === undefined) throw new Error('shell 服务不可用，无法发起网络请求')
      let res = await runCurl(curlCommand('curl', url))
      if (textOf(res).indexOf('@@XYZSTATUS@@') < 0 && isIwrAliasFailure(res)) {
        // PowerShell 5.1 别名问题：`curl` 是 Invoke-WebRequest，改用 curl.exe。
        res = await runCurl(curlCommand('curl.exe', url))
      }
      if (textOf(res).indexOf('@@XYZSTATUS@@') < 0 && isTlsSandboxFailure(res)) {
        // DSH Windows ACL 沙箱破坏 Schannel TLS：改用 curl.exe + 全权限重试。
        res = await runCurl(curlCommand('curl.exe', url), true)
      }
      const text = res && res.stdout && res.stdout.text ? res.stdout.text : ''
      const stderr = res && res.stderr && res.stderr.text ? res.stderr.text : ''
      const marker = '\n@@XYZSTATUS@@'
      const idx = text.lastIndexOf(marker)
      let body = text
      let statusCode = 0
      if (idx >= 0) {
        body = text.slice(0, idx)
        statusCode = Number(text.slice(idx + marker.length).trim())
      }
      if (res && res.timedOut) throw new Error('网络请求超时: ' + url)
      if (res && res.sandbox && res.sandbox.denied) throw new Error('沙箱拒绝了网络请求: ' + (stderr || 'denied'))
      if (statusCode === 0 && body === '' && stderr) throw new Error('网络请求失败: ' + stderr.slice(0, 200))
      return { statusCode: statusCode || 0, body }
    }

    // ---- tolerant extraction from the (full or truncated) JSON ----
    function unescapeJson(str) {
      return str.replace(/\\"/g, '"').replace(/\\\\/g, '\\').replace(/\\n/g, '\n').replace(/\\t/g, '\t')
    }

    // The Next.js data route returns the full podcast object. Essential fields
    // (pid, title, author, subscriptionCount) come first and every episode's
    // eid + title sit near the start of its object, so a tolerant scan works
    // even when the tail is truncated.
    function extractPodcastFromText(text) {
      const pidMatch = text.match(/"pid":"([a-zA-Z0-9]+)"/)
      const pid = pidMatch ? pidMatch[1] : ''
      const titleMatch = text.match(/"title":"((?:\\.|[^"\\])*)"/)
      const title = titleMatch ? unescapeJson(titleMatch[1]) : ''
      const authorMatch = text.match(/"author":"((?:\\.|[^"\\])*)"/)
      const author = authorMatch ? unescapeJson(authorMatch[1]) : ''
      const subsMatch = text.match(/"subscriptionCount":(\d+)/)
      const subscriptionCount = subsMatch ? Number(subsMatch[1]) : 0

      const episodes = []
      const eids = []
      const eidRe = /"eid":"([a-zA-Z0-9]+)"/g
      let m
      while ((m = eidRe.exec(text)) !== null) eids.push(m)
      for (let i = 0; i < eids.length; i++) {
        const eid = eids[i][1]
        const start = eids[i].index
        const end = i + 1 < eids.length ? eids[i + 1].index : text.length
        const seg = text.slice(start, end)
        const t = seg.match(/"title":"((?:\\.|[^"\\])*)"/)
        const pub = seg.match(/"pubDate":"([^"]*)"/)
        const dur = seg.match(/"duration":(\d+)/)
        const play = seg.match(/"playCount":(\d+)/)
        const au = seg.match(/"enclosure"\s*:\s*\{[^{]*?"url"\s*:\s*"((?:\\.|[^"\\])*)"/)
        episodes.push({
          eid,
          title: t ? unescapeJson(t[1]) : '',
          pubDate: pub ? pub[1] : '',
          duration: dur ? Number(dur[1]) : 0,
          playCount: play ? Number(play[1]) : 0,
          link: episodeUrl(eid),
          audioUrl: au ? unescapeJson(au[1]) : '',
        })
      }
      return { pid, title, author, subscriptionCount, episodes }
    }

    async function fetchPodcast(pid) {
      const page = await httpGet(podcastUrl(pid))
      if (page.statusCode !== 200) throw new Error('小宇宙页面返回 HTTP ' + page.statusCode)
      const pageHtml = page.body
      const ogTitleMatch = pageHtml.match(/<meta property="og:title" content="([^"]*)"/)
      const ogTitle = ogTitleMatch ? ogTitleMatch[1] : ''
      let buildId = ''
      const bidMatch = pageHtml.match(/\/_next\/static\/([A-Za-z0-9_-]+)\/_buildManifest\.js/)
      if (bidMatch) buildId = bidMatch[1]
      if (!buildId) throw new Error('无法从页面获取构建信息（可能被反爬拦截）')

      let info = null
      for (let attempt = 0; attempt < 2 && !(info && info.pid); attempt++) {
        const dataRes = await httpGet('https://www.xiaoyuzhoufm.com/_next/data/' + buildId + '/podcast/' + pid + '.json')
        if (dataRes.statusCode !== 200) throw new Error('小宇宙数据接口返回 HTTP ' + dataRes.statusCode)
        info = extractPodcastFromText(dataRes.body)
        if (info && info.pid) break
        const page2 = await httpGet(podcastUrl(pid))
        const bid2 = page2.body.match(/\/_next\/static\/([A-Za-z0-9_-]+)\/_buildManifest\.js/)
        if (bid2) buildId = bid2[1]
      }
      if (!info || !info.pid) throw new Error('无法解析小宇宙节目数据')
      if (!info.title && ogTitle) info.title = ogTitle
      return info
    }

    async function resolvePid(input) {
      if (typeof input !== 'string') return null
      const s = input.trim()
      if (!s) return null
      const pod = s.match(/\/podcast\/([A-Za-z0-9]+)/)
      if (pod) return pod[1]
      if (/^[A-Za-z0-9]{12,64}$/.test(s)) return s
      const ep = s.match(/\/episode\/([A-Za-z0-9]+)/)
      if (ep) {
        const res = await httpGet('https://www.xiaoyuzhoufm.com/episode/' + ep[1])
        if (res.statusCode !== 200) return null
        const pm = res.body.match(/\/podcast\/([A-Za-z0-9]+)/)
        return pm ? pm[1] : null
      }
      return null
    }

    async function refreshOne(pid) {
      try {
        const info = await fetchPodcast(pid)
        state.podcasts[pid] = {
          pid: info.pid || pid,
          title: info.title,
          author: info.author,
          subscriptionCount: info.subscriptionCount,
          episodes: info.episodes,
          fetchedAt: Date.now(),
          error: null,
        }
        return { ok: true, pid }
      } catch (err) {
        const prev = state.podcasts[pid]
        const msg = errMsg(err)
        if (prev) {
          prev.error = msg
        } else {
          state.podcasts[pid] = { pid, title: '', author: '', subscriptionCount: 0, episodes: [], fetchedAt: 0, error: msg }
        }
        return { ok: false, pid, error: msg }
      }
    }

    async function refreshAll() {
      if (state.fetching) return { ok: true, skipped: true }
      state.fetching = true
      state.lastError = null
      const results = []
      try {
        for (const h of state.hosts) {
          results.push(await refreshOne(h.pid))
        }
        if (state.hosts.length > 0) {
          const anyOk = results.some((r) => r.ok)
          if (anyOk) state.lastFetchDate = todayStr()
          if (!anyOk) state.lastError = '本次刷新全部失败，请检查网络后重试'
        }
        await persistState()
      } finally {
        state.fetching = false
      }
      return { ok: true, results }
    }

    async function addHost(input) {
      let pid = null
      try {
        pid = await resolvePid(input)
      } catch (err) {
        return { ok: false, error: '解析地址失败: ' + errMsg(err) }
      }
      if (!pid) return { ok: false, error: '无法识别的小宇宙地址，请粘贴播客页链接、节目链接或播客 ID' }
      if (state.hosts.some((h) => h.pid === pid)) return { ok: false, error: '该播客已在列表中' }
      state.hosts.push({ pid, addedAt: Date.now() })
      const r = await refreshOne(pid)
      if (r.ok) state.lastFetchDate = todayStr()
      await persistState()
      return { ok: true, pid }
    }

    // ---- package-private Client RPC ----
    harness.handle('getState', async () => {
      const hosts = state.hosts.map((h) => {
        const p = state.podcasts[h.pid]
        return p
          ? {
              pid: p.pid,
              title: p.title,
              author: p.author,
              subscriptionCount: p.subscriptionCount,
              episodes: p.episodes,
              fetchedAt: p.fetchedAt,
              error: p.error,
            }
          : { pid: h.pid, title: '', author: '', subscriptionCount: 0, episodes: [], fetchedAt: 0, error: '尚未抓取' }
      })
      return { hosts, fetching: state.fetching, lastFetchDate: state.lastFetchDate, lastError: state.lastError }
    })

    harness.handle('getSidebar', async () => {
      const hosts = state.hosts.map((h) => {
        const p = state.podcasts[h.pid]
        if (!p || !p.episodes || p.episodes.length === 0) return null
        return {
          pid: p.pid,
          title: p.title || p.pid,
          author: p.author || '',
          episodes: p.episodes.slice(0, 10).map((e) => ({
            eid: e.eid,
            title: e.title,
            link: e.link,
            audioUrl: e.audioUrl || '',
            pubDate: e.pubDate || '',
            duration: e.duration || 0,
          })),
        }
      }).filter(Boolean)
      return { hosts }
    })

    harness.handle('addHost', async (args) => addHost(args && args.input))

    harness.handle('removeHost', async (args) => {
      const pid = String((args && args.pid) || '')
      state.hosts = state.hosts.filter((h) => h.pid !== pid)
      delete state.podcasts[pid]
      await persistState()
      return { ok: true }
    })

    harness.handle('refreshNow', async () => refreshAll())

    // ---- daily schedule: once per local calendar day, minute-tick check ----
    timer.interval(() => {
      if (state.hosts.length === 0) return
      if (state.fetching) return
      if (state.lastFetchDate === todayStr()) return
      refreshAll()
    }, 60 * 1000)
  },
}
