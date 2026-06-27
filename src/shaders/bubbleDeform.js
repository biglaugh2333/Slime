export const DEFORM_GLSL = /* glsl */ `
uniform vec3 uPos0;
uniform vec3 uPos1;
uniform float uPressDepth;
uniform float uRadius;
uniform float uEpsilon;
uniform float uDeformSmooth;
uniform float uDepthPower;
uniform float uRidgeHeight;
uniform float uWrinkleAmp;
uniform float uWrinkleNormalAmp;
uniform float uNoiseAmp;
uniform float uNoiseScale;
uniform float uRidgeNoise;
uniform float uWrinkleFreqT;
uniform float uWrinkleFreqD;

float bubbleEdgeRadius() {
  return uRadius * max(uDeformSmooth, 0.5);
}

void bubbleSegmentField(vec3 p, out float tAlong, out float lateralDist) {
  vec2 a = uPos0.xz;
  vec2 b = uPos1.xz;
  vec2 pt = p.xz;
  vec2 ab = b - a;
  float lenSq = dot(ab, ab);
  float t = 0.0;
  if (lenSq > 1.0e-6) {
    t = clamp(dot(pt - a, ab) / lenSq, 0.0, 1.0);
  }
  vec2 closest = a + ab * t;
  lateralDist = length(pt - closest);
  float segLen = sqrt(lenSq);
  float edge = bubbleEdgeRadius();
  tAlong = t * segLen / max(edge, 0.001);
}

float bubbleInfluence(vec3 p) {
  if (uPressDepth <= 0.0001) return 0.0;
  float tAlong;
  float lateralDist;
  bubbleSegmentField(p, tAlong, lateralDist);
  float edge = bubbleEdgeRadius();
  float infl = 1.0 - smoothstep(0.0, edge, lateralDist);
  return pow(infl, uDepthPower);
}

float bubbleHash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float bubbleFilmNoise(vec2 xz) {
  vec2 uv = xz * uNoiseScale;
  vec2 i = floor(uv);
  vec2 f = fract(uv);
  f = f * f * (3.0 - 2.0 * f);

  float a = bubbleHash2(i);
  float b = bubbleHash2(i + vec2(1.0, 0.0));
  float c = bubbleHash2(i + vec2(0.0, 1.0));
  float d = bubbleHash2(i + vec2(1.0, 1.0));

  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y) * 2.0 - 1.0;
}

float bubbleRidge(vec3 p) {
  if (uPressDepth <= 0.0001) return 0.0;
  float tAlong;
  float lateralDist;
  bubbleSegmentField(p, tAlong, lateralDist);
  float edge = bubbleEdgeRadius();
  float t = lateralDist / edge;
  float band = exp(-pow((t - 0.68) / 0.1, 2.0));
  float base = band * smoothstep(1.05, 0.3, t);
  float n = bubbleFilmNoise(p.xz * 1.25);
  return base * (1.0 + n * uRidgeNoise);
}

float bubbleWrinklePhase(vec3 p) {
  float tAlong;
  float lateralDist;
  bubbleSegmentField(p, tAlong, lateralDist);
  float edge = bubbleEdgeRadius();
  float dNorm = lateralDist / max(edge, 0.001);
  float sinWave = sin(tAlong * uWrinkleFreqT + dNorm * uWrinkleFreqD);
  float n = bubbleFilmNoise(p.xz);
  return sinWave + n * 0.55;
}

vec3 bubbleSurfaceTangent(vec3 surfNormal) {
  vec3 tangent = normalize(cross(surfNormal, vec3(0.0, 1.0, 0.0)));
  if (dot(tangent, tangent) < 0.0001) {
    tangent = normalize(cross(surfNormal, vec3(1.0, 0.0, 0.0)));
  }
  return tangent;
}

vec3 bubbleDeform(vec3 p, vec3 surfNormal, float influence) {
  float ridge = bubbleRidge(p);
  float dent = influence * uPressDepth;
  float bulge = ridge * uPressDepth * uRidgeHeight;

  vec3 tangent = bubbleSurfaceTangent(surfNormal);
  float wrinklePhase = bubbleWrinklePhase(p);
  float wrinkle = wrinklePhase * uWrinkleAmp * ridge * uPressDepth;
  float wrinkleRelief = wrinklePhase * uWrinkleNormalAmp * ridge * uPressDepth;

  float n = bubbleFilmNoise(p.xz);
  float noiseMask = ridge + influence * 0.45;
  float noiseBump = n * uNoiseAmp * noiseMask * uPressDepth;

  return p - surfNormal * dent + surfNormal * bulge
    + tangent * wrinkle + surfNormal * (wrinkleRelief + noiseBump);
}
`;

const DEFORM_UNIFORMS = [
  'uPos0',
  'uPos1',
  'uPressDepth',
  'uRadius',
  'uEpsilon',
  'uDeformSmooth',
  'uDepthPower',
  'uRidgeHeight',
  'uWrinkleAmp',
  'uWrinkleNormalAmp',
  'uNoiseAmp',
  'uNoiseScale',
  'uRidgeNoise',
  'uWrinkleFreqT',
  'uWrinkleFreqD',
];

export function bindDeformUniforms(shader, uniforms) {
  for (const key of DEFORM_UNIFORMS) {
    if (uniforms[key]) {
      shader.uniforms[key] = uniforms[key];
    }
  }
}

export function applyBubbleDeform(shader) {
  shader.vertexShader = shader.vertexShader
    .replace(`#include <common>`, `#include <common>\n${DEFORM_GLSL}`)
    .replace(
      `#include <beginnormal_vertex>`,
      /* glsl */ `
      vec3 objectNormal = vec3(normal.x, normal.y, normal.z);

      if (uPressDepth > 0.0001) {
        float eps = uEpsilon;
        vec3 tDir = bubbleSurfaceTangent(objectNormal);
        vec3 bDir = cross(objectNormal, tDir);

        float i0 = bubbleInfluence(position);
        float i1 = bubbleInfluence(position + tDir * eps);
        float i2 = bubbleInfluence(position + bDir * eps);

        vec3 n0 = objectNormal;
        vec3 n1 = normalize(position + tDir * eps);
        vec3 n2 = normalize(position + bDir * eps);

        vec3 p0 = bubbleDeform(position, n0, i0);
        vec3 p1 = bubbleDeform(position + tDir * eps, n1, i1);
        vec3 p2 = bubbleDeform(position + bDir * eps, n2, i2);

        vec3 deformedNormal = cross(p1 - p0, p2 - p0);
        if (dot(deformedNormal, deformedNormal) > 0.0001) {
          objectNormal = normalize(deformedNormal);
        }
      }
      `,
    )
    .replace(
      `#include <begin_vertex>`,
      /* glsl */ `
      float bubbleInfl = bubbleInfluence(position);
      vec3 surfN = normalize(vec3(normal.x, normal.y, normal.z));
      vec3 transformed = bubbleDeform(position, surfN, bubbleInfl);
      `,
    );
}