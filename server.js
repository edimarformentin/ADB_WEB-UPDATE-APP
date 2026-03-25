import express from 'express'
import { exec, spawn } from 'child_process'
import { createServer } from 'http'
import { WebSocketServer } from 'ws'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = express()
const server = createServer(app)
const wss = new WebSocketServer({ server })

app.use(express.json())
app.use(express.static(__dirname))

const ADB = '/opt/homebrew/bin/adb'
const CONFIG_FILE = path.join(__dirname, '.adb-config.json')

function loadConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) } catch { return {} }
}
function saveConfig(data) {
  const cfg = { ...loadConfig(), ...data }
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2))
}

app.get('/config', (req, res) => res.json(loadConfig()))
app.post('/config', (req, res) => { saveConfig(req.body); res.json({ ok: true }) })

function run(cmd, timeout = 30000) {
  return new Promise((resolve) => {
    exec(cmd, { timeout }, (err, stdout, stderr) => {
      const out = [stdout, stderr].filter(s => s && s.trim()).join('\n').trim()
      const ok = !err
      resolve({ ok, out })
    })
  })
}

app.post('/pair', async (req, res) => {
  const { ip, port, code } = req.body
  const result = await run(`${ADB} pair ${ip}:${port} ${code}`)
  if (result.ok) saveConfig({ pairIp: ip })
  res.json(result)
})

app.post('/connect', async (req, res) => {
  const { ip, port } = req.body
  const result = await run(`${ADB} connect ${ip}:${port}`)
  if (result.ok) saveConfig({ connIp: ip, connPort: port })
  res.json(result)
})

app.post('/disconnect', async (req, res) => {
  const result = await run(`${ADB} disconnect`)
  res.json(result)
})

app.get('/devices', async (req, res) => {
  const result = await run(`${ADB} devices`)
  res.json(result)
})

app.post('/mirror', (req, res) => {
  const child = spawn('/opt/homebrew/bin/scrcpy', ['--turn-screen-off', '--stay-awake'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, DISPLAY: process.env.DISPLAY || ':0' }
  })
  let output = ''
  child.stderr.on('data', d => { output += d.toString() })
  child.on('error', (err) => {
    if (!res.headersSent) res.json({ ok: false, out: err.message })
  })
  setTimeout(() => {
    if (!res.headersSent) {
      if (child.exitCode !== null) {
        res.json({ ok: false, out: output || 'scrcpy encerrou inesperadamente' })
      } else {
        child.unref()
        child.stdout?.unref()
        child.stderr?.unref()
        res.json({ ok: true, out: 'scrcpy iniciado' })
      }
    }
  }, 2000)
})

// APK Management
let apkFolder = loadConfig().apkFolder || ''

app.post('/set-apk-folder', (req, res) => {
  const { folder } = req.body
  const resolved = folder.replace(/^~/, process.env.HOME)
  if (!fs.existsSync(resolved)) return res.json({ ok: false, out: `Pasta não encontrada: ${resolved}` })
  apkFolder = resolved
  saveConfig({ apkFolder: resolved })
  res.json({ ok: true, out: `Pasta definida: ${resolved}` })
})

app.get('/pick-folder', (req, res) => {
  exec(`osascript -e 'POSIX path of (choose folder with prompt "Selecione a pasta de APKs")'`, (err, stdout) => {
    const folder = (stdout || '').trim()
    if (err || !folder) return res.json({ ok: false, out: 'Seleção cancelada' })
    apkFolder = folder.replace(/\/$/, '')
    saveConfig({ apkFolder })
    res.json({ ok: true, out: `Pasta definida: ${apkFolder}`, folder: apkFolder })
  })
})

app.get('/list-apks', (req, res) => {
  if (!apkFolder) return res.json({ ok: false, out: 'Nenhuma pasta configurada', files: [] })
  try {
    const files = fs.readdirSync(apkFolder)
      .filter(f => f.toLowerCase().endsWith('.apk'))
      .map(f => {
        const full = path.join(apkFolder, f)
        const stat = fs.statSync(full)
        return { name: f, size: stat.size, mtime: stat.mtimeMs }
      })
      .sort((a, b) => b.mtime - a.mtime)
    res.json({ ok: true, out: `${files.length} APK(s) encontrado(s)`, files })
  } catch (e) {
    res.json({ ok: false, out: e.message, files: [] })
  }
})

