(function () {
  let canvas = null;
  let rafId = null;
  let running = false;

  function createCanvas() {
    if (canvas) return canvas;
    canvas = document.createElement("canvas");
    canvas.id = "aurora-bg-canvas";
    canvas.style.cssText = `
      position: fixed;
      inset: 0;
      width: 100%;
      height: 100%;
      z-index: 0;
      pointer-events: none;
      display: none;
    `;
    document.body.prepend(canvas);
    return canvas;
  }

  function startAurora() {
    createCanvas();
    canvas.style.display = "block";
    if (running) return;
    running = true;

    const ctx = canvas.getContext("2d");
    let w, h, dpr;
    const mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener("resize", resize);

    window.addEventListener("mousemove", (e) => {
      if (!running) return;
      mouse.tx = e.clientX / w;
      mouse.ty = e.clientY / h;
    });

    const COUNT = 64;
    const embers = Array.from({ length: COUNT }, () => {
      const depth = Math.random() * 0.85 + 0.15;
      return {
        x: Math.random() * w,
        y: Math.random() * h,
        r: 0.5 + depth * 1.9,
        vy: -(0.12 + depth * 0.42),
        vx: (Math.random() - 0.5) * 0.22,
        depth,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.2 + depth * 0.55
      };
    });

    function drawAurora(t) {
      ctx.fillStyle = "#060402";
      ctx.fillRect(0, 0, w, h);

      const orbs = [
        {
          x: w * (0.28 + Math.sin(t * 0.00022) * 0.18) + (mouse.x - 0.5) * 85,
          y: h * (0.42 + Math.cos(t * 0.00018) * 0.14) + (mouse.y - 0.5) * 55,
          r: Math.max(w, h) * 0.50,
          color: "rgba(192, 134, 46, 0.21)"
        },
        {
          x: w * (0.74 + Math.cos(t * 0.0002) * 0.16) - (mouse.x - 0.5) * 65,
          y: h * (0.64 + Math.sin(t * 0.00025) * 0.13) - (mouse.y - 0.5) * 45,
          r: Math.max(w, h) * 0.45,
          color: "rgba(128, 76, 24, 0.20)"
        },
        {
          x: w * mouse.x,
          y: h * mouse.y,
          r: Math.max(w, h) * 0.26,
          color: "rgba(245, 206, 126, 0.11)"
        }
      ];

      ctx.globalCompositeOperation = "screen";
      for (const o of orbs) {
        const g = ctx.createRadialGradient(o.x, o.y, 10, o.x, o.y, o.r);
        g.addColorStop(0, o.color);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.globalCompositeOperation = "source-over";
    }

    function drawWaveLayer(t, count, yStart, yStep, baseAmp, speedMult, isFront) {
      for (let i = 0; i < count; i++) {
        ctx.beginPath();
        const baseY = h * (yStart + i * yStep);
        const amp = baseAmp + i * (isFront ? 5.5 : 4);
        const speed = t * (speedMult + i * 0.00006);
        const freq = (isFront ? 0.0021 : 0.0017) + i * 0.0003;
        const depthFactor = (i + 1) / count;

        for (let x = 0; x <= w; x += 20) {
          const mx = (mouse.x - 0.5) * (isFront ? 70 : 40);
          const my = (mouse.y - 0.5) * (isFront ? 42 : 24) * depthFactor;
          const y =
            baseY +
            my +
            Math.sin((x + mx) * freq + speed + i * 1.1) * amp +
            Math.cos(x * freq * 1.65 - speed * 0.72 + i) * (amp * 0.36);

          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        const grad = ctx.createLinearGradient(0, 0, w, 0);
        const peak = isFront ? (0.09 + (i === Math.floor(count / 2) ? 0.12 : 0.04)) : 0.055;
        grad.addColorStop(0, "rgba(235, 192, 110, 0)");
        grad.addColorStop(0.22, `rgba(235, 192, 110, ${peak * 0.65})`);
        grad.addColorStop(0.5, `rgba(248, 218, 148, ${peak})`);
        grad.addColorStop(0.78, `rgba(235, 192, 110, ${peak * 0.65})`);
        grad.addColorStop(1, "rgba(235, 192, 110, 0)");

        ctx.strokeStyle = grad;
        ctx.lineWidth = isFront && i === Math.floor(count / 2) ? 1.5 : 1;
        ctx.stroke();
      }
    }

    function drawEmbers(t) {
      for (const p of embers) {
        p.y += p.vy;
        p.x += p.vx + Math.sin(t * 0.001 + p.phase) * 0.16;

        if (p.y < -12) { p.y = h + 12; p.x = Math.random() * w; }
        if (p.x < -12) p.x = w + 12;
        if (p.x > w + 12) p.x = -12;

        const px = p.x - (mouse.x - 0.5) * 48 * p.depth;
        const py = p.y - (mouse.y - 0.5) * 32 * p.depth;
        const twinkle = 0.58 + 0.42 * Math.sin(t * 0.0024 + p.phase);
        const a = p.alpha * twinkle;

        if (p.depth > 0.68) {
          const glow = ctx.createRadialGradient(px, py, 0, px, py, p.r * 4);
          glow.addColorStop(0, `rgba(248, 218, 148, ${a * 0.45})`);
          glow.addColorStop(1, "rgba(248, 218, 148, 0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(px, py, p.r * 4, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 228, 165, ${a})`;
        ctx.fill();
      }
    }

    function drawVignette() {
      const v = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.32, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
      v.addColorStop(0, "rgba(0,0,0,0)");
      v.addColorStop(1, "rgba(0,0,0,0.52)");
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, w, h);
    }

    function loop(t) {
      if (!running) return;
      mouse.x += (mouse.tx - mouse.x) * 0.04;
      mouse.y += (mouse.ty - mouse.y) * 0.04;

      drawAurora(t);
      drawWaveLayer(t, 4, 0.24, 0.16, 20, 0.00028, false);
      drawWaveLayer(t, 5, 0.32, 0.095, 26, 0.00046, true);
      drawEmbers(t);
      drawVignette();

      rafId = requestAnimationFrame(loop);
    }
    rafId = requestAnimationFrame(loop);
  }

  function stopAurora() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    if (canvas) canvas.style.display = "none";
  }

  function applyTheme(theme) {
    // Esconde ou mostra o canvas original (qualquer outro <canvas> no body)
    document.querySelectorAll("canvas").forEach((c) => {
      if (c.id === "aurora-bg-canvas") return;
      c.style.opacity = theme === "aurora" ? "0" : "1";
    });

    if (theme === "aurora") startAurora();
    else stopAurora();
  }

  // Aplica o tema salvo ao carregar
  const saved = localStorage.getItem("tme_bg_theme") || "classic";
  applyTheme(saved);

  // Escuta mudanças vindas do modal de Configurações
  window.addEventListener("tme-bg-change", (e) => {
    applyTheme(e.detail.theme);
  });
})();
