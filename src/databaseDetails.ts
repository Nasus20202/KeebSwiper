import type { DatabaseDetails } from './domain'

type Row = Record<string, unknown>
type Format = 'layout' | 'enum' | 'usd' | 'price' | 'mm' | 'g' | 'gf' | 'Hz' | 'mAh'
type Field = readonly [label: string, format?: Format]
type Value = string | { rows: DetailRow[] } | { items: Value[] }
export type DetailRow = { key: string; label: string; value: Value }

const groups = {
  'Switches and sensing': {
    st: ['Switch type', 'enum'],
    sw: ['Switch type', 'enum'],
    rt: ['Rapid trigger'],
    rts: ['Rapid trigger sensitivity', 'mm'],
    act: ['Actuation point', 'mm'],
    hs: ['Hot-swap'],
    so: ['SOCD / Snap Tap'],
    an: ['Analog input'],
    default_switch: ['Stock switch'],
    switch_type: ['Switch type', 'enum'],
    actuation_force: ['Actuation force', 'gf'],
    bottom_out_force: ['Bottom-out force', 'gf'],
    actuation_point: ['Actuation point', 'mm'],
    pre_travel: ['Pre-travel', 'mm'],
    total_travel: ['Total travel', 'mm'],
    silent: ['Silent'],
    sound: ['Sound'],
  },
  Connectivity: {
    pw: ['Wired polling rate', 'Hz'],
    pwl: ['Wireless polling rate', 'Hz'],
    dg: ['2.4 GHz dongle'],
    bt: ['Bluetooth'],
    mac: ['macOS support'],
    via: ['VIA support'],
    polling_rate: ['Polling rate', 'Hz'],
    wired_polling_rate: ['Wired polling rate', 'Hz'],
    wireless_polling_rate: ['Wireless polling rate', 'Hz'],
    bluetooth: ['Bluetooth'],
    connectivity: ['Connectivity', 'enum'],
    battery_capacity: ['Battery capacity', 'mAh'],
  },
  'Layout and build': {
    l: ['Layout', 'layout'],
    ls: ['Layout', 'layout'],
    layout: ['Layout', 'layout'],
    w: ['Width', 'mm'],
    d: ['Depth', 'mm'],
    m: ['Dimensions measured'],
    est: ['Dimensions estimated'],
    g: ['Weight', 'g'],
    pr: ['Keyboard profile', 'enum'],
    cm: ['Case material', 'enum'],
    kn: ['Knob or dial'],
    sc: ['Screen'],
    width: ['Width', 'mm'],
    depth: ['Depth', 'mm'],
    height: ['Height', 'mm'],
    weight: ['Weight', 'g'],
    mount_type: ['Mount type', 'enum'],
    case_material: ['Case material', 'enum'],
    plate_material: ['Plate material', 'enum'],
    keycap_material: ['Keycap material', 'enum'],
    keycap_profile: ['Keycap profile', 'enum'],
    stem_material: ['Stem material', 'enum'],
    top_housing_material: ['Top housing material', 'enum'],
    bottom_housing_material: ['Bottom housing material', 'enum'],
  },
  'Price and release': {
    p: ['US list price', 'usd'],
    y: ['Release year'],
    up: ['Upcoming release'],
    keyboard_vendors: ['Keyboard vendors'],
    switch_vendors: ['Switch vendors'],
    price_amount: ['Price', 'price'],
    release_date: ['Release date'],
    release_year: ['Release year'],
  },
  'Other details': {
    n: ['Name'],
    b: ['Brand'],
    name: ['Name'],
    brand: ['Brand'],
    manufacturer: ['Manufacturer'],
    model: ['Model'],
  },
} as const satisfies Record<string, Record<string, Field>>

type Section = keyof typeof groups
const sections = Object.keys(groups) as Section[]
const fields = new Map<string, readonly [Section, Field]>(
  sections.flatMap((section) =>
    Object.entries(groups[section]).map(([key, field]) => [key, [section, field]] as const),
  ),
)
const pageFields = new Map<string, Section>([
  ...[
    'Switch type',
    'Stock switches',
    'Hot-swap',
    'Actuation point',
    'Rapid trigger',
    'Rapid trigger sensitivity',
    'SOCD / Snap Tap',
    'Analog input',
  ].map((key) => [key, 'Switches and sensing'] as const),
  ...[
    'Connection',
    'Battery',
    'Configurator',
    'VIA / VIAL',
    'QMK firmware',
    'macOS support',
    'Polling rate, wired',
    'Polling rate, wireless',
  ].map((key) => [key, 'Connectivity'] as const),
  ...[
    'Size',
    'Keys',
    'Case size (W × D)',
    'Height',
    'Weight',
    'Profile',
    'Mount',
    'Case material',
    'Plate',
    'Keycaps',
    'Backlight',
    'Knob or dial',
    'Screen',
  ].map((key) => [key, 'Layout and build'] as const),
  ['Price (US list)', 'Price and release'],
  ['Released', 'Price and release'],
])
const enums = new Map([
  ['hall-effect', 'Hall effect'],
  ['aluminium-top', 'Aluminum top'],
  ['aluminium', 'Aluminum'],
  ['low-profile', 'Low-profile'],
  ['tmr', 'TMR'],
])
const layouts = new Map([
  ['full', 'Full-size'],
  ['100%', 'Full-size'],
  ['tkl', 'TKL'],
  ['1800', '96%'],
  ['fortypercent', '40%'],
  ['sixtypercent', '60%'],
  ['sixtyfivepercent', '65%'],
  ['seventyfivepercent', '75%'],
  ['ninetysixpercent', '96%'],
])
const compact = new Set(
  'n b l ls st sw rt rts act hs pw pwl dg bt p y up w d m est g pr cm kn sc via so an mac bs'.split(' '),
)

