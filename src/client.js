/**
 * 小宇宙播客节目清单 (Xiaoyuzhou Podcast) —— Client 半区
 *
 * 本文件内容就是动态 Cordis 插件的 `code.client` 函数体：它返回一个 Cordis
 * Plugin 对象。在 DSH (DeepSeek Harness) Web GUI 的动态插件编辑器中，把本
 * 文件内容原样粘贴到 code.client 输入框即可（配合 src/host.js 一起使用）。
 *
 * 界面：
 *  - settings.section「小宇宙」：管理主播（增删/立即刷新/折叠）、节目清单与播放
 *  - shell.overlay「小宇宙侧边栏」：聊天界面右侧栏，每主播最新 3 期；可拖拽调宽、
 *    常驻收起标签、内嵌播放器（倍速/可拖拽移动）
 *  - 与 Host 通过 package-private RPC（host.call）通信
 *
 * 说明：运行在浏览器 Client 沙箱中，不提供 window/document/fetch；样式经
 * styles.insert 注入，拖拽用 React 指针事件 + setPointerCapture 实现。
 */
return {
  inject: ['slots', 'timer'],
  apply(ctx) {
    styles.insert(`
      /* ===== settings page ===== */
      .xyz-page { padding: 8px 4px; }
      .xyz-header { margin-bottom: 14px; }
      .xyz-title-row { display: flex; align-items: baseline; gap: 10px; margin-bottom: 10px; }
      .xyz-h2 { margin: 0; font-size: 16px; color: var(--dsw-alias-label-primary); }
      .xyz-meta { font-size: 12px; color: var(--dsw-alias-label-secondary); }
      .xyz-add { display: flex; gap: 8px; margin-bottom: 10px; }
      .xyz-input { flex: 1; min-width: 0; padding: 6px 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 13px; }
      .xyz-input:focus { outline: none; border-color: var(--dsw-alias-brand-primary); }
      .xyz-btn { padding: 6px 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); cursor: pointer; font-size: 13px; }
      .xyz-btn:hover:not(:disabled) { border-color: var(--dsw-alias-brand-primary); }
      .xyz-btn:disabled { opacity: 0.5; cursor: not-allowed; }
      .xyz-small { padding: 2px 8px; font-size: 12px; }
      .xyz-primary { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); color: #fff; }
      .xyz-primary:hover:not(:disabled) { opacity: 0.9; }
      .xyz-remove { padding: 2px 10px; font-size: 12px; }
      .xyz-fold { display: flex; gap: 6px; margin-bottom: 10px; }
      .xyz-msg { padding: 6px 10px; border-radius: 6px; font-size: 12px; margin: 6px 0; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); }
      .xyz-err { color: var(--dsw-alias-state-error-primary); }
      .xyz-empty { padding: 24px; text-align: center; color: var(--dsw-alias-label-secondary); font-size: 13px; border: 1px dashed var(--dsw-alias-border-l1); border-radius: 8px; }
      .xyz-host { border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; background: var(--dsw-alias-bg-layer-1); }
      .xyz-host-head { display: flex; align-items: center; gap: 8px; cursor: pointer; user-select: none; }
      .xyz-chevron { color: var(--dsw-alias-label-secondary); font-size: 12px; width: 12px; flex: none; }
      .xyz-host-title { font-size: 14px; font-weight: 600; color: var(--dsw-alias-label-primary); flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .xyz-host-count { color: var(--dsw-alias-label-secondary); font-size: 12px; flex: none; }
      .xyz-host-sub { font-size: 12px; color: var(--dsw-alias-label-secondary); margin: 4px 0 8px; }
      .xyz-eps { margin: 0; padding: 0; list-style: none; }
      .xyz-ep { padding: 6px 0; border-top: 1px solid var(--dsw-alias-border-l1); display: flex; gap: 10px; align-items: flex-start; }
      .xyz-play { flex: none; margin-top: 1px; display: inline-flex; align-items: center; gap: 4px; padding: 2px 9px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-brand-primary); font-size: 12px; text-decoration: none; cursor: pointer; white-space: nowrap; }
      .xyz-play:hover { border-color: var(--dsw-alias-brand-primary); }
      .xyz-ep-main { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2px; }
      .xyz-ep-title { color: var(--dsw-alias-label-primary); text-decoration: none; font-size: 13px; }
      .xyz-ep-title:hover { color: var(--dsw-alias-brand-primary); }
      .xyz-ep-meta { color: var(--dsw-alias-label-secondary); font-size: 12px; }
      /* ===== chat sidebar (shell.overlay) ===== */
      .xyz-sb-wrap { position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 9999; pointer-events: none; }
      .xyz-sb-tabrail { position: absolute; right: 0; top: 0; bottom: 0; width: 24px; display: flex; align-items: center; justify-content: center; pointer-events: none; }
      .xyz-sb-tab { pointer-events: auto; width: 22px; height: 64px; border: 1px solid var(--dsw-alias-border-l2); border-right: none; border-radius: 10px 0 0 10px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 13px; box-shadow: -2px 0 8px rgba(0,0,0,0.05); transition: color 0.15s, border-color 0.15s; }
      .xyz-sb-tab:hover { color: #F5821F; border-color: #F5821F; }
      .xyz-sb-panel { position: absolute; right: 24px; top: 0; bottom: 0; width: 300px; max-width: calc(72vw - 24px); background: var(--dsw-alias-bg-layer-1); border-left: 1px solid var(--dsw-alias-border-l1); border-radius: 12px 0 0 0; box-shadow: -6px 0 24px rgba(0,0,0,0.08); display: flex; flex-direction: column; overflow: hidden; pointer-events: auto; }
      .xyz-sb-resizer { position: absolute; left: -4px; top: 0; bottom: 0; width: 8px; cursor: col-resize; pointer-events: auto; z-index: 2; }
      .xyz-sb-resizer::after { content: ''; position: absolute; left: 3px; top: 50%; transform: translateY(-50%); width: 2px; height: 44px; border-radius: 2px; background: var(--dsw-alias-border-l2); opacity: 0; transition: opacity 0.15s; }
      .xyz-sb-resizer:hover::after, .xyz-sb-resizer:active::after { opacity: 1; }
      .xyz-sb-panel-head { padding: 14px 16px 10px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
      .xyz-sb-panel-brand { display: flex; align-items: center; gap: 7px; }
      .xyz-sb-brand-logo { width: 17px; height: 17px; border-radius: 5px; background: #F5821F; color: #fff; font-size: 9px; display: inline-flex; align-items: center; justify-content: center; flex: none; box-shadow: 0 1px 3px rgba(245,130,31,0.4); }
      .xyz-sb-brand-text { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); letter-spacing: 0.03em; }
      .xyz-sb-brand-sub { font-size: 11px; color: var(--dsw-alias-label-secondary); }
      .xyz-sb-collapse-head { margin-left: auto; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); border-radius: 6px; font-size: 11px; padding: 3px 9px; cursor: pointer; transition: color 0.15s, border-color 0.15s; }
      .xyz-sb-collapse-head:hover { color: #F5821F; border-color: #F5821F; }
      .xyz-sb-panel-meta { font-size: 11px; color: var(--dsw-alias-label-secondary); }
      .xyz-sb-panel-controls { display: flex; align-items: center; gap: 8px; margin-top: 7px; }
      .xyz-sb-mode { display: inline-flex; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; overflow: hidden; flex: none; }
      .xyz-sb-mode-btn { border: none; background: transparent; color: var(--dsw-alias-label-secondary); font-size: 11px; padding: 2px 10px; cursor: pointer; }
      .xyz-sb-mode-btn-active { background: #F5821F; color: #fff; font-weight: 600; }
      .xyz-sb-mode-btn:not(.xyz-sb-mode-btn-active):hover { color: #F5821F; }
      .xyz-sb-hosts { flex: 1; overflow-y: auto; padding: 14px 14px 100px; }
      .xyz-sb-hosts::-webkit-scrollbar { width: 6px; }
      .xyz-sb-hosts::-webkit-scrollbar-thumb { background: var(--dsw-alias-border-l2); border-radius: 3px; }
      .xyz-sb-host { margin-bottom: 16px; }
      .xyz-sb-host-head { display: flex; align-items: center; gap: 6px; cursor: pointer; user-select: none; padding: 3px 2px; border-radius: 6px; }
      .xyz-sb-host-head:hover { background: var(--dsw-alias-bg-layer-2); }
      .xyz-sb-host-chevron { color: var(--dsw-alias-label-secondary); font-size: 11px; width: 12px; flex: none; text-align: center; }
      .xyz-sb-host-title { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); display: flex; align-items: center; gap: 6px; }
      .xyz-sb-host-title::before { content: ''; width: 4px; height: 12px; border-radius: 2px; background: #F5821F; flex: none; }
      .xyz-sb-host-count { font-size: 10px; color: var(--dsw-alias-label-secondary); font-weight: 500; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; padding: 1px 7px; }
      .xyz-sb-host-sub { font-size: 11px; color: var(--dsw-alias-label-secondary); margin: 2px 0 8px 10px; }
      .xyz-sb-eps { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 4px; }
      .xyz-sb-ep { display: flex; align-items: center; gap: 9px; padding: 8px 9px; border-radius: 9px; border: 1px solid transparent; transition: background 0.15s, border-color 0.15s; }
      .xyz-sb-ep:hover { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l1); }
      .xyz-sb-ep-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
      .xyz-sb-ep-title { color: var(--dsw-alias-label-primary); text-decoration: none; font-size: 12.5px; line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; word-break: break-all; }
      .xyz-sb-ep-title:hover { color: #F5821F; }
      .xyz-sb-ep-meta { color: var(--dsw-alias-label-secondary); font-size: 11px; }
      .xyz-sb-ep-podcast { font-size: 11px; color: #F5821F; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .xyz-sb-play { flex: none; width: 28px; height: 28px; border-radius: 50%; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: #F5821F; font-size: 11px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; text-decoration: none; transition: background 0.15s, color 0.15s, border-color 0.15s; }
      .xyz-sb-play:hover { background: #F5821F; border-color: #F5821F; color: #fff; }
      .xyz-sb-playing { background: #F5821F; border-color: #F5821F; color: #fff; }
      .xyz-sb-empty { padding: 28px 20px; text-align: center; color: var(--dsw-alias-label-secondary); font-size: 12px; }
      .xyz-sb-err { padding: 6px 12px; color: var(--dsw-alias-state-error-primary); font-size: 12px; }
      /* inline player (bottom-right by default, freely draggable) */
      .xyz-sb-player { position: absolute; right: 24px; bottom: 0; width: 300px; max-width: calc(72vw - 24px); box-sizing: border-box; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-bottom: none; border-right: none; border-radius: 12px 12px 0 0; box-shadow: 0 -6px 24px rgba(0,0,0,0.10); padding: 12px 14px 11px; pointer-events: auto; }
      .xyz-sb-player-head { display: flex; align-items: flex-start; gap: 9px; margin-bottom: 8px; cursor: move; user-select: none; touch-action: none; }
      .xyz-sb-player-info { flex: 1; min-width: 0; }
      .xyz-sb-player-top { display: flex; align-items: center; gap: 6px; margin-bottom: 3px; }
      .xyz-sb-live-dot { width: 6px; height: 6px; border-radius: 50%; background: #F5821F; animation: xyzPulse 1.6s ease-in-out infinite; flex: none; }
      @keyframes xyzPulse { 0%,100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.4; transform: scale(0.8); } }
      .xyz-sb-player-live { font-size: 10px; color: #F5821F; font-weight: 600; letter-spacing: 0.08em; }
      .xyz-sb-player-title { font-size: 12.5px; font-weight: 600; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .xyz-sb-player-sub { font-size: 11px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .xyz-sb-player-close { flex: none; border: none; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 16px; line-height: 1; padding: 0 2px; border-radius: 4px; }
      .xyz-sb-player-close:hover { color: var(--dsw-alias-label-primary); }
      .xyz-sb-audio { width: 100%; height: 34px; display: block; }
      .xyz-sb-speeds { display: flex; gap: 5px; margin-top: 7px; flex-wrap: wrap; }
      .xyz-sb-speed { border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); border-radius: 999px; font-size: 11px; padding: 2px 9px; cursor: pointer; transition: color 0.15s, border-color 0.15s, background 0.15s; }
      .xyz-sb-speed:hover { border-color: #F5821F; color: #F5821F; }
      .xyz-sb-speed-active { color: #fff; border-color: #F5821F; background: #F5821F; font-weight: 600; }
      .xyz-sb-player-open { font-size: 11px; color: #F5821F; text-decoration: none; display: inline-flex; align-items: center; gap: 2px; margin-top: 7px; }
      .xyz-sb-player-open:hover { text-decoration: underline; }
    `)

    function formatDuration(sec) {
      if (!sec || sec <= 0) return ''
      const s = Math.floor(sec % 60)
      const m = Math.floor((sec / 60) % 60)
      const h = Math.floor(sec / 3600)
      const mm = String(m).padStart(2, '0')
      const ss = String(s).padStart(2, '0')
      return h > 0 ? h + ':' + mm + ':' + ss : mm + ':' + ss
    }
    function formatCount(n) {
      if (!n) return ''
      if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + ' 万'
      return String(n)
    }
    function formatPub(iso) {
      if (!iso) return ''
      const d = new Date(iso)
      if (isNaN(d.getTime())) return ''
      const m = String(d.getMonth() + 1).padStart(2, '0')
      const day = String(d.getDate()).padStart(2, '0')
      return d.getFullYear() + '-' + m + '-' + day
    }

    /* ============ settings page ============ */
    function XiaoyuzhouPage() {
      const [data, setData] = React.useState(null)
      const [input, setInput] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')
      const [collapsed, setCollapsed] = React.useState({})

      const refresh = () => {
        host.call('getState').then((d) => {
          setData(d)
          setError('')
        }).catch((e) => setError('读取状态失败: ' + String(e)))
      }

      React.useEffect(() => {
        refresh()
        const dispose = ctx.timer.interval(refresh, 30 * 1000)
        return dispose
      }, [])

      const onAdd = async () => {
        const v = input.trim()
        if (!v || busy) return
        setBusy(true)
        setError('')
        try {
          const r = await host.call('addHost', { input: v })
          if (r && r.ok === false) setError(String(r.error || '添加失败'))
          else setInput('')
        } catch (e) { setError('添加失败: ' + String(e)) } finally { setBusy(false); refresh() }
      }

      const onRemove = async (pid) => {
        try { await host.call('removeHost', { pid }) } catch (e) { setError('移除失败: ' + String(e)) }
        refresh()
      }

      const onRefreshNow = async () => {
        if (busy) return
        setBusy(true)
        try { await host.call('refreshNow') } catch (e) { setError('刷新失败: ' + String(e)) } finally { setBusy(false); refresh() }
      }

      const hosts = (data && data.hosts) || []
      const fetching = data && data.fetching

      const isCollapsed = (pid) => collapsed[pid] !== false
      const allCollapsed = hosts.length > 0 && hosts.every((p) => isCollapsed(p.pid))
      const anyCollapsed = hosts.some((p) => isCollapsed(p.pid))
      const toggle = (pid) => setCollapsed((prev) => ({ ...prev, [pid]: isCollapsed(pid) ? false : true }))
      const collapseAll = () => {
        const next = {}
        hosts.forEach((p) => { next[p.pid] = true })
        setCollapsed(next)
      }
      const expandAll = () => {
        const next = {}
        hosts.forEach((p) => { next[p.pid] = false })
        setCollapsed(next)
      }

      const header = React.createElement('div', { className: 'xyz-header' },
        React.createElement('div', { className: 'xyz-title-row' },
          React.createElement('h2', { className: 'xyz-h2' }, '小宇宙播客'),
          React.createElement('span', { className: 'xyz-meta' },
            (data ? '共 ' + hosts.length + ' 个播客' : '') +
            (data && data.lastFetchDate ? ' · 最近抓取 ' + data.lastFetchDate : '') +
            (fetching ? ' · 抓取中…' : ''),
          ),
        ),
        React.createElement('div', { className: 'xyz-add' },
          React.createElement('input', {
            className: 'xyz-input',
            placeholder: '粘贴播客页链接 / 节目链接 / 播客 ID（如 https://www.xiaoyuzhoufm.com/podcast/...）',
            value: input,
            onChange: (e) => setInput(e.target.value),
            onKeyDown: (e) => { if (e.key === 'Enter') onAdd() },
          }),
          React.createElement('button', { className: 'xyz-btn xyz-primary', disabled: busy || !input.trim(), onClick: onAdd }, '添加'),
          React.createElement('button', { className: 'xyz-btn', disabled: busy, onClick: onRefreshNow }, fetching ? '抓取中…' : '立即刷新'),
        ),
        (hosts.length > 0 ? React.createElement('div', { className: 'xyz-fold' },
          React.createElement('button', { className: 'xyz-btn xyz-small', onClick: collapseAll, disabled: allCollapsed }, '全部收起'),
          React.createElement('button', { className: 'xyz-btn xyz-small', onClick: expandAll, disabled: !anyCollapsed }, '全部展开'),
        ) : null),
        (error ? React.createElement('div', { className: 'xyz-msg xyz-err' }, error) : null),
        (data && data.lastError ? React.createElement('div', { className: 'xyz-msg xyz-err' }, data.lastError) : null),
      )

      const empty = React.createElement('div', { className: 'xyz-empty' }, '还没有配置播客。在上方粘贴小宇宙播客链接或 ID 添加主播节目。')

      const hostNodes = hosts.map((p) => {
        const title = p.title || p.pid
        const collapsedNow = isCollapsed(p.pid)
        const epCount = (p.episodes || []).length
        const subParts = []
        if (p.author) subParts.push(p.author)
        if (p.subscriptionCount) subParts.push(formatCount(p.subscriptionCount) + ' 订阅')
        if (p.fetchedAt) subParts.push('更新于 ' + new Date(p.fetchedAt).toLocaleString())
        const epNodes = (p.episodes || []).map((e) =>
          React.createElement('li', { key: e.eid, className: 'xyz-ep' },
            React.createElement('a', {
              className: 'xyz-play',
              href: e.audioUrl || e.link,
              target: '_blank',
              rel: 'noreferrer',
              title: e.audioUrl ? '在新页面播放音频' : '打开节目页播放',
            }, '▶ 播放'),
            React.createElement('div', { className: 'xyz-ep-main' },
              React.createElement('a', { className: 'xyz-ep-title', href: e.link, target: '_blank', rel: 'noreferrer' }, e.title || e.eid),
              (e.pubDate || e.duration || e.playCount
                ? React.createElement('span', { className: 'xyz-ep-meta' },
                    [formatPub(e.pubDate), formatDuration(e.duration), (e.playCount ? formatCount(e.playCount) + ' 播放' : '')].filter(Boolean).join(' · '),
                  )
                : null),
            ),
          ),
        )
        return React.createElement('div', { key: p.pid, className: 'xyz-host' },
          React.createElement('div', {
            className: 'xyz-host-head',
            onClick: () => toggle(p.pid),
            title: collapsedNow ? '展开节目列表' : '收起节目列表',
          },
            React.createElement('span', { className: 'xyz-chevron' }, collapsedNow ? '▸' : '▾'),
            React.createElement('span', { className: 'xyz-host-title' }, title),
            React.createElement('span', { className: 'xyz-host-count' }, epCount ? epCount + ' 期' : '暂无'),
            React.createElement('button', { className: 'xyz-btn xyz-remove', onClick: (e) => { e.stopPropagation(); onRemove(p.pid) } }, '移除'),
          ),
          (subParts.length ? React.createElement('div', { className: 'xyz-host-sub' }, subParts.join(' · ')) : null),
          (p.error ? React.createElement('div', { className: 'xyz-msg xyz-err' }, '抓取失败：' + p.error) : null),
          (!collapsedNow
            ? (epNodes.length
                ? React.createElement('ol', { className: 'xyz-eps' }, epNodes)
                : (p.error ? null : React.createElement('div', { className: 'xyz-msg' }, '暂无节目数据')))
            : null),
        )
      })

      return React.createElement('div', { className: 'xyz-page' },
        header,
        React.createElement('div', { className: 'xyz-hosts' }, hosts.length ? hostNodes : empty),
      )
    }

    /* ============ chat sidebar: polished UI, draggable player ============ */
    function XiaoyuzhouSidebar() {
      const [open, setOpen] = React.useState(true)
      const [data, setData] = React.useState(null)
      const [error, setError] = React.useState('')
      const [current, setCurrent] = React.useState(null)
      const [width, setWidth] = React.useState(300)
      const [rate, setRate] = React.useState(1)
      const [pos, setPos] = React.useState(null)  // { left, top } once dragged; null = anchored bottom-right
      const [folded, setFolded] = React.useState({})  // pid -> true 表示该主播节目列表已折叠
      const [mode, setMode] = React.useState('host')  // 'host' 按主播 | 'time' 按发表时间
      const dragRef = React.useRef(null)
      const audioRef = React.useRef(null)
      const wrapRef = React.useRef(null)
      const playerRef = React.useRef(null)
      const SPEEDS = [0.75, 1, 1.25, 1.5, 2]

      const refresh = () => {
        host.call('getSidebar').then((d) => {
          setData(d)
          setError('')
        }).catch((e) => setError('读取失败: ' + String(e)))
      }

      React.useEffect(() => {
        refresh()
        const dispose = ctx.timer.interval(refresh, 30 * 1000)
        return dispose
      }, [])

      const hosts = (data && data.hosts) || []

      const isFolded = (pid) => folded[pid] === true
      const toggleFold = (pid) => setFolded((prev) => ({ ...prev, [pid]: !isFolded(pid) }))

      const playEpisode = (e, podcastTitle) => {
        if (!e.audioUrl) return
        setCurrent((prev) => {
          if (prev && prev.eid === e.eid) return { ...prev, nonce: (prev.nonce || 0) + 1 }
          return { eid: e.eid, title: e.title || e.eid, podcast: podcastTitle || '', audioUrl: e.audioUrl, link: e.link, nonce: 1 }
        })
      }

      // ---- panel width drag ----
      const clampW = (w) => Math.min(760, Math.max(240, Math.round(w)))
      const onResizeDown = (e) => {
        e.preventDefault()
        dragRef.current = { startX: e.clientX, startW: width }
        try { e.currentTarget.setPointerCapture(e.pointerId) } catch (err) {}
      }
      const onResizeMove = (e) => {
        const d = dragRef.current
        if (!d || d.startW === undefined) return
        setWidth(clampW(d.startW + (d.startX - e.clientX)))
      }
      const onResizeUp = (e) => {
        dragRef.current = null
        try { e.currentTarget.releasePointerCapture(e.pointerId) } catch (err) {}
      }

      // ---- player drag (free move) ----
      const onPlayerDown = (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return
        e.preventDefault()
        const wrapRect = wrapRef.current ? wrapRef.current.getBoundingClientRect() : null
        const pRect = playerRef.current ? playerRef.current.getBoundingClientRect() : null
        dragRef.current = {
          kind: 'player',
          startX: e.clientX,
          startY: e.clientY,
          startLeft: pRect ? pRect.left : 0,
          startTop: pRect ? pRect.top : 0,
          maxLeft: wrapRect ? Math.max(4, wrapRect.width - 80) : 9999,
          maxTop: wrapRect ? Math.max(4, wrapRect.height - 40) : 9999,
        }
        try { e.currentTarget.setPointerCapture(e.pointerId) } catch (err) {}
      }
      const onPlayerMove = (e) => {
        const d = dragRef.current
        if (!d || d.kind !== 'player') return
        const left = Math.max(4, Math.min(d.maxLeft, d.startLeft + (e.clientX - d.startX)))
        const top = Math.max(4, Math.min(d.maxTop, d.startTop + (e.clientY - d.startY)))
        setPos({ left: Math.round(left), top: Math.round(top) })
      }
      const onPlayerUp = (e) => {
        dragRef.current = null
        try { e.currentTarget.releasePointerCapture(e.pointerId) } catch (err) {}
      }

      const onRate = (r) => {
        setRate(r)
        if (audioRef.current) audioRef.current.playbackRate = r
      }

      const resizer = React.createElement('div', {
        className: 'xyz-sb-resizer',
        onPointerDown: onResizeDown,
        onPointerMove: onResizeMove,
        onPointerUp: onResizeUp,
        onLostPointerCapture: () => { dragRef.current = null },
        title: '拖拽调整宽度',
      })

      const tabrail = React.createElement('div', { className: 'xyz-sb-tabrail' },
        React.createElement('button', {
          className: 'xyz-sb-tab',
          onClick: () => setOpen((o) => !o),
          title: open ? '收起侧边栏' : '展开侧边栏',
        }, open ? '»' : '«'),
      )

      const playerStyle = pos
        ? { width: width + 'px', left: pos.left + 'px', top: pos.top + 'px', right: 'auto', bottom: 'auto' }
        : { width: width + 'px' }

      const playerNode = current
        ? React.createElement('div', { className: 'xyz-sb-player', style: playerStyle, ref: (node) => { playerRef.current = node } },
            React.createElement('div', {
              className: 'xyz-sb-player-head',
              onPointerDown: onPlayerDown,
              onPointerMove: onPlayerMove,
              onPointerUp: onPlayerUp,
              onLostPointerCapture: () => { if (dragRef.current && dragRef.current.kind === 'player') dragRef.current = null },
              title: '拖拽移动播放器',
            },
              React.createElement('div', { className: 'xyz-sb-player-info' },
                React.createElement('div', { className: 'xyz-sb-player-top' },
                  React.createElement('span', { className: 'xyz-sb-live-dot' }),
                  React.createElement('span', { className: 'xyz-sb-player-live' }, '播放中'),
                ),
                React.createElement('div', { className: 'xyz-sb-player-title' }, current.title),
                React.createElement('div', { className: 'xyz-sb-player-sub' }, current.podcast),
              ),
              React.createElement('button', {
                className: 'xyz-sb-player-close',
                onPointerDown: (e) => e.stopPropagation(),
                onClick: () => setCurrent(null),
                title: '停止播放',
              }, '×'),
            ),
            React.createElement('audio', {
              key: current.eid + '-' + current.nonce,
              className: 'xyz-sb-audio',
              src: current.audioUrl,
              controls: true,
              autoPlay: true,
              ref: (node) => { audioRef.current = node; if (node) node.playbackRate = rate },
            }),
            React.createElement('div', { className: 'xyz-sb-speeds' },
              SPEEDS.map((s) => React.createElement('button', {
                key: s,
                className: 'xyz-sb-speed' + (rate === s ? ' xyz-sb-speed-active' : ''),
                onClick: () => onRate(s),
              }, s + 'x')),
            ),
            React.createElement('a', { className: 'xyz-sb-player-open', href: current.link, target: '_blank', rel: 'noreferrer' }, '查看节目页 ↗'),
          )
        : null

      const hostNodes = hosts.map((p) => {
        const foldedNow = isFolded(p.pid)
        const eps = p.episodes.slice(0, 3)  // 主播模式仍只显示最新 3 期
        const epNodes = eps.map((e) => {
          const metaParts = []
          if (e.pubDate) metaParts.push(formatPub(e.pubDate))
          if (e.duration && e.duration > 0) metaParts.push(formatDuration(e.duration))
          const isCurrent = current && current.eid === e.eid
          const playControl = e.audioUrl
            ? React.createElement('button', {
                className: 'xyz-sb-play' + (isCurrent ? ' xyz-sb-playing' : ''),
                onClick: () => playEpisode(e, p.title),
                title: '在侧边栏播放',
              }, '▶')
            : React.createElement('a', { className: 'xyz-sb-play', href: e.link, target: '_blank', rel: 'noreferrer', title: '打开节目页' }, '▶')
          return React.createElement('li', { key: e.eid, className: 'xyz-sb-ep' },
            React.createElement('div', { className: 'xyz-sb-ep-main' },
              React.createElement('a', { className: 'xyz-sb-ep-title', href: e.link, target: '_blank', rel: 'noreferrer', title: e.title }, e.title || e.eid),
              (metaParts.length ? React.createElement('span', { className: 'xyz-sb-ep-meta' }, metaParts.join(' · ')) : null),
            ),
            playControl,
          )
        })
        return React.createElement('div', { key: p.pid, className: 'xyz-sb-host' },
          React.createElement('div', {
            className: 'xyz-sb-host-head',
            onClick: () => toggleFold(p.pid),
            title: foldedNow ? '展开节目列表' : '收起节目列表',
          },
            React.createElement('span', { className: 'xyz-sb-host-chevron' }, foldedNow ? '▸' : '▾'),
            React.createElement('div', { className: 'xyz-sb-host-title' },
              React.createElement('span', null, p.title),
              React.createElement('span', { className: 'xyz-sb-host-count' }, eps.length + ' 期'),
            ),
          ),
          (p.author ? React.createElement('div', { className: 'xyz-sb-host-sub' }, p.author) : null),
          (!foldedNow ? React.createElement('ol', { className: 'xyz-sb-eps' }, epNodes) : null),
        )
      })

      // ---- 按时间模式：各主播节目拍平，按发表时间从近到远 ----
      const timeEps = []
      hosts.forEach((p) => {
        p.episodes.forEach((e) => {
          timeEps.push({ ...e, podcast: p.title })
        })
      })
      const ts = (s) => { if (!s) return -Infinity; const t = new Date(s).getTime(); return isNaN(t) ? -Infinity : t }
      timeEps.sort((a, b) => ts(b.pubDate) - ts(a.pubDate))
      const timeNodes = timeEps.map((e) => {
        const metaParts = []
        if (e.pubDate) metaParts.push(formatPub(e.pubDate))
        if (e.duration && e.duration > 0) metaParts.push(formatDuration(e.duration))
        const isCurrent = current && current.eid === e.eid
        const playControl = e.audioUrl
          ? React.createElement('button', {
              className: 'xyz-sb-play' + (isCurrent ? ' xyz-sb-playing' : ''),
              onClick: () => playEpisode(e, e.podcast),
              title: '在侧边栏播放',
            }, '▶')
          : React.createElement('a', { className: 'xyz-sb-play', href: e.link, target: '_blank', rel: 'noreferrer', title: '打开节目页' }, '▶')
        return React.createElement('li', { key: e.eid, className: 'xyz-sb-ep' },
          React.createElement('div', { className: 'xyz-sb-ep-main' },
            React.createElement('div', { className: 'xyz-sb-ep-podcast' }, e.podcast),
            React.createElement('a', { className: 'xyz-sb-ep-title', href: e.link, target: '_blank', rel: 'noreferrer', title: e.title }, e.title || e.eid),
            (metaParts.length ? React.createElement('span', { className: 'xyz-sb-ep-meta' }, metaParts.join(' · ')) : null),
          ),
          playControl,
        )
      })

      const panel = React.createElement('div', { className: 'xyz-sb-panel', style: { width: width + 'px' } },
        resizer,
        React.createElement('div', { className: 'xyz-sb-panel-head' },
          React.createElement('div', { className: 'xyz-sb-panel-brand' },
            React.createElement('span', { className: 'xyz-sb-brand-logo' }, '▶'),
            React.createElement('span', { className: 'xyz-sb-brand-text' }, '小宇宙'),
            React.createElement('span', { className: 'xyz-sb-brand-sub' }, '播客节目清单'),
            React.createElement('button', { className: 'xyz-sb-collapse-head', onClick: () => setOpen(false), title: '收起侧边栏' }, '收起'),
          ),
          React.createElement('div', { className: 'xyz-sb-panel-controls' },
            React.createElement('div', { className: 'xyz-sb-mode' },
              React.createElement('button', { className: 'xyz-sb-mode-btn' + (mode === 'host' ? ' xyz-sb-mode-btn-active' : ''), onClick: () => setMode('host') }, '按主播'),
              React.createElement('button', { className: 'xyz-sb-mode-btn' + (mode === 'time' ? ' xyz-sb-mode-btn-active' : ''), onClick: () => setMode('time') }, '按时间'),
            ),
            React.createElement('div', { className: 'xyz-sb-panel-meta' },
              mode === 'host' ? hosts.length + ' 个主播 · 每主播最新 3 期' : '共 ' + timeEps.length + ' 期 · 按发表时间',
            ),
          ),
        ),
        (error ? React.createElement('div', { className: 'xyz-sb-err' }, error) : null),
        (hosts.length
          ? React.createElement('div', { className: 'xyz-sb-hosts' },
              mode === 'host' ? hostNodes : React.createElement('ol', { className: 'xyz-sb-eps' }, timeNodes),
            )
          : React.createElement('div', { className: 'xyz-sb-empty' }, '未配置播客，请到 设置 → 小宇宙 添加主播。')),
      )

      return React.createElement('div', { className: 'xyz-sb-wrap', ref: (node) => { wrapRef.current = node } },
        tabrail,
        (open ? panel : null),
        playerNode,
      )
    }

    /* ============ registrations ============ */
    ctx.slots.inject('settings.section', () => ctx.slots.register(
      { name: 'settings.section', id: 'xiaoyuzhou', order: 50, label: '小宇宙' },
      () => React.createElement(XiaoyuzhouPage),
    ))

    ctx.slots.inject('shell.overlay', () => ctx.slots.register(
      { name: 'shell.overlay', id: 'xiaoyuzhou-sidebar', order: 100 },
      () => React.createElement(XiaoyuzhouSidebar),
    ))
  },
}
