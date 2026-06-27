const FILM_PARS_VERTEX = /* glsl */ `
uniform float uMaxPressDepth;
varying float vBubbleInfl;
varying float vBubbleRidge;
varying float vWrinkleCreases;
varying float vDentDepth;
`;

const FILM_PARS_FRAGMENT = /* glsl */ `
varying float vBubbleInfl;
varying float vBubbleRidge;
varying float vWrinkleCreases;
varying float vDentDepth;
uniform float uPressDepth;
uniform float uPressRoughness;
uniform float uPressShadeAmt;
uniform float uFresnelEdge;
uniform float uFresnelPower;
uniform float uIridescencePressMix;
uniform vec3 uRimLightDir;
uniform float uMaxPressDepth;
uniform float uPressThicknessScale;
uniform float uPressTransBoost;
uniform float uRidgeSpecular;
uniform float uWrinkleShade;
uniform float uWrinkleHighlight;
uniform float uPressTopShade;
`;

export function applyBubbleFilmSurface(shader) {
  shader.vertexShader = shader.vertexShader
    .replace(`#include <common>`, `#include <common>\n${FILM_PARS_VERTEX}`)
    .replace(
      `vec3 transformed = bubbleDeform(position, surfN, bubbleInfl);`,
      /* glsl */ `
      vec3 transformed = bubbleDeform(position, surfN, bubbleInfl);
      vBubbleInfl = bubbleInfl;
      vBubbleRidge = bubbleRidge(position);
      vDentDepth = bubbleInfl * uPressDepth / max(uMaxPressDepth, 0.001);
      vWrinkleCreases = bubbleWrinklePhase(position) * vBubbleRidge;
      `,
    );

  if (!shader.vertexShader.includes('vBubbleRidge = bubbleRidge')) {
    shader.vertexShader = shader.vertexShader.replace(
      `#include <begin_vertex>`,
      /* glsl */ `
      float bubbleInfl = bubbleInfluence(position);
      vBubbleRidge = bubbleRidge(position);
      vDentDepth = 0.0;
      vWrinkleCreases = 0.0;
      `,
    );
  }

  const pressAmt = 'clamp(vDentDepth, 0.0, 1.0)';
  const pressFactor = 'clamp(uPressDepth / max(uMaxPressDepth, 0.001), 0.0, 1.0)';

  shader.fragmentShader = shader.fragmentShader
    .replace(`#include <common>`, `#include <common>\n${FILM_PARS_FRAGMENT}`)
    .replace(
      `#include <roughnessmap_fragment>`,
      /* glsl */ `
      #include <roughnessmap_fragment>
      roughnessFactor += ${pressAmt} * uPressRoughness * 3.5;
      roughnessFactor += vBubbleInfl * uPressDepth * uPressRoughness * 0.35;
      roughnessFactor -= vBubbleRidge * ${pressFactor} * 0.05;
      roughnessFactor = clamp(roughnessFactor, 0.01, 0.48);
      `,
    )
    .replace(
      `#include <lights_physical_fragment>`,
      /* glsl */ `
      #include <lights_physical_fragment>
      #ifdef USE_IRIDESCENCE
        material.iridescenceThickness *= mix(
          1.0,
          1.0 - uIridescencePressMix,
          vBubbleInfl * uPressDepth
        );
      #endif
      `,
    )
    .replace(
      '\tmaterial.transmission = transmission;',
      /* glsl */ `
	material.transmission = max(0.0, transmission - ${pressAmt} * 0.018 + ${pressAmt} * uPressTransBoost);
      `,
    )
    .replace(
      '\tmaterial.thickness = thickness;',
      /* glsl */ `
	material.thickness = thickness * mix(1.0, uPressThicknessScale, ${pressAmt});
      `,
    )
    .replace(
      '\tmaterial.thickness *= texture2D( thicknessMap, vThicknessMapUv ).g;',
      /* glsl */ `
	material.thickness *= texture2D( thicknessMap, vThicknessMapUv ).g;
	material.thickness *= mix(1.0, uPressThicknessScale, ${pressAmt});
      `,
    )
    .replace(
      `#include <opaque_fragment>`,
      /* glsl */ `
      {
        vec3 viewDir = normalize(vViewPosition);
        float ndv = abs(dot(viewDir, normal));
        float topDown = pow(ndv, 1.15);
        float edge = pow(1.0 - ndv, uFresnelPower);
        vec3 L = normalize(uRimLightDir);
        float facing = max(dot(normal, L), 0.0);

        outgoingLight += vec3(0.94, 0.97, 1.0) * edge * facing * uFresnelEdge;

        float ridgeGlow = vBubbleRidge * uRidgeSpecular * facing * ${pressFactor} * mix(1.0, 0.35, topDown);
        outgoingLight += vec3(1.0, 1.0, 1.0) * ridgeGlow * 1.25;

        float ridgeMask = max(vBubbleRidge, vBubbleInfl * 0.5) * ${pressFactor};
        float valley = max(0.0, -vWrinkleCreases);
        float peak = max(0.0, vWrinkleCreases);
        float creaseDark = valley * ridgeMask * uWrinkleShade * mix(0.25, 1.0, topDown);
        float creaseBright = peak * ridgeMask * uWrinkleHighlight * mix(0.15, 0.72, topDown);
        outgoingLight *= 1.0 - creaseDark;
        outgoingLight += vec3(0.82, 0.85, 0.9) * creaseBright;

        float dentAmt = ${pressAmt};
        float bowlShade = dentAmt * mix(uPressShadeAmt, uPressTopShade, topDown);
        outgoingLight *= 1.0 - bowlShade;

        float bowlRim = vBubbleRidge * dentAmt * mix(0.08, 0.24, topDown);
        outgoingLight += vec3(0.86, 0.9, 0.96) * bowlRim;

        float transLift = dentAmt * uPressTransBoost * topDown * 2.0;
        outgoingLight *= 1.0 - transLift;
      }

      #include <opaque_fragment>
      `,
    );
}