import * as THREE from 'three';

/**
 * 程序生成的簡化視覺素材（B）：不使用任何外部影像，因此沒有授權疑慮。
 * **全部是示意，不是科學資料**（見 visualStyle.ts）。
 */
function canvas2d(w: number, h: number): { readonly c: HTMLCanvasElement; readonly g: CanvasRenderingContext2D | null } {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, g: c.getContext('2d') };
}

function tex(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 行星表面：基本色＋柔和的色帶與斑塊（讓自轉可見）。 */
export function makeBodyTexture(color: string, seed: number): THREE.CanvasTexture {
  const { c, g } = canvas2d(256, 128);
  if (g) {
    g.fillStyle = color;
    g.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 40; i++) {
      const v = Math.sin(seed * 97 + i * 12.9898) * 43758.5453;
      const r = v - Math.floor(v);
      g.fillStyle = i % 2 ? `rgba(0,0,0,${0.05 + 0.1 * r})` : `rgba(255,255,255,${0.04 + 0.08 * r})`;
      g.fillRect(((r * 997) % 1) * 256, ((r * 331) % 1) * 128, 10 + r * 40, 4 + r * 10);
    }
  }
  return tex(c);
}

/** 太陽光暈：中心亮、向外淡出（加法混合）。 */
export function makeGlowTexture(): THREE.CanvasTexture {
  const { c, g } = canvas2d(128, 128);
  if (g) {
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,236,170,1)');
    grad.addColorStop(0.25, 'rgba(255,200,90,0.55)');
    grad.addColorStop(1, 'rgba(255,160,40,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  return tex(c);
}

/** 選取高亮環。 */
export function makeHighlightTexture(): THREE.CanvasTexture {
  const { c, g } = canvas2d(128, 128);
  if (g) {
    g.strokeStyle = '#ffb703';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(64, 64, 56, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = 'rgba(255,183,3,0.35)';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(64, 64, 56, 0, Math.PI * 2);
    g.stroke();
  }
  return tex(c);
}

/** 土星環（簡化）：沿半徑方向的明暗帶；環幾何的 UV.x 由內到外。 */
export function makeRingTexture(): THREE.CanvasTexture {
  const { c, g } = canvas2d(256, 4);
  if (g) {
    const grad = g.createLinearGradient(0, 0, 256, 0);
    grad.addColorStop(0, 'rgba(210,190,150,0.15)');
    grad.addColorStop(0.2, 'rgba(225,205,160,0.85)');
    grad.addColorStop(0.45, 'rgba(200,180,140,0.55)');
    grad.addColorStop(0.5, 'rgba(0,0,0,0.05)');
    grad.addColorStop(0.55, 'rgba(225,205,160,0.8)');
    grad.addColorStop(0.9, 'rgba(210,190,150,0.45)');
    grad.addColorStop(1, 'rgba(210,190,150,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 4);
  }
  return tex(c);
}

/** 示意星空（隨機點，**不是真實星表**；真實恆星背景為 Phase 2）。 */
export function makeStarField(count = 3000, radiusUnits = 5e5): THREE.Points {
  let s = 12345;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const u = rnd() * 2 - 1;
    const t = rnd() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u);
    pos[i * 3] = Math.cos(t) * r * radiusUnits;
    pos[i * 3 + 1] = u * radiusUnits;
    pos[i * 3 + 2] = Math.sin(t) * r * radiusUnits;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  // Batch M3：原本是 1.3 px 的方形點且全部等亮。改用圓形柔邊點狀貼圖＋逐星亮度與色溫
  // （亮星少、暗星多的冪次分布；仍為示意隨機星，不是真實星表）。位置的亂數序列不變。
  const col = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const b = 0.16 + 0.84 * Math.pow(rnd(), 4);
    const warm = rnd();
    col[i * 3] = b * (0.72 + 0.28 * warm);
    col[i * 3 + 1] = b * 0.82;
    col[i * 3 + 2] = b * (1 - 0.3 * warm);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const { c, g } = canvas2d(16, 16);
  if (g) {
    const grad = g.createRadialGradient(8, 8, 0, 8, 8, 8);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.3, 'rgba(255,255,255,0.75)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 16, 16);
  }
  const mat = new THREE.PointsMaterial({ map: tex(c), vertexColors: true, size: 3, sizeAttenuation: false, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}
