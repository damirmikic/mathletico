import { describe, expect, it } from 'vitest'
import { canJoin, CLUB_IDS, clubKey, CLUBS, form, kitsClash, matchRating, newOffers, opponentKeeper, opponentKit, pickOpponent, pushRating, FORM_MATCHES } from '../src/game/clubs'
import { KIT_IDS, KITS } from '../src/game/kits'
import { rng } from '../src/game/math'
import { createMatch, finish, type MatchState } from '../src/game/rules'
import { matchNews, publish, reportKind, MAX_ARTICLES, VARIANTS, ARTICLE_KINDS } from '../src/game/news'
import { parseSave } from '../src/engine/save'
import en from '../src/i18n/en.json'
import sr from '../src/i18n/sr.json'
const played = (patch: Partial<MatchState>) => finish({ ...createMatch('easy'), ...patch })
describe('clubs and transfers', () => {
  it('rates matches between 1 and 10 and rewards good games', () => {
    const great = matchRating(played({ us: 3, them: 0, answered: 10, correct: 10 }))
    const poor = matchRating(played({ us: 0, them: 3, answered: 10, correct: 3 }))
    expect(great).toBeGreaterThan(8)
    expect(poor).toBeLessThan(5)
    for (const r of [great, poor]) expect(r * 2).toBe(Math.round(r * 2))
  })
  it('needs a few matches before form counts, and keeps only the latest', () => {
    expect(form([9, 9])).toBe(0)
    expect(form([6, 7, 8])).toBe(7)
    let ratings: number[] = []
    for (let i = 0; i < 9; i += 1) ratings = pushRating(ratings, i + 1)
    expect(ratings).toHaveLength(FORM_MATCHES)
    expect(ratings.at(-1)).toBe(9)
  })
  it('lets the star join bigger clubs only with the league and form they ask for', () => {
    expect(canJoin('sabirak', 0, [])).toBe(true)
    expect(canJoin('ostatak', 0, [8, 8, 8])).toBe(false)
    expect(canJoin('ostatak', 1, [5, 5, 5])).toBe(false)
    expect(canJoin('ostatak', 1, [6, 6, 6])).toBe(true)
    expect(canJoin('geometrija', 4, [8, 8, 8])).toBe(true)
    expect(newOffers('mathletico', [], 1, [7, 7, 7]).sort()).toEqual(['delilac', 'ostatak'])
    expect(newOffers('mathletico', ['ostatak'], 1, [7, 7, 7])).toEqual(['delilac'])
  })
  it('picks a different club as opponent, and kits that do not clash', () => {
    const r = rng(4)
    for (const own of CLUB_IDS) {
      for (let i = 0; i < 20; i += 1) expect(pickOpponent(own, CLUBS[own].tier, r)).not.toBe(own)
    }
    for (const ours of KIT_IDS) {
      for (const club of CLUB_IDS) {
        const kit = opponentKit(ours, club)
        expect(kit).not.toBe(ours)
        expect(kitsClash(ours, kit)).toBe(false)
      }
    }
  })
})
describe('club names', () => {
  const [srText, enText] = [sr, en] as Record<string, string>[]
  it('exist in both languages, and every club but Mathletico has its own English name', () => {
    for (const id of CLUB_IDS) {
      for (const form of ['name', 'short'] as const) {
        const key = clubKey(id, form)
        expect(srText[key], key).toBeTruthy()
        expect(enText[key], key).toBeTruthy()
        if (id === 'mathletico') expect(enText[key]).toBe(srText[key])
        else expect(enText[key].toLowerCase(), key).not.toBe(srText[key].toLowerCase())
      }
    }
  })
  it('are never shared by two clubs', () => {
    for (const text of [srText, enText]) {
      for (const form of ['name', 'short'] as const) expect(new Set(CLUB_IDS.map(id => text[clubKey(id, form)])).size).toBe(CLUB_IDS.length)
    }
  })
  it('follow the language in stories saved before clubs were translated', () => {
    const news = [{ kind: 'transfer', variant: 0, at: 1, vars: { player: 'Rojal Koren', from: 'Mathletico', to: 'Real Razlomak', bonus: 60 } }]
    const saved = parseSave(JSON.stringify({ version: 1, news }))
    expect(saved.news[0].vars).toEqual({ player: 'Rojal Koren', from: '@club.mathletico.name', to: '@club.razlomak.name', bonus: 60 })
    expect(parseSave(JSON.stringify(saved)).news).toEqual(saved.news)
  })
})
describe('newspaper', () => {
  const summary = { reward: { lines: [], coins: 0, league: 3 }, trophies: ['hatTrick' as const], trophyCoins: 50, divisionBefore: 0, divisionAfter: 1 }
  it('leads with the match report, then promotion, trophies and offers', () => {
    const m = played({ us: 3, them: 1, answered: 10, correct: 9 })
    const news = matchNews(m, { player: 'Luka', club: 'Mathletico', opponent: 'Real Razlomak', rating: 8, summary, offers: ['Dinamo Delilac'] }, rng(1), 5)
    expect(news.map(a => a.kind)).toEqual(['report.hatTrick', 'promotion', 'trophy', 'offer'])
    expect(news[2].vars.trophy).toBe('@trophy.hatTrick')
    expect(reportKind(played({ us: 0, them: 4 }))).toBe('report.bigLoss')
    expect(reportKind(played({ us: 1, them: 1 }))).toBe('report.draw')
  })
  it('keeps a bounded paper, newest first, that survives a save round trip', () => {
    const m = played({ us: 1 })
    let paper = publish([], [])
    for (let i = 0; i < 40; i += 1) paper = publish(paper, matchNews(m, { player: 'A', club: 'B', opponent: 'C', rating: 6, summary: { ...summary, trophies: [], divisionAfter: 0 }, offers: [] }, rng(i), i))
    expect(paper).toHaveLength(MAX_ARTICLES)
    expect(paper[0].at).toBe(39)
    const d = parseSave(JSON.stringify({ version: 1, news: [...paper, { kind: 'bogus' }], club: 'nope', ratings: [7, 99, 'x'] }))
    expect(d.news).toEqual(paper)
    expect(d.club).toBe('mathletico')
    expect(d.ratings).toEqual([7])
  })
  it('has a title and body for every article template in both languages', () => {
    for (const kind of ARTICLE_KINDS) {
      for (let v = 0; v < VARIANTS[kind]; v += 1) {
        for (const part of ['title', 'body']) {
          expect(sr).toHaveProperty([`news.${kind}.${v}.${part}`])
          expect(en).toHaveProperty([`news.${kind}.${v}.${part}`])
        }
      }
    }
  })
})

