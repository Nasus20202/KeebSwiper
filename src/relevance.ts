import { catalogTitleMatcher, type CatalogItem } from './catalog'
import type { Build } from './domain'

const offTopicFlair =
  /\b(?:memes?|humou?r|questions?|help|buying advice|marketplace|group buy|interest check|meta|off.topic|sale|trade)\b/i
const offTopicTitle =
  /\?|^(?:\[(?:wts|wtb|wtt|ic|gb|meta)\]|(?:help|weekly|daily|meta)\s*:)|\b(?:memes?|for sale|price check|help me choose|should I buy|buying advice|giveaway|group buy|interest check)\b/i

const brandedCode =
  /\b(?:Keychron\s+[bkqvcs][-\s‐‑–]*\d{1,2}[a-z]?|Wooting\s+(?:60|80)[-\s‐‑–]*HE|NuPhy\s+(?:Air|Halo|Gem|Field|Kick)[-\s‐‑–]*\d{2,3}|Royal\s+Kludge\s+RK[-\s‐‑–]*\d{2,3}|Leopold\s+FC[-\s‐‑–]*\d{3,4}[a-z]*|Keydous\s+NJ[-\s‐‑–]*\d{2,3}[a-z]*|MonsGeek\s+M[-\s‐‑–]*\d{1,2}[a-z]*|Akko\s+(?:30|50|51|60|98)\d{2}[a-z]*|CIDOO\s+V[-\s‐‑–]*\d{2,3}|(?:Epomaker|iQunix|Varmilo)\s+(?:TH|RT|EZ|F|OG|A|VA|MA|VEM)[-\s‐‑–]*\d{2,3}[a-z]*)\b(?!\s*%)/i
const brandedName =
  /\b(?:Mode\s+(?:Sonnet|Envoy|Tempo|SixtyFive|Eighty|Loop)|(?:Glorious\s+)?GMMK\s+(?:Pro|[23])|Zoom\s*(?:TKL|65|75|98)|QK\s*(?:60|65|75|80|100)(?:N|v2)?|Neo\s*(?:60|65|70|75|80)(?:Cu)?|Wooting\s+Two\s+HE|HHKB\s+(?:Classic|Hybrid|Professional|Studio)|Ducky\s+One\s+[23]|Filco\s+Majestouch\s+[23]|Logitech\s+(?:MX\s+(?:Keys|Mechanical)|G(?:413|512|513|715|815|915))|Razer\s+(?:BlackWidow\s+V[234]|Huntsman\s+(?:V[23]|Mini)))\b(?!\s*%)/i

function namesModel(text: string) {
  const normalized = text.normalize('NFKC')
  return brandedCode.test(normalized) || brandedName.test(normalized)
}

export function discoveryRelevance(catalog: CatalogItem[]) {
  const matchesModel = catalogTitleMatcher(catalog)
  return (build: Build) => {
    const { name, flair = '', board = '' } = build
    if (build.source === 'Catalog' || offTopicTitle.test(name)) return 0
    const reddit = build.source === 'Reddit'
    if (reddit && offTopicFlair.test(flair)) return 0
    const evidence = reddit ? [name, flair, board] : [name]
    if (evidence.some(matchesModel)) return 2
    if (evidence.some(namesModel)) return 1
    return 0
  }
}

export function relevantBuilds(builds: Build[], relevance: ReturnType<typeof discoveryRelevance>) {
  const tiers: Build[][] = [[], [], []]
  for (const build of builds) tiers[relevance(build)].push(build)
  return [...tiers[2], ...tiers[1]]
}

export function relevantCard(build: Build, relevance: ReturnType<typeof discoveryRelevance>) {
  return relevance(build) > 0 ? build : undefined
}
