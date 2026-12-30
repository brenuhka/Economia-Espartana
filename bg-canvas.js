(() => {
  'use strict';

  const canvas = document.getElementById('bg-canvas');
  if (!canvas) return;
  const temaBg = localStorage.getItem('tme_bg') || 'classic';
  if (temaBg !== 'silver') return;
  const ctx = canvas.getContext('2d');

  let w = 0;
  let h = 0;
  let rafId = null;
  let t = 0;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isMobile = window.matchMedia('(max-width: 720px)').matches;

  const COUNT = isMobile ? 28 : 58;
  const LINK_DIST = isMobile ? 85 : 120;
  const particles = [];

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function initParticles() {
    particles.length = 0;
    for (let i = 0; i < COUNT; i++) {
      particles.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: Math.random() * 2.1 + 0.7,
        vx: (Math.random() - 0.5) * 0.28,
        vy: -Math.random() * 0.42 - 0.08,
        a: Math.random() * 0.55 + 0.2,
        tw: Math.random() * Math.PI * 2,
      });
    }
  }

  function drawBackdrop() {
    const grad = ctx.createRadialGradient(
      w * 0.5,
      h * 0.38,
      0,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.85
    );
    grad.addColorStop(0, '#2a1d0f');
    grad.addColorStop(0.45, '#130e09');
    grad.addColorStop(1, '#060504');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Feixes diagonais suaves de luz dourada
    ctx.save();
    const beamShift = Math.sin(t * 0.004) * 60;
    const beamGrad = ctx.createLinearGradient(w * 0.15 + beamShift, 0, w * 0.75 + beamShift, h);
    beamGrad.addColorStop(0, 'rgba(242, 207, 132, 0)');
    beamGrad.addColorStop(0.5, 'rgba(242, 207, 132, 0.045)');
    beamGrad.addColorStop(1, 'rgba(242, 207, 132, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(w * 0.1 + beamShift, 0);
    ctx.lineTo(w * 0.38 + beamShift, 0);
    ctx.lineTo(w * 0.82 + beamShift, h);
    ctx.lineTo(w * 0.48 + beamShift, h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawPerspectiveGrid() {
    const horizon = h * 0.68;
    const rows = 8;
    const cols = isMobile ? 8 : 14;

    ctx.save();
    ctx.strokeStyle = 'rgba(214, 162, 76, 0.11)';
    ctx.lineWidth = 1;

    // Linhas horizontais em perspectiva com movimento sutil
    const offset = (t * 0.008) % 1;
    for (let i = 0; i < rows; i++) {
      const p = (i + offset) / rows;
      const y = horizon + Math.pow(p, 2.2) * (h - horizon);
      ctx.globalAlpha = 0.04 + p * 0.18;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Linhas verticais convergindo ao horizonte central
    ctx.globalAlpha = 0.12;
    for (let j = -cols / 2; j <= cols / 2; j++) {
      const topX = w * 0.5 + j * (w / cols) * 0.22;
      const botX = w * 0.5 + j * (w / cols) * 1.35;
      ctx.beginPath();
      ctx.moveTo(topX, horizon);
      ctx.lineTo(botX, h);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawImperialEmblem() {
    const cx = w * 0.5;
    const cy = h * 0.46;
    const baseR = Math.min(w, h) * (isMobile ? 0.34 : 0.36);
    const pulse = 0.5 + 0.5 * Math.sin(t * 0.02);

    ctx.save();
    ctx.translate(cx, cy);

    // Halo central quente
    const halo = ctx.createRadialGradient(0, 0, baseR * 0.1, 0, 0, baseR * 1.25);
    halo.addColorStop(0, `rgba(214, 162, 76, ${0.09 + pulse * 0.05})`);
    halo.addColorStop(1, 'rgba(214, 162, 76, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, baseR * 1.25, 0, Math.PI * 2);
    ctx.fill();

    // Anel externo pontilhado girando devagar
    ctx.save();
    ctx.rotate(t * 0.0014);
    ctx.strokeStyle = 'rgba(242, 207, 132, 0.22)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, baseR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Anel médio com marcas geométricas girando no sentido oposto
    ctx.save();
    ctx.rotate(-t * 0.002);
    ctx.strokeStyle = 'rgba(214, 162, 76, 0.26)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, baseR * 0.82, 0, Math.PI * 2);
    ctx.stroke();

    const ticks = 24;
    for (let i = 0; i < ticks; i++) {
      const ang = (i / ticks) * Math.PI * 2;
      const inner = i % 3 === 0 ? baseR * 0.74 : baseR * 0.79;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * inner, Math.sin(ang) * inner);
      ctx.lineTo(Math.cos(ang) * baseR * 0.84, Math.sin(ang) * baseR * 0.84);
      ctx.stroke();
    }
    ctx.restore();

    // Anel interno fino
    ctx.strokeStyle = `rgba(242, 207, 132, ${0.14 + pulse * 0.08})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, baseR * 0.62, 0, Math.PI * 2);
    ctx.stroke();

    // Lambda (Λ) imperial em marca d'água no centro
    ctx.font = `600 ${Math.floor(baseR * 0.88)}px Georgia, "Times New Roman", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = `rgba(242, 207, 132, ${0.18 + pulse * 0.09})`;
    ctx.lineWidth = 1.6;
    ctx.strokeText('Λ', 0, baseR * 0.04);

    ctx.restore();
  }

  function drawParticles() {
    // Atualiza e desenha brasas
    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.tw += 0.03;

      if (p.y < -8) {
        p.y = h + 8;
        p.x = Math.random() * w;
      }
      if (p.x < -8) p.x = w + 8;
      if (p.x > w + 8) p.x = -8;

      const alpha = p.a * (0.7 + 0.3 * Math.sin(p.tw));
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(242, 207, 132, ${alpha})`;
      ctx.fill();
    }

    // Conexões sutis entre partículas próximas
    ctx.lineWidth = 0.7;
    for (let i = 0; i < particles.length; i++) {
      for (let j = i + 1; j < particles.length; j++) {
        const dx = particles[i].x - particles[j].x;
        const dy = particles[i].y - particles[j].y;
        const d = Math.hypot(dx, dy);
        if (d < LINK_DIST) {
          const alpha = (1 - d / LINK_DIST) * 0.16;
          ctx.strokeStyle = `rgba(214, 162, 76, ${alpha})`;
          ctx.beginPath();
          ctx.moveTo(particles[i].x, particles[i].y);
          ctx.lineTo(particles[j].x, particles[j].y);
          ctx.stroke();
        }
      }
    }
  }

  function renderFrame() {
    t += 1;
    drawBackdrop();
    drawPerspectiveGrid();
    drawImperialEmblem();
    drawParticles();
  }

  function loop() {
    renderFrame();
    rafId = requestAnimationFrame(loop);
  }

  function start() {
    resize();
    initParticles();
    renderFrame();
    if (!reduced && !rafId) {
      rafId = requestAnimationFrame(loop);
    }
  }

  function stop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  window.addEventListener('resize', () => {
    resize();
    if (reduced) renderFrame();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else if (!reduced && !rafId) rafId = requestAnimationFrame(loop);
  });

  start();
})();