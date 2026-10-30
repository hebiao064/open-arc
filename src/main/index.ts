import { Menu, app } from 'electron'
import { Browser } from './browser'
import { registerIpc } from './ipc'
import { buildAppMenu } from './menu'

// Run against another profile, e.g. to try changes without touching your everyday data.
if (process.env.OPEN_ARC_PROFILE_DIR) app.setPath('userData', process.env.OPEN_ARC_PROFILE_DIR)

// Present as plain Chrome: drop the "Electron/…" and app name tokens, which some sites block or degrade.
app.userAgentFallback = app.userAgentFallback.replace(/\s(?!(?:Mozilla|AppleWebKit|Chrome|Safari)\/)[\w.-]+\/\S+/g, '')

const isWebUrl = (value: string) => /^https?:\/\//i.test(value)

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  let browser: Browser | null = null
  const pending: string[] = []
  const openUrl = (url: string) => {
    if (!isWebUrl(url)) return
    if (!browser) {
      pending.push(url)
      return
    }
    browser.openWindow()
    browser.newTab(url)
  }

  // Links opened from other apps, when Open Arc is the default browser.
  app.on('open-url', (event, url) => {
    event.preventDefault()
    openUrl(url)
  })
  app.on('second-instance', (_event, argv) => {
    if (!browser) return
    browser.openWindow()
    argv.slice(1).forEach(openUrl)
  })

  void app.whenReady().then(() => {
    browser = new Browser()
    registerIpc(browser)
    Menu.setApplicationMenu(buildAppMenu(browser))
    browser.openWindow()
    for (const url of [...process.argv.slice(1).filter(isWebUrl), ...pending.splice(0)]) browser.newTab(url)
    app.on('activate', () => browser?.openWindow())
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
  app.on('before-quit', () => {
    browser?.store.flush()
    browser?.history.flush()
  })
}
