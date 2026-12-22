import { describe, it, expect, vi } from 'vitest';
import { COUNTING_HOST, countControls, createUsage } from './usage';

const setup = (over: { hostname?: string; doNotTrack?: string; globalPrivacyControl?: boolean } = {}) => {
  const sendBeacon = vi.fn<(url: string | URL, body?: BodyInit | null) => boolean>(() => true);
  const { hostname = COUNTING_HOST, ...asked } = over;
  return { sendBeacon, count: createUsage({ hostname, navigator: { sendBeacon, ...asked }, url: './count' }) };
};

describe('createUsage', () => {
  it('posts the event and its word, and nothing else, once a page load', () => {
    const { sendBeacon, count } = setup();
    count('layer', 'slabs');
    count('layer', 'slabs');
    count('preset', 'inside');
    expect(sendBeacon.mock.calls).toEqual([
      ['./count', '["layer","slabs"]'],
      ['./count', '["preset","inside"]'],
    ]);
  });

  it('counts nothing on another host, or for a browser that asks not to be tracked', () => {
    for (const over of [{ hostname: 'localhost' }, { hostname: 'andylbrummer.github.io' }, { doNotTrack: '1' }, { globalPrivacyControl: true }]) {
      const { sendBeacon, count } = setup(over);
      count('open', 'app');
      expect(sendBeacon, JSON.stringify(over)).not.toHaveBeenCalled();
    }
  });
});

describe('countControls', () => {
  it('leaves out what a script did: a preset, a guide or a link flips switches too', () => {
    const root = document.createElement('div');
    root.innerHTML = '<input type="checkbox" data-layer="slabs" checked><button data-preset="inside"></button>';
    const count = vi.fn();
    const stop = countControls(root, count);
    root.querySelector('input')!.dispatchEvent(new Event('change', { bubbles: true }));
    root.querySelector('button')!.click();
    expect(count).not.toHaveBeenCalled();
    stop();
  });
});
