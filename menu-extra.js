
// === TEMA DINAMICO (CORES DO MENU CONFORME O FUNDO) ===
(function applyTmeTheme() {
  const bg = localStorage.getItem("tme_bg") || "classic";
  document.documentElement.setAttribute("data-theme", bg);
})();

// === CAPTURA LOGIN DISCORD + EXPIRACAO UNICA ===
(function bootstrapDiscordAuth() {
  const AUTH_MIGRATION_VERSION = "discord_v1";

  // 1. Se acabou de voltar do Discord com #auth=..., salva TUDO (incluindo tme_*) e marca a versão
  if (window.location.hash && window.location.hash.startsWith("#auth=")) {
    try {
      const raw = decodeURIComponent(window.location.hash.slice(6));
      const user = JSON.parse(raw);
      if (user && user.discord_id) {
        const sessionObj = {
          id: user.id,
          discord_id: user.discord_id,
          username: user.username,
          user: user.username,
          balance: user.balance,
          role: user.role,
        };
        localStorage.setItem("discord_user", JSON.stringify(user));
        localStorage.setItem("user", JSON.stringify(user));
        localStorage.setItem("tme_session", JSON.stringify(sessionObj));
        localStorage.setItem("tme_username", user.username || "");
        localStorage.setItem("tme_token", user.token || ("discord:" + user.discord_id));
        localStorage.setItem("auth_version", AUTH_MIGRATION_VERSION);
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
        return;
      }
    } catch (_) {}
  }

  // 2. Expiração única da sessão antiga (nunca mais roda depois de marcado)
  if (localStorage.getItem("auth_version") !== AUTH_MIGRATION_VERSION) {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem("auth_version", AUTH_MIGRATION_VERSION);
    window.location.replace("index.html");
  }
})();

