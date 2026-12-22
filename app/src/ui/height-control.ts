/**
 * Raise the eye above where the view stands, or take it down under the ground, and back. From the ground the land
 * for hundreds of kilometres around lies in the few pixels under the horizon; raised h, the ground within about h
 * spreads over the view below, and what is under it with it; down d, the ground within about d spreads overhead as
 * a ceiling, and the rock around the place lies level with the eye. Two buttons step through heights a factor of
 * about three apart, and PageUp and PageDown do the same; the eye eases between them (standing-place.ts).
 */

import { layerAt } from '../view/earth-layers';
import { GROUND_EYE_M, MAX_EYE_M, MIN_EYE_M } from '../view/standing-place';

/**
 * The heights the buttons step through, in metres. Down: under the hills, the upper crust, then either side of every boundary
 * on the way to the centre, over it and under it: the base of the crust (24 km on average, and down to 50 under
 * most of the continents), the lower mantle (670), the core
 * (2,891), the inner core (5,150); with the plates and the middle of the lower mantle between. Up: the ground, then the scale of a region, of a country, of a plate.
 */
export const HEIGHT_STOPS_M: readonly number[] = [
  MIN_EYE_M, -5_400_000, -4_900_000, -3_200_000, -2_600_000, -1_500_000, -800_000, -550_000, -300_000, -100_000, -50_000, -15_000, -10_000, -3_000, -1_000, GROUND_EYE_M, 1_000, 3_000, 10_000, 30_000, 100_000, 300_000, 1_000_000, MAX_EYE_M,
];

/** The stop one step up (`step` 1) or down (-1) from `heightM`: from between two stops, the nearer one that way. */
export function steppedHeight(heightM: number, step: 1 | -1): number {
  const slack = 0.001 * Math.abs(heightM);
  if (step > 0) return HEIGHT_STOPS_M.find((stop) => stop > heightM + slack) ?? MAX_EYE_M;
  return [...HEIGHT_STOPS_M].reverse().find((stop) => stop < heightM - slack) ?? MIN_EYE_M;
}

/** A height in words: "Ground", then metres, then whole kilometres; under the ground, with a minus sign. */
export function heightLabel(heightM: number): string {
  const size = Math.abs(heightM);
  if (size < 10) return 'Ground';
  if (heightM < -6_370_000) return 'Centre';
  const words = size < 1000 ? `${String(Math.round(size / 10) * 10)} m` : `${Math.round(size / 1000).toLocaleString('en-US')} km`;
  return heightM < 0 ? `\u2212${words}` : words;
}

/**
 * ?eye=<km> of a location.search (or ?eyeKm=, as older links have it), negative under the ground, clamped to the
 * heights there are: GROUND_EYE_M when it names none. Read as the page opens, so the first frame is at the height.
 */
export function heightFromLocation(search: string): number {
  const params = new URLSearchParams(search);
  const raw = params.get('eye') ?? params.get('eyeKm');
  const km = raw === null || raw.trim() === '' ? NaN : Number(raw);
  if (!Number.isFinite(km) || km === 0) return GROUND_EYE_M;
  return Math.min(MAX_EYE_M, Math.max(MIN_EYE_M, km * 1000));
}

export interface HeightControlDeps {
  /** The height the eye is going to: the buttons step from there, so presses in quick succession add up. */
  readonly target: () => number;
  readonly moveTo: (heightM: number) => void;
  /** Whether what is over the eye is taken off, and doing so. */
  readonly opened: () => boolean;
  readonly open: (opened: boolean) => void;
}

export class HeightControl {
  readonly element: HTMLElement;
  private readonly up: HTMLButtonElement;
  private readonly down: HTMLButtonElement;
  private readonly label: HTMLElement;
  private readonly layer: HTMLElement;
  private readonly lid: HTMLButtonElement;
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
    this.layer = document.createElement('span');
    this.layer.className = 'eye-height__layer';
    this.lid = document.createElement('button');
    this.lid.type = 'button';
    this.lid.className = 'eye-height__lid';
    this.lid.addEventListener('click', () => {
      deps.open(!deps.opened());
      this.updateLid();
    });
    this.element.append(this.up, this.label, this.layer, this.down, this.lid);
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
    if (heightLabel(heightM) === heightLabel(this.shownM) && this.up.disabled === target >= MAX_EYE_M && this.down.disabled === target <= MIN_EYE_M) return;
    this.shownM = heightM;
    const layer = layerAt(heightM) ?? '';
    this.layer.textContent = layer;
    this.layer.hidden = layer === '';
    this.updateLid();
    this.label.textContent = heightLabel(heightM);
    this.up.disabled = target >= MAX_EYE_M;
    this.down.disabled = target <= MIN_EYE_M;
  }

  /** Only under the ground is there anything overhead to take off. */
  private updateLid(): void {
    const opened = this.deps.opened();
    this.lid.hidden = !(this.shownM < -10);
    this.lid.textContent = opened ? 'Close above' : 'Open above';
    this.lid.title = opened ? 'Put back what is above the eye' : 'Take off everything above the eye';
    this.lid.setAttribute('aria-pressed', String(opened));
  }

  remove(): void {
    this.element.remove();
  }

  /** Send the eye one stop up or down; the height it goes to. */
  step(step: 1 | -1): number {
    const heightM = steppedHeight(this.deps.target(), step);
    this.deps.moveTo(heightM);
    return heightM;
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
