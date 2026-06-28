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
uniform float uVolumeFactor;
uniform float uDomeRadius;
uniform float uMaxPressDepth;
uniform float uFieldYScale;

float bubbleEdgeRadius() {
  return uRadius * max(uDeformSmooth, 0.5);
}

void bubbleSegmentField(vec3 p, out float tAlong, out float lateralDist) {
  vec3 a = uPos0;
  vec3 b = uPos1;
  vec2 aXZ = a.xz;
  vec2 bXZ = b.xz;
  vec2 pXZ = p.xz;
  vec2 abXZ = bXZ - aXZ;
  float lenSqXZ = dot(abXZ, abXZ);
  float t = 0.0;
  if (lenSqXZ > 1.0e-6) {
    t = clamp(dot(pXZ - aXZ, abXZ) / lenSqXZ, 0.0, 1.0);
  }
  vec2 closestXZ = aXZ + abXZ * t;
  float distXZ = length(pXZ - closestXZ);

  vec3 ab = b - a;
  float lenSq = dot(ab, ab);
  float t3D = 0.0;
  if (lenSq > 1.0e-6) {
    t3D = clamp(dot(p - a, ab) / lenSq, 0.0, 1.0);
  }
  vec3 closest3D = a + ab * t3D;
  vec3 delta3D = p - closest3D;
  delta3D.y *= max(uFieldYScale, 0.001);
  float dist3D = length(delta3D);

  float localize = clamp(uFieldYScale, 0.0, 1.0);
  lateralDist = mix(distXZ, dist3D, localize);

  float segLen = sqrt(lenSqXZ);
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
  vec3 helperUp = abs(surfNormal.y) > 0.999
    ? vec3(1.0, 0.0, 0.0)
    : vec3(0.0, 1.0, 0.0);
  vec3 tangent = cross(surfNormal, helperUp);
  if (dot(tangent, tangent) < 0.0001) {
    tangent = cross(surfNormal, vec3(0.0, 0.0, 1.0));
  }
  return normalize(tangent);
}

float bubbleHeightFromBottom(float y) {
  return (y + uDomeRadius) / max(2.0 * uDomeRadius, 0.001);
}

float bubbleVolumeBulgeMask(float y, float influence) {
  float heightMask = smoothstep(0.02, 0.48, bubbleHeightFromBottom(y));
  float pressMask = influence * 0.88;
  return max(heightMask, pressMask);
}

vec3 bubblePressDeform(vec3 p, vec3 surfNormal, float influence) {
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

float bubbleVolumeBulgeFactor(vec3 p, float influence) {
  if (uPressDepth <= 0.0001 || uVolumeFactor <= 0.0001) return 0.0;

  float squash = influence * uPressDepth;
  float mask = bubbleVolumeBulgeMask(p.y, influence);
  float localBulge = squash * uVolumeFactor * mask;

  float globalWeight = clamp(uPressDepth / max(uMaxPressDepth, 0.001), 0.0, 1.0);
  float globalBulge = globalWeight * uVolumeFactor * 0.28 * mask;

  return localBulge + globalBulge;
}

vec3 deformBubbleVertex(vec3 p) {
  float infl = bubbleInfluence(p);
  vec3 baseNormal = normalize(p);
  vec3 pressed = bubblePressDeform(p, baseNormal, infl);
  float bulgeFactor = bubbleVolumeBulgeFactor(p, infl);
  pressed.xz *= (1.0 + bulgeFactor);
  return pressed;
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
  'uVolumeFactor',
  'uDomeRadius',
  'uMaxPressDepth',
  'uFieldYScale',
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

        vec3 p0 = deformBubbleVertex(position);
        vec3 p1 = deformBubbleVertex(position + tDir * eps);
        vec3 p2 = deformBubbleVertex(position + bDir * eps);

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
      vec3 transformed = deformBubbleVertex(position);
      `,
    );
}