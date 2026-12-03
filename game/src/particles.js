// Juice. One job: everything that makes speed visible — sparks, boost
// flames, speed lines, skid marks, floating score text and screen shake.

export function createParticles() {
  const sparks = [];
  const marks = [];
  const texts = [];
  const lines = [];
  let shakeMag = 0;
  let shakeX = 0;
  let shakeY = 0;

  function addShake(mag) {
    shakeMag = Math.min(14, shakeMag + mag);
  }

  return {
    addShake,
    spark(x, y, color, n, speed) {
      for (let i = 0; i < (n || 6); i++) {
        const a = Math.random() * Math.PI * 2;
        const v = (speed || 220) * (0.4 + Math.random() * 0.8);
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.35 + Math.random() * 0.3, max: 0.65, color: color || '#ffb347', size: 2 + Math.random() * 2.5 });
      }
    },
    flame(x, y, angle) {
      for (let i = 0; i < 3; i++) {
        const spread = (Math.random() - 0.5) * 0.7;
        const a = angle + Math.PI + spread;
        const v = 260 + Math.random() * 160;
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.22 + Math.random() * 0.18, max: 0.4, color: Math.random() < 0.5 ? '#00e5ff' : '#ff5e3a', size: 3 + Math.random() * 3 });
      }
    },
    confetti(x, y) {
      const colors = ['#00ff9d', '#ff2e63', '#08d9d6', '#f9ed69', '#a06bff'];
      for (let i = 0; i < 90; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = 120 + Math.random() * 380;
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1 + Math.random() * 1.2, max: 2.2, color: colors[i % colors.length], size: 2.5 + Math.random() * 3 });
      }
    },
    skid(x1, y1, x2, y2) {
      marks.push({ x1, y1, x2, y2, life: 6 });
      if (marks.length > 420) marks.shift();
    },
    text(x, y, str, color, big) {
      texts.push({ x, y, str, color: color || '#ffffff', life: 1.4, big: !!big });
    },
    speedLine(x, y, angle, len) {
      lines.push({ x, y, angle, len, life: 0.22 });
    },
    update(dt) {
      for (let i = sparks.length - 1; i >= 0; i--) {
        const p = sparks[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy *= 0.94;
        p.life -= dt;
        if (p.life <= 0) sparks.splice(i, 1);
      }
      for (let i = marks.length - 1; i >= 0; i--) {
        marks[i].life -= dt;
        if (marks[i].life <= 0) marks.splice(i, 1);
      }
      for (let i = texts.length - 1; i >= 0; i--) {
        const t = texts[i];
        t.y -= 34 * dt;
        t.life -= dt;
        if (t.life <= 0) texts.splice(i, 1);
      }
      for (let i = lines.length - 1; i >= 0; i--) {
        lines[i].life -= dt;
        if (lines[i].life <= 0) lines.splice(i, 1);
      }
      shakeMag *= Math.pow(0.001, dt);
      if (shakeMag < 0.15) shakeMag = 0;
      shakeX = (Math.random() - 0.5) * shakeMag * 2;
      shakeY = (Math.random() - 0.5) * shakeMag * 2;
    },
    get shake() { return { x: shakeX, y: shakeY }; },
    drawWorld(ctx) {
      // Skid marks under everything else.
      for (const m of marks) {
        ctx.globalAlpha = Math.min(0.55, m.life * 0.18);
        ctx.strokeStyle = '#0a0a12';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(m.x1, m.y1);
        ctx.lineTo(m.x2, m.y2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      for (const p of sparks) {
        ctx.globalAlpha = Math.max(0, p.life / p.max);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      // Floating score text.
      for (const t of texts) {
        ctx.globalAlpha = Math.min(1, t.life * 1.4);
        ctx.font = t.big ? '900 30px system-ui, sans-serif' : '800 19px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.strokeText(t.str, t.x, t.y);
        ctx.fillStyle = t.color;
        ctx.fillText(t.str, t.x, t.y);
      }
      ctx.globalAlpha = 1;
    },
    drawSpeedLines(ctx, w, h, speed01) {
      if (speed01 < 0.45) return;
      ctx.save();
      ctx.globalAlpha = Math.min(0.75, (speed01 - 0.45) * 1.6);
      ctx.strokeStyle = '#bfefff';
      ctx.lineWidth = 2;
      const cx = w / 2;
      const cy = h / 2;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + 0.35;
        const r0 = Math.min(w, h) * (0.42 + (i % 3) * 0.06);
        const r1 = r0 + 26 + speed01 * 60;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.stroke();
      }
      ctx.restore();
    },
  };
}