(function () {
  if (document.getElementById("btn-hamburger")) return;

  // 1. Estilos do botão hambúrguer, dropdown e modais
  const style = document.createElement("style");
  style.textContent = `
    .btn-hamburger {
      position: fixed;
      top: 14px;
      left: 14px;
      z-index: 40;
      width: 38px;
      height: 38px;
      border-radius: 10px;
      background: rgba(20, 15, 10, 0.45);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border: 1px solid rgba(240, 207, 133, 0.30);
      color: #f3d58d;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: transform 0.2s ease, border-color 0.2s ease, background 0.2s ease;
    }
    .btn-hamburger:hover {
      background: rgba(28, 21, 13, 0.65);
      border-color: rgba(240, 207, 133, 0.55);
      transform: translateY(-1px);
    }

    .hamburger-menu {
      position: fixed;
      top: 62px;
      left: 16px;
      z-index: 949;
      min-width: 210px;
      padding: 8px;
      border-radius: 12px;
      background: rgba(18, 13, 8, 0.72);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border: 1px solid rgba(240, 207, 133, 0.28);
      box-shadow: 0 18px 40px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(255, 240, 200, 0.12);
      display: none;
      flex-direction: column;
      gap: 4px;
    }
    .hamburger-menu.open { display: flex; }

    .hamburger-item {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 8px;
      border: none;
      background: transparent;
      color: #f3e5c2;
      font-family: 'Cinzel', serif;
      font-size: 0.78rem;
      letter-spacing: 0.08em;
      text-align: left;
      cursor: pointer;
      transition: background 0.2s ease, color 0.2s ease;
    }
    .hamburger-item.logout-item {
      color: #f87171;
      border-top: 1px solid rgba(248, 113, 113, 0.22);
      margin-top: 4px;
      padding-top: 12px;
      border-radius: 0 0 8px 8px;
    }
    .hamburger-item.logout-item:hover {
      background: rgba(239, 68, 68, 0.16);
      color: #fca5a5;
    }
    .hamburger-item:hover {
      background: rgba(214, 162, 76, 0.18);
      color: #f3d58d;
    }

    .extra-modal-backdrop {
      position: fixed;
      inset: 0;
      z-index: 1200;
      background: rgba(6, 4, 2, 0.58);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }
    .extra-modal-backdrop.open { display: flex; }

    .extra-modal-box {
      width: min(520px, 94vw);
      max-height: 90vh;
      overflow-y: auto;
      border-radius: 14px;
      padding: 22px 24px;
      background: rgba(18, 13, 8, 0.76);
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
      border: 1px solid rgba(240, 207, 133, 0.30);
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.75), inset 0 1px 0 rgba(255, 240, 200, 0.14);
      color: #f3e5c2;
    }
    .extra-modal-box.map-box {
      width: min(860px, 95vw);
    }

    .extra-modal-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 16px;
    }
    .extra-modal-top h2 {
      font-family: 'Cinzel', serif;
      font-size: 1.05rem;
      letter-spacing: 0.1em;
      color: #f3d58d;
      margin: 0;
      border: none;
      background: none;
      box-shadow: none;
    }
    .extra-close-btn {
      width: 32px;
      height: 32px;
      border-radius: 8px;
      border: 1px solid rgba(240, 207, 133, 0.25);
      background: rgba(255, 255, 255, 0.04);
      color: #f3d58d;
      font-size: 1.1rem;
      cursor: pointer;
    }

    .bg-option {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 14px;
      border-radius: 10px;
      border: 1px solid rgba(240, 207, 133, 0.22);
      background: rgba(255, 255, 255, 0.03);
      margin-bottom: 10px;
      cursor: pointer;
      transition: border-color 0.2s ease, background 0.2s ease;
    }
    .bg-option.active {
      border-color: rgba(240, 207, 133, 0.65);
      background: rgba(214, 162, 76, 0.14);
    }
    .bg-option strong {
      font-family: 'Cinzel', serif;
      font-size: 0.85rem;
      color: #f3d58d;
      display: block;
    }
    .bg-option span {
      font-size: 0.78rem;
      color: rgba(243, 229, 194, 0.72);
    }
    .map-img {
      width: 100%;
      height: auto;
      border-radius: 10px;
      border: 1px solid rgba(240, 207, 133, 0.22);
      display: block;
    }

    

    .btn-inbox {
      z-index: 40 !important;
      top: 14px !important;
      left: 60px !important;
    }

    /* Remove o botão de Registro da barra rápida (fica só no menu hambúrguer) */
    nav a[href*="registro"],
    nav button[data-page="registro"],
    .bottom-nav a[href*="registro"],
    .bottom-nav button[data-page="registro"],
    .hide-registro-always {
      display: none !important;
    }
  
  `;
  document.head.appendChild(style);

  // 2. Botão Hambúrguer
  const btn = document.createElement("button");
  btn.id = "btn-hamburger";
  btn.className = "btn-hamburger";
  btn.title = "Menu";
  btn.innerHTML = `
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
      <line x1="4" y1="6" x2="20" y2="6"></line>
      <line x1="4" y1="12" x2="20" y2="12"></line>
      <line x1="4" y1="18" x2="20" y2="18"></line>
    </svg>
  `;
  document.body.appendChild(btn);

  // 3. Dropdown com os 3 itens
  const menu = document.createElement("div");
  menu.className = "hamburger-menu";
  menu.innerHTML = `
    <button class="hamburger-item" id="hm-config">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
      CONFIGURAÇÕES
    </button>
    <button class="hamburger-item" id="hm-map">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"></polygon><line x1="8" y1="2" x2="8" y2="18"></line><line x1="16" y1="6" x2="16" y2="22"></line></svg>
      MAPA PROVINCIAL
    </button>
    <button class="hamburger-item" id="hm-registro">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
      REGISTRO
    </button>
    <button class="hamburger-item logout-item" id="hm-logout">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
      LOGOUT
    </button>
  `;
  document.body.appendChild(menu);

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    menu.classList.toggle("open");
  });
  document.addEventListener("click", () => menu.classList.remove("open"));
  menu.addEventListener("click", (e) => e.stopPropagation());

  // 4. Modal de Configurações (Seletor de Fundo)
  const cfgModal = document.createElement("div");
  cfgModal.className = "extra-modal-backdrop";
  cfgModal.innerHTML = `
    <div class="extra-modal-box">
      <div class="extra-modal-top">
        <h2>CONFIGURAÇÕES</h2>
        <button class="extra-close-btn" data-close>✕</button>
      </div>
      <p style="font-size:0.82rem;color:rgba(243,229,194,0.72);margin-bottom:12px;">
        Escolha o plano de fundo do terminal:
      </p>
      <div class="bg-option" data-bg="classic">
        <div>
          <strong>Astrolábio Clássico</strong>
          <span>Fundo original com anéis dourados e Λ</span>
        </div>
        <span class="bg-badge"></span>
      </div>
      <div class="bg-option" data-bg="aurora">
        <div>
          <strong>Aurora &amp; Ondas Douradas</strong>
          <span>Ondas fluidas, brasas e luz seguindo o mouse</span>
        </div>
        <span class="bg-badge"></span>
      </div>
      <div class="bg-option" data-bg="silver" onclick="localStorage.setItem('tme_bg','silver');location.reload();">
        <div>
          <strong>Prata &amp; Aço Escovado</strong>
          <span>Malha quadriculada interativa ao cursor</span>
        </div>
        <span class="bg-badge"></span>
      </div>
    </div>
  `;
  document.body.appendChild(cfgModal);

  // 5. Modal do Mapa Provincial (visualização)
  const mapModal = document.createElement("div");
  mapModal.className = "extra-modal-backdrop";
  mapModal.innerHTML = `
    <div class="extra-modal-box map-box">
      <div class="extra-modal-top">
        <h2>MAPA PROVINCIAL — IMPÉRIO ESPARTANO</h2>
        <button class="extra-close-btn" data-close>✕</button>
      </div>
      <img src="./assets/mapa-provincial.jpg" alt="Divisão Provincial do Império Espartano" class="map-img" />
    </div>
  `;
  document.body.appendChild(mapModal);

  // Fechar modais
  [cfgModal, mapModal].forEach((m) => {
    m.addEventListener("click", (e) => {
      if (e.target === m || e.target.hasAttribute("data-close")) {
        m.classList.remove("open"); syncTopButtonsVisibility();
      }
    });
  });

  // Abrir itens do menu
  document.getElementById("hm-config").addEventListener("click", () => {
    menu.classList.remove("open");
    syncBgOptions();
    cfgModal.classList.add("open");
  });

  document.getElementById("hm-map").addEventListener("click", () => {
    menu.classList.remove("open");
    mapModal.classList.add("open");
  });

  document.getElementById("hm-registro").addEventListener("click", () => {
    menu.classList.remove("open");
    // Tenta acionar o botão/link de Registro já existente na barra rápida
    const regEl = Array.from(document.querySelectorAll("button, a")).find((el) =>
      /registro/i.test(el.textContent || el.title || el.getAttribute("aria-label") || el.href || "")
      && !el.id.startsWith("hm-")
    );
    if (regEl) regEl.click();
    else window.location.href = "registro.html";
  });

  // Lógica de seleção de fundo (salva em localStorage e avisa o canvas)
  function syncBgOptions() {
    const current = localStorage.getItem("tme_bg_theme") || "classic";
    cfgModal.querySelectorAll(".bg-option").forEach((opt) => {
      const active = opt.dataset.bg === current;
      opt.classList.toggle("active", active);
      opt.querySelector(".bg-badge").textContent = active ? "✓" : "";
    });
  }

  cfgModal.querySelectorAll(".bg-option").forEach((opt) => {
    opt.addEventListener("click", () => {
      const theme = opt.dataset.bg;
      localStorage.setItem("tme_bg_theme", theme);
      syncBgOptions();
      window.dispatchEvent(new CustomEvent("tme-bg-change", { detail: { theme } }));
    });
  });




  // Esconde definitivamente o REGISTRO da barra rápida e o SAIR DO TERMINAL da tela principal
  function cleanupMenuButtons() {
    document.querySelectorAll("a, button, li, [role=\x27button\x27]").forEach((el) => {
      if (el.id && el.id.startsWith("hm-")) return;
      if (el.closest(".hamburger-menu")) return;
      const txt = (el.textContent || "").trim().toUpperCase();

      if (txt === "REGISTRO") {
        el.style.setProperty("display", "none", "important");
      }

      if (txt === "SAIR DO TERMINAL") {
        el.dataset.originalLogout = "true";
        el.style.setProperty("display", "none", "important");
      }
    });
  }

  cleanupMenuButtons();
  setTimeout(cleanupMenuButtons, 400);

  const logoutBtn = document.getElementById("hm-logout");
  if (logoutBtn && !logoutBtn.dataset.bound) {
    logoutBtn.dataset.bound = "true";
    logoutBtn.addEventListener("click", () => {
      menu.classList.remove("open");
      const orig = document.querySelector("[data-original-logout=\x27true\x27]");
      if (orig) orig.click();
      else {
        localStorage.clear();
        window.location.href = "index.html";
      }
    });
  }


  function syncTopButtonsVisibility() {
    const hasOpenExtra = document.querySelector(".extra-modal-backdrop.open") !== null;
    const hasOpenNative = Array.from(document.querySelectorAll(".inbox-modal, [class*='modal-overlay'], [class*='modal-backdrop']")).some((el) => {
      if (el.classList.contains("extra-modal-backdrop")) return false;
      const s = window.getComputedStyle(el);
      if (s.display === "none" || s.visibility === "hidden" || parseFloat(s.opacity || "1") < 0.1) return false;
      const r = el.getBoundingClientRect();
      return r.width > 150 && r.height > 150;
    });
    document.body.classList.toggle("modal-open-hide-top", hasOpenExtra || hasOpenNative);
  }

  const modalObserver = new MutationObserver(syncTopButtonsVisibility);
  modalObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style"] });
  document.addEventListener("click", () => setTimeout(syncTopButtonsVisibility, 60));
  syncTopButtonsVisibility();


  // Troca o símbolo Λ acima de IMPÉRIO ESPARTANO pelo favicon do site
  (function replaceLambdaWithFavicon() {
    const link = document.querySelector("link[rel*='icon']");
    const favSrc = link ? link.getAttribute("href") : "favicon.png";
    document.querySelectorAll("div, span, h1, h2, p").forEach((el) => {
      if (el.children.length === 0 && (el.textContent || "").trim() === "Λ") {
        el.innerHTML = `<img src="${favSrc}" alt="Império Espartano" style="width: 44px; height: 44px; object-fit: contain; display: block; margin: 0 auto 4px auto;" />`;
      }
    });
  })();


  // Cria a aba/modal de Notícias e liga ao botão NOTÍCIAS do menu hambúrguer
  (function setupNoticiasModal() {
    function openNoticiasModal() {
      let modal = document.getElementById("noticias-extra-modal");
      if (!modal) {
        modal = document.createElement("div");
        modal.id = "noticias-extra-modal";
        modal.className = "extra-modal-backdrop";
        modal.innerHTML = `
          <div class="extra-modal-box" role="dialog" aria-modal="true" aria-label="Notícias do Império" style="background: #14100b; border: 1px solid rgba(212,168,79,0.45); border-radius: 14px; display: flex; flex-direction: column; overflow: hidden; width: 100%; max-width: 420px; max-height: calc(100dvh - 32px);">
            <header class="modal-header" style="display:flex; align-items:center; justify-content:space-between; padding:14px 16px; border-bottom:1px solid rgba(212,168,79,0.25); flex-shrink:0;">
              <div>
                <p class="modal-kicker" style="margin:0; font-size:0.7rem; letter-spacing:0.12em; text-transform:uppercase; color:#d4a84f;">Portal do Império</p>
                <h2 style="margin:2px 0 0 0; font-size:1.15rem; color:#f4ead5;">NOTÍCIAS</h2>
              </div>
              <button type="button" class="modal-close extra-modal-close" aria-label="Fechar notícias" style="width:36px; height:36px; background:rgba(255,255,255,0.06); border:1px solid rgba(212,168,79,0.35); border-radius:8px; color:#f4ead5; font-size:1.3rem; cursor:pointer;">&times;</button>
            </header>
            <div id="noticias-modal-body" style="padding:14px 16px; overflow-y:auto; flex:1 1 auto; min-height:0;"></div>
          </div>
        `;
        document.body.appendChild(modal);

        modal.addEventListener("click", (e) => {
          if (e.target === modal || e.target.closest(".extra-modal-close")) {
            modal.classList.remove("open");
            modal.style.display = "none";
          }
        });
      }

      const body = modal.querySelector("#noticias-modal-body");
      const hub = document.querySelector(".news-hub");
      if (hub && body) {
        const clone = hub.cloneNode(true);
        const head = clone.querySelector(".news-hub-head");
        if (head) head.remove();
        clone.style.height = "auto";
        clone.style.maxHeight = "none";
        clone.style.overflow = "visible";
        clone.style.border = "none";
        clone.style.padding = "0";
        clone.style.margin = "0";
        clone.style.background = "transparent";
        body.innerHTML = clone.innerHTML.trim() || "<p style='color:#b8ad96;'>Nenhuma notícia disponível no momento.</p>";
      } else if (body) {
        body.innerHTML = "<p style='color:#b8ad96;'>Nenhuma notícia disponível no momento.</p>";
      }

      modal.style.display = "flex";
      modal.style.alignItems = "center";
      modal.style.justifyContent = "center";
      modal.classList.add("open");
    }

    if (document.getElementById("drawer-btn-noticias")) return;
    const allBtns = Array.from(document.querySelectorAll("button, a"));
    const configBtn = allBtns.find((el) =>
      /configura/i.test((el.textContent || "").trim())
    );
    if (!configBtn || !configBtn.parentElement) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "drawer-btn-noticias";
    btn.className = configBtn.className;
    btn.innerHTML = configBtn.innerHTML.includes("svg")
      ? configBtn.innerHTML.replace(/Configura[^<]*/i, "NOTÍCIAS")
      : "NOTÍCIAS";

    btn.addEventListener("click", () => {
      // Fecha o menu hambúrguer se estiver aberto
      const drawer = document.querySelector(".drawer.open, .menu-drawer.open, [class*='drawer'].open");
      if (drawer) drawer.classList.remove("open");
      openNoticiasModal();
    });

    configBtn.parentElement.insertBefore(btn, configBtn);
  })();


  // Aba e menu flutuante de Terras (estilo menu Iniciar) acima do botão Loja no mobile
  (function setupTerrasDockMenu() {
    if (document.getElementById("terras-dock-tab")) return;

    const tab = document.createElement("button");
    tab.type = "button";
    tab.id = "terras-dock-tab";
    tab.setAttribute("aria-expanded", "false");
    tab.innerHTML = "<span class='tab-arrow'>▲</span> TERRAS";

    const menu = document.createElement("div");
    menu.id = "terras-popup-menu";
    menu.innerHTML = `
      <a href="./public/fazenda.html" class="terras-popup-item">
        <span class="terras-emoji" style="display:flex;align-items:center;justify-content:center;color:#d4a84f;"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22V8"/><path d="M5 12H2a10 10 0 0 0 20 0h-3"/><path d="M12 8c0-3 2.5-5 5-5 0 3-2.5 5-5 5Z"/><path d="M12 8c0-3-2.5-5-5-5 0 3 2.5 5 5 5Z"/></svg></span>
        <span>FAZENDAS<span class="terras-sub">Colheitas e produção</span></span>
      </a>
      <a href="./public/mina.html" class="terras-popup-item">
        <span class="terras-emoji" style="display:flex;align-items:center;justify-content:center;color:#d4a84f;"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 9.5 3 21"/><path d="M18 3a9 9 0 0 0-9 9"/><path d="M21 6a12 12 0 0 0-12 12"/><path d="m14 5 5 5"/></svg></span>
        <span>MINAS<span class="terras-sub">Extração e minérios</span></span>
      </a>
      <a href="./mapa.html" class="terras-popup-item">
        <span class="terras-emoji" style="display:flex;align-items:center;justify-content:center;color:#d4a84f;"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg></span>
        <span>PROPRIEDADES À VENDA<span class="terras-sub">Fazendas &amp; Terras Raras</span></span>
      </a>
    `;

    document.body.appendChild(tab);
    document.body.appendChild(menu);

    function toggle(force) {
      const open = typeof force === "boolean" ? force : !menu.classList.contains("open");
      menu.classList.toggle("open", open);
      tab.classList.toggle("open", open);
      tab.setAttribute("aria-expanded", String(open));
    }

    tab.addEventListener("click", (e) => {
      e.stopPropagation();
      toggle();
    });

    document.addEventListener("click", (e) => {
      if (!menu.contains(e.target) && e.target !== tab) toggle(false);
    });
  })();


  // Login via Discord + atualização automática de saldo (8s)
  (function setupDiscordAuthAndLiveBalance() {
    const API_BASE = "https://economia-espartana.onrender.com";

    // Captura retorno #auth=... do OAuth2
    if (window.location.hash && window.location.hash.startsWith("#auth=")) {
      try {
        const raw = decodeURIComponent(window.location.hash.slice(6));
        const user = JSON.parse(raw);
        if (user && user.discord_id) {
          localStorage.setItem("discord_user", JSON.stringify(user));
          localStorage.setItem("user", JSON.stringify(user));
          window.history.replaceState(null, "", window.location.pathname + window.location.search);
        }
      } catch (_) {}
    }

    function getDiscordId() {
      try {
        const u = JSON.parse(localStorage.getItem("discord_user") || localStorage.getItem("user") || "{}");
        return u.discord_id || null;
      } catch (_) {
        return null;
      }
    }

    async function refreshBalance() {
      const discordId = getDiscordId();
      if (!discordId) return;
      try {
        const res = await fetch(`${API_BASE}/api/saldo/${encodeURIComponent(discordId)}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (typeof data.balance === "number") {
          const formatted = data.balance.toLocaleString("pt-BR");
          const balEl = document.querySelector("#user-balance, .balance-value, [data-balance]");
          if (balEl) balEl.textContent = `Dρ ${formatted}`;
        }
        const nameEl = document.querySelector("#user-name, .user-name, [data-username]");
        if (nameEl && data.username) nameEl.textContent = data.username;
      } catch (_) {}
    }

    refreshBalance();
    setInterval(refreshBalance, 8000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) refreshBalance();
    });
  })();

  syncBgOptions();
})();


// === AVATAR DISCORD NO CANTO SUPERIOR DIREITO ===
(function injectTopRightAvatar() {
  function applyAvatar() {
    const btnAdmin = document.getElementById("btn-admin");
    if (!btnAdmin) return;
    let user = null;
    try {
      user = JSON.parse(localStorage.getItem("discord_user") || localStorage.getItem("tme_session") || "null");
    } catch (_) {}
    if (!user || !user.discord_id) return;

    const url = user.avatar
      ? `https://cdn.discordapp.com/avatars/${user.discord_id}/${user.avatar}.png?size=128`
      : `https://cdn.discordapp.com/embed/avatars/0.png`;

    btnAdmin.classList.add("has-avatar");
    btnAdmin.title = user.username || "Perfil";
    btnAdmin.style.display = "inline-flex";
    btnAdmin.innerHTML = `<img class="top-user-avatar" src="${url}" alt="${user.username || "Avatar"}" />`;

    // Impede que cidadãos comuns sejam levados para a página de admin ao clicar no avatar
    btnAdmin.addEventListener("click", (e) => {
      if (user.role !== "admin") {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);

  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", applyAvatar);
  } else {
    applyAvatar();
  }
})();


// === SALDO EM TEMPO REAL + BOLINHA VERMELHA NO SININHO ===
(function initLiveBalanceAndInboxDot() {
  const API_BASE = window.API_BASE_URL || "https://tesouro-espartano.onrender.com";
  const LAST_TX_KEY = "tme_last_seen_tx";

  function getSession() {
    try {
      return JSON.parse(localStorage.getItem("tme_session") || localStorage.getItem("discord_user") || "null");
    } catch (_) {
      return null;
    }
  }

  function formatDp(val) {
    const num = Number(val) || 0;
    return "Dρ " + num.toLocaleString("pt-BR", { minimumFractionDigits: num % 1 ? 1 : 0, maximumFractionDigits: 2 });
  }

  function updateBalanceUI(newBalance) {
    const nodes = document.querySelectorAll("#user-balance, .balance-value, [data-balance]");
    nodes.forEach((el) => {
      const formatted = formatDp(newBalance);
      if (el.textContent.trim() !== formatted) {
        el.textContent = formatted;
        el.classList.remove("balance-pulse");
        void el.offsetWidth;
        el.classList.add("balance-pulse");
      }
    });
  }

  let latestTxId = null;

  async function syncAll() {
    if (document.visibilityState !== "visible") return;
    const session = getSession();
    const token = session?.token || localStorage.getItem("tme_token");
    if (!token) return;

    const headers = { Authorization: "Bearer " + token };

    // 1. Atualiza saldo
    try {
      const rMe = await fetch(API_BASE + "/api/me", { headers });
      if (rMe.ok) {
        const data = await rMe.json();
        const bal = data?.balance ?? data?.user?.balance;
        if (typeof bal === "number") {
          updateBalanceUI(bal);
          if (session && session.balance !== bal) {
            session.balance = bal;
            localStorage.setItem("tme_session", JSON.stringify(session));
          }
        }
      }
    } catch (_) {}

    // 2. Verifica transferências novas para o sininho
    try {
      const rTx = await fetch(API_BASE + "/api/transactions", { headers });
      if (rTx.ok) {
        const raw = await rTx.json();
        const list = Array.isArray(raw) ? raw : (raw?.transactions || raw?.items || []);
        const btnInbox = document.getElementById("btnInbox");
        if (list.length > 0 && btnInbox) {
          const newest = list[0];
          const id = String(newest.id ?? newest.created_at ?? "");
          latestTxId = id;
          const lastSeen = localStorage.getItem(LAST_TX_KEY);
          if (lastSeen && lastSeen !== id) {
            btnInbox.classList.add("has-unread");
          } else if (!lastSeen) {
            localStorage.setItem(LAST_TX_KEY, id);
          }
        }
      }
    } catch (_) {}
  }

  function bindBellClear() {
    const btnInbox = document.getElementById("btnInbox");
    if (!btnInbox) return;
    btnInbox.addEventListener("click", () => {
      btnInbox.classList.remove("has-unread");
      if (latestTxId) localStorage.setItem(LAST_TX_KEY, latestTxId);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      bindBellClear();
      syncAll();
      setInterval(syncAll, 25000);
    });
  } else {
    bindBellClear();
    syncAll();
    setInterval(syncAll, 25000);
  }
})();
