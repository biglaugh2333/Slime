import * as THREE from 'three';

function radialCanvas(size, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size * 0.5;
  const cy = size * 0.5;
  const maxR = size * 0.48;
  paint(ctx, cx, cy, maxR, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/** Soft radial thickness — weak volume, not glass droplet */
export function createDomeThicknessMap(size = 512) {
  return radialCanvas(size, (ctx, cx, cy, maxR) => {
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR);
    grad.addColorStop(0.0, '#505050');
    grad.addColorStop(0.45, '#707070');
    grad.addColorStop(0.8, '#989898');
    grad.addColorStop(1.0, '#b8b8b8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 600; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * maxR;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      const w = 0.5 + Math.random() * 2;
      ctx.fillStyle = `rgba(255,255,255,${0.02 + Math.random() * 0.05})`;
      ctx.fillRect(x, y, w, w);
    }
  });
}

/** Gentle edge AO — avoid heavy dome volume */
export function createDomeAoMap(size = 512) {
  return radialCanvas(size, (ctx, cx, cy, maxR) => {
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR);
    grad.addColorStop(0.0, '#ffffff');
    grad.addColorStop(0.6, '#e8e8e8');
    grad.addColorStop(0.9, '#a0a0a0');
    grad.addColorStop(1.0, '#707070');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  });
}

/** Spatial variation for thin-film interference color */
export function createIridescenceThicknessMap(size = 512) {
  return radialCanvas(size, (ctx, cx, cy, maxR, size) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        const dx = x - cx;
        const dy = y - cy;
        const r = Math.hypot(dx, dy) / maxR;
        const n = Math.sin(x * 0.08) * Math.cos(y * 0.07) * 0.08
          + Math.sin(r * 14) * 0.06;
        const v = Math.floor((0.52 + n * 0.35) * 255);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 4, 4);
      }
    }
  });
}

/** Ishan Verma: low-strength Perlin-like relax wrinkles (~0.03) */
export function createRelaxedNormalMap(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (Math.sin(x * 0.09 + y * 0.06) + Math.sin(x * 0.21 - y * 0.14)) * 0.12;
      const ny = (Math.cos(x * 0.11 - y * 0.08) + Math.cos(x * 0.19 + y * 0.16)) * 0.12;
      const i = (y * size + x) * 4;
      data[i] = Math.floor((nx * 0.5 + 0.5) * 255);
      data[i + 1] = Math.floor((ny * 0.5 + 0.5) * 255);
      data[i + 2] = 255;
      data[i + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

/** Break up continuous specular highlights (Ishan scratches / fibrous noise) */
export function createSoftRoughnessMap(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#c8c8c8';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 400; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const len = 3 + Math.random() * 10;
    const a = Math.random() * Math.PI * 2;
    ctx.strokeStyle = `rgba(255,255,255,${0.03 + Math.random() * 0.06})`;
    ctx.lineWidth = 0.3 + Math.random() * 0.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

/** Micro wrinkles to break up uniform env reflections */
export function createFilmNormalMap(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = Math.sin(x * 0.31 + y * 0.17) * 0.5
        + Math.sin(x * 0.73 - y * 0.41) * 0.3
        + (Math.random() - 0.5) * 0.08;
      const ny = Math.cos(x * 0.27 - y * 0.23) * 0.5
        + Math.cos(x * 0.61 + y * 0.53) * 0.3
        + (Math.random() - 0.5) * 0.08;
      const i = (y * size + x) * 4;
      data[i] = Math.floor((nx * 0.5 + 0.5) * 255);
      data[i + 1] = Math.floor((ny * 0.5 + 0.5) * 255);
      data[i + 2] = 255;
      data[i + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}