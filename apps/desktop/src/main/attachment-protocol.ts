import { parseAttachmentUrl } from './attachments-service'

export interface AttachmentProtocolFetcher {
  readForProtocol(botId: string, attachmentId: string): Promise<{ buffer: Buffer; mime: string }>
}

/** odela-attachment:// 协议处理：仅按 (botId, attachmentId) 调 daemon read，不接受任意路径/外网。 */
export function createAttachmentProtocolHandler(fetcher: AttachmentProtocolFetcher) {
  return async (request: Request): Promise<Response> => {
    const parsed = parseAttachmentUrl(request.url)
    if (!parsed) return new Response('Not Found', { status: 404 })
    try {
      const { buffer, mime } = await fetcher.readForProtocol(parsed.botId, parsed.attachmentId)
      return new Response(new Uint8Array(buffer), {
        status: 200,
        headers: {
          'Content-Type': mime,
          'Content-Length': String(buffer.length),
          'Cache-Control': 'no-store',
        },
      })
    } catch {
      return new Response('Not Found', { status: 404 })
    }
  }
}
