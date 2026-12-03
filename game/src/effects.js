// Transient and persistent road dressing: tyre smoke and collision sparks
// that live for a moment, and skid marks that stay on the tarmac for the
// rest of the race. Skid marks are painted onto their own world-sized
// canvas so the frame renderer can blit the same slice it draws of the
// track.

export class Effects {
  constructor(world) {
    this.particles = [];
    this.skidCanvas = document.createElement('canvas');
    this.skidCanvas.width = Math.ceil(world.maxX - world.minX);
    this.skidCanvas.height = Math.ceil(world.maxY - world.minY);
    this.skidCtx = this.skidCanvas.getContext('2d');
    this.world = world;
  }

  spawnSmoke(x, y, count, spread = 6) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 420) return;
      this.particles.push({
        kind: 'smoke',
        x: x + (Math.random() - 0.5) * spread,
        y: y + (Math.random() - 0.5) * spread,
        vx: (Math.random() - 0.5) * 9,
        vy: (Math.random() - 0.5) * 9 - 3,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.5,
        size: 2.4 + Math.random() * 2.6,
      });
    }
  }

  spawnSparks(x, y, count = 8) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 420) return;
      const a = Math.random() * Math.PI * 2;
      const sp = 18 + Math.random() * 42;
      this.particles.push({
        kind: 'spark',
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0,
        maxLife: 0.22 + Math.random() * 0.2,
        size: 1.1 + Math.random() * 0.9,
      });
    }
  }

  // A short dark streak between two rear-tyre positions.
  addSkid(x1, y1, x2, y2, strength) {
    const ctx = this.skidCtx;
    ctx.strokeStyle = `rgba(18,18,20,${0.20 + strength * 0.25})`;
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1 - this.world.minX, y1 - this.world.minY);
    ctx.lineTo(x2 - this.world.minX, y2 - this.world.minY);
    ctx.stroke();
  }

  update(dt) {
    const list = this.particles;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        list.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'smoke') {
        p.vx *= 0.96;
        p.vy *= 0.96;
        p.size += dt * 7;
      }
    }
  }

  draw(ctx) {
    for (const p of this.particles) {
      const t = p.life / p.maxLife;
      if (p.kind === 'smoke') {
        ctx.fillStyle = `rgba(225,225,225,${0.30 * (1 - t)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(255,196,64,${0.9 * (1 - t)})`;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
    }
  }
}
