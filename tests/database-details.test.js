import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseKeyboarDB, parseKeyLabDB } from '../src/catalog'
import { databaseSections } from '../src/databaseDetails'
import { parseBoardPage } from '../src/keyboardDb'

const values = (sections) =>
  Object.fromEntries(sections.flatMap(({ rows }) => rows.map(({ label, value }) => [label, value])))

describe('database field presentation', () => {
  it('labels all compact listing specs without duplicate names, layout, or switch type', () => {
    const [item] = parseKeyboarDB(
      '<script type="application/json" id="kb-data">' +
        JSON.stringify([
          {
            id: 'fixture',
            n: 'Fixture Board',
            b: 'Fixture',
            bs: 'fixture',
            l: '75',
            ls: '75%',
            st: 'hall-effect',
            sw: 'Hall effect',
            rt: true,
            rts: 0.005,
            act: 0.1,
            hs: true,
            pw: 8000,
            pwl: 1000,
            dg: true,
            bt: false,
            p: 249.99,
            y: 2026,
            up: false,
            w: 332,
            d: 145,
            m: false,
            est: true,
            g: 1300,
            pr: 'low-profile',
            cm: 'aluminium-top',
            kn: true,
            sc: false,
            via: true,
            so: true,
            an: false,
            mac: true,
          },
        ]) +
        '</script>',
    )
    const sections = databaseSections(item.databaseDetails[0])
    expect(sections.map(({ section }) => section)).toEqual([
      'Switches and sensing',
      'Connectivity',
      'Layout and build',
      'Price and release',
    ])
    expect(values(sections)).toEqual({
      'Switch type': 'Hall effect',
      'Rapid trigger': 'Yes',
      'Rapid trigger sensitivity': '0.005 mm',
      'Actuation point': '0.1 mm',
      'Hot-swap': 'Yes',
      'Wired polling rate': '8,000 Hz',
      'Wireless polling rate': '1,000 Hz',
      '2.4 GHz dongle': 'Yes',
      Bluetooth: 'No',
      'US list price': '$249.99',
      'Release year': '2026',
      'Upcoming release': 'No',
      Layout: '75%',
      Width: '332 mm',
      Depth: '145 mm',
      'Dimensions measured': 'No',
      'Dimensions estimated': 'Yes',
      Weight: '1,300 g',
      'Keyboard profile': 'Low-profile',
      'Case material': 'Aluminum top',
      'Knob or dial': 'Yes',
      Screen: 'No',
      'VIA support': 'Yes',
      'SOCD / Snap Tap': 'Yes',
      'Analog input': 'No',
      'macOS support': 'Yes',
    })
    expect(
      sections.flatMap(({ rows }) => rows).filter(({ label }) => label === 'Switch type' || label === 'Layout'),
    ).toHaveLength(2)
  })

  it.each([
    ['keyboards', { Layout: '60%', 'Mount type': 'Top', Manufacturer: 'KBDfans' }],
    ['switches', { 'Switch type': 'Tactile', 'Actuation force': '38 gf', 'Total travel': '4 mm' }],
  ])('formats the KeyLabDB %s fixture', (endpoint, expected) => {
    const fixture = JSON.parse(readFileSync(new URL(`./fixtures/keylabdb-${endpoint}.json`, import.meta.url), 'utf8'))
    const [item] = parseKeyLabDB(fixture, endpoint, 1).items
    const presented = values(databaseSections(item.databaseDetails[0]))
    expect(presented).toMatchObject(expected)
    expect(Object.keys(presented)).not.toEqual(expect.arrayContaining(['Id', 'Name']))
    expect(JSON.stringify(presented)).not.toMatch(/Unknown|_unit/)
  })

  it('preserves meaningful nested data and formats amounts with the supplied currency', () => {
    const [item] = parseKeyLabDB(
      {
        keyboards: [
          {
            id: 'fixture',
            name: 'Fixture Board',
            manufacturer: 'Fixture',
            model: 'Board',
            keyboard_vendors: [{ id: 'vendor', name: 'Store', price_amount: '49.95', price_currency: 'EUR' }, {}, null],
            futureFeature: true,
            q: 'useful',
            omitted: 'Unknown',
            blank: [],
            missing: null,
          },
        ],
      },
      'keyboards',
      1,
    ).items
    expect(values(databaseSections(item.databaseDetails[0]))).toEqual({
      'Keyboard vendors': {
        items: [
          {
            rows: [
              { key: 'name', label: 'Name', value: 'Store' },
              { key: 'price_amount', label: 'Price', value: '€49.95' },
            ],
          },
        ],
      },
      'Future Feature': 'Yes',
      'Additional field (q)': 'useful',
    })
  })

  it('keeps human-readable product-page labels and preformatted values intact', () => {
    const id = 'https://keyboardb.com/keyboards/fixture'
    expect(
      databaseSections({
        id,
        title: 'Fixture — product page',
        label: 'KeyboarDB',
        url: id,
        fields: {
          'Polling rate, wired': '8,000 Hz',
          'Case size (W × D)': '332 × 145 mm',
          Battery: 'Not listed',
          x: 'Unmapped',
        },
      }),
    ).toEqual([
      {
        section: 'Connectivity',
        rows: [{ key: 'Polling rate, wired', label: 'Polling rate, wired', value: '8,000 Hz' }],
      },
      {
        section: 'Layout and build',
        rows: [{ key: 'Case size (W × D)', label: 'Case size (W × D)', value: '332 × 145 mm' }],
      },
      { section: 'Other details', rows: [{ key: 'x', label: 'Additional field (x)', value: 'Unmapped' }] },
    ])
  })

  it('groups product-page labels with tooltip question marks or trailing colons', () => {
    const url = 'https://keyboardb.com/keyboards/fixture'
    const { pageFields } = parseBoardPage(
      '<h1>Fixture Board</h1><table>' +
        '<tr><th>Actuation point <span>?</span></th><td>0.1 mm</td></tr>' +
        '<tr><th>Rapid trigger<span>?</span></th><td>Yes</td></tr>' +
        '<tr><th>Rapid trigger sensitivity ? </th><td>0.01 mm</td></tr>' +
        '<tr><th>Polling rate, wired : </th><td>8,000 Hz</td></tr></table>',
      'Fixture Board',
    )
    const sections = databaseSections({
      id: url,
      title: 'Fixture Board — product page',
      label: 'KeyboarDB',
      url,
      fields: pageFields,
    })
    expect(sections.map(({ section }) => section)).toEqual(['Switches and sensing', 'Connectivity'])
    expect(values(sections)).toEqual({
      'Actuation point': '0.1 mm',
      'Rapid trigger': 'Yes',
      'Rapid trigger sensitivity': '0.01 mm',
      'Polling rate, wired': '8,000 Hz',
    })
  })
})
