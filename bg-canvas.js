(() => {
  'use strict';

  const canvas = document.getElementById('bg-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  let w = 0;
  let h = 0;
  let rafId = null;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isMobile = window.matchMedia('(max-width: 720px)').matches;

  const COUNT = isMobile ? 22 : 48;
  const particles = [];

  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
  }

  function initParticles() {
    particles.length = 0;
    for (let i = 0; i < COUNT; i++) {
      particles.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: Math.random() * 1.8 + 0.6,
        vx: (Math.random() - 0.5) * 0.18,
        vy: -Math.random() * 0.25 - 0.06,
        a: Math.random() * 0.45 + 0.15,
      });
    }
  }

  function drawBackground() {
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.18, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.8);
    grad.addColorStop(0, '#20180e');
    grad.addColorStop(0.55, '#0e0b08');
    grad.addColorStop(1, '#070604');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  function frame() {
    drawBackground();

    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      if (p.y < -4) {
        p.y = h + 4;
        p.x = Math.random() * w;
      }
      if (p.x < -4) p.x = w + 4;
      if (p.x > w + 4) p.x = -4;

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(242, 207, 132, ${p.a})`;
      ctx.fill();
    }

    rafId = requestAnimationFrame(frame);
  }

  function start() {
    resize();
    initParticles();
    drawBackground();
    if (!reduced && !rafId) {
      rafId = requestAnimationFrame(frame);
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
    drawBackground();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else if (!reduced && !rafId) rafId = requestAnimationFrame(frame);
  });

  start();
})();