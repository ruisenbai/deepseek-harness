/** Desktop chrome for shipped-composition tests in Chromium, without a native Electron window. */
import type { Page } from 'playwright'
import { initialShortcutConfig } from '@deepseek-ai/dsh-client-shortcuts/protocol'

/**
 * Install the desktop platform markers and the preload capabilities they require before navigation.
 * @param page - A new Chromium page.
 * @param platform - The desktop layout to exercise.
 */
export async function installDesktopChrome(page: Page, platform: 'darwin' | 'win32' | 'linux'): Promise<void> {
  await page.addInitScript(({ value, snapshot }) => {
    // The Desktop platform marker requires the preload's keyboard and preference capabilities.
    let maximized = false
    const windowListeners = new Set<() => void>()
    Object.assign(window, { dshDesktop: { protocolVersion: 1,
      ...(value === 'linux' ? { windowControls: {
        isMaximized: () => maximized,
        subscribe: (listener: () => void) => { windowListeners.add(listener); return () => { windowListeners.delete(listener) } },
        command: async (action: string) => {
          document.documentElement.dataset.testWindowAction = action
          if (action === 'toggle-maximize') {
            maximized = !maximized
            for (const listener of windowListeners) listener()
          }
        },
      } } : {}),
      keyboard: { subscribe: () => () => {}, closeWindow: async () => {} },
      shortcuts: { get: async () => ({ ...snapshot, status: 'ready' }),
        subscribe: () => () => {}, recording: async () => {},
        edit: async () => ({ status: 'not-ready', snapshot }) },
    } })
    const mark = (): void => {
      document.documentElement.setAttribute('data-platform', value)
      if (value === 'win32') {
        document.documentElement.setAttribute('data-windows-titlebar', '')
        document.documentElement.style.setProperty('--dsh-windows-titlebar-height', '40px')
      } else if (value === 'linux') {
        document.documentElement.setAttribute('data-linux-titlebar', '')
        document.documentElement.style.setProperty('--dsh-linux-titlebar-height', '40px')
        document.documentElement.style.setProperty('--dsh-linux-controls-start', '0px')
        document.documentElement.style.setProperty('--dsh-linux-controls-end', '104px')
        document.documentElement.style.setProperty('--dsh-linux-controls-height', '40px')
      }
    }
    if (document.documentElement === null) document.addEventListener('DOMContentLoaded', mark, { once: true })
    else mark()
  }, { value: platform, snapshot: initialShortcutConfig() })
}
