export type Gesture = 'reject' | 'like' | 'superLike' | 'details'

export function swipeGesture(dx: number, dy: number, lowerHalf = false): Gesture | undefined {
  const distance = Math.max(Math.abs(dx), Math.abs(dy))
  if (distance < 55) {
    if (dy <= -28 && Math.abs(dy) >= Math.abs(dx)) return lowerHalf ? 'details' : 'superLike'
    return
  }
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'reject' : 'like'
  return dy < 0 ? 'superLike' : 'details'
}
