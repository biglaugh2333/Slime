import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/**
 * Bake a PMREM env map that includes saturated color panels.
 * Reflections come from envMap only — no nearby geometry for transmission to sample.
 */
export function createBubbleEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new RoomEnvironment();

  const panelGeo = new THREE.PlaneGeometry(5, 3.5);
  const panels = [
    { pos: [-14, 3, -6], rot: [0, Math.PI * 0.15, 0], color: 0xff3355 },
    { pos: [15, 4, -5], rot: [0, -Math.PI * 0.2, 0], color: 0x2288ff },
    { pos: [-12, 5, 10], rot: [0, Math.PI * 0.55, 0], color: 0xffbb22 },
    { pos: [13, 3.5, 9], rot: [0, -Math.PI * 0.45, 0], color: 0x33dd88 },
    { pos: [0, 6, -16], rot: [0.1, 0, 0], color: 0xaa55ff },
    { pos: [-16, 2.5, 2], rot: [0, Math.PI * 0.85, 0], color: 0xff6688 },
    { pos: [16, 3, 1], rot: [0, -Math.PI * 0.75, 0], color: 0x55ccff },
    { pos: [8, 8, -12], rot: [-0.35, -0.4, 0], color: 0xff9944 },
    { pos: [-9, 7, -11], rot: [-0.25, 0.5, 0], color: 0x66ffcc },
  ];

  for (const { pos, rot, color } of panels) {
    const mesh = new THREE.Mesh(
      panelGeo,
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.35,
        metalness: 0.15,
        emissive: color,
        emissiveIntensity: 0.25,
        side: THREE.DoubleSide,
      }),
    );
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    envScene.add(mesh);
  }

  const envLight = new THREE.DirectionalLight(0xffffff, 2.5);
  envLight.position.set(5, 12, 8);
  envScene.add(envLight);
  envScene.add(new THREE.AmbientLight(0x8899bb, 0.6));

  const texture = pmrem.fromScene(envScene, 0.04).texture;
  pmrem.dispose();

  return texture;
}