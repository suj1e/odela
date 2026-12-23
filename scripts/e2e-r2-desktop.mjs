#!/usr/bin/env node
// R3 真实 desktop ↔ 真实 daemon 隐藏 smoke：隔离临时 ODELA_HOME/WORKSPACE_ROOT/socket/user-data，
// 启动真实 odelad+真实 hc+pi，隐藏 Electron（--hidden / ODELA_SMOKE_HIDDEN=1，show:false），
// CDP 校验真实 Bot 列表/未读/消息/附件/QuestionCard/搜索定位/偏好/更新分区，无 console error、无可见窗口。
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { makePng } from '../apps/desktop/scripts/smoke-image.mjs'
import { Cdp, sleep, waitForTarget } from '../apps/desktop/scripts/smoke-cdp.mjs'
import { E2EContext, createReporter, expect, isWin, repoRoot, tail, waitFor, writeFixture } from './e2e-r2-harness.mjs'

const ctx = new E2EContext('r2desktop')
const reporter = createReporter('e2e-r2-desktop')
const pkgVersion = JSON.parse(readFileSync(join(repoRoot, 'apps', 'desktop', 'package.json'), 'utf8')).version
let electron = null
let cdp = null
let callTool = null
let defaultBot = null
let peer = null

function findFile(root, name) {
  const stack = [root]
  while (stack.length > 0) {
    const dir = stack.pop()
    let entries = []
    try { entries = readdirSync(dir, { withFileTypes: true }) } catch { continue }
    for (const entry of entries) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) stack.push(full)
      else if (entry.name === name) return full
    }
  }
  return null
}

function mainWindowHandle(pid) {
  if (!isWin) return { supported: false, handle: null }
  const res = spawnSync('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-Command',
    `(Get-Process -Id ${pid} -ErrorAction SilentlyContinue).MainWindowHandle`,
  ], { encoding: 'utf8', windowsHide: true, timeout: 15000 })
  if (res.error || res.status !== 0) return { supported: false, error: res.error?.message ?? res.stderr }
  return { supported: true, handle: Number(String(res.stdout ?? '').trim() || '0') }
}

function killElectron() {
  const child = electron
  electron = null
  if (!child) return
  try { child.kill() } catch {}
  if (isWin && child.pid) ctx.runSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
}
process.once('exit', killElectron)

