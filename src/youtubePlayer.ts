export const youtubePlayerOrigin = 'https://www.youtube-nocookie.com'

export function youtubeEmbedUrl(url: string, page?: string) {
  const embed = new URL(url)
  embed.searchParams.set('enablejsapi', '1')
  embed.searchParams.set('autoplay', '1')
  if (page) {
    const origin = new URL(page).origin
    if (origin !== 'null') {
      embed.searchParams.set('origin', origin)
      embed.searchParams.set('widget_referrer', origin)
    }
  }
  return embed.href
}

export function youtubePlayerEvent(message: MessageEvent, player: Window | null) {
  if (!player || message.source !== player || message.origin !== youtubePlayerOrigin) return
  if (typeof message.data !== 'string') return
  try {
    const event = JSON.parse(message.data)?.event
    if (event === 'onError' || event === 'onReady' || event === 'initialDelivery') return event
  } catch {
    return
  }
}

export function subscribeToYouTubeErrors(player: Window) {
  player.postMessage(
    JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onError'], id: 'keebswiper' }),
    youtubePlayerOrigin,
  )
}
