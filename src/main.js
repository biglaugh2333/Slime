import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { Bubble } from './Bubble.js';
import { createDebugPanel } from './ui/debugPanel.js';
import { createStudioEnvironment } from './utils/studioEnvironment.js';
import { loadParams } from './params/paramStorage.js';

RectAreaLightUniformsLib.init();

async function bootstrap() {
  const initialParams = await loadParams();

  const canvas = document.createElement('canvas');
  canvas.id = 'canvas';
  document.body.appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
  });
  renderer.debug.checkShaderErrors = true;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = initialParams.visual.exposure;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc5dceb);

  const studioEnv = createStudioEnvironment(renderer);
  scene.environment = studioEnv;

  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 2.5, 6.5);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.target.set(0, 1.5, 0);
  controls.maxPolarAngle = Math.PI * 0.52;
  controls.minDistance = 4;
  controls.maxDistance = 14;

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(18, 64),
    new THREE.MeshStandardMaterial({
      color: 0xb8cce0,
      roughness: 0.85,
      metalness: 0,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const rectTop = new THREE.RectAreaLight(0xffffff, initialParams.visual.rectTop, 5, 3.5);
  rectTop.position.set(0, 7, 2.5);
  rectTop.lookAt(0, 1.5, 0);
  scene.add(rectTop);

  const rectRim = new THREE.RectAreaLight(0xffffff, initialParams.visual.rectRim, 2.2, 5);
  rectRim.position.set(0, 3, -5.5);
  rectRim.lookAt(0, 1.5, 0);
  scene.add(rectRim);

  const fillLight = new THREE.DirectionalLight(0xd8e8f8, initialParams.visual.fillLight);
  fillLight.position.set(-5, 4, 3);
  scene.add(fillLight);

  const shadowLight = new THREE.DirectionalLight(0xffffff, initialParams.visual.shadowLight);
  shadowLight.position.set(2.5, 9, 5);
  shadowLight.castShadow = true;
  shadowLight.shadow.mapSize.set(2048, 2048);
  shadowLight.shadow.bias = -0.0003;
  scene.add(shadowLight);

  const ambientLight = new THREE.AmbientLight(0xe0ecf8, initialParams.visual.ambientLight);
  scene.add(ambientLight);

  const hemisphereLight = new THREE.HemisphereLight(
    0xf0f8ff,
    0xb0c4d8,
    initialParams.visual.hemisphereLight,
  );
  scene.add(hemisphereLight);

  const bubble = new Bubble(studioEnv, initialParams);
  scene.add(bubble.group);
  bubble.setRimLightDir(rectTop.position);

  function applyVisualParams(visual) {
    rectTop.intensity = visual.rectTop;
    rectRim.intensity = visual.rectRim;
    fillLight.intensity = visual.fillLight;
    shadowLight.intensity = visual.shadowLight;
    ambientLight.intensity = visual.ambientLight;
    hemisphereLight.intensity = visual.hemisphereLight;
    renderer.toneMappingExposure = visual.exposure;
    bubble.setRimLightDir(rectTop.position);
  }

  createDebugPanel({
    bubble,
    renderer,
    onVisualChange: applyVisualParams,
  });

  applyVisualParams(bubble.getParams().visual);

  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  let hovering = false;

  const debugEl = document.getElementById('debug');

  function updateMouse(event) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  window.addEventListener('pointermove', (e) => {
    updateMouse(e);
    hovering = true;
  });

  window.addEventListener('pointerleave', () => {
    hovering = false;
    bubble.clearHover();
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.033);

    if (hovering) {
      raycaster.setFromCamera(mouse, camera);
      const hits = raycaster.intersectObject(bubble.getRaycastTarget(), false);
      if (hits.length > 0) {
        bubble.setHover(hits[0].point);
      } else {
        bubble.clearHover();
      }
    }

    bubble.update(dt);

    if (debugEl) {
      debugEl.textContent = `按压深度: ${bubble.getPressDepth().toFixed(3)} | 悬停: ${bubble.isHovering ? '是' : '否'}`;
    }

    controls.update();
    renderer.render(scene, camera);
  }

  animate();
}

bootstrap().catch((err) => {
  console.error('[app] failed to start', err);
});