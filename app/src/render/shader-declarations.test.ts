import { describe, it, expect } from 'vitest';

/** Every source file as text. A shader is compiled only by a GPU, which no test here has: what a compiler would refuse has to be read for. */
const sources = import.meta.glob<string>('../**/*.ts', { query: '?raw', import: 'default', eager: true });

/** Names a GLSL string declares more than once at the top level: a compile error, and everything drawn with it is gone. */
function declaredTwice(glsl: string): string[] {
  const names = [...glsl.matchAll(/^\s*(?:uniform|varying|attribute)\s+(?:(?:lowp|mediump|highp)\s+)?\w+\s+(\w+)/gm)].map((match) => match[1]);
  return names.filter((name, i) => names.indexOf(name) !== i);
}

describe('shader declarations', () => {
  it('sees a name declared twice', () => {
    expect(declaredTwice('uniform float uA;\n  uniform highp vec3 uB;\nuniform float uA;')).toEqual(['uA']);
  });

  it('declares nothing twice in any shader', () => {
    const files = Object.entries(sources).filter(([path]) => !path.endsWith('.test.ts'));
    const shaders = files.flatMap(([path, text]) => [...text.matchAll(/`([^`]*)`/g)].map((match) => ({ path, glsl: match[1] })));
    expect(shaders.filter(({ glsl }) => glsl.includes('void main()')).length).toBeGreaterThan(20);
    expect(shaders.flatMap(({ path, glsl }) => declaredTwice(glsl).map((name) => `${path}: ${name}`))).toEqual([]);
  });
});
