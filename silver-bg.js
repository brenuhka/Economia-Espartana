// Background 3: Prata & Aço Escovado (malha interativa ao cursor + constelação)
(function initSilverBackground() {
  if (!location.pathname.includes("preview-silver") && localStorage.getItem("tme_bg") !== "silver") return;
  if (document.getElementById("tme-silver-canvas")) return;

  const canvas = document.createElement("canvas");
  canvas.id = "tme-silver-canvas";
  Object.assign(canvas.style, {
    position: "fixed",
    inset: "0",
    width: "100%",
    height: "100%",
    zIndex: "0",
    pointerEvents: "none",
  });
  const oldBg = document.getElementById("bg-canvas");
  if (oldBg) oldBg.style.display = "none";
  if (!location.pathname.includes("preview-silver")) {
    document.body.style.background = "radial-gradient(circle at 50% 35%, #232a34 0%, #141920 55%, #0c0f14 100%)";
  }
  document.body.prepend(canvas);

  const ctx = canvas.getContext("2d");
  const STEP = 64;
  let w = 0, h = 0, dpr = Math.min(window.devicePixelRatio || 1, 2);
  let nodes = [];
  let sheenX = -0.3;

  // Mapa de células acesas: chave "col,row" -> intensidade (0 a 1)
  const litCells = new Map();

  function resize() {
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const count = Math.min(70, Math.max(30, Math.floor((w * h) / 18000)));
    nodes = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 0.35,
      vy: (Math.random() - 0.5) * 0.35,
      r: 1.2 + Math.random() * 1.8,
      a: 0.35 + Math.random() * 0.45,
    }));
  }

  // Acende a célula onde o cursor passou (e um pouquinho as vizinhas)
  window.addEventListener("mousemove", (e) => {
    const col = Math.floor(e.clientX / STEP);
    const row = Math.floor(e.clientY / STEP);
    const key = `${col},${row}`;
    litCells.set(key, 1.0);
  });

  function drawLitCells() {
    for (const [key, alpha] of litCells.entries()) {
      const [col, row] = key.split(",").map(Number);
      const x = col * STEP;
      const y = row * STEP;

      // Preenchimento prateado suave + borda brilhante
      ctx.fillStyle = `rgba(215, 228, 245, ${alpha * 0.14})`;
      ctx.fillRect(x, y, STEP, STEP);

      ctx.strokeStyle = `rgba(232, 240, 252, ${alpha * 0.45})`;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, STEP - 1, STEP - 1);

      const next = alpha - 0.055;
      if (next <= 0.01) {
        litCells.delete(key);
      } else {
        litCells.set(key, next);
      }
    }
  }

  function drawGrid() {
    ctx.strokeStyle = "rgba(210, 222, 238, 0.045)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x < w; x += STEP) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = 0; y < h; y += STEP) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
  }

  function drawMetallicSheen() {
    sheenX += 0.0012;
    if (sheenX > 1.35) sheenX = -0.35;

    const x = sheenX * w;
    const grad = ctx.createLinearGradient(x - 220, 0, x + 220, h * 0.65);
    grad.addColorStop(0, "rgba(220, 230, 245, 0)");
    grad.addColorStop(0.5, "rgba(220, 230, 245, 0.08)");
    grad.addColorStop(1, "rgba(220, 230, 245, 0)");

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  function tick() {
    ctx.clearRect(0, 0, w, h);
    drawGrid();
    drawLitCells();
    drawMetallicSheen();

    const maxDist = 130;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      n.x += n.vx;
      n.y += n.vy;

      if (n.x < 0 || n.x > w) n.vx *= -1;
      if (n.y < 0 || n.y > h) n.vy *= -1;

      for (let j = i + 1; j < nodes.length; j++) {
        const m = nodes[j];
        const dx = n.x - m.x;
        const dy = n.y - m.y;
        const d = Math.hypot(dx, dy);
        if (d < maxDist) {
          const alpha = (1 - d / maxDist) * 0.22;
          ctx.strokeStyle = `rgba(215, 225, 240, ${alpha})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(n.x, n.y);
          ctx.lineTo(m.x, m.y);
          ctx.stroke();
        }
      }

      ctx.fillStyle = `rgba(232, 238, 248, ${n.a})`;
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      ctx.fill();
    }

    requestAnimationFrame(tick);
  }

  window.addEventListener("resize", resize);
  resize();
  tick();
})();