/** Perceived colour difference (CIE76): equal RGB steps do not look equally different. */
function perceived(a: string, b: string): number {
  const lab = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047)
    const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b)
    const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883)
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
  }
  const [p, q] = [lab(a), lab(b)]
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
}
describe('goalkeeper colours', () => {
  it('look different from every shirt, and from each other, in all possible matches', () => {
    const alike = new Set<string>()
    for (const ours of KIT_IDS) {
      for (const club of CLUB_IDS) {
        const theirs = opponentKit(ours, club)
        const keepers = { ours: KITS[ours].keeper, theirs: opponentKeeper(ours, theirs) }
        if (perceived(keepers.ours, keepers.theirs) < 35) alike.add(`${ours} v ${theirs}: keepers`)
        for (const [side, keeper] of Object.entries(keepers)) {
          for (const shirt of [ours, theirs]) if (perceived(keeper, KITS[shirt].shirt) < 35) alike.add(`${ours} v ${theirs}: ${side} keeper / ${shirt} shirt`)
        }
      }
    }
    expect([...alike]).toEqual([])
  })
  it('only swap the opponent keeper to a spare shirt when both keepers look alike', () => {
    expect(opponentKeeper('blue', 'red')).toBe(KITS.red.keeper)
    expect(opponentKeeper('blue', 'orange')).not.toBe(KITS.orange.keeper)
  })
})
