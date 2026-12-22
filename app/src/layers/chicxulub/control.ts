/** Which moment of the simulation is shown: a button for each one published. Hidden in Cardboard mode, as the page's others are. */

import type { FrameKey } from './layer';
import type { ChicxulubManifest } from './shape';

const STYLE_ID = 'chicxulub-control-style';

const css = (stereoClass: string): string => `
  .chicxulub-control {
    position: fixed;
    /* Under the layers panel when that is open. */
    z-index: 1;
    left: 50%;
    transform: translateX(-50%);
    bottom: calc(env(safe-area-inset-bottom) + 62px);
    width: min(460px, calc(100vw - 16px));
    box-sizing: border-box;
    padding: 6px 10px 8px;
    font: 13px/1.35 system-ui, -apple-system, sans-serif;
    color: #e8ecff;
    background: rgba(12, 14, 32, 0.95);
    border: 1px solid rgba(160, 180, 255, 0.35);
    border-radius: 14px;
  }
  .chicxulub-control[hidden],
  /* A guide sets the moment itself, and its captions go here. */
  body.guide-open .chicxulub-control,
  body.${stereoClass} .chicxulub-control {
    display: none;
  }
  .chicxulub-control__row {
    display: flex;
    gap: 6px;
    margin-top: 4px;
  }
  .chicxulub-control button {
    flex: 1 1 0;
    min-height: 44px;
    padding: 0 4px;
    font: inherit;
    color: #e8ecff;
    background: rgba(40, 46, 86, 0.9);
    border: 1px solid rgba(160, 180, 255, 0.35);
    border-radius: 10px;
    cursor: pointer;
  }
  .chicxulub-control button[aria-pressed='true'] {
    border-color: #ffc46b;
    color: #ffe08a;
  }
  .chicxulub-control button:focus-visible {
    outline: 2px solid #9fdcff;
    outline-offset: 2px;
  }
`;

/** What a moment's button says. */
export function buttonText(seconds: number | null): string {
  if (seconds === null) return 'End';
  if (seconds === 0) return 'Impact';
  return seconds < 60 ? `${seconds} s` : `${seconds / 60} min`;
}

export class FrameControl {
  private readonly root = document.createElement('div');
  private readonly buttons = new Map<FrameKey, HTMLButtonElement>();

  constructor(parent: HTMLElement, frames: ChicxulubManifest['frames'], stereoClass: string, onSelect: (key: FrameKey) => void) {
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = css(stereoClass);
      document.head.append(style);
    }
    this.root.className = 'chicxulub-control';
    this.root.hidden = true;
    this.root.setAttribute('role', 'group');
    this.root.setAttribute('aria-label', 'Moment of the Chicxulub simulation');
    const title = document.createElement('div');
    title.textContent = 'Chicxulub impact, simulated: time after the impact';
    const row = document.createElement('div');
    row.className = 'chicxulub-control__row';
    for (const frame of frames) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = buttonText(frame.seconds);
      button.addEventListener('click', () => onSelect(frame.key));
      this.buttons.set(frame.key, button);
      row.append(button);
    }
    this.root.append(title, row);
    parent.append(this.root);
  }

  update(shown: FrameKey): void {
    for (const [key, button] of this.buttons) button.setAttribute('aria-pressed', String(key === shown));
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
  }

  dispose(): void {
    this.root.remove();
  }
}
