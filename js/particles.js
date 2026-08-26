// 粒子系统：火焰 / 烟雾 / 灰烬

class Particle {
  constructor(x, y, opts) {
    this.x = x;
    this.y = y;
    this.vx = opts.vx || 0;
    this.vy = opts.vy || 0;
    this.life = opts.life || 60;
    this.maxLife = this.life;
    this.size = opts.size || 4;
    this.startSize = this.size;
    this.type = opts.type || 'fire';
    this.gravity = opts.gravity || 0;
    this.drag = opts.drag || 1;
    this.wobble = opts.wobble || 0;
    this.wobbleSpeed = opts.wobbleSpeed || 0.1;
    this.age = 0;
  }

  update() {
    this.age++;
    if (this.wobble) {
      this.vx += Math.sin(this.age * this.wobbleSpeed) * this.wobble;
    }
    this.x += this.vx;
    this.y += this.vy;
    this.vy += this.gravity;
    this.vx *= this.drag;
    this.vy *= this.drag;
    this.life--;
  }

  draw(ctx) {
    const t = this.life / this.maxLife; // 1 → 0

    if (this.type === 'fire') {
      const r = Math.max(0.5, this.startSize * (t < 0.3 ? t / 0.3 : 1 - (t - 0.3) * 0.4));
      let R, G, B;
      if (t > 0.8) { R = 255; G = 255; B = 230; }
      else if (t > 0.6) { R = 255; G = 215; B = 100; }
      else if (t > 0.35) { R = 255; G = 140; B = 40; }
      else if (t > 0.15) { R = 210; G = 60; B = 20; }
      else { R = 100; G = 25; B = 10; }
      ctx.fillStyle = 'rgba(' + R + ',' + G + ',' + B + ',' + (t * 0.9) + ')';
      ctx.beginPath();
      ctx.arc(this.x, this.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    else if (this.type === 'smoke') {
      const r = Math.max(0.5, this.startSize * (1 + (1 - t) * 1.8));
      ctx.fillStyle = 'rgba(70,68,72,' + (t * 0.22) + ')';
      ctx.beginPath();
      ctx.arc(this.x, this.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    else if (this.type === 'ash') {
      const r = Math.max(0.5, this.startSize);
      ctx.fillStyle = 'rgba(35,33,30,' + t + ')';
      ctx.fillRect(this.x - r, this.y - r, r * 2, r * 2);
    }
  }

  get dead() {
    return this.life <= 0;
  }
}

class ParticleSystem {
  constructor() {
    this.particles = [];
  }

  add(p) {
    this.particles.push(p);
  }

  update() {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      this.particles[i].update();
      if (this.particles[i].dead) {
        this.particles.splice(i, 1);
      }
    }
  }

  drawSmoke(ctx) {
    for (const p of this.particles) {
      if (p.type === 'smoke') p.draw(ctx);
    }
  }

  drawFire(ctx) {
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      if (p.type === 'fire') p.draw(ctx);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  drawAsh(ctx) {
    for (const p of this.particles) {
      if (p.type === 'ash') p.draw(ctx);
    }
  }

  clear() {
    this.particles = [];
  }
}
