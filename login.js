(() => {
  'use strict';

  // Troque pela URL do Render quando publicar o back-end
  const API_URL = 'https://economia-espartana.onrender.com';

  const STORAGE_KEYS = {
    session: 'tme_session',
    token: 'tme_token',
    username: 'tme_username',
  };

  // Coordenadas normalizadas (0..1) da tela do caixa em ./assets/atm-login.jpg
  const SCREEN_BOUNDS = {
    x: 0.379,
    y: 0.413,
    w: 0.242,
    h: 0.281,
    fallbackWidth: 1344,
    fallbackHeight: 756,
  };

  const scene = document.getElementById('scene');
  const bgImage = document.getElementById('bg-image');
  const hotspot = document.getElementById('screen-hotspot');
  const loginPanel = document.getElementById('login-panel');
  const loginForm = document.getElementById('login-form');
  const usernameInput = document.getElementById('username');
  const passwordInput = document.getElementById('password');
  const statusEl = document.getElementById('form-status');
  const btnLogin = document.getElementById('btn-login');
  const btnRegister = document.getElementById('btn-register');
  const btnClose = document.getElementById('btn-close');

  function saveSession(token, username) {
    localStorage.setItem(STORAGE_KEYS.token, token);
    localStorage.setItem(STORAGE_KEYS.username, username);
    localStorage.setItem(
      STORAGE_KEYS.session,
      JSON.stringify({
        user: username,
        username,
        token,
        loggedAt: new Date().toISOString(),
      })
    );
  }

  /**
   * Autenticação via API (POST /api/login).
   */
  async function apiLogin(user, pass) {
    const username = String(user || '').trim();
    const password = String(pass || '');

    if (!username || !password) {
      return { ok: false, message: 'Informe usuário e senha.' };
    }

    const res = await fetch(`${API_URL}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, message: data.error || 'Usuário ou senha inválidos.' };
    }

    const savedUser = data.user && data.user.username ? data.user.username : username;
    saveSession(data.token, savedUser);

    return {
      ok: true,
      user: savedUser,
      token: data.token,
    };
  }

  /**
   * Registro de novo guerreiro via API (POST /api/register).
   */
  async function apiRegister(user, pass) {
    const username = String(user || '').trim();
    const password = String(pass || '');

    if (username.length < 3) {
      return { ok: false, message: 'Use ao menos 3 caracteres para o usuário.' };
    }
    if (password.length < 4) {
      return { ok: false, message: 'A senha precisa ter ao menos 4 caracteres.' };
    }

    const res = await fetch(`${API_URL}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, message: data.error || 'Não foi possível criar a conta.' };
    }

    const savedUser = data.user && data.user.username ? data.user.username : username;
    saveSession(data.token, savedUser);

    return {
      ok: true,
      user: savedUser,
      token: data.token,
      message: `Conta criada! Bem-vindo, ${savedUser}.`,
    };
  }

  // Mantém a área clicável e o centro do zoom alinhados à imagem com object-fit: cover
  function syncScreenGeometry() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const iw = bgImage.naturalWidth || SCREEN_BOUNDS.fallbackWidth;
    const ih = bgImage.naturalHeight || SCREEN_BOUNDS.fallbackHeight;

    const scale = Math.max(vw / iw, vh / ih);
    const renderedW = iw * scale;
    const renderedH = ih * scale;
    const offsetX = (vw - renderedW) / 2;
    const offsetY = (vh - renderedH) / 2;

    const left = offsetX + renderedW * SCREEN_BOUNDS.x;
    const top = offsetY + renderedH * SCREEN_BOUNDS.y;
    const width = renderedW * SCREEN_BOUNDS.w;
    const height = renderedH * SCREEN_BOUNDS.h;
    const cx = left + width / 2;
    const cy = top + height / 2;

    const root = document.documentElement.style;
    root.setProperty('--screen-left', `${left}px`);
    root.setProperty('--screen-top', `${top}px`);
    root.setProperty('--screen-w', `${width}px`);
    root.setProperty('--screen-h', `${height}px`);
    root.setProperty('--screen-cx', `${cx}px`);
    root.setProperty('--screen-cy', `${cy}px`);
  }

  function setStatus(message, type = '') {
    statusEl.textContent = message;
    statusEl.className = 'form-status';
    if (type) statusEl.classList.add(`is-${type}`);
  }

  function setBusy(isBusy) {
    btnLogin.disabled = isBusy;
    btnRegister.disabled = isBusy;
  }

  function openPanel() {
    scene.classList.add('is-zoomed');
    loginPanel.classList.add('is-open');
    loginPanel.setAttribute('aria-hidden', 'false');
    hotspot.setAttribute('aria-expanded', 'true');
    setStatus('');
    window.setTimeout(() => usernameInput.focus(), 450);
  }

  function closePanel() {
    scene.classList.remove('is-zoomed');
    loginPanel.classList.remove('is-open');
    loginPanel.setAttribute('aria-hidden', 'true');
    hotspot.setAttribute('aria-expanded', 'false');
    setStatus('');
    hotspot.focus();
  }

  function redirectToMenu() {
    document.body.classList.add('is-exiting');
    window.setTimeout(() => {
      window.location.href = './menu.html';
    }, 680);
  }

  hotspot.addEventListener('click', openPanel);
  btnClose.addEventListener('click', closePanel);

  // Clicar fora do cartão fecha o zoom
  loginPanel.addEventListener('click', (event) => {
    if (event.target === loginPanel) closePanel();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && loginPanel.classList.contains('is-open')) {
      closePanel();
    }
  });

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    setBusy(true);
    setStatus('Verificando credenciais...');

    try {
      const result = await apiLogin(usernameInput.value, passwordInput.value);
      if (!result.ok) {
        setStatus(result.message, 'error');
        setBusy(false);
        return;
      }

      setStatus(`Bem-vindo, ${result.user}.`, 'success');
      redirectToMenu();
    } catch {
      setStatus('Erro ao conectar à API. Verifique se o servidor está ativo.', 'error');
      setBusy(false);
    }
  });

  btnRegister.addEventListener('click', async () => {
    setBusy(true);
    setStatus('Registrando guerreiro...');

    try {
      const result = await apiRegister(usernameInput.value, passwordInput.value);
      if (!result.ok) {
        setStatus(result.message, 'error');
        setBusy(false);
        return;
      }

      setStatus(result.message, 'success');
      redirectToMenu();
    } catch {
      setStatus('Erro ao conectar à API. Verifique se o servidor está ativo.', 'error');
      setBusy(false);
    }
  });

  window.addEventListener('resize', syncScreenGeometry);
  if (bgImage.complete) {
    syncScreenGeometry();
  } else {
    bgImage.addEventListener('load', syncScreenGeometry);
  }
})();
