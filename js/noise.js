// 程序生成 Perlin 噪声纹理（零素材体积）
// 输出一张灰度噪声 PNG-data，供 Dissolve Shader 使用

function generateNoiseTexture(size) {
  size = size || 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  // 简化 Perlin：基于多个频率的正弦叠加 + 随机扰动，近似分形噪声
  // 用确定性伪随机，保证每次生成一致
  const grid = new Float32Array(size * size);
  const perm = new Uint8Array(512);
  const grad = [];
  for (let i = 0; i < 256; i++) perm[i] = i;
  // shuffle
  let seed = 12345;
  function rand() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = perm[i]; perm[i] = perm[j]; perm[j] = t;
  }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];
  for (let i = 0; i < 256; i++) {
    grad.push(Math.cos(i * 2.39996), Math.sin(i * 2.39996));
  }

  function noise2(x, y) {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    x -= Math.floor(x);
    y -= Math.floor(y);
    const u = x * x * (3 - 2 * x);
    const v = y * y * (3 - 2 * y);
    const aa = perm[X + perm[Y]];
    const ab = perm[X + perm[Y + 1]];
    const ba = perm[X + 1 + perm[Y]];
    const bb = perm[X + 1 + perm[Y + 1]];
    const g1 = grad[aa * 2] * x + grad[aa * 2 + 1] * y;
    const g2 = grad[ba * 2] * (x - 1) + grad[ba * 2 + 1] * y;
    const g3 = grad[ab * 2] * x + grad[ab * 2 + 1] * (y - 1);
    const g4 = grad[bb * 2] * (x - 1) + grad[bb * 2 + 1] * (y - 1);
    const x1 = g1 + u * (g2 - g1);
    const x2 = g3 + u * (g4 - g3);
    return x1 + v * (x2 - x1);
  }

  function fbm(x, y) {
    let total = 0, amp = 1, freq = 1, max = 0;
    for (let i = 0; i < 5; i++) {
      total += noise2(x * freq, y * freq) * amp;
      max += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return total / max;
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = x / size * 6;
      const ny = y / size * 6;
      let n = fbm(nx, ny);          // -1 ~ 1
      n = (n + 1) * 0.5;            // 0 ~ 1
      if (n < 0) n = 0; if (n > 1) n = 1;
      const idx = (y * size + x) * 4;
      const val = Math.round(n * 255);
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}
