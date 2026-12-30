/**
 * Kocka Studio intro card — one self-contained file, meant to be copied
 * unchanged into every project. It imports nothing and needs no stylesheet:
 * the CSS is injected on first use, and every class is prefixed `kocka-` so
 * it cannot collide with a host game's styles.
 *
 * "Kocka" is a cube, and a die: the mark is an isometric cube whose faces fly
 * in and snap together, then shows its pips (1, 2, 3 — the three faces you
 * can see on a real die), under the KOCKA / STUDIO wordmark.
 *
 * Two ways in:
 *
 *   // Standalone: covers the page, handles its own skip, resolves when gone.
 *   import { playKockaIntro } from './studio/kockaStudio';
 *   await playKockaIntro();
 *
 *   // As one stage of a longer opening that owns skipping and the backdrop.
 *   const teardown = mountKockaCard(root, { onDone: next });
 *
 * Plain TypeScript with no project-specific types, so it also works as JS
 * after stripping the annotations.
 */

export interface KockaCardOptions {
  /** Called when the card has played through and faded out on its own. */
  onDone?: () => void;
  /** The line under the wordmark. `null` hides it. */
  presents?: string | null;
  /** How long the card holds before it fades, in ms. */
  holdMs?: number;
}

export interface KockaIntroOptions extends Omit<KockaCardOptions, 'onDone'> {
  /** Where the overlay is mounted. Defaults to `document.body`. */
  host?: HTMLElement;
  /** Whether a click or key ends the card early. */
  skippable?: boolean;
  /** Stacking order of the overlay. */
  zIndex?: number;
}

/** The card's natural length: hold plus fade. */
export const KOCKA_HOLD_MS = 4300;
const FADE_MS = 600;

/**
 * Mounts the card filling `root` (which should be positioned and dark) and
 * returns its teardown. The caller decides what happens on skip: call the
 * teardown and move on.
 */
export function mountKockaCard(root: HTMLElement, opts: KockaCardOptions = {}): () => void {
  injectStyle();
  const hold = opts.holdMs ?? KOCKA_HOLD_MS;
  const presents = opts.presents === undefined ? 'presents' : opts.presents;
  const card = document.createElement('div');
  card.className = 'kocka-card';
  card.innerHTML = cardMarkup(presents);
  root.appendChild(card);

  const out = setTimeout(() => card.classList.add('kocka-out'), hold);
  const end = setTimeout(() => opts.onDone?.(), hold + FADE_MS);
  return () => {
    clearTimeout(out);
    clearTimeout(end);
    card.remove();
  };
}

/**
 * Plays the card over the whole page and resolves as it starts to fade, so
 * whatever comes next is already appearing beneath it.
 */
export function playKockaIntro(opts: KockaIntroOptions = {}): Promise<void> {
  injectStyle();
  const host = opts.host ?? document.body;
  const overlay = document.createElement('div');
  overlay.className = 'kocka-overlay';
  overlay.setAttribute('role', 'presentation');
  if (opts.zIndex !== undefined) overlay.style.zIndex = String(opts.zIndex);
  host.appendChild(overlay);

  return new Promise((resolve) => {
    let finished = false;
    const finish = (): void => {
      if (finished) return;
      finished = true;
      overlay.removeEventListener('pointerdown', onPointer);
      overlay.classList.add('kocka-leaving');
      setTimeout(() => {
        // Only now, so a held skip key's auto-repeat cannot reach the game during the fade.
        window.removeEventListener('keydown', onKey, true);
        teardown();
        overlay.remove();
      }, FADE_MS + 100);
      resolve();
    };
    // Captured and stopped, so a skip key cannot also press a button underneath.
    const onKey = (e: KeyboardEvent): void => {
      // Once skipped, only the held key's repeats are swallowed; a fresh press passes through.
      if (finished && !e.repeat) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) finish();
    };
    const onPointer = (e: PointerEvent): void => {
      e.preventDefault();
      finish();
    };
    if (opts.skippable !== false) {
      window.addEventListener('keydown', onKey, true);
      overlay.addEventListener('pointerdown', onPointer);
    }
    // The card fades itself; the overlay's fade then only has black left to remove.
    const teardown = mountKockaCard(overlay, { ...opts, onDone: finish });
  });
}

