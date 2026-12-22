/**
 * Spherical harmonic synthesis of a magnetic field from Schmidt semi-
 * normalised Gauss coefficients: the one piece of arithmetic behind the
 * World Magnetic Model and the models of the other planets' fields.
 */

/**
 * Writes north, east and down (the coefficients' unit) into `out` at
 * `ratio` = reference radius / radius, planetocentric latitude with sine
 * `t` and cosine `u`, and east longitude `lon` radians. `g` and `h` are laid
 * out by n * (degree + 1) + m.
 */
export type Synthesis = (ratio: number, t: number, u: number, lon: number, g: Float64Array, h: Float64Array, out: Float64Array) => void;

/** A synthesis up to `degree`. It keeps its own scratch space, so a call allocates nothing. */
export function createSynthesis(degree: number): Synthesis {
  const stride = degree + 1;
  // Legendre recurrence factors, fixed per (n, m).
  const sectoral = new Float64Array(stride); // P(n,n) from P(n-1,n-1)
  const recurA = new Float64Array(stride * stride); // weight on P(n-1,m)
  const recurB = new Float64Array(stride * stride); // weight on P(n-2,m)
  for (let n = 2; n <= degree; n++) sectoral[n] = Math.sqrt((2 * n - 1) / (2 * n));
  for (let n = 1; n <= degree; n++) {
    for (let m = 0; m < n; m++) {
      const norm = Math.sqrt(n * n - m * m);
      recurA[n * stride + m] = (2 * n - 1) / norm;
      recurB[n * stride + m] = Math.sqrt((n - 1) * (n - 1) - m * m) / norm;
    }
  }
  const P = new Float64Array(stride * stride);
  const DP = new Float64Array(stride * stride);
  const cosM = new Float64Array(stride);
  const sinM = new Float64Array(stride);

  return (ratio, t, u, lon, g, h, out) => {
    // Legendre functions P(n,m)(cos theta) and their theta derivatives.
    P[0] = 1;
    DP[0] = 0;
    P[stride + 1] = u;
    DP[stride + 1] = t;
    for (let n = 2; n <= degree; n++) {
      const prev = (n - 1) * stride + (n - 1);
      P[n * stride + n] = sectoral[n] * u * P[prev];
      DP[n * stride + n] = sectoral[n] * (t * P[prev] + u * DP[prev]);
    }
    for (let n = 1; n <= degree; n++) {
      for (let m = 0; m < n; m++) {
        const i = n * stride + m;
        const a = recurA[i];
        const b = recurB[i];
        const p1 = P[i - stride];
        const dp1 = DP[i - stride];
        const p2 = n >= 2 ? P[i - 2 * stride] : 0;
        const dp2 = n >= 2 ? DP[i - 2 * stride] : 0;
        P[i] = a * t * p1 - b * p2;
        DP[i] = a * (t * dp1 - u * p1) - b * dp2;
      }
    }
    for (let m = 0; m <= degree; m++) {
      cosM[m] = Math.cos(m * lon);
      sinM[m] = Math.sin(m * lon);
    }

    let north = 0;
    let east = 0;
    let down = 0;
    let radial = ratio * ratio;
    for (let n = 1; n <= degree; n++) {
      radial *= ratio; // (a/r)^(n+2)
      for (let m = 0; m <= n; m++) {
        const i = n * stride + m;
        const cosTerm = g[i] * cosM[m] + h[i] * sinM[m];
        // d/dlatitude = -d/dtheta, so north takes +dP/dtheta.
        north += radial * cosTerm * DP[i];
        east += radial * m * (g[i] * sinM[m] - h[i] * cosM[m]) * P[i];
        down -= (n + 1) * radial * cosTerm * P[i];
      }
    }
    out[0] = north;
    // On the axis itself east has no direction; a hair off it, the limit is finite.
    out[1] = east / Math.max(u, 1e-9);
    out[2] = down;
  };
}

/** North, east and down at sine `t` and cosine `u` of latitude and longitude `lon` radians, turned into the body's own axes. */
export function northEastDownToAxes(t: number, u: number, lon: number, ned: Float64Array, out: Float64Array | number[]): void {
  const cosLon = Math.cos(lon);
  const sinLon = Math.sin(lon);
  // North is (-t cosLon, -t sinLon, u), east (-sinLon, cosLon, 0), down (-u cosLon, -u sinLon, -t).
  out[0] = -t * cosLon * ned[0] - sinLon * ned[1] - u * cosLon * ned[2];
  out[1] = -t * sinLon * ned[0] + cosLon * ned[1] - u * sinLon * ned[2];
  out[2] = u * ned[0] - t * ned[2];
}
