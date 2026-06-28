import * as THREE from 'three';
import { applyBubbleDeform, bindDeformUniforms } from './shaders/bubbleDeform.js';
import { applyBubbleFilmSurface } from './shaders/bubbleFilm.js';
import {
  createDomeThicknessMap,
  createDomeAoMap,
  createIridescenceThicknessMap,
  createRelaxedNormalMap,
  createSoftRoughnessMap,
} from './utils/bubbleMaps.js';
import { DEFAULT_PARAMS, linkedDamping } from './params/defaultParams.js';

const RADIUS = 2.4;
const APEX_CAP_RADIUS = RADIUS * 0.09;
const FAR_HIT_Y = 500;

export class Bubble {
  constructor(envMap = null, initialParams = DEFAULT_PARAMS) {
    this.group = new THREE.Group();
    this.params = structuredClone(initialParams);
    this.envMap = envMap;

    this.geometry = new THREE.SphereGeometry(
      RADIUS,
      128,
      64,
      0,
      Math.PI * 2,
      0,
      Math.PI / 2,
    );

    this.uniforms = {
      uPos0: { value: new THREE.Vector3(0, 999, 0) },
      uPos1: { value: new THREE.Vector3(0, 999, 0) },
      uPressDepth: { value: 0 },
      uRadius: { value: this.params.interaction.influenceRadius },
      uEpsilon: { value: 0.02 },
      uDeformSmooth: { value: this.params.interaction.deformSmooth },
      uPressRoughness: { value: this.params.interaction.pressRoughness },
      uPressShadeAmt: { value: this.params.interaction.pressShade },
      uPressTopShade: { value: this.params.interaction.pressTopShade ?? 0.38 },
      uFresnelEdge: { value: this.params.visual.fresnelEdge },
      uFresnelPower: { value: this.params.visual.fresnelPower },
      uIridescencePressMix: { value: this.params.interaction.iridescencePressMix },
      uRimLightDir: { value: new THREE.Vector3(0, 0.92, 0.35) },
      uMaxPressDepth: { value: this.params.interaction.maxPressDepth },
      uPressThicknessScale: { value: this.params.interaction.pressThicknessScale },
      uPressTransBoost: { value: this.params.interaction.pressTransBoost },
      uDepthPower: { value: this.params.interaction.depthPower },
      uRidgeHeight: { value: this.params.interaction.ridgeHeight },
      uWrinkleAmp: { value: this.params.interaction.wrinkleAmp },
      uWrinkleNormalAmp: { value: this.params.interaction.wrinkleNormalAmp ?? 0.075 },
      uNoiseAmp: { value: this.params.interaction.noiseAmp ?? 0.045 },
      uNoiseScale: { value: this.params.interaction.noiseScale ?? 1.6 },
      uRidgeNoise: { value: this.params.interaction.ridgeNoise ?? 0.28 },
      uWrinkleFreqT: { value: this.params.interaction.wrinkleFreqT ?? 12 },
      uWrinkleFreqD: { value: this.params.interaction.wrinkleFreqD ?? 22 },
      uVolumeFactor: { value: this.params.interaction.volumeFactor ?? 0.68 },
      uFieldYScale: { value: this.params.interaction.fieldYScale ?? 0 },
      uDomeRadius: { value: RADIUS },
      uWrinkleShade: { value: this.params.interaction.wrinkleShade ?? 0.42 },
      uWrinkleHighlight: { value: this.params.interaction.wrinkleHighlight ?? 0.14 },
      uRidgeSpecular: { value: this.params.interaction.ridgeSpecular },
    };

    this.spring = {
      depth: 0,
      velocity: 0,
      target: 0,
      stiffness: this.params.interaction.springStiffness,
      damping: this.params.interaction.damping,
      maxDepth: this.params.interaction.maxPressDepth,
    };

    this.thicknessMap = createDomeThicknessMap();
    this.aoMap = createDomeAoMap();
    this.iridescenceThicknessMap = createIridescenceThicknessMap();
    this.relaxedNormalMap = createRelaxedNormalMap();
    this.softRoughnessMap = createSoftRoughnessMap();

    this.material = this.createDomeMaterial();

    const bv = this.params.visual;
    this.baseMesh = new THREE.Mesh(
      new THREE.CircleGeometry(RADIUS * 1.04, 64),
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        metalness: 0,
        roughness: bv.roughness * 1.1,
        transmission: bv.transmission * 0.92,
        thickness: bv.thickness * 2,
        ior: bv.ior,
        clearcoat: bv.clearcoat * 0.5,
        clearcoatRoughness: bv.clearcoatRoughness,
        attenuationColor: new THREE.Color(bv.plasticColor),
        attenuationDistance: bv.attenuationDistance * 0.8,
        transparent: true,
        opacity: 1,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.baseMesh.rotation.x = -Math.PI / 2;
    this.baseMesh.position.y = -0.005;
    this.baseMesh.receiveShadow = true;

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;

    this.capMesh = new THREE.Mesh(
      new THREE.CircleGeometry(APEX_CAP_RADIUS, 32),
      this.material,
    );
    this.capMesh.rotation.x = -Math.PI / 2;
    this.capMesh.position.y = RADIUS;
    this.capMesh.castShadow = true;
    this.capMesh.receiveShadow = true;
    this.capMesh.frustumCulled = false;
    this.capMesh.renderOrder = 2;
    this.mesh.add(this.capMesh);

    this.hitMesh = new THREE.Mesh(
      this.geometry,
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );

    this.group.add(this.baseMesh);
    this.group.add(this.mesh);
    this.group.add(this.hitMesh);

    this.applyVisualParams(this.params.visual);
    this.applyInteractionParams(this.params.interaction);

    this.targetHitPos = new THREE.Vector3(0, 999, 0);
    this.isHovering = false;
  }

  bindDeformShader(shader) {
    applyBubbleDeform(shader);
    applyBubbleFilmSurface(shader);
    for (const [key, uniform] of Object.entries(this.uniforms)) {
      shader.uniforms[key] = uniform;
    }
  }

  createDomeMaterial() {
    const v = this.params.visual;
    const material = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0,
      roughness: v.roughness,
      transmission: v.transmission,
      thickness: v.thickness,
      thicknessMap: this.thicknessMap,
      ior: v.ior,
      attenuationColor: new THREE.Color(v.plasticColor),
      attenuationDistance: v.attenuationDistance,
      iridescence: v.iridescence,
      iridescenceIOR: 1.3,
      iridescenceThicknessRange: [v.iridescenceMin, v.iridescenceMax],
      iridescenceThicknessMap: v.iridescence > 0.01 ? this.iridescenceThicknessMap : null,
      aoMap: this.aoMap,
      aoMapIntensity: v.aoIntensity,
      clearcoat: v.clearcoat,
      clearcoatRoughness: v.clearcoatRoughness,
      specularIntensity: v.specularIntensity,
      normalMap: v.normalIntensity > 0.01 ? this.relaxedNormalMap : null,
      normalScale: new THREE.Vector2(v.normalIntensity, v.normalIntensity),
      roughnessMap: this.softRoughnessMap,
      envMap: this.envMap,
      envMapIntensity: v.envMapIntensity,
      transparent: true,
      opacity: 1.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    material.onBeforeCompile = (shader) => this.bindDeformShader(shader);
    material.customProgramCacheKey = () => 'bubble-deform-v19f-xz-field';

    const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depthMat.onBeforeCompile = (shader) => {
      applyBubbleDeform(shader);
      bindDeformUniforms(shader, this.uniforms);
    };
    depthMat.customProgramCacheKey = () => 'bubble-deform-depth-v19f-xz-field';
    material.customDepthMaterial = depthMat;

    return material;
  }

  applyVisualParams(visual) {
    const m = this.material;

    m.color.setHex(0xffffff);
    m.transmission = visual.transmission;
    m.ior = visual.ior;
    m.thickness = visual.thickness;
    m.attenuationColor.setHex(visual.plasticColor);
    m.attenuationDistance = visual.attenuationDistance;
    m.iridescence = visual.iridescence;
    m.iridescenceThicknessRange = [visual.iridescenceMin, visual.iridescenceMax];
    m.iridescenceThicknessMap = visual.iridescence > 0.01 ? this.iridescenceThicknessMap : null;
    m.clearcoat = visual.clearcoat;
    m.clearcoatRoughness = visual.clearcoatRoughness;
    m.roughness = visual.roughness;
    m.roughnessMap = this.softRoughnessMap;
    m.specularIntensity = visual.specularIntensity;

    if (visual.normalIntensity > 0.01) {
      m.normalMap = this.relaxedNormalMap;
      m.normalScale.set(visual.normalIntensity, visual.normalIntensity);
    } else {
      m.normalMap = null;
    }

    const flatY = THREE.MathUtils.mapLinear(visual.domeFlatten, 0.55, 1.0, 1.0, 0.55);
    if (this.mesh) this.mesh.scale.set(1, flatY, 1);
    if (this.hitMesh) this.hitMesh.scale.set(1, flatY, 1);

    if (visual.envMapIntensity > 0.001 && this.envMap) {
      m.envMap = this.envMap;
      m.envMapIntensity = visual.envMapIntensity;
    } else {
      m.envMap = null;
      m.envMapIntensity = 0;
    }

    m.aoMapIntensity = visual.aoIntensity;
    m.needsUpdate = true;

    this.uniforms.uFresnelEdge.value = visual.fresnelEdge;
    this.uniforms.uFresnelPower.value = visual.fresnelPower;

    const base = this.baseMesh?.material;
    if (base) {
      base.roughness = visual.roughness * 1.1;
      base.transmission = visual.transmission * 0.92;
      base.thickness = visual.thickness * 2;
      base.ior = visual.ior;
      base.clearcoat = visual.clearcoat * 0.5;
      base.clearcoatRoughness = visual.clearcoatRoughness;
      base.attenuationColor.setHex(visual.plasticColor);
      base.attenuationDistance = visual.attenuationDistance * 0.8;
      base.needsUpdate = true;
    }
  }

  setRimLightDir(worldPosition) {
    this.uniforms.uRimLightDir.value.copy(worldPosition).normalize();
  }

  applyInteractionParams(interaction) {
    this.spring.maxDepth = interaction.maxPressDepth;
    this.spring.stiffness = interaction.springStiffness;
    this.spring.damping = interaction.autoDamping
      ? linkedDamping(interaction.springStiffness)
      : interaction.damping;

    this.uniforms.uRadius.value = interaction.influenceRadius;
    this.uniforms.uDeformSmooth.value = interaction.deformSmooth;
    this.uniforms.uPressRoughness.value = interaction.pressRoughness;
    this.uniforms.uPressShadeAmt.value = interaction.pressShade;
    this.uniforms.uPressTopShade.value = interaction.pressTopShade ?? 0.38;
    this.uniforms.uIridescencePressMix.value = interaction.iridescencePressMix;
    this.uniforms.uMaxPressDepth.value = interaction.maxPressDepth;
    this.uniforms.uPressThicknessScale.value = interaction.pressThicknessScale;
    this.uniforms.uPressTransBoost.value = interaction.pressTransBoost;
    this.uniforms.uDepthPower.value = interaction.depthPower;
    this.uniforms.uRidgeHeight.value = interaction.ridgeHeight;
    this.uniforms.uWrinkleAmp.value = interaction.wrinkleAmp;
    this.uniforms.uWrinkleNormalAmp.value = interaction.wrinkleNormalAmp ?? 0.075;
    this.uniforms.uNoiseAmp.value = interaction.noiseAmp ?? 0.045;
    this.uniforms.uNoiseScale.value = interaction.noiseScale ?? 1.6;
    this.uniforms.uRidgeNoise.value = interaction.ridgeNoise ?? 0.28;
    this.uniforms.uWrinkleFreqT.value = interaction.wrinkleFreqT ?? 12;
    this.uniforms.uWrinkleFreqD.value = interaction.wrinkleFreqD ?? 22;
    this.uniforms.uVolumeFactor.value = interaction.volumeFactor ?? 0.68;
    this.uniforms.uFieldYScale.value = interaction.fieldYScale ?? 0;
    this.uniforms.uWrinkleShade.value = interaction.wrinkleShade ?? 0.42;
    this.uniforms.uWrinkleHighlight.value = interaction.wrinkleHighlight ?? 0.14;
    this.uniforms.uRidgeSpecular.value = interaction.ridgeSpecular;
  }

  setParam(category, key, value) {
    this.params[category][key] = value;

    if (category === 'visual') {
      this.applyVisualParams(this.params.visual);
    } else if (category === 'interaction') {
      if (key === 'springStiffness' && this.params.interaction.autoDamping) {
        this.params.interaction.damping = linkedDamping(value);
      }
      this.applyInteractionParams(this.params.interaction);
    }
  }

  getParams() {
    return this.params;
  }

  setHover(worldPoint) {
    this.isHovering = true;
    this.spring.target = this.spring.maxDepth;
    const local = worldPoint.clone();
    this.mesh.worldToLocal(local);
    this.targetHitPos.copy(local);
  }

  clearHover() {
    this.isHovering = false;
    this.spring.target = 0;
  }

  update(dt) {
    const { spring, uniforms } = this;
    const accel = (spring.target - spring.depth) * spring.stiffness
      - spring.velocity * spring.damping;
    spring.velocity += accel * dt;
    spring.depth += spring.velocity * dt;

    if (!this.isHovering && spring.target === 0) {
      if (Math.abs(spring.depth) < 0.0003 && Math.abs(spring.velocity) < 0.0003) {
        spring.depth = 0;
        spring.velocity = 0;
      }
    }

    if (this.isHovering) {
      const pos0 = uniforms.uPos0.value;
      const pos1 = uniforms.uPos1.value;
      if (pos0.y > FAR_HIT_Y) {
        pos0.copy(this.targetHitPos);
        pos1.copy(this.targetHitPos);
      } else {
        const headSpeed = this.params.interaction.hitFollowSpeed ?? 14;
        const trailSpeed = this.params.interaction.trailFollowSpeed ?? 7;
        const k0 = 1 - Math.exp(-headSpeed * dt);
        const k1 = 1 - Math.exp(-trailSpeed * dt);
        pos0.lerp(this.targetHitPos, k0);
        pos1.lerp(pos0, k1);
      }
    }

    uniforms.uPressDepth.value = Math.max(0, spring.depth);
  }

  getRaycastTarget() {
    return this.hitMesh;
  }

  getPressDepth() {
    return this.uniforms.uPressDepth.value;
  }
}