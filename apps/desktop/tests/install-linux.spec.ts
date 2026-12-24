/** User installation copies complete applications before switching the desktop entry. */

import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { installLinuxDesktop } from '../scripts/install-linux.ts'

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'desktop-linux-install-'))
  onTestFinished(async () => { await rm(root, { recursive: true, force: true }) })
  const source = join(root, 'source')
  const prefix = join(root, 'User 中文 with spaces')
  mkdirSync(join(source, 'resources'), { recursive: true })
  writeFileSync(join(source, 'deepseek-harness'), 'prepared executable')
  chmodSync(join(source, 'deepseek-harness'), 0o755)
  writeFileSync(join(source, 'resources', 'app.asar'), 'prepared application')
  writeFileSync(join(source, 'resources', 'icon.png'), 'application icon')
  return { source, prefix }
}

it('publishes a launcher using a complete copy at a path containing spaces', () => {
  const f = fixture()
  const installed = installLinuxDesktop(f)
  expect(readFileSync(join(installed.directory, 'resources', 'app.asar'), 'utf8')).toBe('prepared application')
  expect(readFileSync(installed.desktopFile, 'utf8')).toContain(`Exec=/usr/bin/env -- "${join(installed.directory, 'deepseek-harness')}" %U`)
  expect(readFileSync(installed.desktopFile, 'utf8')).toContain(`Icon=${join(installed.directory, 'resources', 'icon.png')}`)
  expect(readFileSync(installed.desktopFile, 'utf8')).toContain('StartupWMClass=deepseek-harness')
  expect(readdirSync(join(f.prefix, 'share', 'applications'))).toEqual(['deepseek-harness.desktop'])
})

it('keeps a customized icon and forwards old launchers to the same desktop ID after each upgrade', () => {
  const f = fixture()
  const applications = join(f.prefix, 'share', 'applications')
  mkdirSync(applications, { recursive: true })
  const legacy = join(applications, 'com.deepseek.harness.desktop')
  const old = join(f.prefix, 'opt', 'deepseek-harness', 'build-oldABC', 'deepseek-harness')
  writeFileSync(legacy, `[Desktop Entry]\nType=Application\nExec="${old}" %U\nIcon=my-custom-whale\n`)
  for (let upgrade = 0; upgrade < 2; upgrade++) {
    const installed = installLinuxDesktop(f)
    expect(readFileSync(installed.desktopFile, 'utf8')).toContain('Icon=my-custom-whale\n')
    const redirect = readFileSync(legacy, 'utf8')
    expect(redirect).toContain('NoDisplay=true\n')
    expect(redirect).toContain(`Exec=gio launch "${installed.desktopFile}" %U`)
    expect(redirect).not.toContain('StartupWMClass=')
  }
})

it('preserves an independently supplied entry using the old filename', () => {
  const f = fixture()
  const applications = join(f.prefix, 'share', 'applications')
  mkdirSync(applications, { recursive: true })
  const legacy = join(applications, 'com.deepseek.harness.desktop')
  const custom = '[Desktop Entry]\nType=Application\nName=Custom\nExec=/opt/other/deepseek-harness\n'
  writeFileSync(legacy, custom)
  installLinuxDesktop(f)
  expect(readFileSync(legacy, 'utf8')).toBe(custom)
})

it('retains the old application when replacing the desktop entry', () => {
  const f = fixture()
  const previous = installLinuxDesktop(f)
  writeFileSync(join(f.source, 'resources', 'app.asar'), 'updated application')
  const installed = installLinuxDesktop(f)
  expect(readFileSync(join(previous.directory, 'resources', 'app.asar'), 'utf8')).toBe('prepared application')
  expect(readFileSync(join(installed.directory, 'resources', 'app.asar'), 'utf8')).toBe('updated application')
  expect(readFileSync(installed.desktopFile, 'utf8')).toContain(installed.directory)
  expect(readFileSync(installed.desktopFile, 'utf8')).toContain(`Icon=${join(installed.directory, 'resources', 'icon.png')}`)
})

it('leaves the installed launcher intact when the next build is incomplete', () => {
  const f = fixture()
  const previous = installLinuxDesktop(f)
  const entry = readFileSync(previous.desktopFile, 'utf8')
  expect(() => installLinuxDesktop({ ...f, source: join(f.source, 'missing') })).toThrow()
  expect(readFileSync(previous.desktopFile, 'utf8')).toBe(entry)
})

it('removes an unpublished copy when desktop entry publication fails', () => {
  const f = fixture()
  const desktopFile = join(f.prefix, 'share', 'applications', 'deepseek-harness.desktop')
  mkdirSync(desktopFile, { recursive: true })
  expect(() => installLinuxDesktop(f)).toThrow()
  expect(existsSync(desktopFile)).toBe(true)
  expect(readdirSync(join(f.prefix, 'opt', 'deepseek-harness'))).toEqual([])
})