async function uninstallApp(pkg) {
  await run(`${ADB} shell am force-stop ${pkg}`)
  return await run(`${ADB} uninstall ${pkg}`)
}

async function installApk(apkPath, uninstallPkg) {
  const steps = []

  if (uninstallPkg) {
    const ur = await uninstallApp(uninstallPkg)
    steps.push(ur.ok ? `✓ Removido ${uninstallPkg}` : `⚠ Uninstall: ${ur.out}`)
  }

  let result = await run(`${ADB} install -r "${apkPath}"`, 120000)
  let installOk = result.ok || result.out.includes('Success')

  // Auto-retry: assinatura incompativel → remove e reinstala
  if (!installOk && result.out.includes('INSTALL_FAILED_UPDATE_INCOMPATIBLE')) {
    const pkg = result.out.match(/package\s+([\w.]+)/)?.[1]
    if (pkg) {
      steps.push(`⚠ Assinatura incompatível — removendo ${pkg} automaticamente...`)
      const ur = await uninstallApp(pkg)
      steps.push(ur.ok ? `✓ Removido ${pkg}` : `✗ Falha ao remover: ${ur.out}`)
      if (ur.ok) {
        result = await run(`${ADB} install "${apkPath}"`, 120000)
        installOk = result.ok || result.out.includes('Success')
      }
    }
  }

  const name = path.basename(apkPath)
  steps.push(installOk ? `✓ Instalado ${name}` : `✗ ${result.out}`)
  return { ok: installOk, out: steps.join('\n') }
}

app.post('/install-apk', async (req, res) => {
  const { filename, uninstallPkg } = req.body
  if (!apkFolder || !filename) return res.json({ ok: false, out: 'Pasta ou arquivo não definido' })
  const apkPath = path.join(apkFolder, filename)
  if (!fs.existsSync(apkPath)) return res.json({ ok: false, out: `APK não encontrado: ${filename}` })
  res.json(await installApk(apkPath, uninstallPkg))
})

app.post('/install-latest-apk', async (req, res) => {
  const { uninstallPkg } = req.body || {}
  if (!apkFolder) return res.json({ ok: false, out: 'Nenhuma pasta configurada' })
  try {
    const files = fs.readdirSync(apkFolder)
      .filter(f => f.toLowerCase().endsWith('.apk'))
      .map(f => ({ name: f, mtime: fs.statSync(path.join(apkFolder, f)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime)
    if (files.length === 0) return res.json({ ok: false, out: 'Nenhum APK na pasta' })
    res.json(await installApk(path.join(apkFolder, files[0].name), uninstallPkg))
  } catch (e) {
    res.json({ ok: false, out: e.message })
  }
})

wss.on('connection', (ws) => {
  let proc = null

  ws.on('message', (msg) => {
    const { action, type, pkg } = JSON.parse(msg)

    if (action === 'start_logs') {
      if (proc) proc.kill()

      const args = ['logcat', '-v', 'brief']

      if (type === 'errors') {
        args.push('*:E')
      } else if (type === 'app' && pkg) {
        exec(`${ADB} shell pidof ${pkg}`, (err, stdout) => {
          const pid = (stdout || '').trim()
          if (pid) args.push('--pid', pid)
          startProc(args)
        })
        return
      }

      startProc(args)
    }

    function startProc(logArgs) {
      proc = spawn(ADB, logArgs)

      proc.stdout.on('data', (data) => {
        const lines = data.toString().split('\n')
        lines.forEach(line => {
          if (!line.trim()) return
          const match = line.match(/^([VDIWEF])\//)
          const level = match ? match[1] : 'D'
          if (ws.readyState === 1) {
            ws.send(JSON.stringify({ type: 'log', level, line }))
          }
        })
      })

      proc.stderr.on('data', (data) => {
        if (ws.readyState === 1) {
          ws.send(JSON.stringify({ type: 'log', level: 'D', line: data.toString().trim() }))
        }
      })
    }
  })

  ws.on('close', () => {
    if (proc) proc.kill()
  })
})

server.listen(3333, () => {
  console.log('ADB Debugger rodando em http://localhost:3333')
})
