/** Startup policy for optional Electron shell preferences, independent of the Host. */
import { DesktopSettingsFile, type DesktopUpdatePreferences } from './settings-file.ts'
import { DEFAULT_DESKTOP_SIDEBAR_FONT_SIZE, type DesktopSidebarFontSize } from './sidebar-font-size.ts'

/** Startup preferences for the Linux tray and optional test-auth popup. */
export interface DesktopSettings {
  readonly sidebarFontSize: DesktopSidebarFontSize
  readonly linuxTrayEnabled: boolean
  readonly updates: Pick<DesktopUpdatePreferences, 'allowTestAuthPopupWindow'>
}

/**
 * Initialize the shared document explicitly at startup, then resolve shell preferences independently.
 * @param userData - Electron userData, independent of DSH_HOME.
 * @param defaultChannel - Package default for installations without a saved channel.
 * @returns Resolved popup, tray, and sidebar preferences with independent defaults.
 */
export async function readDesktopSettings(userData: string, defaultChannel: 'stable' | 'develop' = 'stable'): Promise<DesktopSettings> {
  const file = new DesktopSettingsFile(userData)
  const initialized = await file.initialize(defaultChannel)
  const writeError = initialized.kind === 'error' && initialized.error.problem.kind === 'write' ? initialized.error : undefined
  const result = writeError ? await file.read() : initialized
  if (writeError) {
    try { console.warn(`desktop settings: initialization failed for ${file.path}, will recheck on next startup`, writeError) } catch (_error) {
      // Logging must not block updates.
    }
  }
  const font = result.kind === 'ready' ? result.fields.sidebarFontSize : undefined
  const sidebarFontSize = font?.kind === 'valid' ? font.value : DEFAULT_DESKTOP_SIDEBAR_FONT_SIZE
  if (font?.kind === 'invalid') {
    try { console.warn(`desktop settings: ${file.path}: using the default sidebar size`, font.error) } catch (_logError) {
      // An unavailable diagnostic sink must not block startup.
    }
  }
  const preference = result.kind === 'ready' ? result.fields.allowTestAuthPopupWindow : undefined
  const tray = result.kind === 'ready' ? result.fields.linuxTrayEnabled : undefined
  if (tray?.kind === 'invalid') {
    try { console.warn(`desktop settings: ${file.path}: linuxTrayEnabled must be a boolean`) } catch (_logError) {
      // An unavailable diagnostic stream must not block startup or discard other preferences.
    }
  }
  const linuxTrayEnabled = tray?.kind === 'valid' ? tray.value : true
  if (preference?.kind === 'valid') return { linuxTrayEnabled, sidebarFontSize, updates: { allowTestAuthPopupWindow: preference.value } }
  const error = result.kind === 'error' ? result.error : preference?.kind === 'invalid' ? preference.error : undefined
  if (error) {
    try { console.warn(`desktop settings: ${file.path}: using defaults because settings could not be loaded`, error) } catch (_logError) {
      // Optional popup settings remain disabled even when diagnostic output is unavailable.
    }
  }
  return { linuxTrayEnabled, sidebarFontSize, updates: { allowTestAuthPopupWindow: false } }
}

/** Tray save result; failed storage operations retain the currently displayed size. */
export type DesktopSidebarFontSizeSaveResult = { readonly status: 'saved' }
  | { readonly status: 'failed'; readonly error: unknown }

/**
 * Save the tray preference through shared settings storage, preserving update preferences.
 * @param userData - Electron userData, independent of DSH_HOME.
 * @param size - Supported sidebar text size in pixels.
 * @returns A completed save or its storage failure; malformed documents are never replaced.
 */
export async function saveDesktopSidebarFontSize(
  userData: string, size: DesktopSidebarFontSize,
): Promise<DesktopSidebarFontSizeSaveResult> {
  try {
    await new DesktopSettingsFile(userData).saveSidebarFontSize(size)
    return { status: 'saved' }
  } catch (error) {
    return { status: 'failed', error }
  }
}
