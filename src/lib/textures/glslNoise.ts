/** Smooth random values, 0 to 1, without a pattern: `lumps(vec2)`. For use in shaders. */
export const LUMPS = /* glsl */ `
  // In whole numbers. The usual sine trick rounds differently from one side of a cell to the other on some
  // graphics cards, which shows as straight edges.
  float dice(vec2 cell) {
    uvec2 q = uvec2(ivec2(floor(cell))) * uvec2(1597334673u, 3812015801u);
    uint n = (q.x ^ q.y) * 1597334673u;
    n = (n ^ (n >> 15u)) * 2246822519u;
    return float((n ^ (n >> 13u)) >> 8u) / 16777216.0;
  }
  float lumps(vec2 at) {
    vec2 cell = floor(at), t = fract(at);
    t = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
    return mix(mix(dice(cell), dice(cell + vec2(1, 0)), t.x), mix(dice(cell + vec2(0, 1)), dice(cell + vec2(1, 1)), t.x), t.y);
  }
`;
