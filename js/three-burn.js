// Three.js 燃烧场景：所有特效围绕元宝
// - 元宝溶解（噪声边缘 + 焦黑发光带）
// - 灰烬粒子（围绕元宝，可见）
// - Bloom 后期（发光带辉光）
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FIRE_FIELD_DOMAIN = {
  minX: -0.28,
  minY: -0.30,
  maxX: 1.28,
  maxY: 1.50
};

// 火焰（围绕元宝完整外轮廓燃烧，整体仍保持向上流动）
const FIRE_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uFireField; // R: 到元宝的距离，G: 元宝内部遮罩
uniform sampler2D uNoise;
uniform float uTime;
uniform float uProgress;
uniform vec4 uFieldDomain;    // minX, minY, maxX, maxY（元宝 UV 空间）

void main() {
  vec4 field = texture2D(uFireField, vUv);
  float exterior = 1.0 - smoothstep(0.08, 0.72, field.g);
  float distanceFromPaper = field.r;
  if (exterior < 0.02 || distanceFromPaper > 0.995) discard;

  vec2 paperUv = mix(uFieldDomain.xy, uFieldDomain.zw, vUv);
  vec2 flowUv = vec2(paperUv.x * 4.0, paperUv.y * 3.6 - uTime * 0.42);
  float softNoise = texture2D(uNoise, flowUv * 0.48 + vec2(1.8, -uTime * 0.10)).r;
  float coarse = texture2D(uNoise, flowUv).r;
  float detail = texture2D(uNoise, flowUv * 2.05 + vec2(3.7, -uTime * 0.22)).r;
  float sharpNoise = coarse * 0.68 + detail * 0.32;
  float noiseValue = mix(softNoise, sharpNoise, smoothstep(0.12, 0.48, distanceFromPaper));

  // 距离场让火焰覆盖元宝的上、下、左、右轮廓；噪声仍沿 y 轴缓慢上升。
  float tongue = smoothstep(
    0.30 + distanceFromPaper * 0.46,
    0.70 + distanceFromPaper * 0.16,
    noiseValue + (1.0 - distanceFromPaper) * 0.17
  );
  float baseGlow = (1.0 - smoothstep(0.08, 0.38, distanceFromPaper)) * (0.18 + softNoise * 0.40);
  float contactFeather = smoothstep(0.015, 0.13, distanceFromPaper);
  float outerFade = 1.0 - smoothstep(0.58, 1.0, distanceFromPaper);
  float intensity = max(tongue, baseGlow) * contactFeather * outerFade * exterior;
  intensity *= smoothstep(0.0, 0.15, uProgress) * (1.0 - smoothstep(0.84, 1.0, uProgress));

  vec3 hot = vec3(1.0, 0.58, 0.16);
  vec3 ember = vec3(1.0, 0.18, 0.025);
  vec3 fireCol = mix(hot, ember, smoothstep(0.10, 0.82, distanceFromPaper));
  float alpha = intensity * 0.74;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(fireCol * 1.38, alpha);
}
`;

// 烟雾（紧贴元宝上方，沿元宝轮廓）
const SMOKE_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uContour;
uniform sampler2D uNoise;
uniform float uTime;
uniform float uProgress;
uniform float uPlaneToPaperX;
uniform float uPlaneToPaperY;
uniform float uRise;

void main() {
  vec2 uv = vUv;
  float paperX = (uv.x - 0.5) * uPlaneToPaperX + 0.5;
  if (paperX < 0.0 || paperX > 1.0) discard;

  float paperY = uv.y * uPlaneToPaperY;
  vec2 firstContour = texture2D(uContour, vec2(paperX, 0.5)).rg;
  if (firstContour.g < 0.5) discard;

  // 随高度产生横向漂移，再回查烟雾真正起源的轮廓列。
  float firstHeight = clamp((paperY - firstContour.r) / uRise, 0.0, 1.0);
  float drift = (sin(uTime * 0.34 + firstHeight * 5.2) + sin(uTime * 0.17 + firstHeight * 9.0) * 0.5)
    * firstHeight * 0.075;
  float sourceX = paperX - drift;
  if (sourceX < 0.0 || sourceX > 1.0) discard;

  vec2 contour = texture2D(uContour, vec2(sourceX, 0.5)).rg;
  if (contour.g < 0.5) discard;

  float aboveContour = paperY - contour.r;
  if (aboveContour < 0.0 || aboveContour > uRise) discard;
  float height = aboveContour / uRise;

  vec2 smokeUv = vec2(sourceX * 3.0 + uTime * 0.045, height * 2.8 - uTime * 0.20);
  float coarse = texture2D(uNoise, smokeUv).r;
  float detail = texture2D(uNoise, smokeUv * 2.25 + vec2(4.1, -uTime * 0.12)).r;
  float cloud = coarse * 0.72 + detail * 0.28;
  float density = smoothstep(0.42, 0.66, cloud + (1.0 - height) * 0.08);
  float verticalFade = smoothstep(0.0, 0.055, height) * (1.0 - smoothstep(0.68, 1.0, height));
  float progressFade = smoothstep(0.05, 0.28, uProgress) * (1.0 - smoothstep(0.88, 1.0, uProgress) * 0.78);
  float smokeAlpha = density * verticalFade * progressFade * 0.27;
  if (smokeAlpha < 0.01) discard;
  vec3 smokeCol = mix(vec3(0.20, 0.18, 0.17), vec3(0.34, 0.32, 0.30), height);
  gl_FragColor = vec4(smokeCol, smokeAlpha);
}
`;

