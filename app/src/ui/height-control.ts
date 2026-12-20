/**
 * Raise the eye above where the view stands, and lower it again. From the ground the land for hundreds of
 * kilometres around lies in the few pixels under the horizon; raised h, the ground within about h spreads over the
 * view below, and what is under it with it. Two buttons step through heights a factor of about three apart, and
 * PageUp and PageDown do the same; the eye eases between them (standing-place.ts).
 */

import { GROUND_EYE_M, MAX_EYE_M } from '../view/standing-place';

/** The heights the buttons step through, in metres: the ground, then the scale of a region, of a country, of a plate. */
export const HEIGHT_STOPS_M: readonly number[] = [GROUND_EYE_M, 1_000, 10_000, 30_000, 100_000, 300_000, 1_000_000, MAX_EYE_M];

/** The stop one step up (`step` 1) or down (-1) from `heightM`: from between two stops, the nearer one that way. */
export function steppedHeight(heightM: number, step: 1 | -1): number {
  if (step > 0) return HEIGHT_STOPS_M.find((stop) => stop > heightM * 1.001) ?? MAX_EYE_M;
  return [...HEIGHT_STOPS_M].reverse().find((stop) => stop < heightM / 1.001) ?? GROUND_EYE_M;
}

/** A height in words: "Ground", then metres, then whole kilometres. */
export function heightLabel(heightM: number): string {
  if (heightM < 10) return 'Ground';
  if (heightM < 1000) return `${String(Math.round(heightM / 10) * 10)} m`;
  return `${Math.round(heightM / 1000).toLocaleString('en-US')} km`;
}

/** ?eyeKm=<km> of a location.search, clamped to the heights there are: GROUND_EYE_M when it names none. */
export function heightFromLocation(search: string): number {
  const raw = new URLSearchParams(search).get('eyeKm');
  const km = raw === null || raw.trim() === '' ? NaN : Number(raw);
  if (!Number.isFinite(km)) return GROUND_EYE_M;
  return Math.min(MAX_EYE_M, Math.max(GROUND_EYE_M, km * 1000));
}

export interface HeightControlDeps {
  /** The height the eye is going to: the buttons step from there, so presses in quick succession add up. */
  readonly target: () => number;
  readonly moveTo: (heightM: number) => void;
}

export class HeightControl {
  readonly element: HTMLElement;
  private readonly up: HTMLButtonElement;
  private readonly down: HTMLButtonElement;
  private readonly label: HTMLElement;
  private shownM = NaN;

  constructor(container: HTMLElement, private readonly deps: HeightControlDeps) {
    this.element = document.createElement('div');
    this.element.id = 'eye-height';
    this.element.setAttribute('role', 'group');
    this.element.setAttribute('aria-label', 'Eye height');
    this.up = this.button('▲', 'Raise the eye', 1);
    this.label = document.createElement('span');
    this.label.className = 'eye-height__label';
    this.label.setAttribute('aria-live', 'polite');
    this.down = this.button('▼', 'Lower the eye', -1);
    this.element.append(this.up, this.label, this.down);
    container.appendChild(this.element);
    this.update(deps.target());
  }

  /** PageUp and PageDown step the height; true when the key was one of them. */
  onKey(key: string): boolean {
    if (key !== 'PageUp' && key !== 'PageDown') return false;
    this.step(key === 'PageUp' ? 1 : -1);
    return true;
  }

  /** Called every frame with the eye's height now: touches the page only when the words change. */
  update(heightM: number): void {
    const target = this.deps.target();
    if (heightLabel(heightM) === heightLabel(this.shownM) && this.up.disabled === target >= MAX_EYE_M && this.down.disabled === target <= GROUND_EYE_M) return;
    this.shownM = heightM;
    this.label.textContent = heightLabel(heightM);
    this.up.disabled = target >= MAX_EYE_M;
    this.down.disabled = target <= GROUND_EYE_M;
  }

  remove(): void {
    this.element.remove();
  }

  private step(step: 1 | -1): void {
    this.deps.moveTo(steppedHeight(this.deps.target(), step));
  }

  private button(text: string, name: string, step: 1 | -1): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'eye-height__step';
    button.textContent = text;
    button.title = name;
    button.setAttribute('aria-label', name);
    button.addEventListener('click', () => this.step(step));
    return button;
  }
}