function titleCase(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function humanize(key: string) {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
  return words.length <= 1 ? `Additional field (${key})` : titleCase(words)
}

function normalized(value: string) {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

function displayText(value: unknown) {
  const text = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : ''
  return text && !/^(?:[-–—/]+|unknown|n\/?a|not listed|null)$/i.test(text) ? text : undefined
}

function formatValue(value: unknown, key: string, row: Row, format?: Format): Value | undefined {
  if (Array.isArray(value)) {
    const items = value.flatMap((entry) => formatValue(entry, key, row, format) ?? [])
    return items.length ? { items } : undefined
  }
  if (value && typeof value === 'object') {
    const rows = detailRows(value as Row).map(({ row }) => row)
    return rows.length ? { rows } : undefined
  }
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  const text = displayText(value)
  if (!text) return
  if (/^(?:true|false|yes|no)$/i.test(text)) return /^(?:true|yes)$/i.test(text) ? 'Yes' : 'No'
  if (format === 'layout') {
    return layouts.get(text.toLowerCase()) ?? (/^\d{2}$/.test(text) ? text + '%' : titleCase(text))
  }
  if (format === 'enum') return enums.get(text.toLowerCase()) ?? titleCase(text.replace(/[_-]+/g, ' '))
  const number = Number(text)
  if (!format || !Number.isFinite(number)) return text
  if (format === 'usd' || format === 'price') {
    const currency = format === 'usd' ? 'USD' : row.price_currency
    return typeof currency === 'string' && /^[A-Z]{3}$/i.test(currency)
      ? new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(number)
      : text
  }
  const provided = row[key + '_unit']
  const unit =
    typeof provided === 'string' && /^(?:mm|g|gf|cn|hz|mah|kg|in|oz|lb|n)$/i.test(provided.trim())
      ? provided.trim()
      : format
  return `${number.toLocaleString('en-US', { maximumFractionDigits: 8 })} ${format === 'gf' && unit === 'g' ? 'gf' : unit}`
}

function detailRows(row: Row, title = '', listing = false, productPage = false) {
  const name = normalized(title)
  return Object.entries(row).flatMap(([key, value]) => {
    if (/^(?:id|slug|uuid|created_at|updated_at|deleted_at)$|_id$/i.test(key) || (key === 'bs' && listing)) return []
    if (key.endsWith('_unit') && fields.get(key.slice(0, -5))?.[1][1] && row[key.slice(0, -5)] != null) return []
    if (
      key === 'price_currency' &&
      Number.isFinite(Number(row.price_amount)) &&
      displayText(row.price_amount) &&
      typeof value === 'string' &&
      /^[A-Z]{3}$/i.test(value)
    )
      return []
    if (listing && ((key === 'l' && displayText(row.ls)) || (key === 'st' && displayText(row.sw)))) return []
    const word = typeof value === 'string' ? normalized(value) : ''
    if (name && word) {
      if (/^(?:n|name)$/.test(key) && name === word) return []
      if (/^(?:b|brand|manufacturer)$/.test(key) && (name === word || name.startsWith(word + ' '))) return []
      if (key === 'model' && (name === word || name.endsWith(' ' + word))) return []
    }
    const pageLabel = productPage ? key.trim().replace(/[?:\s]+$/, '') : key
    const pageSection = pageFields.get(pageLabel)
    const [section, [label, format]] =
      fields.get(key) && (!compact.has(key) || listing)
        ? fields.get(key)!
        : ([pageSection ?? 'Other details', [productPage && pageSection ? pageLabel : humanize(key)] as Field] as const)
    const formatted = formatValue(value, key, row, format)
    return formatted === undefined ? [] : [{ section, row: { key, label, value: formatted } }]
  })
}

export function databaseSections({ id, title, fields }: DatabaseDetails) {
  const rows = detailRows(fields, title, id.startsWith('keyboardb:'), id.startsWith('https://keyboardb.com/'))
  return sections.flatMap((section) => {
    const members = rows.filter((entry) => entry.section === section).map((entry) => entry.row)
    return members.length ? [{ section, rows: members }] : []
  })
}