// 元宝溶解：边缘焦黑 + 发光带（这就是火焰感，紧贴元宝）
const PAPER_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform sampler2D uNoise;
uniform float uProgress;
uniform float uEdgeWidth;
uniform float uTime;

void main() {
  vec4 src = texture2D(uTex, vUv);
  float n = texture2D(uNoise, vUv).r;
  float threshold = uProgress;

  if (src.a < 0.06) discard;

  if (n > threshold) {
    gl_FragColor = src;
  } else if (n > threshold - uEdgeWidth) {
    float t = (n - (threshold - uEdgeWidth)) / uEdgeWidth;
    // 发光带随时间脉动（火焰摇曳）
    float flicker = 0.6 + 0.4 * sin(uTime * 9.0 + n * 40.0);
    vec3 glow = vec3(1.0, 0.45, 0.1) * pow(t, 1.3) * 2.2 * flicker;
    gl_FragColor = vec4(vec3(0.08,0.05,0.03) + glow, mix(0.85, 1.0, t));
  } else {
    discard;
  }
}
`;

export function startThreeBurn(container, imgUrl, noiseCanvas, duration, onDone) {
  const W = container.clientWidth;
  const H = container.clientHeight;
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-W/2, W/2, H/2, -H/2, 0, 1000);
  camera.position.z = 100;

  // 透明 Canvas 使用预乘 alpha，避免浏览器合成时再次压暗半透明火焰/烟雾形成暗框。
  const renderer = new THREE.WebGLRenderer({ alpha: true, premultipliedAlpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(W, H);
  renderer.setClearColor(0x000000, 0);
  container.appendChild(renderer.domElement);
  renderer.domElement.style.position = 'absolute';
  renderer.domElement.style.inset = '0';

  const noiseTex = new THREE.CanvasTexture(noiseCanvas);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;

  // Bloom 暂时关闭（EffectComposer 会破坏 alpha 通道导致黑框）
  // 改用 shader 内的发光带 + 加法混合实现类 Bloom 效果
  let composer = null;

  // 灰烬粒子（围绕元宝，大且可见）
  const ASH_COUNT = 40;
  const ashGeo = new THREE.BufferGeometry();
  const ashPos = new Float32Array(ASH_COUNT * 3);
  const ashVel = new Float32Array(ASH_COUNT * 3);
  const ashLife = new Float32Array(ASH_COUNT);
  const ashMaxLife = new Float32Array(ASH_COUNT);
  for (let i = 0; i < ASH_COUNT; i++) ashPos[i*3+1] = -9999;
  ashGeo.setAttribute('position', new THREE.BufferAttribute(ashPos, 3));
  const ashMat = new THREE.PointsMaterial({
    color: 0xff7a33,   // 暖橙色，配合 Bloom 会发光
    size: 6,           // 放大，可见
    transparent: true,
    opacity: 0.9,
    sizeAttenuation: false
  });
  const ashPoints = new THREE.Points(ashGeo, ashMat);
  scene.add(ashPoints);

  function spawnAsh(imgW, imgH) {
    for (let i = 0; i < ASH_COUNT; i++) {
      if (ashLife[i] <= 0) {
        // 从元宝边缘随机位置生成
        const ang = Math.random() * Math.PI * 2;
        const r = Math.min(imgW, imgH) * 0.4;
        ashPos[i*3]   = Math.cos(ang) * r;
        ashPos[i*3+1] = Math.sin(ang) * r;
        ashPos[i*3+2] = 1;
        // 向上 + 略微向外飘
        ashVel[i*3]   = Math.cos(ang) * 0.3 + (Math.random() - 0.5) * 0.5;
        ashVel[i*3+1] = 0.8 + Math.random() * 1.5;
        ashVel[i*3+2] = 0;
        ashMaxLife[i] = 50 + Math.random() * 50;
        ashLife[i] = ashMaxLife[i];
        return;
      }
    }
  }

  function updateAsh() {
    for (let i = 0; i < ASH_COUNT; i++) {
      if (ashLife[i] > 0) {
        ashPos[i*3]   += ashVel[i*3] + Math.sin(ashLife[i] * 0.15) * 0.4;
        ashPos[i*3+1] += ashVel[i*3+1];
        ashLife[i]--;
        if (ashLife[i] === 0) ashPos[i*3+1] = -9999;
      }
    }
    ashGeo.attributes.position.needsUpdate = true;
  }

  const maxW = Math.min(W * 0.55, 260);
  let paperMesh = null, fireMesh = null, smokeMesh = null;
  let paperTex = null, contourTex = null, fireFieldTex = null;
  let imgW = maxW, imgH = maxW;
  let startTime = 0;
  let rafId = null;
  let stopped = false;

  const img = new Image();
  img.onload = function () {
    const ratio = img.width / img.height;
    imgW = maxW;
    imgH = maxW / ratio;
    buildScene();
  };
  img.src = imgUrl;

  function createContourTexture(sourceImage) {
    const contourCanvas = document.createElement('canvas');
    contourCanvas.width = sourceImage.naturalWidth || sourceImage.width;
    contourCanvas.height = sourceImage.naturalHeight || sourceImage.height;
    const ctx = contourCanvas.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, contourCanvas.width, contourCanvas.height);
    ctx.drawImage(sourceImage, 0, 0);

    const width = contourCanvas.width;
    const height = contourCanvas.height;
    const pixels = ctx.getImageData(0, 0, width, height).data;
    const topRows = new Int32Array(width);
    const bottomRows = new Int32Array(width);
    topRows.fill(-1);
    bottomRows.fill(-1);

    // 要求至少连续 3 个非透明像素，避免素材中的单点/细碎 alpha 噪声成为火焰起点。
    const alphaThreshold = 28;
    const minVerticalRun = 3;
    for (let x = 0; x < width; x++) {
      let run = 0;
      for (let y = 0; y < height; y++) {
        const alpha = pixels[(y * width + x) * 4 + 3];
        if (alpha >= alphaThreshold) {
          run++;
          if (run >= minVerticalRun && topRows[x] < 0) {
            topRows[x] = y - minVerticalRun + 1;
          }
          if (run >= minVerticalRun) bottomRows[x] = y;
        } else {
          run = 0;
        }
      }
    }

    let visibleTop = height;
    let visibleBottom = -1;
    for (let x = 0; x < width; x++) {
      if (topRows[x] < 0) continue;
      visibleTop = Math.min(visibleTop, topRows[x]);
      visibleBottom = Math.max(visibleBottom, bottomRows[x]);
    }

    // 再移除过短的横向孤立片段；真正的元宝尖角仍会保留。
    const minHorizontalRun = Math.max(4, Math.round(width * 0.0025));
    let runStart = -1;
    for (let x = 0; x <= width; x++) {
      const valid = x < width && topRows[x] >= 0;
      if (valid && runStart < 0) runStart = x;
      if (!valid && runStart >= 0) {
        if (x - runStart < minHorizontalRun) {
          for (let clearX = runStart; clearX < x; clearX++) topRows[clearX] = -1;
        }
        runStart = -1;
      }
    }

    const textureData = new Uint8Array(width * 4);
    for (let x = 0; x < width; x++) {
      const offset = x * 4;
      const valid = topRows[x] >= 0;
      // Canvas y 向下，PlaneGeometry/纹理 UV y 向上，因此这里翻转一次。
      const topUv = valid ? 1 - topRows[x] / Math.max(1, height - 1) : 0;
      textureData[offset] = Math.round(topUv * 255);
      textureData[offset + 1] = valid ? 255 : 0;
      textureData[offset + 2] = 0;
      textureData[offset + 3] = 255;
    }

    const texture = new THREE.DataTexture(textureData, width, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    const visibleHeightRatio = visibleBottom >= visibleTop
      ? (visibleBottom - visibleTop + 1) / height
      : 1;
    return { texture, visibleHeightRatio };
  }

  function createFireFieldTexture(sourceImage) {
    const domain = FIRE_FIELD_DOMAIN;
    const rangeX = domain.maxX - domain.minX;
    const rangeY = domain.maxY - domain.minY;
    const sourceAspect = sourceImage.width / sourceImage.height;
    const width = 384;
    const height = Math.max(1, Math.round(width * rangeY / (rangeX * sourceAspect)));
    const fieldCanvas = document.createElement('canvas');
    fieldCanvas.width = width;
    fieldCanvas.height = height;
    const ctx = fieldCanvas.getContext('2d', { willReadFrequently: true });

    // Canvas y 向下：domain.maxY 对应画布顶部，domain.minY 对应底部。
    const imageX = (-domain.minX / rangeX) * width;
    const imageY = ((domain.maxY - 1) / rangeY) * height;
    const imageW = width / rangeX;
    const imageH = height / rangeY;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(sourceImage, imageX, imageY, imageW, imageH);

    const pixels = ctx.getImageData(0, 0, width, height).data;
    const total = width * height;
    const rawMask = new Uint8Array(total);
    for (let i = 0; i < total; i++) rawMask[i] = pixels[i * 4 + 3] >= 32 ? 1 : 0;

    // 仅保留最大连通区域，避免素材中的零散反光/alpha 杂点单独起火。
    const labels = new Int32Array(total);
    const queue = new Int32Array(total);
    let nextLabel = 0;
    let largestLabel = 0;
    let largestSize = 0;
    for (let start = 0; start < total; start++) {
      if (!rawMask[start] || labels[start] !== 0) continue;
      nextLabel++;
      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      labels[start] = nextLabel;

      while (head < tail) {
        const index = queue[head++];
        const x = index % width;
        const y = Math.floor(index / width);
        for (let oy = -1; oy <= 1; oy++) {
          const ny = y + oy;
          if (ny < 0 || ny >= height) continue;
          for (let ox = -1; ox <= 1; ox++) {
            if (ox === 0 && oy === 0) continue;
            const nx = x + ox;
            if (nx < 0 || nx >= width) continue;
            const neighbor = ny * width + nx;
            if (!rawMask[neighbor] || labels[neighbor] !== 0) continue;
            labels[neighbor] = nextLabel;
            queue[tail++] = neighbor;
          }
        }
      }

      if (tail > largestSize) {
        largestSize = tail;
        largestLabel = nextLabel;
      }
    }

    // 两遍 chamfer distance transform：一次预计算，shader 每帧只需采样一张纹理。
    const distance = new Float32Array(total);
    const far = 1e6;
    for (let i = 0; i < total; i++) {
      distance[i] = largestLabel !== 0 && labels[i] === largestLabel ? 0 : far;
    }
    const diagonal = 1.41421356;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        let d = distance[i];
        if (x > 0) d = Math.min(d, distance[i - 1] + 1);
        if (y > 0) {
          d = Math.min(d, distance[i - width] + 1);
          if (x > 0) d = Math.min(d, distance[i - width - 1] + diagonal);
          if (x + 1 < width) d = Math.min(d, distance[i - width + 1] + diagonal);
        }
        distance[i] = d;
      }
    }
    for (let y = height - 1; y >= 0; y--) {
      for (let x = width - 1; x >= 0; x--) {
        const i = y * width + x;
        let d = distance[i];
        if (x + 1 < width) d = Math.min(d, distance[i + 1] + 1);
        if (y + 1 < height) {
          d = Math.min(d, distance[i + width] + 1);
          if (x > 0) d = Math.min(d, distance[i + width - 1] + diagonal);
          if (x + 1 < width) d = Math.min(d, distance[i + width + 1] + diagonal);
        }
        distance[i] = d;
      }
    }

    // 保证火焰在到达距离场四边前已经完全淡出，避免重新出现矩形裁切边。
    const maxDistance = Math.round(width * 0.20);
    const textureData = new Uint8Array(total * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const sourceIndex = y * width + x;
        // DataTexture 不翻转 y，因此写入时把 Canvas 的向下坐标改为 UV 的向上坐标。
        const targetIndex = ((height - 1 - y) * width + x) * 4;
        textureData[targetIndex] = Math.round(Math.min(distance[sourceIndex], maxDistance) / maxDistance * 255);
        textureData[targetIndex + 1] = largestLabel !== 0 && labels[sourceIndex] === largestLabel ? 255 : 0;
        textureData[targetIndex + 2] = 0;
        textureData[targetIndex + 3] = 255;
      }
    }

    const texture = new THREE.DataTexture(textureData, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    return texture;
  }

  function buildScene() {
    const paperGeo = new THREE.PlaneGeometry(imgW, imgH);
    paperTex = new THREE.Texture(img);
    paperTex.colorSpace = THREE.SRGBColorSpace;
    paperTex.needsUpdate = true;
    const contourData = createContourTexture(img);
    contourTex = contourData.texture;
    fireFieldTex = createFireFieldTexture(img);
    const paperMat = new THREE.ShaderMaterial({
      uniforms: {
        uTex: { value: paperTex },
        uNoise: { value: noiseTex },
        uProgress: { value: 0 },
        uEdgeWidth: { value: 0.2 },
        uTime: { value: 0 }
      },
      vertexShader: VERT,
      fragmentShader: PAPER_FRAG,
      transparent: true
    });
    paperMesh = new THREE.Mesh(paperGeo, paperMat);
    scene.add(paperMesh);

    // 距离场覆盖元宝四周，火焰平面与距离场使用相同的 UV 范围。
    const fireW = imgW * (FIRE_FIELD_DOMAIN.maxX - FIRE_FIELD_DOMAIN.minX);
    const fireH = imgH * (FIRE_FIELD_DOMAIN.maxY - FIRE_FIELD_DOMAIN.minY);
    const fireCenterX = imgW * ((FIRE_FIELD_DOMAIN.minX + FIRE_FIELD_DOMAIN.maxX) * 0.5 - 0.5);
    const fireCenterY = imgH * ((FIRE_FIELD_DOMAIN.minY + FIRE_FIELD_DOMAIN.maxY) * 0.5 - 0.5);
    const fireGeo = new THREE.PlaneGeometry(fireW, fireH);
    const fireMat = new THREE.ShaderMaterial({
      uniforms: {
        uFireField: { value: fireFieldTex },
        uNoise: { value: noiseTex },
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uFieldDomain: {
          value: new THREE.Vector4(
            FIRE_FIELD_DOMAIN.minX,
            FIRE_FIELD_DOMAIN.minY,
            FIRE_FIELD_DOMAIN.maxX,
            FIRE_FIELD_DOMAIN.maxY
          )
        }
      },
      vertexShader: VERT,
      fragmentShader: FIRE_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    fireMesh = new THREE.Mesh(fireGeo, fireMat);
    fireMesh.position.set(fireCenterX, fireCenterY, 1);
    scene.add(fireMesh);

    const smokeRise = imgH * Math.max(0.90, contourData.visibleHeightRatio * 2.6);
    const smokeW = imgW * 1.55;
    const smokeH = imgH + smokeRise;
    const smokeGeo = new THREE.PlaneGeometry(smokeW, smokeH);
    const smokeMat = new THREE.ShaderMaterial({
      uniforms: {
        uContour: { value: contourTex },
        uNoise: { value: noiseTex },
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uPlaneToPaperX: { value: smokeW / imgW },
        uPlaneToPaperY: { value: smokeH / imgH },
        uRise: { value: smokeRise / imgH }
      },
      vertexShader: VERT,
      fragmentShader: SMOKE_FRAG,
      transparent: true,
      depthWrite: false
    });
    smokeMesh = new THREE.Mesh(smokeGeo, smokeMat);
    smokeMesh.position.set(0, smokeRise / 2, 0.5);
    scene.add(smokeMesh);

    startTime = performance.now();
    animate();
  }

  function animate() {
    if (stopped) return;
    const now = performance.now();
    const elapsed = (now - startTime) / 1000;
    const effectTime = reducedMotion ? elapsed * 0.3 : elapsed;
    const progress = Math.min(1, elapsed / duration);
    const eased = progress * progress * (3 - 2 * progress);

    if (paperMesh) {
      paperMesh.material.uniforms.uProgress.value = eased;
      paperMesh.material.uniforms.uTime.value = effectTime;
    }
    if (fireMesh) {
      fireMesh.material.uniforms.uTime.value = effectTime;
      fireMesh.material.uniforms.uProgress.value = eased;
    }
    if (smokeMesh) {
      smokeMesh.material.uniforms.uTime.value = effectTime;
      smokeMesh.material.uniforms.uProgress.value = eased;
    }

    // 灰烬：燃烧中后期持续生成
    if (!reducedMotion && progress > 0.2 && progress < 0.95 && Math.random() < 0.5) spawnAsh(imgW, imgH);
    updateAsh();

    if (composer) composer.render();
    else renderer.render(scene, camera);

    if (progress < 1) {
      rafId = requestAnimationFrame(animate);
    } else {
      let fadeFrames = 50;
      function fade() {
        if (stopped) return;
        const t = (performance.now() - startTime) / 1000;
        const effectT = reducedMotion ? t * 0.3 : t;
        if (paperMesh) paperMesh.material.uniforms.uTime.value = effectT;
        if (fireMesh) fireMesh.material.uniforms.uTime.value = effectT;
        if (smokeMesh) smokeMesh.material.uniforms.uTime.value = effectT;
        updateAsh();
        if (composer) composer.render(); else renderer.render(scene, camera);
        fadeFrames--;
        if (fadeFrames > 0) rafId = requestAnimationFrame(fade);
        else cleanup();
      }
      fade();
    }
  }

  function cleanup() {
    if (stopped) return;
    stopped = true;
    if (rafId) cancelAnimationFrame(rafId);
    scene.traverse(function (obj) {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (obj.material.map) obj.material.map.dispose();
        obj.material.dispose();
      }
    });
    if (paperTex) paperTex.dispose();
    if (contourTex) contourTex.dispose();
    if (fireFieldTex) fireFieldTex.dispose();
    noiseTex.dispose();
    renderer.dispose();
    if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
    onDone();
  }

  return function stop() {
    if (!stopped) {
      stopped = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
      if (paperTex) paperTex.dispose();
      if (contourTex) contourTex.dispose();
      if (fireFieldTex) fireFieldTex.dispose();
      noiseTex.dispose();
      renderer.dispose();
    }
  };
}

window.startThreeBurn = startThreeBurn;
