import { catalogTitleMatcher, type CatalogItem } from './catalog'
import type { Build } from './domain'

const offTopicFlair =
  /\b(?:memes?|humou?r|questions?|help|buying advice|marketplace|group buy|interest check|meta|off.topic|sale|trade)\b/i
const offTopicTitle =
  /\?|^(?:\[(?:wts|wtb|wtt|ic|gb|meta)\]|(?:help|weekly|daily|meta)\s*:)|\b(?:memes?|for sale|price check|help me choose|buying advice|giveaway|group buy|interest check)\b/i
const deskTitle = /\b(?:desk\s*(?:setup|tour|shot)|workspace|battlestation|set\s*up)\b/i
const keyboardTerm =
  /\b(?:keyboards?|keebs?|keycaps?|mechanical keys|typing (?:test|sound)|switch(?:es)? (?:test|sound|comparison)|(?:ansi|iso|tkl|tenkeyless|ortholinear|gasket.mount|top.mount|tray.mount) (?:board|build|layout))\b|\b(?:40|60|65|70|75|80|96|100)\s*%\s*(?:board|build|layout)\b/i
const weakTerm =
  /\b(?:thocky|clacky|keyswitch(?:es)?|(?:linear|tactile|clicky|silent) switches|(?:keyboard|typing|thock) asmr)\b/i

export function discoveryRelevance(catalog: CatalogItem[]) {
  const matchesModel = catalogTitleMatcher(catalog)
  return (build: Build) => {
    const { name, flair = '' } = build
    if (offTopicFlair.test(flair) || offTopicTitle.test(name)) return 0
    if (matchesModel(name)) return 3
    if (matchesModel(flair)) return 2
    if (deskTitle.test(name)) return 0
    if (keyboardTerm.test(name) || keyboardTerm.test(flair)) return 2
    if (weakTerm.test(name) || weakTerm.test(flair)) return 1
    return 0
  }
}

export function relevantBuilds(builds: Build[], relevance: ReturnType<typeof discoveryRelevance>) {
  const tiers: Build[][] = [[], [], [], []]
  for (const build of builds) tiers[relevance(build)].push(build)
  const preferred = [...tiers[3], ...tiers[2]]
  return preferred.concat(tiers[1].slice(0, Math.max(0, 6 - preferred.length)))
}

export function relevantCard(build: Build, relevance: ReturnType<typeof discoveryRelevance>) {
  return relevance(build) > 0 ? build : undefined
}
