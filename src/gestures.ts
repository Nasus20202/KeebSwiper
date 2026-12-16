export type Gesture = 'reject' | 'like' | 'superLike' | 'details'

export function swipeGesture(dx: number, dy: number): Gesture | undefined {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 55) return
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'reject' : 'like'
  return dy < 0 ? 'superLike' : 'details'
}
