import type { Rng } from './math'
import type { MatchState } from './rules'
import type { MatchSummary } from './rewards'
/**
 * The sports paper: short articles about the star's matches, trophies, promotions and transfers.
 * Articles are stored as data (kind, template variant, variables) and rendered through i18n, so
 * old issues switch language with the game. A variable starting with '@' is an i18n key itself.
 */
export type ArticleKind =
  | 'report.bigWin' | 'report.win' | 'report.draw' | 'report.loss' | 'report.bigLoss' | 'report.hatTrick'
  | 'trophy' | 'promotion' | 'offer' | 'transfer' | 'welcome'
export type Article = { kind: ArticleKind; variant: number; at: number; vars: Record<string, string | number> }
/** Templates per kind in the dictionaries: news.<kind>.<variant>.title / .body */
export const VARIANTS: Record<ArticleKind, number> = {
  'report.bigWin': 2, 'report.win': 3, 'report.draw': 2, 'report.loss': 2, 'report.bigLoss': 2, 'report.hatTrick': 2,
  trophy: 2, promotion: 2, offer: 2, transfer: 2, welcome: 1,
}
export const ARTICLE_KINDS = Object.keys(VARIANTS) as ArticleKind[]
export const MAX_ARTICLES = 30

export function article(kind: ArticleKind, vars: Article['vars'], r: Rng, at: number): Article {
  return { kind, variant: Math.floor(r() * VARIANTS[kind]) % VARIANTS[kind], at, vars }
}
export function reportKind(m: MatchState): ArticleKind {
  const margin = m.us - m.them
  if (m.us >= 3 && margin > 0) return 'report.hatTrick'
  if (margin >= 3) return 'report.bigWin'
  if (margin > 0) return 'report.win'
  if (margin === 0) return 'report.draw'
  return margin <= -3 ? 'report.bigLoss' : 'report.loss'
}
export type MatchNews = { player: string; club: string; opponent: string; rating: number; summary: MatchSummary; offers: string[] }
/** Articles after a match, lead story first: the report, then promotion, trophies and offers. */
export function matchNews(m: MatchState, n: MatchNews, r: Rng, at: number): Article[] {
  const acc = m.answered ? Math.round((m.correct / m.answered) * 100) : 0
  const out = [article(reportKind(m), { player: n.player, club: n.club, opp: n.opponent, us: m.us, them: m.them, rating: n.rating, acc, saves: m.saves }, r, at)]
  if (n.summary.divisionAfter > n.summary.divisionBefore) {
    out.push(article('promotion', { player: n.player, club: n.club, division: `@division.${n.summary.divisionAfter}` }, r, at))
  }
  for (const id of n.summary.trophies) out.push(article('trophy', { player: n.player, trophy: `@trophy.${id}` }, r, at))
  for (const club of n.offers) out.push(article('offer', { player: n.player, club }, r, at))
  return out
}
/** Add articles to the paper (newest first), keeping it bounded. */
export function publish(paper: Article[], articles: Article[]): Article[] {
  return [...articles, ...paper].slice(0, MAX_ARTICLES)
}
