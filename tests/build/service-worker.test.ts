// Offline mode: the service worker must save the page, every script and style,
// and the Latin fonts, and nothing that would break the cache.
import { describe, expect, it } from 'vitest'
import { precacheList, serviceWorkerSource } from '../../scripts/service-worker-plugin'

describe('offline mode', () => {
  const files = precacheList([
    'index.html', 'sw.js', 'assets/index-a1.js', 'assets/LessonPage-b2.js', 'assets/index-c3.css',
    'assets/newsreader-latin-400-normal-d4.woff2', 'assets/newsreader-latin-ext-400-normal-e5.woff2',
    'assets/newsreader-cyrillic-400-normal-f6.woff2', 'assets/x.js.map',
  ])

  it('saves the page, scripts, styles, icons and the Latin fonts', () => {
    expect(files).toContain('./')
    expect(files).toContain('./index.html')
    expect(files).toContain('./assets/index-a1.js')
    expect(files).toContain('./assets/LessonPage-b2.js')
    expect(files).toContain('./assets/index-c3.css')
    expect(files).toContain('./assets/newsreader-latin-400-normal-d4.woff2')
    expect(files).toContain('./manifest.webmanifest')
    expect(files).toContain('./icon-192.png')
  })

  it('leaves out itself, source maps and fonts for other scripts', () => {
    expect(files).not.toContain('./sw.js')
    expect(files).not.toContain('./assets/x.js.map')
    expect(files).not.toContain('./assets/newsreader-latin-ext-400-normal-e5.woff2')
    expect(files).not.toContain('./assets/newsreader-cyrillic-400-normal-f6.woff2')
    expect(new Set(files).size).toBe(files.length)
  })

  it('writes a worker that names its cache by version and lists the files', () => {
    const src = serviceWorkerSource(files, 'abc123')
    expect(src).toContain("const CACHE = 'bossgit-abc123'")
    expect(JSON.parse(src.match(/const FILES = (.*)/)![1])).toEqual(files)
    for (const ev of ['install', 'activate', 'fetch']) expect(src).toContain(`addEventListener('${ev}'`)
    // the page is checked with the server every time, so updates show at once
    expect(src).toContain("fetch(req, { cache: 'no-cache' })")
    // it must be valid JavaScript
    expect(() => new Function(src)).not.toThrow()
  })
})
