/**
 * A list to choose from for each storm layer that is on, stacked at the bottom of the page. Hidden while a guide is open,
 * which chooses for itself, and in Cardboard mode, where there is nothing to touch.
 */

import { STEREO_BODY_CLASS } from '../../ui/cardboard';

const DOCK_ID = 'storm-dock';

const CSS = `
  #${DOCK_ID} {
    position: fixed;
    /* Under the layers panel when that is open. */
    z-index: 1;
    left: 50%;
    transform: translateX(-50%);
    bottom: calc(env(safe-area-inset-bottom) + 62px);
    width: min(420px, calc(100vw - 16px));
    display: flex;
    flex-direction: column;
    gap: 6px;
    pointer-events: none;
  }
  body.guide-open #${DOCK_ID},
  body.${STEREO_BODY_CLASS} #${DOCK_ID} {
    display: none;
  }
  #${DOCK_ID} label {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 6px 4px 12px;
    font: 13px/1.35 system-ui, -apple-system, sans-serif;
    color: #e8ecff;
    background: rgba(12, 14, 32, 0.95);
    border: 1px solid rgba(160, 180, 255, 0.35);
    border-radius: 14px;
    pointer-events: auto;
  }
  #${DOCK_ID} label[hidden] {
    display: none;
  }
  #${DOCK_ID} select {
    flex: 1;
    min-width: 0;
    min-height: 44px;
    padding: 0 8px;
    font: inherit;
    color: #e8ecff;
    background: rgb(40, 46, 86);
    border: 1px solid rgba(160, 180, 255, 0.35);
    border-radius: 10px;
  }
  #${DOCK_ID} select:focus-visible {
    outline: 2px solid #9fdcff;
    outline-offset: 2px;
  }
`;

function dock(parent: HTMLElement): HTMLElement {
  const existing = document.getElementById(DOCK_ID);
  if (existing) return existing;
  const element = document.createElement('div');
  element.id = DOCK_ID;
  const style = document.createElement('style');
  style.textContent = CSS;
  element.append(style);
  parent.append(element);
  return element;
}

export class StormChoice<K extends string> {
  private readonly row = document.createElement('label');
  private readonly select = document.createElement('select');

  constructor(parent: HTMLElement, name: string, choices: readonly (readonly [K, string])[], onSelect: (key: K) => void) {
    this.select.append(...choices.map(([key, text]) => new Option(text, key)));
    this.select.addEventListener('change', () => onSelect(this.select.value as K));
    this.row.append(name, this.select);
    this.row.hidden = true;
    dock(parent).append(this.row);
  }

  update(shown: K): void {
    this.select.value = shown;
  }

  setVisible(visible: boolean): void {
    this.row.hidden = !visible;
  }

  dispose(): void {
    this.row.remove();
  }
}
