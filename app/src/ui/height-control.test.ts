// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { GROUND_EYE_M, MAX_EYE_M } from '../view/standing-place';
import { HEIGHT_STOPS_M, HeightControl, heightFromLocation, heightLabel, steppedHeight } from './height-control';

describe('steppedHeight', () => {
  it('steps through the stops from the ground to the highest and back', () => {
    let height = GROUND_EYE_M;
    const up: number[] = [];
    for (let i = 0; i < HEIGHT_STOPS_M.length; i++) up.push((height = steppedHeight(height, 1)));
    expect(up).toEqual([...HEIGHT_STOPS_M.slice(1), MAX_EYE_M]);
    expect(steppedHeight(1_000, -1)).toBe(GROUND_EYE_M);
    expect(steppedHeight(GROUND_EYE_M, -1)).toBe(GROUND_EYE_M);
  });

  it('goes to the nearer stop that way from between two', () => {
    expect(steppedHeight(50_000, 1)).toBe(100_000);
    expect(steppedHeight(50_000, -1)).toBe(30_000);
  });
});

describe('heightLabel', () => {
  it('says ground, metres, then whole kilometres', () => {
    expect(heightLabel(GROUND_EYE_M)).toBe('Ground');
    expect(heightLabel(456)).toBe('460 m');
    expect(heightLabel(300_000)).toBe('300 km');
    expect(heightLabel(MAX_EYE_M)).toBe('3,000 km');
  });
});

describe('heightFromLocation', () => {
  it('reads eyeKm, clamped to the heights there are', () => {
    expect(heightFromLocation('?eyeKm=300')).toBe(300_000);
    expect(heightFromLocation('?eyeKm=99999')).toBe(MAX_EYE_M);
    expect(heightFromLocation('?eyeKm=0')).toBe(GROUND_EYE_M);
    expect(heightFromLocation('?time=now')).toBe(GROUND_EYE_M);
    expect(heightFromLocation('?eyeKm=high')).toBe(GROUND_EYE_M);
    expect(heightFromLocation('?eyeKm=')).toBe(GROUND_EYE_M);
  });
});

describe('HeightControl', () => {
  const make = (): { control: HeightControl; asked: number[]; container: HTMLElement } => {
    const container = document.createElement('div');
    const asked: number[] = [];
    let target = GROUND_EYE_M;
    const control = new HeightControl(container, { target: () => target, moveTo: (m) => asked.push((target = m)) });
    return { control, asked, container };
  };

  it('steps from the height it is going to, so quick presses add up', () => {
    const { asked, container } = make();
    const [up] = container.querySelectorAll('button');
    up.click();
    up.click();
    expect(asked).toEqual([1_000, 10_000]);
  });

  it('takes PageUp and PageDown and no other key', () => {
    const { control, asked } = make();
    expect(control.onKey('PageUp')).toBe(true);
    expect(control.onKey('PageDown')).toBe(true);
    expect(control.onKey('ArrowUp')).toBe(false);
    expect(asked).toEqual([1_000, GROUND_EYE_M]);
  });

  it('shows the height now and greys out the way it cannot go', () => {
    const { control, container } = make();
    const [up, down] = container.querySelectorAll('button');
    expect(container.querySelector('.eye-height__label')!.textContent).toBe('Ground');
    expect(down.disabled).toBe(true);
    expect(up.disabled).toBe(false);
    control.update(123_456);
    expect(container.querySelector('.eye-height__label')!.textContent).toBe('123 km');
  });
});
