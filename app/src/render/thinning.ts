/**
 * Thinning a dense catalogue by zoom.
 *
 * Five thousand pulsars at full strength are a rash, not a map. In a wide
 * view only the most prominent of a catalogue - by its own measure:
 * brightness, size, fame - are drawn as markers, and the rest as faint
 * specks at their true places, so the shape of the whole still shows.
 * Zooming in brings them up in order until every one is a marker.
 *
 * The patch of sky or ground in view shrinks with the square of the view's
 * half-angle tangent, so letting the number of markers grow as its inverse
 * square keeps about as many on the screen at every zoom.
 */

/** Markers at full strength over the whole sky, or the whole globe, in a view THINNING_FOV_DEG high: a few dozen in view. */
export const PROMINENT_COUNT = 350;
export const THINNING_FOV_DEG = 75;
/** A thinned point's strength against its own, and its size, CSS px. */
export const SPECK_STRENGTH = 0.3;
export const SPECK_SIZE_PX = 2.4;

const REFERENCE_TAN = Math.tan((THINNING_FOV_DEG * Math.PI) / 360);

/**
 * Per item, the half-angle tangent of the widest view in which it is a
 * full marker. `prominence`: one number per item, higher first. Equals are
 * shuffled, always the same way: a catalogue runs in order of position, and
 * taking the first of its equals would light up one side of the sky.
 */
export function markerTangents(prominence: ArrayLike<number>): Float32Array {
  const count = prominence.length;
  const order = Array.from({ length: count }, (_, i) => i);
  const shuffled = (i: number): number => Math.imul(i + 1, 0x9e3779b1) >>> 0;
  order.sort((a, b) => prominence[b] - prominence[a] || shuffled(a) - shuffled(b));
  const tangents = new Float32Array(count);
  order.forEach((item, rank) => {
    // The first PROMINENT_COUNT are markers in any view, however wide.
    tangents[item] = rank < PROMINENT_COUNT ? 1e6 : REFERENCE_TAN * Math.sqrt(PROMINENT_COUNT / (rank + 1));
  });
  return tangents;
}

/**
 * For a vertex shader: 1 for a point that is a full marker in this view, 0
 * for a speck, easing between. The view's half-angle comes out of the
 * projection, so a magnified window inside the view thins by its own zoom.
 */
export const THINNING_GLSL = `
  float markerShare(float markerTangent) {
    float ratio = markerTangent * projectionMatrix[1][1];
    return smoothstep(0.85, 1.1, ratio);
  }
`;
