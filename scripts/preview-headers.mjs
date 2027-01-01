// `vite preview` sert les en-têtes de dist/_headers, comme Netlify. Relu à chaque requête : le build peut être refait.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { headersFor, parseHeadersFile } from './lib/security-headers.mjs'

export function previewHeaders() {
  return {
    name: 'preview-headers',
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        try {
          const blocks = parseHeadersFile(readFileSync(resolve('dist/_headers'), 'utf8'))
          for (const [name, value] of Object.entries(headersFor(blocks, (req.url ?? '/').split('?')[0]))) res.setHeader(name, value)
        } catch {
          // Pas encore de build : aucun en-tête à appliquer.
        }
        next()
      })
    },
  }
}
