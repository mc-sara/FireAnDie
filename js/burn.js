// 燃烧动画编排：从底部向上烧蚀 + 粒子（火焰/烟雾/灰烬）
// 所有物品（纸张、元宝等）统一使用此逻辑

function startBurn(canvas, imgUrl, type, duration, onDone) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = window.innerWidth;
  const H = window.innerHeight;

  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';

  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.scale(dpr, dpr);

  const ps = new ParticleSystem();
  const img = new Image();
  let rafId = null;
  let startTime = null;
  let imgW, imgH, imgX, imgY;

  function calcLayout() {
    const maxW = Math.min(W * 0.55, 260);
    const ratio = (img.width && img.height) ? img.width / img.height : 1;
    imgW = maxW;
    imgH = maxW / ratio;
    imgX = (W - imgW) / 2;
    imgY = (H - imgH) / 2;
  }

  function run() {
    calcLayout();
    startTime = performance.now();
    loop();
  }

  function loop() {
    const now = performance.now();
    const elapsed = (now - startTime) / 1000;
    const progress = Math.min(1, elapsed / duration);

    // 透明清屏，让 body 背景图透出
    ctx.clearRect(0, 0, W, H);

    let firePoints = [];

    // 从底部向上烧蚀
    const burnLine = imgY + imgH - (imgH + 30) * progress;
    if (burnLine > imgY && img.width) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(imgX, imgY, imgW, Math.max(0, burnLine - imgY));
      ctx.clip();
      ctx.drawImage(img, imgX, imgY, imgW, imgH);
      ctx.restore();
    }
    if (progress < 0.92 && burnLine > imgY - 20) {
      const emit = Math.floor(8 + progress * 12);
      for (let i = 0; i < emit; i++) {
        firePoints.push({
          x: imgX + Math.random() * imgW,
          y: burnLine + (Math.random() - 0.3) * 16
        });
      }
    }

    // 生成火焰粒子
    firePoints.forEach(function (p) {
      ps.add(new Particle(p.x, p.y, {
        vx: (Math.random() - 0.5) * 1.8,
        vy: -Math.random() * 3.5 - 1.2,
        life: 28 + Math.random() * 22,
        size: 5 + Math.random() * 7,
        type: 'fire',
        drag: 0.96
      }));
    });

    // 烟雾
    if (Math.random() < 0.6) {
      ps.add(new Particle(W / 2 + (Math.random() - 0.5) * imgW * 0.8, imgY + imgH / 2 - progress * imgH * 0.5, {
        vx: (Math.random() - 0.5) * 0.6,
        vy: -Math.random() * 1.6 - 0.6,
        life: 90 + Math.random() * 50,
        size: 10 + Math.random() * 10,
        type: 'smoke',
        wobble: 0.06,
        wobbleSpeed: 0.08
      }));
    }

    // 灰烬（中后期）
    if (progress > 0.4 && Math.random() < 0.35) {
      ps.add(new Particle(W / 2 + (Math.random() - 0.5) * 120, imgY + imgH * (0.4 + Math.random() * 0.5), {
        vx: (Math.random() - 0.5) * 2.5,
        vy: -Math.random() * 2 + 0.3,
        life: 70 + Math.random() * 40,
        size: 1 + Math.random() * 2,
        type: 'ash',
        gravity: 0.06,
        drag: 0.99
      }));
    }

    // 更新并绘制粒子
    ps.update();
    ps.drawSmoke(ctx);
    ps.drawFire(ctx);
    ps.drawAsh(ctx);

    if (progress < 1) {
      rafId = requestAnimationFrame(loop);
    } else {
      // 收尾：再飘一会儿烟
      let fadeFrames = 40;
      function fade() {
        ctx.clearRect(0, 0, W, H);
        ps.update();
        ps.drawSmoke(ctx);
        ps.drawFire(ctx);
        ps.drawAsh(ctx);
        fadeFrames--;
        if (fadeFrames > 0) {
          rafId = requestAnimationFrame(fade);
        } else {
          ps.clear();
          ctx.clearRect(0, 0, W, H);
          onDone();
        }
      }
      fade();
    }
  }

  img.onload = run;
  img.onerror = run;
  img.src = imgUrl;

  return function stop() {
    if (rafId) cancelAnimationFrame(rafId);
    ps.clear();
  };
}
