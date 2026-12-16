import { BookOpen, Heart, Layers2, Sparkles, UserRound } from 'lucide-react'

const tabs = [
  ['Swipe', Layers2],
  ['My likes', Heart],
  ['Suggestions', Sparkles],
  ['Catalog', BookOpen],
  ['Profile', UserRound],
] as const
export type Screen = (typeof tabs)[number][0] | 'Filters'

export function MainNavigation({ screen, select }: { screen: Screen; select: (screen: Screen) => void }) {
  return (
    <nav className="bottom" aria-label="Main navigation">
      {tabs.map(([label, Icon]) => (
        <button key={label} onClick={() => select(label)} aria-current={label === screen ? 'page' : undefined}>
          <Icon size={22} strokeWidth={label === screen ? 2.35 : 1.8} />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  )
}
