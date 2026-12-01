import type { IncomingMessage, ServerResponse } from 'node:http'
import { loadEnv, type Plugin } from 'vite'
import { aiParse } from './aiParse'
import { fetchMeta } from './metaFetch'

type Handler = (payload: Record<string, unknown>) => Promise<unknown>

/** 统一处理 POST JSON：限长、限方法、统一错误码 */
function jsonRoute(fn: Handler) {
  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (req.method !== 'POST') return next()

    let body = ''
    req.on('data', (chunk: Buffer) => {
      body += chunk
      if (body.length > 64_000) {
        res.statusCode = 413
        res.end(JSON.stringify({ error: '请求太大' }))
        req.destroy()
      }
    })

    req.on('end', async () => {
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      try {
        const payload = JSON.parse(body || '{}') as Record<string, unknown>
        const data = await fn(payload)
        res.statusCode = 200
        res.end(JSON.stringify({ data }))
      } catch (e) {
        res.statusCode = 502
        res.end(JSON.stringify({ error: e instanceof Error ? e.message : '服务端处理失败' }))
      }
    })
  }
}

/**
 * 开发期把两件需要服务端能力的事代理在本机：
 * 1) /api/meta      读网页自己的 og:title / description / image（快，不走模型）
 * 2) /api/ai/parse  调模型提炼摘要（慢，手动触发）
 * 密钥只从 Node 环境读，不进打包产物，浏览器拿不到。
 */
export function apiPlugin(mode: string): Plugin {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    name: 'archive-api',
    configureServer(server) {
      server.middlewares.use(
        '/api/meta',
        jsonRoute(async ({ url }) => {
          if (typeof url !== 'string' || !url) throw new Error('缺少 url')
          return fetchMeta(url)
        }),
      )

      server.middlewares.use(
        '/api/ai/parse',
        jsonRoute(async ({ text }) => {
          if (typeof text !== 'string' || !text) throw new Error('缺少 text')
          // 现在 .env.local 统一用 VITE_ 前缀（前端直连要用），旧名留作兜底
          return aiParse(text, {
            key: env.VITE_SILICONFLOW_API_KEY || env.SILICONFLOW_API_KEY || '',
            base: env.VITE_SILICONFLOW_BASE_URL || env.SILICONFLOW_BASE_URL,
            model: env.VITE_SILICONFLOW_MODEL || env.SILICONFLOW_MODEL,
          })
        }),
      )
    },
  }
}