async function main() {
  let failure = null
  try {
    await reporter.step('1', '构建 Go 与 desktop，启动真实隔离 odelad（真实 hc+pi）', async () => {
      ctx.buildGo()
      ctx.startHc()
      ctx.startDaemon()
      await ctx.waitDaemonReady(120000)
      const out = ctx.runOk(isWin ? 'pnpm.cmd' : 'pnpm', ['--dir', join(repoRoot, 'apps', 'desktop'), 'build'], {
        cwd: repoRoot, env: { ...process.env }, shell: isWin, timeout: 240000,
      })
      expect(existsSync(join(repoRoot, 'apps', 'desktop', 'out', 'main', 'index.js')), `desktop build 缺少 out/main/index.js: ${tail(out.stderr)}`)
      return `data=${ctx.dataDir}, workspace=${ctx.workspaceRoot}, socket=${ctx.socketPath}, desktop=built(${pkgVersion})`
    })

    await reporter.step('2', '准备真实数据：默认 Bot/peer、用户消息、Bot 消息+图片/文件附件、QuestionCard、peer 未读 2', async () => {
      defaultBot = await waitFor(async () => {
        const bot = (await ctx.rpc('bots.list')).bots.find((b) => b.id === 'odela')
        return bot && bot.status === 'idle' ? bot : null
      }, 30000, 200, '默认 Bot odela idle')
      ctx.trackedTerminals.add(defaultBot.terminal_ref)
      await ctx.waitHcPi(defaultBot.terminal_ref, 30000, true)
      expect(defaultBot.avatar === 'blob-4' && defaultBot.unread_count === 0 && defaultBot.last_read_message_id === null, `默认 Bot 字段=${JSON.stringify(defaultBot)}`)
      peer = ctx.cli(['bots', 'new', '--name', 'r2desk', '--color', '#3b82f6', '--avatar', 'blob-3']).bot
      expect(peer.id !== 'odela' && peer.name === 'r2desk' && peer.avatar === 'blob-3', `peer=${JSON.stringify(peer)}`)
      expect(peer.workspace === join(ctx.workspaceRoot, 'r2desk') && existsSync(peer.workspace), 'peer workspace 不存在')
      ctx.trackedTerminals.add(peer.terminal_ref)
      await ctx.waitHcPi(peer.terminal_ref, 45000, true)
      await waitFor(async () => { const t = await ctx.hcGet(defaultBot.terminal_ref); return Date.now() - (t.created_ms ?? 0) >= 12000 ? t : null }, 25000, 300, '默认 pi 终端 settle >=12s')

      const pngData = makePng()
      const pngPath = writeFixture(ctx.fixturesDir, 'r2shot.png', pngData)
      const notePath = writeFixture(ctx.fixturesDir, 'r2notes.txt', 'R2 desktop note attachment\n')
      const mcp = await ctx.initMcp('odela')
      callTool = mcp.callTool
      const userMsg = ctx.cli(['send', 'odela', 'R2 desktop user seed'], { timeout: 160000 })
      expect(userMsg.delivered === true, `CLI send delivered=${userMsg.delivered}`)
      const imageMsg = (await callTool('send_to_user', { text: 'R2DesktopSearch 发布文案更新', attachments: [pngPath] })).message
      const fileMsg = (await callTool('send_to_user', { text: 'R2 desktop 文件附件', attachments: [notePath] })).message
      const question = (await callTool('ask_user', { question: 'R2 desktop question?', options: ['先给清单', '直接动手'] })).message
      expect(imageMsg.attachments?.[0]?.kind === 'image' && fileMsg.attachments?.[0]?.kind === 'file' && question.kind === 'question', '种子消息附件/提问异常')
      const peerMsg1 = (await callTool('send_to_user', { bot: peer.id, text: 'R2DesktopPeer peer 消息一' })).message
      const peerMsg2 = (await callTool('ask_user', { bot: peer.id, question: 'R2DesktopPeer peer 问题?', options: ['是', '否'] })).message
      const readRes = ctx.cli(['read', 'odela'])
      expect(readRes.unread_count === 0 && readRes.last_read_message_id === question.id, `odela read=${JSON.stringify(readRes)}`)
      const afterO = (await ctx.rpc('bots.get', { id: 'odela' })).bot
      const afterP = (await ctx.rpc('bots.get', { id: peer.id })).bot
      expect(afterO.unread_count === 0 && afterP.unread_count === 2 && afterP.last_read_message_id === null, `种子未读=${afterO.unread_count}/${afterP.unread_count}`)
      ctx.seed = { pngData, pngPath, notePath, imageMsg, fileMsg, question, peerMsg1, peerMsg2, questionId: question.id, imageAttId: imageMsg.attachments[0].id }
      return `odela terminal=${defaultBot.terminal_ref} avatar=blob-4; peer=${peer.id} unread=2; seed odela 消息=${(await ctx.rpc('messages.list', { botId: 'odela' })).messages.length}, 附件图片=${ctx.seed.imageAttId}`
    })

    await reporter.step('3', '启动隐藏 Electron（--hidden / ODELA_SMOKE_HIDDEN=1 / 独立 user-data / 临时 socket）并验证无可见窗口与真实 Bot 列表/未读', async () => {
      const requireDesktop = createRequire(join(repoRoot, 'apps', 'desktop', 'package.json'))
      const electronPath = requireDesktop('electron')
      const profileDir = join(ctx.tempRoot, 'electron-profile')
      const userDataDir = join(profileDir, 'userdata')
      const appData = join(ctx.tempRoot, 'electron-appdata')
      mkdirSync(join(appData, 'Roaming'), { recursive: true })
      mkdirSync(join(appData, 'Local'), { recursive: true })
      mkdirSync(userDataDir, { recursive: true })
      ctx.electronProfile = profileDir
      ctx.userDataDir = userDataDir
      const port = 9400 + (process.pid % 400)
      electron = spawn(electronPath, [`--remote-debugging-port=${port}`, `--user-data-dir=${userDataDir}`, '.', '--hidden'], {
        cwd: join(repoRoot, 'apps', 'desktop'),
        env: ctx.envFor({
          ODELA_SMOKE_HIDDEN: '1',
          APPDATA: join(appData, 'Roaming'),
          LOCALAPPDATA: join(appData, 'Local'),
          ELECTRON_RUN_AS_NODE: undefined,
        }),
        stdio: 'ignore',
        windowsHide: true,
      })
      const wsUrl = await waitForTarget(port)
      cdp = new Cdp(wsUrl)
      await cdp.open()
      await cdp.send('Runtime.enable')
      await cdp.send('Page.enable')
      await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => undefined)
      await cdp.waitFor(
        `document.querySelector('[data-slot="sidebar"]') && document.querySelector('[data-bot-id="odela"]') && document.querySelector('[data-bot-id=${JSON.stringify(peer.id)}]')`,
        '真实 Bot 列表加载', 20000,
      )
      const rows = await cdp.evaluate(`[...document.querySelectorAll('[data-bot-id]')].map((el) => ({ id: el.getAttribute('data-bot-id'), text: el.textContent ?? '', current: el.getAttribute('aria-current'), avatar: Boolean(el.querySelector('[data-blob-avatar] svg')) }))`)
      expect(rows.some((r) => r.id === 'odela' && r.current === 'true' && r.avatar), `odela 行=${JSON.stringify(rows)}`)
      const peerRow = rows.find((r) => r.id === peer.id)
      expect(peerRow && peerRow.avatar && peerRow.text.includes('未读 2 条'), `peer 行=${JSON.stringify(peerRow)}`)
      const handle = mainWindowHandle(electron.pid)
      if (handle.supported) {
        expect(handle.handle === 0, `隐藏窗口却有可见窗口 handle=${handle.handle}`)
        reporter.record('3a', '无可见窗口（Windows MainWindowHandle=0）', 'PASS', `electron pid=${electron.pid} MainWindowHandle=${handle.handle}`)
      } else {
        reporter.record('3a', '无可见窗口（Windows MainWindowHandle=0）', 'NOTE', `当前平台/环境无法查询窗口句柄（${handle.error ?? process.platform}），已用 --hidden/ODELA_SMOKE_HIDDEN=1/show:false 保证`)
      }
      return `Electron pid=${electron.pid} 隐藏加载；真实 Bot 行=${rows.map((r) => r.id).join(',')}；peer 行含「未读 2 条」且有 BlobAvatar`
    })

    await reporter.step('4', '真实消息与附件：用户/Bot 消息、图片 odela-attachment://、文件卡、QuestionCard 回答回到真实 daemon', async () => {
      await cdp.waitFor(`document.querySelector('[role="log"]')?.innerText.includes('R2 desktop user seed') && document.querySelector('[role="log"]')?.innerText.includes('R2DesktopSearch')`, '真实消息加载', 15000)
      await cdp.waitFor(`(() => { const img = document.querySelector('img[src^="odela-attachment://"][alt="r2shot.png"]'); return img?.complete && img.naturalWidth > 0 })()`, '真实 daemon 附件图片协议加载', 15000)
      const imgSrc = await cdp.evaluate(`document.querySelector('img[alt="r2shot.png"]')?.getAttribute('src')`)
      expect(imgSrc.includes(`odela-attachment://odela/${ctx.seed.imageAttId}`), `图片协议 src=${imgSrc}`)
      await cdp.waitFor(`Boolean(document.querySelector('button[aria-label="打开附件 r2notes.txt"]')) && Boolean(document.querySelector('button[aria-label="预览图片 r2shot.png"]'))`, '文件卡/图片预览按钮', 10000)
      await cdp.click(`document.querySelector('button[aria-label="预览图片 r2shot.png"]')`, '预览图片')
      await cdp.waitFor(`document.querySelector('[data-slot="dialog-content"]')?.innerText.includes('r2shot.png')`, '图片预览 Dialog', 8000)
      await cdp.escape()
      await cdp.waitFor(`!document.querySelector('[data-slot="dialog-content"]')`, '预览弹窗关闭', 8000)
      await cdp.waitFor(`[...document.querySelectorAll('button')].some((b) => b.textContent?.trim() === '先给清单')`, 'QuestionCard 选项', 8000)
      await cdp.click(`[...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === '先给清单')`, '回答 QuestionCard')
      await cdp.waitFor(`document.querySelector('[role="log"]')?.innerText.includes('已回复')`, 'QuestionCard 已回复', 30000)
      const msgs = (await ctx.rpc('messages.list', { botId: 'odela' })).messages
      const q = msgs.find((m) => m.id === ctx.seed.questionId)
      const answer = msgs.find((m) => m.role === 'user' && m.text === '先给清单')
      expect(q?.answered === true, `真实 daemon question.answered=${q?.answered}`)
      expect(answer && answer.role === 'user' && answer.text === '先给清单', '真实 daemon 未写入回答消息')
      return `真实消息/附件渲染通过（img=${imgSrc}, naturalWidth>0, 文件卡/预览 Dialog 通过）；QuestionCard 点击回答已回复并写入真实 daemon（question=${q.id} answered=true, answer=${answer.id}）`
    })

    await reporter.step('5', '真实搜索与定位：search.query 结果、片段高亮、messages.context → scrollToMessage 高亮', async () => {
      await cdp.evaluate(`document.querySelector('input[aria-label="搜索 Bot"]')?.focus()`)
      await cdp.setInput('input[aria-label="搜索 Bot"]', 'R2DesktopSearch')
      await cdp.waitFor(`document.querySelectorAll('[data-slot="command-item"]').length > 0 && [...document.querySelectorAll('[data-slot="command-item"]')].some((el) => el.textContent?.includes('R2DesktopSearch'))`, '真实搜索命中', 10000)
      const markText = await cdp.evaluate(`document.querySelector('[data-slot="command-item"] mark')?.textContent ?? ''`)
      expect(markText === 'R2DesktopSearch', `搜索高亮 mark=${markText}`)
      await cdp.press('ArrowDown', 'ArrowDown', 40)
      await cdp.press('Enter', 'Enter', 13)
      await cdp.waitFor(`Boolean(document.querySelector('.search-hit-highlight'))`, '搜索消息定位高亮', 10000)
      const hitText = await cdp.evaluate(`document.querySelector('.search-hit-highlight')?.innerText ?? ''`)
      expect(hitText.includes('R2DesktopSearch'), `定位高亮目标=${hitText.slice(0, 120)}`)
      const selected = await cdp.evaluate(`document.querySelector('[data-bot-id="odela"]')?.getAttribute('aria-current')`)
      expect(selected === 'true', `定位后未选中 odela aria-current=${selected}`)
      return `搜索 R2DesktopSearch 命中并高亮 mark=${markText}；点击结果后 .search-hit-highlight 包含目标消息且选中 odela`
    })

    await reporter.step('6', '未读自动标读（真实 daemon）：点击 peer → messages.markRead → unread_count=0/read.json 更新/徽标消失', async () => {
      const before = await cdp.evaluate(`document.querySelector('[data-bot-id=${JSON.stringify(peer.id)}]')?.textContent ?? ''`)
      expect(before.includes('未读 2 条'), `点击前 peer 未读徽标缺失=${before}`)
      await cdp.evaluate(`window.dispatchEvent(new Event('focus'))`)
      await cdp.click(`document.querySelector('[data-bot-id=${JSON.stringify(peer.id)}]')`, '选中 peer')
      await cdp.waitFor(`document.querySelector('[data-bot-id=${JSON.stringify(peer.id)}]')?.getAttribute('aria-current') === 'true' && document.querySelector('[role="log"]')?.innerText.includes('R2DesktopPeer peer 消息一')`, 'peer 选中并加载消息', 10000)
      const after = await waitFor(async () => {
        const bot = (await ctx.rpc('bots.get', { id: peer.id })).bot
        return bot.unread_count === 0 ? bot : null
      }, 10000, 200, '真实 daemon peer unread_count=0')
      expect(after.last_read_message_id === ctx.seed.peerMsg2.id, `last_read_message_id=${after.last_read_message_id}`)
      const readPath = join(ctx.dataDir, 'bots', peer.id, 'read.json')
      const readState = JSON.parse(readFileSync(readPath, 'utf8'))
      expect(readState.last_read_message_id === ctx.seed.peerMsg2.id && typeof readState.updated_at === 'string', `read.json=${JSON.stringify(readState)}`)
      await cdp.click(`document.querySelector('[data-bot-id="odela"]')`, '切回 odela')
      await cdp.waitFor(`document.querySelector('[data-bot-id="odela"]')?.getAttribute('aria-current') === 'true'`, 'odela selected', 8000)
      await cdp.waitFor(`!document.querySelector('[data-bot-id=${JSON.stringify(peer.id)}]')?.textContent.includes('未读 2 条') && !document.querySelector('[data-bot-id=${JSON.stringify(peer.id)}] [data-slot="badge"]')`, 'peer 未读徽标消失', 8000)
      return `peer unread_count 2→0，last_read=${after.last_read_message_id}，read.json 已更新；UI 选中 peer 触发 markRead 且切回后徽标消失`
    })

    await reporter.step('6b', '真实编辑 Bot（真实 daemon bots.update）：编辑弹窗改显示名/颜色/图案 → 列表/头部刷新，id/workspace/terminal_ref 不变', async () => {
      const before = (await ctx.rpc('bots.get', { id: 'odela' })).bot
      await cdp.click(`document.querySelector('button[aria-label="编辑 odela"]')`, '编辑 odela')
      await cdp.waitFor(`(() => { const d = document.querySelector('[data-slot="dialog-content"]')?.innerText ?? ''; return d.includes('工作目录与 hc 终端名保持不变') && d.includes(${JSON.stringify(ctx.workspaceRoot)}) })()`, '编辑弹窗真实 workspace 提示', 10000)
      await cdp.setInput('#edit-bot-name', 'odela-r2ui')
      await cdp.click(`document.querySelector('[aria-label="选择头像图案：图案 1"]')`, '选择头像图案 1')
      await cdp.click(`[...document.querySelectorAll('[aria-label^="选择颜色："]')].find((el) => el.getAttribute('data-state') !== 'on')`, '切换到另一个颜色')
      await cdp.click(`[...document.querySelectorAll('button')].find((b) => b.textContent?.includes('保存修改'))`, '保存修改')
      const after = await waitFor(async () => {
        const bot = (await ctx.rpc('bots.get', { id: 'odela' })).bot
        return bot.name === 'odela-r2ui' && bot.avatar === 'blob-0' ? bot : null
      }, 10000, 150, '真实 daemon bots.update 生效')
      expect(after.name === 'odela-r2ui' && after.avatar === 'blob-0' && after.color !== before.color && /^#[0-9a-f]{6}$/.test(after.color), `编辑后=${JSON.stringify({ name: after.name, color: after.color, avatar: after.avatar })}`)
      for (const key of ['id', 'workspace', 'terminal_ref', 'agent', 'created_at']) expect(after[key] === before[key], `${key} 改名后被修改 ${before[key]} -> ${after[key]}`)
      await cdp.waitFor(`document.body.innerText.includes('odela-r2ui') && Boolean(document.querySelector('button[aria-label="编辑 odela-r2ui"]'))`, '列表/头部刷新新名字', 10000)
      const sidebarText = await cdp.evaluate(`document.querySelector('[data-bot-id="odela"]')?.textContent ?? ''`)
      expect(sidebarText.includes('odela-r2ui'), `侧栏未刷新=${sidebarText}`)
      return `UI 改显示名 odela→odela-r2ui、颜色 ${before.color}→${after.color}、图案 ${before.avatar}→${after.avatar}；真实 daemon id/workspace/terminal_ref/agent/created_at 不变；列表与头部按钮已刷新`
    })

    await reporter.step('7', '设置偏好与更新分区（真实 config/版本/开发态 disabled）→ preferences.json 原子更新（无 launchAtLogin）→ 无 console error', async () => {
      await cdp.click(`document.querySelector('button[aria-label="打开设置"]')`, '打开设置')
      await cdp.waitFor(`Boolean(document.querySelector('[data-slot="dialog-content"]')) && document.querySelector('[data-slot="dialog-content"]').innerText.includes(${JSON.stringify(ctx.workspaceRoot)}) && document.querySelector('[data-slot="dialog-content"]').innerText.includes(${JSON.stringify(ctx.dataDir)})`, '设置真实配置', 10000)
      await cdp.waitFor(`(() => { const d = document.querySelector('[data-slot="dialog-content"]')?.innerText ?? ''; return d.includes('桌面偏好') && d.includes('v${pkgVersion}') && d.includes('开发模式或未打包构建不检查更新') })()`, '设置偏好/更新分区', 10000)
      const settingText = await cdp.evaluate(`document.querySelector('[data-slot="dialog-content"]')?.innerText ?? ''`)
      expect(settingText.includes('自动检查更新') && settingText.includes('当前版本') && settingText.includes('桌面偏好'), '设置分区文案缺失')
      const prefSel = '[role="switch"][aria-labelledby="pref-auto-update-label"]'
      await cdp.waitFor(`Boolean(document.querySelector('${prefSel}')) && !document.querySelector('${prefSel}')?.hasAttribute('disabled')`, '自动检查更新开关可用', 8000)
      await cdp.click(`document.querySelector('${prefSel}')`, '自动检查更新开关')
      await cdp.waitFor(`document.querySelector('${prefSel}')?.getAttribute('aria-checked') === 'false'`, '自动检查更新关闭', 5000)
      const notifSel = '[role="switch"][aria-labelledby="pref-notifications-label"]'
      const notifDisabled = await cdp.evaluate(`Boolean(document.querySelector('${notifSel}')?.hasAttribute('disabled'))`)
      if (!notifDisabled) {
        await cdp.click(`document.querySelector('${notifSel}')`, '桌面通知开关')
        await cdp.waitFor(`document.querySelector('${notifSel}')?.getAttribute('aria-checked') === 'false'`, '桌面通知关闭', 5000)
      } else {
        reporter.record('7a', '桌面通知开关', 'NOTE', '当前环境 Notification.isSupported()=false，开关禁用（能力提示显示真实状态）')
      }
      const prefFile = findFile(ctx.tempRoot, 'preferences.json')
      expect(Boolean(prefFile), `未找到隔离 preferences.json（temp=${ctx.tempRoot}）`)
      expect(prefFile.startsWith(ctx.tempRoot), `preferences.json 不在隔离临时目录: ${prefFile}`)
      const prefs = JSON.parse(readFileSync(prefFile, 'utf8'))
      expect(prefs.version === 1 && prefs.closeToTray === true && prefs.autoCheckUpdates === false && prefs.globalShortcutEnabled === true, `preferences=${JSON.stringify(prefs)}`)
      expect(Object.keys(prefs).sort().join(',') === 'autoCheckUpdates,closeToTray,globalShortcutEnabled,notificationsEnabled,version', `preferences 字段=${Object.keys(prefs)}`)
      if (!notifDisabled) expect(prefs.notificationsEnabled === false, `preferences.notificationsEnabled=${prefs.notificationsEnabled}`)
      await cdp.escape()
      await cdp.waitFor(`!document.querySelector('[data-slot="dialog-content"]')`, '设置关闭', 8000)
      expect(cdp.consoleErrors.length === 0, `renderer console errors: ${cdp.consoleErrors.join(' | ')}`)
      return `真实 config/版本 v${pkgVersion}/更新 disabled 文案加载；preferences.json=${prefFile} 字段与值=${JSON.stringify(prefs)}；无 renderer console error`
    })
  } catch (err) {
    failure = err
    console.error(`\n[e2e-r2-desktop] 失败: ${err.message}`)
    if (existsSync(ctx.daemonLog)) console.error(`[e2e-r2-desktop] daemon 日志尾部:\n${tail(readFileSync(ctx.daemonLog, 'utf8'), 1800)}`)
    if (cdp?.consoleErrors?.length) console.error(`[e2e-r2-desktop] renderer console errors: ${cdp.consoleErrors.join(' | ')}`)
  } finally {
    try { cdp?.ws.close() } catch {}
    killElectron()
    await sleep(800)
    const cleanupIssues = await ctx.cleanup()
    if (!failure && cleanupIssues.length) failure = new Error(`清理未完成: ${cleanupIssues.join('; ')}`)
  }
  reporter.printSummary()
  console.log('说明: 真实 desktop↔真实 daemon 隐藏 smoke 不显示可见窗口；真实系统通知/托盘交互/真实 updater 下载安装仍按手测项验收。')
  if (failure) { console.error(`\n[e2e-r2-desktop] 结果: FAIL (${failure.message})`); process.exitCode = 1 }
  else { console.log('\n[e2e-r2-desktop] 结果: PASS'); process.exitCode = 0 }
}

main()
