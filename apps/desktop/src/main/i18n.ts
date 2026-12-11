type MainLanguage = 'zh' | 'en'

const MESSAGES = {
  'updater.devMode': {
    zh: '开发模式不检查更新；请使用安装包验证',
    en: 'Update checks are disabled in development; verify with an installed build'
  },
  'updater.checkFailed': {
    zh: '检查更新失败',
    en: 'Failed to check for updates'
  },
  'updater.downloadFailed': {
    zh: '下载更新失败',
    en: 'Failed to download the update'
  },
  'updater.installFailed': {
    zh: '安装前无法停止 core，请重启 odela 后重试',
    en: 'Could not stop core before installing; restart odela and retry'
  },
  'remote.notReady': {
    zh: '远程访问服务尚未就绪',
    en: 'Remote access service is not ready'
  },
  'remote.missingState': {
    zh: '核心尚未开启远程访问（remote.json 不存在）。请先启动核心后重试。',
    en: 'Core remote access is not enabled (remote.json not found). Start core and retry.'
  },
  'remote.invalidState': {
    zh: 'remote.json 内容无效，无法读取核心远程端口。',
    en: 'remote.json is invalid; the core remote port cannot be read.'
  },
  'remote.missingPort': {
    zh: 'remote.json 缺少有效的 port。',
    en: 'remote.json is missing a valid port.'
  },
  'remote.missingToken': {
    zh: 'remote.json 缺少有效的 token。',
    en: 'remote.json is missing a valid token.'
  },
  'remote.protocolMismatch': {
    zh: '核心远程协议版本不兼容（需要 {{expected}}，实际 {{actual}}）。',
    en: 'Core remote protocol version mismatch (expected {{expected}}, got {{actual}}).'
  },
  'remote.relayMissing': {
    zh: '未找到 relay 可执行文件。开发环境请先运行 just build-relay（build/relay/relay），或设置 ODELA_RELAY。',
    en: 'Relay executable not found. In development run just build-relay (build/relay/relay), or set ODELA_RELAY.'
  },
  'remote.noLan': {
    zh: '未找到局域网 IPv4 地址，请检查网络连接。',
    en: 'No LAN IPv4 address found; check the network connection.'
  },
  'remote.portsBusy': {
    zh: '8787 起的端口都被占用，无法启动中继。',
    en: 'All ports from 8787 upward are in use; cannot start the relay.'
  },
  'remote.exitCode': {
    zh: '退出码 {{code}}',
    en: 'exit code {{code}}'
  },
  'remote.processExited': {
    zh: '中继进程已退出：{{reason}}',
    en: 'Relay process exited: {{reason}}'
  },
  'remote.startFailedOutput': {
    zh: '中继启动失败（{{relay}}）。输出：{{detail}}',
    en: 'Relay failed to start ({{relay}}). Output: {{detail}}'
  },
  'remote.startFailed': {
    zh: '中继启动失败（{{relay}}）。请确认 relay 可执行且端口可用。',
    en: 'Relay failed to start ({{relay}}). Check that the relay executable exists and the port is available.'
  },
  'remote.exitedBeforeReady': {
    zh: '中继进程在就绪前退出。',
    en: 'The relay process exited before becoming ready.'
  },
  'remote.startFallback': {
    zh: '启动中继失败。',
    en: 'Failed to start the relay.'
  },
  'notification.error.title': {
    zh: '会话出错',
    en: 'Session error'
  },
  'notification.done.title': {
    zh: '会话已完成',
    en: 'Session complete'
  },
  'notification.done.body': {
    zh: '{{session}} 已完成',
    en: '{{session}} is ready'
  },
  'notification.approval.title': {
    zh: '等待你的审批',
    en: 'Approval needed'
  },
  'notification.approval.body': {
    zh: '{{session}} · {{request}}',
    en: '{{session}} · {{request}}'
  },
  'notification.unknownSession': {
    zh: '未命名会话',
    en: 'Untitled session'
  },
  'spaces.pickFolderTitle': {
    zh: '选择 space 文件夹',
    en: 'Choose a space folder'
  },
  'spaces.pickFolderButton': {
    zh: '选择',
    en: 'Choose'
  },
  'menu.about': { zh: '关于 odela', en: 'About odela' },
  'menu.settings': { zh: '设置…', en: 'Settings…' },
  'menu.newSession': { zh: '新建会话', en: 'New session' },
  'menu.closeWindow': { zh: '关闭窗口', en: 'Close window' },
  'menu.quit': { zh: '退出 odela', en: 'Quit odela' },
  'menu.restart': { zh: '重启 odela', en: 'Restart odela' },
  'menu.file': { zh: '文件', en: 'File' },
  'menu.edit': { zh: '编辑', en: 'Edit' },
  'menu.view': { zh: '视图', en: 'View' },
  'menu.toggleSidebar': { zh: '显示/隐藏侧边栏', en: 'Toggle Sidebar' },
  'menu.toggleRightPanel': { zh: '显示/隐藏右侧栏', en: 'Toggle Right Panel' },
  'menu.browser': { zh: '浏览器', en: 'Browser' },
  'menu.files': { zh: '文件', en: 'Files' },
  'menu.terminal': { zh: '终端', en: 'Terminal' },
  'menu.subagents': { zh: '子代理', en: 'Subagents' },
  'menu.closeRightPanel': { zh: '关闭右侧栏', en: 'Close Right Panel' },
  'tray.tooltip': { zh: 'odela', en: 'odela' },
  'tray.show': { zh: '显示 odela', en: 'Show odela' },
  'tray.newSession': { zh: '新建会话', en: 'New session' },
  'tray.settings': { zh: '设置…', en: 'Settings…' },
  'tray.quit': { zh: '退出 odela', en: 'Quit odela' },
  'menu.window': { zh: '窗口', en: 'Window' },
  'menu.help': { zh: '帮助', en: 'Help' },
  'menu.website': { zh: '官网', en: 'Website' },
  'menu.releases': { zh: '发布与下载', en: 'Releases & downloads' },
  'menu.undo': { zh: '撤销', en: 'Undo' },
  'menu.redo': { zh: '重做', en: 'Redo' },
  'menu.cut': { zh: '剪切', en: 'Cut' },
  'menu.copy': { zh: '复制', en: 'Copy' },
  'menu.paste': { zh: '粘贴', en: 'Paste' },
  'menu.selectAll': { zh: '全选', en: 'Select All' },
  'menu.reload': { zh: '重新加载', en: 'Reload' },
  'menu.forceReload': { zh: '强制重新加载', en: 'Force Reload' },
  'menu.toggleDevTools': { zh: '开发者工具', en: 'Toggle Developer Tools' },
  'menu.resetZoom': { zh: '实际大小', en: 'Actual Size' },
  'menu.zoomIn': { zh: '放大', en: 'Zoom In' },
  'menu.zoomOut': { zh: '缩小', en: 'Zoom Out' },
  'menu.toggleFullscreen': { zh: '全屏', en: 'Toggle Full Screen' },
  'menu.minimize': { zh: '最小化', en: 'Minimize' },
  'menu.zoom': { zh: '缩放', en: 'Zoom' },
  'menu.front': { zh: '全部置于顶层', en: 'Bring All to Front' },
  'menu.openLink': { zh: '在浏览器中打开链接', en: 'Open Link in Browser' },
  'menu.copyLink': { zh: '复制链接', en: 'Copy Link' },
  'menu.copyImage': { zh: '复制图片', en: 'Copy Image' }
} as const

type MainMessageKey = keyof typeof MESSAGES

let language: MainLanguage = 'en'

export function setMainLanguage(next: unknown): void {
  if (next === 'en') language = 'en'
  else if (next === 'zh-CN') language = 'zh'
}

export function mainT(key: MainMessageKey, values?: Record<string, string>): string {
  let text: string = MESSAGES[key][language]
  for (const [name, value] of Object.entries(values ?? {})) {
    text = text.split(`{{${name}}}`).join(value)
  }
  return text
}
