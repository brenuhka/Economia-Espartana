(() => {
  'use strict';

  // Troque pela URL do Render quando publicar o back-end
  const API_URL = 'https://economia-espartana.onrender.com';

  const STORAGE_KEYS = {
    session: 'tme_session',
    token: 'tme_token',
    username: 'tme_username',
  };

  const SYMBOL = 'Dρ';

  const adminUserEl = document.getElementById('admin-user');
  const accessGuard = document.getElementById('access-guard');
  const guardMsg = document.getElementById('guard-msg');
  const adminContent = document.getElementById('admin-content');
  const statusEl = document.getElementById('global-status');

  const tabButtons = document.querySelectorAll('.tab-btn');
  const tabPanels = document.querySelectorAll('.tab-panel');

  // Treasury (Imprimir / Retirar) & Leaderboard
  const treasuryUsernameInput = document.getElementById('treasury-username');
  const treasuryAmountInput = document.getElementById('treasury-amount');
  const treasuryDescInput = document.getElementById('treasury-description');
  const btnMint = document.getElementById('btn-mint');
  const btnBurn = document.getElementById('btn-burn');
  const usersDatalist = document.getElementById('users-datalist');
  const leaderboardList = document.getElementById('leaderboard-list');
  const btnRefreshLeaderboard = document.getElementById('btn-refresh-leaderboard');

  // Settings
  const settingsForm = document.getElementById('settings-form');
  const taxRateInput = document.getElementById('tax-rate');
  const inflationRateInput = document.getElementById('inflation-rate');

  // News
  const newsForm = document.getElementById('news-form');
  const newsTitleInput = document.getElementById('news-title');
  const newsSummaryInput = document.getElementById('news-summary');
  const newsContentInput = document.getElementById('news-content');
  const newsImageUrlInput = document.getElementById('news-image-url');
  const newsImageFileInput = document.getElementById('news-image-file');
  const previewWrap = document.getElementById('news-img-preview-wrap');
  const previewImg = document.getElementById('news-img-preview');
  const clearImgBtn = document.getElementById('btn-clear-img');
  const newsList = document.getElementById('news-list');

  // Shop
  const shopForm = document.getElementById('shop-form');
  const shopNameInput = document.getElementById('shop-name');
  const shopCategoryInput = document.getElementById('shop-category');
  const shopPriceInput = document.getElementById('shop-price');
  const shopStockInput = document.getElementById('shop-stock');
  const shopDescInput = document.getElementById('shop-description');
  const shopImageUrlInput = document.getElementById('shop-image-url');
  const shopInflationNote = document.getElementById('shop-inflation-note');
  const shopList = document.getElementById('shop-list');

  // Transactions
  const txList = document.getElementById('tx-list');

  let uploadedImageBase64 = '';

  function formatDracma(value) {
    return `${SYMBOL} ${new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(Number(value) || 0)}`;
  }

  function setStatus(message, kind = 'info') {
    statusEl.textContent = message;
    statusEl.className = 'global-status';
    if (message && kind) statusEl.classList.add(`is-${kind}`);
  }

  function getToken() {
    const direct = localStorage.getItem(STORAGE_KEYS.token);
    if (direct) return direct;
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.session);
      const session = raw ? JSON.parse(raw) : null;
      return session && session.token ? session.token : '';
    } catch {
      return '';
    }
  }

  function clearSessionAndRedirect() {
    localStorage.removeItem(STORAGE_KEYS.session);
    localStorage.removeItem(STORAGE_KEYS.token);
    localStorage.removeItem(STORAGE_KEYS.username);
    window.location.href = './index.html';
  }

  async function apiFetch(path, options = {}) {
    const token = getToken();
    if (!token) {
      clearSessionAndRedirect();
      const err = new Error('Sessão expirada.');
      err.status = 401;
      throw err;
    }

    const headers = {
      ...(options.headers || {}),
      Authorization: `Bearer ${token}`,
    };
    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    const res = await fetch(`${API_URL}${path}`, { ...options, headers });

    if (res.status === 401) {
      clearSessionAndRedirect();
      const err = new Error('Sessão expirada.');
      err.status = 401;
      throw err;
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || 'Erro na API.');
      err.status = res.status;
      throw err;
    }

    return data;
  }

  function h(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([key, value]) => {
      if (value === null || value === undefined || value === false) return;
      if (key === 'class') node.className = value;
      else if (key.startsWith('on') && typeof value === 'function') {
        node.addEventListener(key.slice(2).toLowerCase(), value);
      } else {
        node.setAttribute(key, value === true ? '' : String(value));
      }
    });
    children.flat().forEach((child) => {
      if (child === null || child === undefined || child === false) return;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    });
    return node;
  }

  // Navegação por abas
  tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      tabButtons.forEach((b) => b.classList.toggle('is-active', b === btn));
      tabPanels.forEach((p) => p.classList.toggle('is-active', p.dataset.panel === target));
      setStatus('');
    });
  });

  // ---- Aba 1: Casa da Moeda & Leaderboard ----
  async function loadLeaderboard() {
    const data = await apiFetch('/api/leaderboard');
    const list = data.leaderboard || [];
    leaderboardList.replaceChildren();
    usersDatalist.replaceChildren();

    if (list.length === 0) {
      leaderboardList.appendChild(h('p', { class: 'panel-note' }, 'Nenhum guerreiro cadastrado ainda.'));
      return;
    }

    list.forEach((user) => {
      usersDatalist.appendChild(h('option', { value: user.username }));
      const row = h(
        'div',
        { class: 'item-row' },
        h(
          'div',
          { class: 'item-meta' },
          h('strong', { class: 'item-title' }, `#${user.rank} · ${user.username}`),
          h('span', { class: 'item-sub' }, `Função: ${user.role}`)
        ),
        h(
          'div',
          { class: 'row-actions' },
          h('span', { class: 'item-price' }, formatDracma(user.balance)),
          h(
            'button',
            {
              type: 'button',
              class: 'btn-outline',
              onClick: () => {
                treasuryUsernameInput.value = user.username;
                treasuryAmountInput.focus();
              },
            },
            'Selecionar'
          )
        )
      );
      leaderboardList.appendChild(row);
    });
  }

  async function runTreasuryAction(mode) {
    const username = treasuryUsernameInput.value.trim();
    const amount = Number(treasuryAmountInput.value);
    const description = treasuryDescInput.value.trim();

    if (!username || !Number.isFinite(amount) || amount <= 0) {
      setStatus('Informe um guerreiro válido e um valor maior que zero.', 'error');
      return;
    }

    const endpoint = mode === 'mint' ? '/api/admin/mint' : '/api/admin/burn';
    const label = mode === 'mint' ? 'Imprimindo e enviando' : 'Retirando';

    btnMint.disabled = true;
    btnBurn.disabled = true;
    setStatus(`${label} ${formatDracma(amount)} (${username})...`, 'info');

    try {
      const data = await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({ username, amount, description }),
      });
      const verb = mode === 'mint' ? 'creditado para' : 'retirado de';
      setStatus(
        `${formatDracma(amount)} ${verb} ${data.user.username}. Novo saldo: ${formatDracma(data.user.balance)}.`,
        'success'
      );
      treasuryAmountInput.value = '';
      treasuryDescInput.value = '';
      await Promise.all([loadLeaderboard(), loadTransactions()]);
    } catch (err) {
      if (err.status !== 401) setStatus(err.message, 'error');
    } finally {
      btnMint.disabled = false;
      btnBurn.disabled = false;
    }
  }

  btnMint.addEventListener('click', () => runTreasuryAction('mint'));
  btnBurn.addEventListener('click', () => runTreasuryAction('burn'));
  btnRefreshLeaderboard.addEventListener('click', async () => {
    try {
      await loadLeaderboard();
      setStatus('Leaderboard atualizado.', 'info');
    } catch (err) {
      if (err.status !== 401) setStatus(err.message, 'error');
    }
  });

  // ---- Aba 2: Impostos & Inflação ----
  async function loadSettings() {
    const data = await apiFetch('/api/settings');
    taxRateInput.value = String(data.tax_rate ?? 5);
    inflationRateInput.value = String(data.inflation_rate ?? 0);
  }

  settingsForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    setStatus('Salvando diretrizes imperiais...', 'info');
    try {
      const data = await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          tax_rate: Number(taxRateInput.value),
          inflation_rate: Number(inflationRateInput.value),
        }),
      });
      setStatus(
        `Atualizado: imposto em ${data.tax_rate}% e inflação em ${data.inflation_rate}%.`,
        'success'
      );
      await loadShop();
    } catch (err) {
      if (err.status !== 401) setStatus(err.message, 'error');
    }
  });

  // ---- Aba 3: Notícias ----
  newsImageFileInput.addEventListener('change', () => {
    const file = newsImageFileInput.files && newsImageFileInput.files[0];
    if (!file) return;
    if (file.size > 2_000_000) {
      setStatus('A imagem deve ter no máximo 2 MB.', 'error');
      newsImageFileInput.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      uploadedImageBase64 = String(reader.result || '');
      previewImg.src = uploadedImageBase64;
      previewWrap.hidden = false;
      newsImageUrlInput.value = '';
    };
    reader.readAsDataURL(file);
  });

  newsImageUrlInput.addEventListener('input', () => {
    const url = newsImageUrlInput.value.trim();
    if (url) {
      uploadedImageBase64 = '';
      newsImageFileInput.value = '';
      previewImg.src = url;
      previewWrap.hidden = false;
    } else if (!uploadedImageBase64) {
      previewWrap.hidden = true;
    }
  });

  clearImgBtn.addEventListener('click', () => {
    uploadedImageBase64 = '';
    newsImageFileInput.value = '';
    newsImageUrlInput.value = '';
    previewWrap.hidden = true;
    previewImg.removeAttribute('src');
  });

  async function loadNews() {
    const data = await apiFetch('/api/news');
    const items = data.news || [];
    newsList.replaceChildren();

    if (items.length === 0) {
      newsList.appendChild(h('p', { class: 'panel-note' }, 'Nenhuma manchete publicada.'));
      return;
    }

    items.forEach((article) => {
      const row = h(
        'div',
        { class: 'item-row' },
        h(
          'div',
          { class: 'item-meta' },
          h('strong', { class: 'item-title' }, article.title),
          h('span', { class: 'item-sub' }, `${article.summary} · por ${article.author}`)
        ),
        h(
          'div',
          { class: 'row-actions' },
          h('a', { href: `./noticia.html?id=${encodeURIComponent(article.id)}`, class: 'btn-outline' }, 'Ver'),
          h(
            'button',
            {
              type: 'button',
              class: 'btn-danger-sm',
              onClick: async () => {
                try {
                  await apiFetch(`/api/admin/news/${article.id}`, { method: 'DELETE' });
                  setStatus('Notícia removida.', 'success');
                  await loadNews();
                } catch (err) {
                  if (err.status !== 401) setStatus(err.message, 'error');
                }
              },
            },
            'Apagar'
          )
        )
      );
      newsList.appendChild(row);
    });
  }

  newsForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    setStatus('Publicando manchete...', 'info');
    try {
      const imageUrl = uploadedImageBase64 || newsImageUrlInput.value.trim();
      const data = await apiFetch('/api/admin/news', {
        method: 'POST',
        body: JSON.stringify({
          title: newsTitleInput.value.trim(),
          summary: newsSummaryInput.value.trim(),
          content: newsContentInput.value.trim(),
          image_url: imageUrl,
        }),
      });
      newsForm.reset();
      uploadedImageBase64 = '';
      previewWrap.hidden = true;
      setStatus(`Manchete publicada (#${data.article.id}).`, 'success');
      await loadNews();
    } catch (err) {
      if (err.status !== 401) setStatus(err.message, 'error');
    }
  });

  // ---- Aba 4: Loja Imperial ----
  async function loadShop() {
    const data = await apiFetch('/api/shop');
    const items = data.items || [];
    shopInflationNote.textContent = `Inflação imperial atual: ${data.inflation_rate}%. Preços exibidos já refletem o ajuste.`;
    shopList.replaceChildren();

    if (items.length === 0) {
      shopList.appendChild(h('p', { class: 'panel-note' }, 'Nenhum item cadastrado na Loja Imperial.'));
      return;
    }

    items.forEach((item) => {
      const row = h(
        'div',
        { class: 'item-row' },
        h(
          'div',
          { class: 'item-meta' },
          h('strong', { class: 'item-title' }, `${item.name} (${item.category})`),
          h('span', { class: 'item-sub' }, `${item.description || 'Sem descrição'} · Estoque: ${item.stock}`),
          h('span', { class: 'item-price' }, `Base: ${formatDracma(item.base_price)} · Com inflação: ${formatDracma(item.adjusted_price)}`)
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'btn-danger-sm',
            onClick: async () => {
              try {
                await apiFetch(`/api/admin/shop/${item.id}`, { method: 'DELETE' });
                setStatus('Item removido da Loja Imperial.', 'success');
                await loadShop();
              } catch (err) {
                if (err.status !== 401) setStatus(err.message, 'error');
              }
            },
          },
          'Remover'
        )
      );
      shopList.appendChild(row);
    });
  }

  shopForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    setStatus('Adicionando item à Loja Imperial...', 'info');
    try {
      await apiFetch('/api/admin/shop', {
        method: 'POST',
        body: JSON.stringify({
          name: shopNameInput.value.trim(),
          category: shopCategoryInput.value.trim() || 'Geral',
          price: Number(shopPriceInput.value),
          stock: Number(shopStockInput.value) || 0,
          description: shopDescInput.value.trim(),
          image_url: shopImageUrlInput ? shopImageUrlInput.value.trim() : '',
        }),
      });
      shopForm.reset();
      shopCategoryInput.value = 'Equipamento';
      shopStockInput.value = '10';
      setStatus('Item criado na Loja Imperial.', 'success');
      await loadShop();
    } catch (err) {
      if (err.status !== 401) setStatus(err.message, 'error');
    }
  });

  // ---- Aba 5: Registros (archeía-synallagón) ----
  async function loadTransactions() {
    const data = await apiFetch('/api/transactions?scope=all&limit=100');
    const rows = data.transactions || [];
    txList.replaceChildren();

    if (rows.length === 0) {
      txList.appendChild(h('p', { class: 'panel-note' }, 'Nenhum registro encontrado.'));
      return;
    }

    rows.forEach((tx) => {
      const descInput = h('input', { type: 'text', value: tx.description || '', 'aria-label': `Descrição #${tx.id}` });
      const amountInput = h('input', { type: 'number', min: '0.01', step: 'any', value: String(tx.amount), 'aria-label': `Valor #${tx.id}` });
      const typeInput = h('input', { type: 'text', value: tx.type || '', 'aria-label': `Tipo #${tx.id}` });
      const saveBtn = h(
        'button',
        {
          type: 'button',
          class: 'btn-primary btn-primary-sm',
          onClick: async () => {
            saveBtn.disabled = true;
            try {
              await apiFetch(`/api/admin/transactions/${tx.id}`, {
                method: 'PUT',
                body: JSON.stringify({
                  description: descInput.value.trim(),
                  amount: Number(amountInput.value),
                  type: typeInput.value.trim(),
                }),
              });
              setStatus(`Registro #${tx.protocolo || `AS-${tx.id}`} atualizado.`, 'success');
            } catch (err) {
              if (err.status !== 401) setStatus(err.message, 'error');
            } finally {
              saveBtn.disabled = false;
            }
          },
        },
        'Salvar'
      );

      txList.appendChild(
        h(
          'div',
          { class: 'item-row item-row--tx' },
          h(
            'div',
            { class: 'item-meta' },
            h('strong', { class: 'item-title' }, `#${tx.protocolo || `AS-${tx.id}`} · ${tx.sender} → ${tx.receiver}`),
            h('span', { class: 'item-sub' }, tx.created_at || '')
          ),
          h('div', { class: 'tx-edit-grid' }, descInput, amountInput, typeInput, saveBtn)
        )
      );
    });
  }

  async function init() {
    if (!getToken()) {
      clearSessionAndRedirect();
      return;
    }

    try {
      const me = await apiFetch('/api/me');
      const user = me.user || {};
      adminUserEl.textContent = `${user.username || '—'} (${user.role || 'cidadao'})`;

      if (user.role !== 'admin') {
        guardMsg.textContent = `O guerreiro "${user.username}" não possui permissão administrativa.`;
        accessGuard.hidden = false;
        adminContent.hidden = true;
        return;
      }

      accessGuard.hidden = true;
      adminContent.hidden = false;

      await Promise.all([loadLeaderboard(), loadSettings(), loadNews(), loadShop(), loadTransactions()]);
    } catch (err) {
      if (err.status === 401) return;
      guardMsg.textContent = err.message || 'Erro ao conectar ao servidor.';
      accessGuard.hidden = false;
    }
  }

  init();
})();