// ── Markup ─────────────────────────────────────────────────────────────────

function cardMarkup(presents: string | null): string {
  // Faces of a unit isometric cube centred on the origin, 100 units tall.
  const s = 43.3;
  const pip = (x: number, y: number): string =>
    `<circle class="kocka-pip" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.6"/>`;
  // Pips sit at points on each face, found by blending its corners.
  const onTop = (u: number, v: number): [number, number] => [(u - v) * s, -50 + (u + v) * 25];
  const onLeft = (u: number, v: number): [number, number] => [-s + u * s, -25 + u * 25 + v * 50];
  const onRight = (u: number, v: number): [number, number] => [u * s, u * -25 + v * 50];
  const pips = [
    `<g class="kocka-pips kocka-pips-top">${pip(...onTop(0.5, 0.5))}</g>`,
    `<g class="kocka-pips kocka-pips-left">${pip(...onLeft(0.3, 0.3))}${pip(...onLeft(0.7, 0.7))}</g>`,
    `<g class="kocka-pips kocka-pips-right">${pip(...onRight(0.25, 0.25))}${pip(...onRight(0.5, 0.5))}${pip(...onRight(0.75, 0.75))}</g>`,
  ].join('');
  const letters = [...'KOCKA'].map((c, i) => `<span style="animation-delay:${0.95 + i * 0.07}s">${c}</span>`).join('');
  return `
    <svg class="kocka-cube" viewBox="-60 -66 120 132" aria-hidden="true">
      <g class="kocka-body">
        <polygon class="kocka-face kocka-face-top" points="0,-50 ${s},-25 0,0 ${-s},-25"/>
        <polygon class="kocka-face kocka-face-left" points="${-s},-25 0,0 0,50 ${-s},25"/>
        <polygon class="kocka-face kocka-face-right" points="0,0 ${s},-25 ${s},25 0,50"/>
        ${pips}
        <path class="kocka-glint" d="M${-s},-25 L0,0 L${s},-25 M0,0 L0,50"/>
      </g>
    </svg>
    <div class="kocka-word" aria-label="Kocka Studio">
      <div class="kocka-name">${letters}</div>
      <div class="kocka-rule"></div>
      <div class="kocka-sub">STUDIO</div>
    </div>
    ${presents ? `<div class="kocka-presents">${escapeHtml(presents)}</div>` : ''}`;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

// ── Style ──────────────────────────────────────────────────────────────────

const STYLE_ID = 'kocka-studio-style';

/** Brand colours, kept together so a project can see the palette at a glance. */
const GOLD = '#f2cf73';
const CLAY = '#c4612f';
const OXBLOOD = '#8a3424';
const INK = '#0d0b09';
const CREAM = '#f3ead6';

const CSS = `
.kocka-overlay { position: fixed; inset: 0; z-index: 2147483000; background: #000; cursor: pointer; transition: opacity ${FADE_MS}ms ease; }
.kocka-overlay.kocka-leaving { opacity: 0; pointer-events: none; }
.kocka-card {
  position: absolute; inset: 0;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 22px;
  background: radial-gradient(ellipse at 50% 42%, #1d1a16 0%, #000 68%);
  font-family: 'Avenir Next', 'Segoe UI', 'Helvetica Neue', Helvetica, Arial, sans-serif;
  transition: opacity ${FADE_MS}ms ease;
  user-select: none;
}
.kocka-card.kocka-out { opacity: 0; }
.kocka-cube { width: 132px; height: 145px; overflow: visible; }
.kocka-body { animation: kocka-settle 0.5s cubic-bezier(0.3, 1.6, 0.5, 1) 0.85s both; transform-origin: 0 0; }
.kocka-face { stroke: ${INK}; stroke-width: 1.4; stroke-linejoin: round; opacity: 0; }
.kocka-face-top { fill: ${GOLD}; animation: kocka-face-top 0.7s cubic-bezier(0.2, 0.9, 0.3, 1) 0.1s forwards; }
.kocka-face-left { fill: ${CLAY}; animation: kocka-face-left 0.7s cubic-bezier(0.2, 0.9, 0.3, 1) 0.25s forwards; }
.kocka-face-right { fill: ${OXBLOOD}; animation: kocka-face-right 0.7s cubic-bezier(0.2, 0.9, 0.3, 1) 0.4s forwards; }
.kocka-pip { fill: #1a120c; }
.kocka-pips-left .kocka-pip, .kocka-pips-right .kocka-pip { fill: #f6e7c4; }
.kocka-pips { opacity: 0; transform-box: fill-box; transform-origin: center; animation: kocka-pip 0.35s cubic-bezier(0.3, 1.8, 0.5, 1) forwards; }
.kocka-pips-top { animation-delay: 1.15s; }
.kocka-pips-left { animation-delay: 1.3s; }
.kocka-pips-right { animation-delay: 1.45s; }
.kocka-glint {
  fill: none; stroke: rgba(255, 248, 225, 0.95); stroke-width: 1.6; stroke-linecap: round;
  stroke-dasharray: 160; stroke-dashoffset: 160;
  animation: kocka-glint 0.9s ease-out 1.6s forwards;
}
.kocka-word { display: flex; flex-direction: column; align-items: center; gap: 8px; }
.kocka-name { font-size: 46px; font-weight: 700; letter-spacing: 0.32em; margin-right: -0.32em; color: ${CREAM}; line-height: 1; }
.kocka-name span { display: inline-block; opacity: 0; animation: kocka-letter 0.55s cubic-bezier(0.2, 0.9, 0.3, 1) forwards; }
.kocka-rule { width: 0; height: 2px; background: linear-gradient(90deg, transparent, ${GOLD}, transparent); animation: kocka-rule 0.8s ease 1.4s forwards; }
.kocka-sub { font-size: 15px; letter-spacing: 0.9em; margin-right: -0.9em; color: ${CLAY}; opacity: 0; animation: kocka-in 0.7s ease 1.65s forwards; }
.kocka-presents {
  font: italic 15px 'Iowan Old Style', 'Palatino Linotype', Georgia, serif;
  letter-spacing: 0.2em; color: rgba(240, 230, 210, 0.6);
  opacity: 0; animation: kocka-in 0.9s ease 2.5s forwards;
}
@keyframes kocka-in { to { opacity: 1; } }
@keyframes kocka-face-top { from { opacity: 0; transform: translateY(-70px); } to { opacity: 1; transform: none; } }
@keyframes kocka-face-left { from { opacity: 0; transform: translate(-70px, 40px); } to { opacity: 1; transform: none; } }
@keyframes kocka-face-right { from { opacity: 0; transform: translate(70px, 40px); } to { opacity: 1; transform: none; } }
@keyframes kocka-settle { 0% { transform: scale(1); } 40% { transform: scale(1.08); } 100% { transform: scale(1); } }
@keyframes kocka-pip { from { opacity: 0; transform: scale(0.2); } to { opacity: 1; transform: none; } }
@keyframes kocka-glint { 0% { stroke-dashoffset: 160; opacity: 1; } 70% { opacity: 1; } 100% { stroke-dashoffset: 0; opacity: 0; } }
@keyframes kocka-letter { from { opacity: 0; transform: translateY(14px); filter: blur(4px); } to { opacity: 1; transform: none; filter: none; } }
@keyframes kocka-rule { to { width: 230px; } }
@media (prefers-reduced-motion: reduce) {
  .kocka-card * { animation-duration: 0.01s !important; animation-delay: 0s !important; }
}
`;

function injectStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}
