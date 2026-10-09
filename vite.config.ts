import { createHash } from 'node:crypto'
import { defineConfig, type Plugin } from 'vite'

/**
 * Offline support: after the build, write `sw.js` with the full list of output files and a
 * version derived from their contents. The service worker (src/sw-template.js) precaches them
 * all, so after the first visit the game runs with no network at all.
 */
function serviceWorker(): Plugin {
  return {
    name: 'mathletico-sw',
    apply: 'build',
    async generateBundle(_options, bundle) {
      const { readFile } = await import('node:fs/promises')
      const { readdir } = await import('node:fs/promises')
      const files = Object.keys(bundle).filter(f => !f.endsWith('.map'))
      // Files copied from public/ are not in the bundle; list them too.
      const walk = async (dir: string, prefix = ''): Promise<string[]> => {
        const out: string[] = []
        for (const e of await readdir(dir, { withFileTypes: true })) {
          if (e.isDirectory()) out.push(...await walk(`${dir}/${e.name}`, `${prefix}${e.name}/`))
          else out.push(`${prefix}${e.name}`)
        }
        return out
      }
      const assets = ['./', ...new Set([...files, ...await walk('public')])].filter(f => f !== 'index.html').sort()
      const hash = createHash('sha256')
      for (const f of files) {
        const item = bundle[f]
        hash.update(item.type === 'chunk' ? item.code : typeof item.source === 'string' ? item.source : Buffer.from(item.source))
      }
      const template = await readFile('src/sw-template.js', 'utf8')
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template
          .replace('__VERSION__', hash.digest('hex').slice(0, 12))
          .replace('__ASSETS__', JSON.stringify(assets)),
      })
    },
  }
}

export default defineConfig({
  // Relative asset paths so the build runs from any folder or host (itch.io, portals, file shares).
  base: './',
  plugins: [serviceWorker()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
  },
  test: {
    environment: 'node',
  },
})
