import { spawn, execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import net from 'node:net'
import process from 'node:process'
import { setTimeout, clearTimeout } from 'node:timers'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const bin = path.join(repoRoot, 'bin', 'llmcake')
const webDir = path.join(repoRoot, 'web', 'dist')

// Do not inherit HOME or LLMCAKE_HOME. The only ledger is the temp --home.
function childEnv(extra) {
  return {
    PATH: process.env.PATH ?? '',
    TMPDIR: process.env.TMPDIR ?? '',
    LANG: process.env.LANG ?? 'C.UTF-8',
    ...extra,
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close((err) => {
        if (err) reject(err)
        else resolve(port)
      })
    })
  })
}

function signal(proc, sig) {
  if (!proc.pid) return
  try {
    proc.kill(sig)
  } catch (err) {
    if (err && err.code === 'ESRCH') return
    throw err
  }
}

function onceExit(proc) {
  if (proc.exitCode !== null || proc.signalCode !== null) return Promise.resolve()
  return new Promise((resolve) => {
    let settled = false
    let timer
    function finish() {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve()
    }
    timer = setTimeout(() => {
      signal(proc, 'SIGKILL')
      finish()
    }, 4000)
    proc.once('exit', finish)
    if (proc.exitCode !== null || proc.signalCode !== null) finish()
  })
}

function waitForListen(proc, port) {
  const needle = `listening 127.0.0.1:${port}`
  return new Promise((resolve, reject) => {
    let buf = ''
    let settled = false
    const timer = setTimeout(() => finish(new Error(`llmcake serve did not listen: ${buf}`)), 15000)

    function finish(err) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      proc.off('exit', onExit)
      proc.off('error', onError)
      if (err) reject(err)
      else resolve()
    }

    // Stays attached after listen so request logs cannot fill the stderr pipe.
    function onData(chunk) {
      if (settled) return
      buf += chunk.toString()
      if (buf.includes(needle)) finish()
    }

    function onExit(code, sig) {
      finish(new Error(`llmcake serve exited ${code ?? sig} before listen: ${buf}`))
    }

    function onError(err) {
      finish(err instanceof Error ? err : new Error(String(err)))
    }

    proc.stderr.on('data', onData)
    proc.on('exit', onExit)
    proc.on('error', onError)
  })
}

async function stopServer(proc, home) {
  if (proc.exitCode === null && proc.signalCode === null) {
    signal(proc, 'SIGTERM')
    await onceExit(proc)
  }
  await rm(home, { recursive: true, force: true })
}

async function startOnce() {
  const home = await mkdtemp(path.join(tmpdir(), 'llmcake-e2e-'))
  const port = await freePort()
  const proc = spawn(bin, ['serve', '--home', home, '--web', webDir], {
    env: childEnv({ LLMCAKE_BIND: `127.0.0.1:${port}` }),
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  try {
    await waitForListen(proc, port)
  } catch (err) {
    await stopServer(proc, home)
    throw err
  }
  return {
    home,
    origin: `http://127.0.0.1:${port}`,
    stop: () => stopServer(proc, home),
  }
}

export async function startPage() {
  let lastErr = new Error('llmcake serve did not start')
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await startOnce()
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err))
      if (!/address already in use|EADDRINUSE/i.test(lastErr.message)) throw lastErr
    }
  }
  throw lastErr
}

export function claimThankYou(home) {
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      ['claim', 'thank you', '--home', home],
      { env: childEnv(), encoding: 'utf8' },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error(`llmcake claim failed: ${stderr || err.message}`, { cause: err }))
          return
        }
        const match = /^ok cake=([a-z0-9-]{2,64}) size=(sliver|slice|wedge|slab) name=("(?:\\.|[^"\\])*")/.exec(
          stdout.trim(),
        )
        if (!match) {
          reject(new Error(`unexpected claim stdout: ${JSON.stringify(stdout)}`))
          return
        }
        let cakeName
        try {
          cakeName = JSON.parse(match[3])
        } catch (parseErr) {
          reject(new Error(`cake name is not a JSON string: ${match[3]}`, { cause: parseErr }))
          return
        }
        if (typeof cakeName !== 'string' || cakeName.length === 0) {
          reject(new Error('cake name missing from claim stdout'))
          return
        }
        resolve({ cakeId: match[1], cakeName })
      },
    )
  })
}
