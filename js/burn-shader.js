// WebGL Dissolve Shader + 程序化火焰 + 烟雾
// 全屏渲染：元宝溶解 + 边缘焦黑发光 + 上方火焰 + 烟雾

const VERT_SRC = `
attribute vec2 aPos;
attribute vec2 aUv;
varying vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uTex;      // 纸钱图
uniform sampler2D uNoise;    // 噪声图
uniform float uProgress;     // 溶解进度 0~1
uniform float uEdgeWidth;    // 焦黑/发光带宽度
uniform vec3 uBurnColor;     // 发光带颜色
uniform float uTime;         // 时间(秒)
uniform vec2 uBoxMin;        // 元宝在全屏UV的范围(左下)
uniform vec2 uBoxMax;        // 元宝在全屏UV的范围(右上)

void main() {
  vec2 uv = vUv;
  // 元宝局部 UV
  vec2 localUv = (uv - uBoxMin) / (uBoxMax - uBoxMin);
  bool inBox = (localUv.x >= 0.0 && localUv.x <= 1.0 && localUv.y >= 0.0 && localUv.y <= 1.0);

  vec4 finalCol = vec4(0.0);
  bool keep = false;

  // ===== 1. 元宝溶解 =====
  if (inBox) {
    vec4 src = texture2D(uTex, localUv);
    float n = texture2D(uNoise, localUv).r;
    if (src.a >= 0.06) {
      if (n > uProgress) {
        finalCol = src;
        keep = true;
      } else if (n > uProgress - uEdgeWidth) {
        float t = (n - (uProgress - uEdgeWidth)) / uEdgeWidth;
        // 边缘发光随时间脉动（火焰摇曳感）
        float flicker = 0.7 + 0.3 * sin(uTime * 16.0 + n * 35.0);
        vec3 glow = uBurnColor * pow(t, 1.4) * 1.9 * flicker;
        finalCol = vec4(vec3(0.08, 0.05, 0.03) + glow, mix(0.85, 1.0, t));
        keep = true;
      }
    }
  }

  // ===== 2. 火焰（元宝上方，向上飘） =====
  float boxH = uBoxMax.y - uBoxMin.y;
  float boxW = uBoxMax.x - uBoxMin.x;
  float boxCx = (uBoxMin.x + uBoxMax.x) * 0.5;
  // uv.y=0 在屏幕顶部，元宝顶部=boxMin.y，火焰向 uv.y 减小方向(向上)
  float fireH = boxH * 1.4;
  float fireTop = uBoxMin.y - fireH;

  if (uProgress > 0.02 && uv.y < uBoxMin.y + boxH * 0.15 && uv.y > fireTop) {
    float vertical = clamp((uBoxMin.y + boxH * 0.05 - uv.y) / fireH, 0.0, 1.0); // 0底 1顶
    // 流动噪声：随时间向上移动
    vec2 fireUv = vec2(uv.x * 9.0 + sin(uTime * 2.0) * 0.1, uv.y * 9.0 - uTime * 3.5);
    float fn = texture2D(uNoise, fireUv * 0.09).r;
    // 火焰形状：中间高两边低，越往上越窄
    float xDist = abs(uv.x - boxCx) / (boxW * 0.55);
    float shape = (1.0 - vertical) * (1.0 - smoothstep(0.7, 1.3, xDist + vertical * 0.7));
    float intensity = pow(fn * shape, 1.4);
    // 燃烧中后期火焰更旺，快结束时减弱
    intensity *= smoothstep(0.0, 0.2, uProgress) * (1.0 - smoothstep(0.85, 1.0, uProgress));
    intensity = max(0.0, intensity);
    // 颜色：底部橙红，向上变黄
    vec3 fireCol = mix(vec3(1.0, 0.22, 0.04), vec3(1.0, 0.8, 0.3), 1.0 - vertical);
    finalCol.rgb += fireCol * intensity * 1.3;
    finalCol.a = max(finalCol.a, intensity * 0.55);
    if (intensity > 0.01) keep = true;
  }

  // ===== 3. 烟雾（更高更宽更淡） =====
  float smokeH = boxH * 3.2;
  float smokeTop = uBoxMin.y - smokeH;

  if (uProgress > 0.05 && uv.y < uBoxMin.y + boxH * 0.3 && uv.y > smokeTop) {
    float sv = clamp((uBoxMin.y + boxH * 0.1 - uv.y) / smokeH, 0.0, 1.0); // 0底 1顶
    // 低频噪声，缓慢上升+横向漂移
    vec2 smokeUv = vec2(uv.x * 2.5 + uTime * 0.25, uv.y * 2.5 - uTime * 0.7);
    float sn = texture2D(uNoise, smokeUv * 0.04).r;
    float xDist = abs(uv.x - boxCx) / (boxW * 1.4);
    float shape = (1.0 - smoothstep(0.4, 1.0, xDist)) * (1.0 - sv * 0.4);
    // 烟雾随进度变浓，快结束渐散
    float intensity = sn * shape * 0.28 * smoothstep(0.05, 0.3, uProgress) * (1.0 - smoothstep(0.9, 1.0, uProgress) * 0.5);
    intensity = max(0.0, intensity);
    vec3 smokeCol = vec3(0.32, 0.30, 0.29);
    finalCol.rgb = mix(finalCol.rgb, smokeCol, intensity);
    finalCol.a = max(finalCol.a, intensity * 0.8);
    if (intensity > 0.01) keep = true;
  }

  if (!keep || finalCol.a < 0.01) discard;
  gl_FragColor = finalCol;
}
`;

function createBurnShader(gl) {
  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error(gl.getShaderInfoLog(sh));
      return null;
    }
    return sh;
  }

  const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(prog));
    return null;
  }

  const verts = new Float32Array([
    -1, -1,  0, 1,
     1, -1,  1, 1,
    -1,  1,  0, 0,
    -1,  1,  0, 0,
     1, -1,  1, 1,
     1,  1,  1, 0
  ]);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);

  const aPos = gl.getAttribLocation(prog, 'aPos');
  const aUv  = gl.getAttribLocation(prog, 'aUv');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0);
  gl.enableVertexAttribArray(aUv);
  gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 8);

  const U = {
    uTex:       gl.getUniformLocation(prog, 'uTex'),
    uNoise:     gl.getUniformLocation(prog, 'uNoise'),
    uProgress:  gl.getUniformLocation(prog, 'uProgress'),
    uEdgeWidth: gl.getUniformLocation(prog, 'uEdgeWidth'),
    uBurnColor: gl.getUniformLocation(prog, 'uBurnColor'),
    uTime:      gl.getUniformLocation(prog, 'uTime'),
    uBoxMin:    gl.getUniformLocation(prog, 'uBoxMin'),
    uBoxMax:    gl.getUniformLocation(prog, 'uBoxMax')
  };

  return {
    prog: prog,
    use: function () { gl.useProgram(prog); },
    setUniforms: function (progress, edgeWidth, burnColor, time, boxMin, boxMax) {
      gl.uniform1i(U.uTex, 0);
      gl.uniform1i(U.uNoise, 1);
      gl.uniform1f(U.uProgress, progress);
      gl.uniform1f(U.uEdgeWidth, edgeWidth);
      gl.uniform3fv(U.uBurnColor, burnColor);
      gl.uniform1f(U.uTime, time);
      gl.uniform2fv(U.uBoxMin, boxMin);
      gl.uniform2fv(U.uBoxMax, boxMax);
    }
  };
}

function createTexture(gl, img) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return tex;
}
