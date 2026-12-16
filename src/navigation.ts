export function backDestination({
  detail,
  confirmReset,
  onSwipe,
}: {
  detail: boolean
  confirmReset: boolean
  onSwipe: boolean
}) {
  if (detail) return 'closeDetails'
  if (confirmReset) return 'cancelReset'
  return onSwipe ? 'exit' : 'swipe'
}
