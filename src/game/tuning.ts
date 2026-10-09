import { CONFIG, DEFAULT_CONFIG } from './config'
type Mode = 'LIVE' | 'NEXT_ACTION' | 'NEXT_RUN'
type Boundary = 'problem' | 'run'
type Control = { id: string; type: 'number'; category: string; label: string; description: string; unit: string;
  default: number; min: number; max: number; step: number; applyMode: Mode; integrity: 'COSMETIC' | 'GAMEPLAY' }
type Binding = { control: Control; boundary?: Boundary; read(): number; write(value: number): void }
const bindings: Binding[] = []
const CATEGORY: Record<string, string> = { problem: 'Math problems', match: 'Match', motion: 'Motion', camera: 'Camera' }
function number<S extends keyof typeof CONFIG>(section: S, key: keyof typeof CONFIG[S] & string,
  label: string, min: number, max: number, step: number, unit: string, boundary?: Boundary, cosmetic = false): void {
  const values = CONFIG[section] as Record<string, number>
  const defaults = DEFAULT_CONFIG[section] as Record<string, number>
  bindings.push({ control: Object.freeze({ id: `${section}.${key}`, type: 'number', category: CATEGORY[section] ?? section,
    label, description: boundary === 'problem' ? 'Applies when the next math problem starts.' : boundary === 'run' ? 'Applies when a new match starts.' : 'Updates this preview immediately.',
    unit, default: defaults[key], min, max, step,
    applyMode: boundary === 'run' ? 'NEXT_RUN' : boundary ? 'NEXT_ACTION' : 'LIVE',
    integrity: cosmetic ? 'COSMETIC' : 'GAMEPLAY' }), boundary,
    read: () => values[key], write: value => { values[key] = value } })
}
number('problem', 'timeEasy', 'Time for easy problems', 4, 40, 1, 's', 'problem')
number('problem', 'timeMedium', 'Time for medium problems', 4, 50, 1, 's', 'problem')
number('problem', 'timeHard', 'Time for hard problems', 4, 60, 1, 's', 'problem')
number('match', 'minutes', 'Match length', 30, 120, 5, 'min', 'run')
number('motion', 'passSpeed', 'Pass speed', 10, 40, 1, 'm/s', undefined, true)
number('motion', 'runSpeed', 'Player run speed', 3, 16, 0.5, 'm/s', undefined, true)
number('camera', 'fov', 'Field of view', 30, 75, 1, '°', undefined, true)
number('camera', 'height', 'Camera height', 8, 34, 0.5, 'm', undefined, true)
number('camera', 'distance', 'Camera distance', 10, 40, 0.5, 'm', undefined, true)
const byId = new Map(bindings.map(binding => [binding.control.id, binding]))
let requested = Object.fromEntries(bindings.map(({ control }) => [control.id, control.default]))
const valid = (values: Record<string, number>) => values['problem.timeEasy'] <= values['problem.timeMedium'] && values['problem.timeMedium'] <= values['problem.timeHard']
let unranked = false
const gameplayModified = () => bindings.some(binding => binding.control.integrity === 'GAMEPLAY' && binding.read() !== binding.control.default)
export const tuning = {
  get unranked(): boolean { return unranked },
  controls: Object.freeze(bindings.map(binding => binding.control)),
  read() {
    return { requested: { ...requested }, active: Object.fromEntries(bindings.map(binding => [binding.control.id, binding.read()])) }
  },
  apply(patch: unknown): void {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Invalid patch')
    const entries = Object.entries(patch)
    if (entries.length > bindings.length) throw new Error('Invalid patch')
    for (const [id, value] of entries) {
      const control = byId.get(id)?.control
      if (!control || typeof value !== 'number' || !Number.isFinite(value) || value < control.min || value > control.max) throw new Error('Invalid value')
      const steps = (value - control.min) / control.step
      if (value !== control.default && Math.abs(steps - Math.round(steps)) > 1e-7) throw new Error('Invalid increment')
    }
    const candidate = { ...requested, ...patch } as Record<string, number>
    const nextActive = this.read().active
    for (const [id, value] of entries) if (byId.get(id)!.control.applyMode === 'LIVE') nextActive[id] = value
    if (!valid(candidate) || !valid(nextActive)) throw new Error('Problem times must grow from easy to hard')
    // All writes are simple assignments, synchronously committed before the next
    // simulation/render callback. No engine callbacks run during this transaction.
    requested = candidate
    for (const [id, value] of entries) {
      const binding = byId.get(id)!
      if (binding.control.applyMode === 'LIVE') binding.write(value)
    }
    unranked ||= gameplayModified()
  },
  activate(boundary: Boundary): void {
    // A new run is also a fresh problem boundary, so it activates both groups.
    for (const binding of bindings) {
      if (binding.boundary === boundary || (boundary === 'run' && binding.boundary)) binding.write(requested[binding.control.id])
    }
    // Reset only at a new run; resetting values mid-run cannot restore eligibility.
    unranked = boundary === 'run' ? gameplayModified() : unranked || gameplayModified()
  },
}
