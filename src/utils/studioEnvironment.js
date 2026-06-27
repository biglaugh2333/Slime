import * as THREE from 'three';

/**
 * High-contrast studio PMREM: dark surround + bright softbox panels.
 * Low envMapIntensity gives subtle plastic reflections without room clutter.
 */
export function createStudioEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x080810);

  const softboxGeo = new THREE.PlaneGeometry(1, 1);
  const boxes = [
    { pos: [0, 5, 4], rot: [-0.55, 0, 0], scale: [5, 3.5, 1], color: 0xffffff, intensity: 1 },
    { pos: [4, 4, 2], rot: [0, -0.75, 0], scale: [3, 2.5, 1], color: 0xfff8f0, intensity: 0.7 },
    { pos: [-4.5, 3.5, 1], rot: [0, 0.8, 0], scale: [2.5, 2, 1], color: 0xf0f4ff, intensity: 0.45 },
    { pos: [0, 2, -6], rot: [0, 0, 0], scale: [2, 4, 1], color: 0xffffff, intensity: 0.55 },
    { pos: [0, -4, 0], rot: [Math.PI / 2, 0, 0], scale: [12, 12, 1], color: 0x101018, intensity: 0.05 },
  ];

  for (const b of boxes) {
    const mesh = new THREE.Mesh(
      softboxGeo,
      new THREE.MeshBasicMaterial({
        color: b.color,
        side: THREE.DoubleSide,
      }),
    );
    mesh.position.set(...b.pos);
    mesh.rotation.set(...b.rot);
    mesh.scale.set(...b.scale);
    mesh.material.color.multiplyScalar(b.intensity);
    scene.add(mesh);
  }

  scene.add(new THREE.AmbientLight(0x1a1a28, 0.15));

  const texture = pmrem.fromScene(scene, 0.04).texture;
  pmrem.dispose();
  return texture;
}