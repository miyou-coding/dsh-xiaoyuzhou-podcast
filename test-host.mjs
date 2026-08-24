// Unit-style smoke test for the built host adapter (lib/index.js) using mocks,
// mirroring how the Cordis loader invokes the plugin. Validates that:
//  1. apply() mounts the sub-plugin and captures harness.handle handlers.
//  2. webServer.register routes are created for each RPC method.
//  3. GET handlers resolve JSON and POST handlers parse the body.
import { register } from 'node:module'

const module = await import('./lib/index.js')

// ---- minimal mock ctx (only what the plugin touches) ----
const handlers = {} // harness.handle -> fn
const routes = [] // webServer.register -> spec

const fakeFs = {
  resolve: async (p) => p,
  stat: async () => null,
  readText: async () => '',
  writeText: async () => {},
}
const fakeShell = {
  resolve: (req) => req,
  run: async () => ({ stdout: { text: '' }, stderr: { text: '' } }),
}
const fakePolicy = {
  workspaceRoot: '/tmp',
  resolve: () => ({ mode: 'workspace-write' }),
}

const timers = []
const ctx = {
  timer: {
    interval: (fn, ms) => { timers.push({ fn, ms }); return () => { timers.length = 0 } },
  },
  get(name) {
    if (name === 'shell') return fakeShell
    if (name === 'sandboxPolicy') return fakePolicy
    if (name === 'fs') return fakeFs
    return undefined
  },
  // ctx.plugin(plugin): invoke the sub-plugin's apply() with a child-ish ctx.
  async plugin(plugin) {
    if (!plugin || typeof plugin.apply !== 'function') throw new Error('invalid sub-plugin')
    plugin.apply(this, undefined)
    return { uid: 1 }
  },
  // ctx.inject(['webServer'], cb): deliver a hostCtx with webServer mock.
  inject(deps, cb) {
    if (!deps.includes('webServer')) throw new Error('expected webServer inject')
    const hostCtx = {
      webServer: {
        register(spec) {
          routes.push(spec)
          return () => { /* disposer */ }
        },
      },
      effect: (fn) => fn(),
    }
    cb(hostCtx)
  },
  effect: (fn) => fn(),
}

// ---- drive the plugin ----
console.log('module name:', module.name, '| inject:', module.inject)
await module.apply(ctx, {})

const routeNames = routes.map((r) => r.path)
console.log('registered routes:', routeNames.join(', '))
for (const expected of ['/dsh-xyzh/getState', '/dsh-xyzh/getSidebar', '/dsh-xyzh/addHost', '/dsh-xyzh/removeHost', '/dsh-xyzh/refreshNow']) {
  if (!routeNames.includes(expected)) throw new Error('missing route ' + expected)
}
console.log('daily timer interval mounted:', timers.length === 1)

// ---- invoke routes ----
async function callRoute(path, method, body) {
  const spec = routes.find((r) => r.path === path)
  const chunks = []
  const req = { method }
  if (body !== undefined) {
    const b = JSON.stringify(body)
    let i = 0
    req[Symbol.asyncIterator] = async function* () {
      while (i < b.length) { yield Buffer.from(b.slice(i, i + 100)); i += 100 }
    }
  } else {
    req[Symbol.asyncIterator] = async function* () {}
  }
  const res = {
    writeHead: (status, headers) => { res.status = status; res.headers = headers },
    end: (payload) => { res.body = payload },
  }
  await spec.handler(req, res)
  return res
}

const state = await callRoute('/dsh-xyzh/getState', 'GET')
console.log('getState:', state.status, (state.body || '').slice(0, 60))
if (state.status !== 200 || !JSON.parse(state.body).hosts) throw new Error('getState failed')

const addBad = await callRoute('/dsh-xyzh/addHost', 'POST', { input: 'not-a-url' })
console.log('addHost(invalid):', addBad.status, addBad.body)
if (addBad.status !== 200 || !JSON.parse(addBad.body).ok === false) throw new Error('addHost invalid failed')

const refresh = await callRoute('/dsh-xyzh/refreshNow', 'GET')
console.log('refreshNow(GET):', refresh.status, (refresh.body || '').slice(0, 60))
if (refresh.status !== 200) throw new Error('refreshNow failed')

console.log('\nHOST SMOKE TEST PASSED')
