import { useId } from 'react'

const palettes = [
  ['#ead1bf', '#a77960', '#f4e2ca', '#c2a08c', '#e3d3bb', '#fff3da', '#bf614b', '#614944'],
  ['#cbd4c4', '#627c73', '#d2dbcd', '#8e9a86', '#acb7a0', '#eae7d4', '#5b897a', '#374943'],
  ['#889496', '#364655', '#c5cecf', '#808e97', '#aebbc0', '#e8e9e9', '#d99656', '#384653'],
  ['#d2bcc2', '#755c69', '#efd9dc', '#a98e9e', '#cebac6', '#f9eef2', '#bd5e72', '#594151'],
  ['#a7a9ba', '#55516e', '#c8c8df', '#77728e', '#a19ab7', '#e8e3ef', '#887ade', '#3c3653'],
]

const chars = (letters: string): [string, number][] => Array.from(letters, letter => [letter, 1])
const mainRows: [string, number][][] = [
  [...chars('`1234567890-='), ['⌫', 2]],
  [['tab', 1.5], ...chars('QWERTYUIOP[]'), ['\\', 1.5]],
  [['caps', 1.75], ...chars("ASDFGHJKL;'"), ['enter', 2.25]],
  [['shift', 2.25], ...chars('ZXCVBNM,./'), ['shift', 1.75], ['↑', 1]],
  [['ctrl', 1.25], ['win', 1.25], ['alt', 1.25], ['', 6.25], ['alt', 1], ['fn', 1], ['←', 1], ['↓', 1], ['→', 1]],
]
const nav: [string, number][] = [['esc', 1], ['pgup', 1], ['pgdn', 1], ['del', 1], ['', 0]]
const compact: [string, number][][] = [
  mainRows[0], mainRows[1], mainRows[2],
  [...mainRows[3].slice(0, -2), ['shift', 2.75]],
  [['ctrl', 1.25], ['win', 1.25], ['alt', 1.25], ['', 6.25], ['alt', 1.25], ['fn', 1.25], ['menu', 1.25], ['ctrl', 1.25]],
]
const planck = ['QWERTYUIOP[]', "ASDFGHJKL;'↵", 'ZXCVBNM,./↑↵', '⌃⌥⌘⎇··⬚⌥←↓→⌦'].map(chars)

function keyboardRows(layout?: string): [string, number][][] {
  if (layout === '40%') return planck
  if (layout === '60%') return compact
  const rows = mainRows.map((row, i) => [...row, nav[i]].filter(([, size]) => size > 0))
  if (layout === '75%' || layout === 'TKL' || layout === '96%' || layout === 'Full-size') {
    rows.unshift([['esc', 1.5], ...Array.from({ length: 12 }, (_, i): [string, number] => [`F${i + 1}`, 1]), ['del', 1.5]])
  }
  if (layout === '96%' || layout === 'Full-size') {
    return rows.map((row, i) => [...row, ...chars(['', '789+', '456−', '123↵', '0.↵', ''][i] || '')])
  }
  return rows
}

export function KeyboardArt({ theme = 0, layout, portrait = false }: { theme?: number; layout?: string; portrait?: boolean }) {
  const id = useId()
  const [light, dark, edge, side, modifier, alpha, accent, ink] = palettes[theme % palettes.length]
  const rows = keyboardRows(layout)
  const wide = Math.max(...rows.map(row => row.reduce((sum, [, units]) => sum + units * 18, 0))) + 22
  const tall = rows.length * 18 + 22
  const scale = Math.min(1, 305 / wide)
  const rotate = portrait ? -23 : -8
  return <svg className="art" viewBox={portrait ? '0 0 390 560' : '0 0 390 205'} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id={id + 'desk'} x2=".86" y2="1">
        <stop stopColor={light} /><stop offset=".63" stopColor={dark} /><stop offset="1" stopColor="#282127" />
      </linearGradient>
      <linearGradient id={id + 'rim'} x2=".65" y2="1">
        <stop stopColor="#fff8e8" /><stop offset=".32" stopColor={edge} /><stop offset="1" stopColor={side} />
      </linearGradient>
      <filter id={id + 'blur'} x="-35%" y="-85%" width="175%" height="280%">
        <feGaussianBlur stdDeviation="13" />
      </filter>
      <pattern id={id + 'grain'} width="5" height="5" patternUnits="userSpaceOnUse">
        <path d="M0 1h5M2 0v5" stroke={ink} strokeOpacity=".06" strokeWidth=".5" />
      </pattern>
    </defs>
    <path d="M0 0h390v570H0z" fill={`url(#${id}desk)`} />
    <path d="M0 0h390v570H0z" fill={`url(#${id}grain)`} />
    <g filter={`url(#${id}blur)`} opacity=".52" fill="#fff4e1">
      <path d="m-80-15 65-40 337 390-41 20zM81-45l51 2 331 375-70 1z" />
    </g>
    <g transform={`translate(${portrait ? 40 : 44} ${portrait ? 239 : 61}) rotate(${rotate}) skewX(8) scale(${scale})`}>
      <rect x="-7" y="19" width={wide + 12} height={tall + 13} rx="19" fill="#291f22" opacity=".72" filter={`url(#${id}blur)`} />
      <rect y="10" width={wide} height={tall} rx="10" fill={ink} stroke={side} />
      <rect width={wide} height={tall} rx="10" fill={`url(#${id}rim)`} stroke="#fff1e7" strokeOpacity=".76" />
      <rect x="5" y="6" width={wide - 10} height={tall - 12} rx="6" fill={side} />
      {rows.map((row, y) => {
        let x = 11
        return row.map(([label, units], i) => {
          const w = units * 18 - 2
          const left = x
          const top = 11 + y * 18
          x += w + 2
          const color = (y === 0 && i === 0) || label === 'enter' ? accent : units > 1 || i === 0 || y === rows.length - 1 ? modifier : alpha
          return <g key={`${y}-${i}`}>
            <rect x={left} y={top + 1} width={w} height="16" rx="2.4" fill={ink} opacity=".76" />
            <rect x={left + .4} y={top} width={w - .8} height="13" rx="2" fill={color} stroke={edge} strokeOpacity=".6" strokeWidth=".65" />
            <path d={`M${left + 2} ${top + 11}h${w - 4}`} stroke={ink} strokeOpacity=".25" strokeWidth=".65" />
            <text x={left + 3} y={top + 7} fill={ink} fontSize="5" fontFamily="monospace">{label}</text>
          </g>
        })
      })}
      <circle cx={wide - 14} cy={tall + 5} r="1.3" fill="#ffe8ae" />
    </g>
  </svg>
}
