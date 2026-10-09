import { describe, expect, it } from 'vitest'
import { CONFIG, DEFAULT_CONFIG } from '../src/game/config'
import { tuning } from '../src/game/tuning'
import { defaultSave, insertScore, parseSave, SaveStore, LEADERBOARD_SIZE } from '../src/engine/save'
import { detectLocale, resolveLocale } from '../src/engine/i18n'
import en from '../src/i18n/en.json'
import sr from '../src/i18n/sr.json'
describe('tuning', () => {
  it('applies cosmetic values live and gameplay values at their boundary', () => {
    tuning.apply({ 'camera.fov': 50, 'problem.timeEasy': 8 })
    expect(CONFIG.camera.fov).toBe(50)
    expect(CONFIG.problem.timeEasy).toBe(DEFAULT_CONFIG.problem.timeEasy)
    tuning.activate('problem')
    expect(CONFIG.problem.timeEasy).toBe(8)
    expect(tuning.unranked).toBe(true)
    tuning.apply({ 'camera.fov': DEFAULT_CONFIG.camera.fov, 'problem.timeEasy': DEFAULT_CONFIG.problem.timeEasy })
    tuning.activate('run')
    expect(tuning.unranked).toBe(false)
  })
  it('rejects invalid patches without changing anything', () => {
    const before = tuning.read()
    expect(() => tuning.apply({ 'camera.fov': 999 })).toThrow()
    expect(() => tuning.apply({ nope: 1 })).toThrow()
    expect(() => tuning.apply({ 'problem.timeEasy': 30, 'problem.timeMedium': 10 })).toThrow()
    expect(tuning.read()).toEqual(before)
  })
  it('match length only changes at a new run', () => {
    tuning.apply({ 'match.minutes': 45 })
    tuning.activate('problem')
    expect(CONFIG.match.minutes).toBe(DEFAULT_CONFIG.match.minutes)
    tuning.activate('run')
    expect(CONFIG.match.minutes).toBe(45)
    tuning.apply({ 'match.minutes': DEFAULT_CONFIG.match.minutes })
    tuning.activate('run')
  })
})
describe('save', () => {
  it('falls back to defaults on bad data', () => {
    expect(parseSave(null)).toEqual(defaultSave())
    expect(parseSave('{oops')).toEqual(defaultSave())
    expect(parseSave(JSON.stringify({ version: 2 }))).toEqual(defaultSave())
  })
  it('sanitises stored values', () => {
    const d = parseSave(JSON.stringify({ version: 1, locale: 'de', musicVolume: 4, level: 'insane', answerMode: 'type', relaxed: true, playerName: '  Mika  ',
      leaderboard: [{ name: 'A', score: 10.7, us: 3, them: 1, level: 'hard', at: 1 }, { bogus: true }] }))
    expect(d.locale).toBe('')
    expect(d.musicVolume).toBe(1)
    expect(d.level).toBe('easy')
    expect(d.answerMode).toBe('type')
    expect(d.relaxed).toBe(true)
    expect(d.playerName).toBe('Mika')
    expect(d.leaderboard).toEqual([{ name: 'A', score: 10, us: 3, them: 1, level: 'hard', at: 1 }])
  })
  it('keeps a bounded leaderboard ordered by points then time', () => {
    let board = [] as ReturnType<typeof defaultSave>['leaderboard']
    for (let i = 0; i < LEADERBOARD_SIZE + 3; i += 1) board = insertScore(board, { name: `P${i}`, score: i * 10, us: 1, them: 0, level: 'easy', at: i }).board
    expect(board).toHaveLength(LEADERBOARD_SIZE)
    expect(board[0].score).toBe((LEADERBOARD_SIZE + 2) * 10)
    const tie = insertScore(board, { name: 'late', score: board[0].score, us: 0, them: 0, level: 'easy', at: 999 })
    expect(tie.rank).toBe(1)
    expect(insertScore(board, { name: 'low', score: -1, us: 0, them: 0, level: 'easy', at: 0 }).rank).toBe(-1)
  })
  it('survives a storage that throws', () => {
    const store = new SaveStore({ getItem: () => { throw new Error('no') }, setItem: () => { throw new Error('no') } })
    store.update({ muted: true })
    expect(store.data.muted).toBe(true)
  })
})
describe('i18n', () => {
  it('defaults to Serbian and honours a saved choice', () => {
    expect(detectLocale(['sr-RS'])).toBe('sr')
    expect(detectLocale(['de-DE'])).toBe('sr')
    expect(detectLocale(['en-US'])).toBe('en')
    expect(detectLocale(undefined)).toBe('sr')
    expect(resolveLocale('sr', ['en-US'])).toBe('sr')
    expect(resolveLocale('', ['en-GB'])).toBe('en')
  })
  it('has the same keys in every language', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(sr).sort())
  })
})
