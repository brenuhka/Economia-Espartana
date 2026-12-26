(() => {
  'use strict';

  // Troque pela URL do Render quando publicar o back-end
  const API_URL = 'https://economia-espartana.onrender.com';

  const STORAGE_KEYS = {
    session: 'tme_session',
    token: 'tme_token',
    username: 'tme_username',
  };

  const AVAILABLE_OWNERS = new Set([
    '',
    'Tesouro Espartano',
    'Coroa de Esparta',
    '@Tesouro Monetário Espartano',
  ]);

  const DATA_URL = './dados-mapa.json';
  const MIN_ZOOM = 1;
  const MAX_ZOOM = 3.2;
  const ZOOM_STEP = 0.35;

  const viewport = document.getElementById('map-viewport');
  const stage = document.getElementById('map-stage');
  const mapImage = document.getElementById('map-image');
  const markersLayer = document.getElementById('markers-layer');
  const filterButtons = document.querySelectorAll('.filter-chip');

  const zoomInBtn = document.getElementById('zoom-in');
  const zoomOutBtn = document.getElementById('zoom-out');
  const zoomResetBtn = document.getElementById('zoom-reset');

  const detailCard = document.getElementById('detail-card');
  const cardClose = document.getElementById('card-close');
  const cardKicker = document.getElementById('card-kicker');
  const cardTitle = document.getElementById('card-title');
  const cardDetails = document.getElementById('card-details');
  const cardStatus = document.getElementById('card-status');
  const btnAcquire = document.getElementById('btn-acquire');
  const toastEl = document.getElementById('map-toast');

  const state = {
    zoom: 1,
    panX: 0,
    panY: 0,
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
    originPanX: 0,
    originPanY: 0,
    activeMarkerEl: null,
    selectedItem: null,
    filters: {
      casas: true,
      fazendas: true,
      lotes: true,
    },
    symbol: 'Dρ',
  };

  // Mantém o aspect-ratio do container pai idêntico ao da imagem carregada
  function syncStageAspectRatio() {
    const w = mapImage.naturalWidth || 2432;
    const h = mapImage.naturalHeight || 1642;
    stage.style.aspectRatio = `${w} / ${h}`;
    stage.style.width = `min(100vw, calc(100vh * ${w} / ${h}))`;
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
      const err = new Error('Sessão expirada. Faça login novamente.');
      err.status = 401;
      throw err;
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || 'Erro ao comunicar com o servidor.');
      err.status = res.status;
      throw err;
    }

    return data;
  }

  function formatDracma(value) {
    return `${state.symbol} ${new Intl.NumberFormat('pt-BR').format(Number(value) || 0)}`;
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    window.clearTimeout(showToast._timer);
    showToast._timer = window.setTimeout(() => {
      toastEl.classList.remove('is-visible');
    }, 3200);
  }

  // Aplica zoom e pan no container pai (.map-stage) que envolve imagem + marcadores
  function applyTransform() {
    const maxPanX = Math.max(0, (stage.offsetWidth * (state.zoom - 1)) / 2 + 120);
    const maxPanY = Math.max(0, (stage.offsetHeight * (state.zoom - 1)) / 2 + 120);

    if (state.zoom <= 1) {
      state.panX = Math.max(-40, Math.min(40, state.panX));
      state.panY = Math.max(-40, Math.min(40, state.panY));
    } else {
      state.panX = Math.max(-maxPanX, Math.min(maxPanX, state.panX));
      state.panY = Math.max(-maxPanY, Math.min(maxPanY, state.panY));
    }

    stage.style.setProperty('--zoom', state.zoom.toFixed(2));
    stage.style.setProperty('--pan-x', `${Math.round(state.panX)}px`);
    stage.style.setProperty('--pan-y', `${Math.round(state.panY)}px`);
  }

  function setZoom(nextZoom) {
    state.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoom));
    if (state.zoom === 1) {
      state.panX = 0;
      state.panY = 0;
    }
    applyTransform();
  }

  // Modo debug: Shift + clique no mapa imprime left/top (%) exatos no console e toast
  function logDebugCoords(event) {
    const rect = stage.getBoundingClientRect();
    const xPct = ((event.clientX - rect.left) / rect.width) * 100;
    const yPct = ((event.clientY - rect.top) / rect.height) * 100;
    if (xPct < 0 || xPct > 100 || yPct < 0 || yPct > 100) return;

    const left = Number(xPct.toFixed(1));
    const top = Number(yPct.toFixed(1));
    console.log(`[Mapa Debug] "left": ${left}, "top": ${top}`);
    showToast(`left: ${left}%, top: ${top}%`);
  }

  /**
   * Envia aquisição / aluguel para POST /api/properties/buy.
   */
  async function solicitarCompra(id) {
    const data = await apiFetch('/api/properties/buy', {
      method: 'POST',
      body: JSON.stringify({ propertyId: id }),
    });

    const protocolo = data.transaction ? `AS-${data.transaction.id}` : 'OK';
    return {
      ok: true,
      protocolo,
      property: data.property,
      balance: data.balance,
      message: `Aquisição concluída (${protocolo}). Novo saldo: ${formatDracma(data.balance)}.`,
    };
  }

  function createDetailRow(label, valueNode, valueClass = '') {
    const row = document.createElement('div');
    row.className = 'detail-row';

    const labelEl = document.createElement('span');
    labelEl.textContent = label;

    const valueEl = document.createElement('strong');
    if (valueClass) valueEl.className = valueClass;
    if (typeof valueNode === 'string') {
      valueEl.textContent = valueNode;
    } else {
      valueEl.appendChild(valueNode);
    }

    row.append(labelEl, valueEl);
    return row;
  }

  function setCardStatus(message, kind = '') {
    cardStatus.textContent = message;
    cardStatus.className = 'card-status';
    if (kind) cardStatus.classList.add(`is-${kind}`);
  }

  function openDetailCard(item, markerEl) {
    if (state.activeMarkerEl) {
      state.activeMarkerEl.classList.remove('is-selected');
    }
    state.activeMarkerEl = markerEl;
    state.selectedItem = item;
    markerEl.classList.add('is-selected');

    const disponivel = AVAILABLE_OWNERS.has(item.proprietario);

    cardDetails.replaceChildren();
    setCardStatus('');
    btnAcquire.disabled = !disponivel;
    btnAcquire.textContent = disponivel ? 'Adquirir / Alugar' : 'Já possui proprietário';

    if (item.tipo === 'casa') {
      cardKicker.textContent = 'Casa para Aluguel';
      cardTitle.textContent = `Casa #${String(item.numero).padStart(2, '0')}`;
      cardDetails.append(
        createDetailRow('Localização', item.localizacao),
        createDetailRow('Proprietário', item.proprietario),
        createDetailRow('Aluguel / semana', `${formatDracma(item.aluguelSemanal)} (dracmas-reais)`, 'price'),
        createDetailRow('Situação', disponivel ? 'Disponível' : 'Ocupada')
      );
    } else if (item.tipo === 'fazenda') {
      cardKicker.textContent = 'Fazenda das Clareiras';
      cardTitle.textContent = `Fazenda #${String(item.numero).padStart(2, '0')}`;
      cardDetails.append(
        createDetailRow('Produção', item.producao),
        createDetailRow('Proprietário', item.proprietario),
        createDetailRow('Lucro / semana', `${formatDracma(item.lucroSemanal)}`, 'price'),
        createDetailRow('Preço de compra', `${formatDracma(item.preco)} (dracmas-reais)`, 'price'),
        createDetailRow('Situação', disponivel ? 'Disponível' : 'Adquirida')
      );
    } else if (item.tipo === 'lote') {
      const colorFrag = document.createDocumentFragment();
      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      swatch.style.backgroundColor = item.corHex;
      colorFrag.append(swatch, document.createTextNode(item.corNome));

      cardKicker.textContent = 'Lote de Extrativismo Mineral';
      cardTitle.textContent = `Lote Mineral #${String(item.numero).padStart(2, '0')}`;
      cardDetails.append(
        createDetailRow('Demarcação', colorFrag),
        createDetailRow('Proprietário', item.proprietario),
        createDetailRow('Preço oficial', `${formatDracma(item.preco)} (dracmas-reais)`, 'price'),
        createDetailRow('Situação', disponivel ? 'Disponível' : 'Concedido')
      );
    }

    detailCard.classList.add('is-open');
    detailCard.setAttribute('aria-hidden', 'false');
  }

  function closeDetailCard() {
    if (state.activeMarkerEl) {
      state.activeMarkerEl.classList.remove('is-selected');
      state.activeMarkerEl = null;
    }
    state.selectedItem = null;
    detailCard.classList.remove('is-open');
    detailCard.setAttribute('aria-hidden', 'true');
  }

  function renderMarkers(data) {
    markersLayer.replaceChildren();
    const frag = document.createDocumentFragment();

    const registerMarkerClick = (el, item) => {
      el.addEventListener('pointerdown', (event) => {
        if (event.shiftKey) return;
        event.stopPropagation();
      });
      el.addEventListener('click', (event) => {
        if (event.shiftKey) {
          event.stopPropagation();
          logDebugCoords(event);
          return;
        }
        event.stopPropagation();
        openDetailCard(item, el);
      });
      el.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openDetailCard(item, el);
        }
      });
    };

    data.casas.forEach((casa) => {
      const el = document.createElement('div');
      el.className = 'marker marker--casa';
      el.dataset.group = 'casas';
      el.dataset.id = casa.id;
      el.style.left = `${casa.left}%`;
      el.style.top = `${casa.top}%`;
      el.textContent = String(casa.numero);
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-label', `Casa ${casa.numero} — ${casa.localizacao}`);
      el.title = `Casa #${casa.numero} · ${formatDracma(casa.aluguelSemanal)}/sem`;
      registerMarkerClick(el, casa);
      frag.appendChild(el);
    });

    data.fazendas.forEach((fazenda) => {
      const el = document.createElement('div');
      el.className = 'marker marker--fazenda';
      el.dataset.group = 'fazendas';
      el.dataset.id = fazenda.id;
      el.style.left = `${fazenda.left}%`;
      el.style.top = `${fazenda.top}%`;
      el.textContent = String(fazenda.numero);
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-label', `Fazenda ${fazenda.numero} — ${fazenda.producao}`);
      el.title = `Fazenda #${fazenda.numero} · ${formatDracma(fazenda.preco)}`;
      registerMarkerClick(el, fazenda);
      frag.appendChild(el);
    });

    data.lotes.forEach((lote) => {
      const el = document.createElement('div');
      el.className = 'marker marker--lote';
      el.dataset.group = 'lotes';
      el.dataset.id = lote.id;
      el.dataset.num = String(lote.numero);
      el.style.left = `${lote.left}%`;
      el.style.top = `${lote.top}%`;
      el.style.width = `${lote.width}%`;
      el.style.height = `${lote.height}%`;
      el.style.setProperty('--lot-color', lote.corHex);
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-label', `Lote Mineral ${lote.numero} (${lote.corNome})`);
      el.title = `Lote #${lote.numero} (${lote.corNome}) · ${formatDracma(lote.preco)}`;
      registerMarkerClick(el, lote);
      frag.appendChild(el);
    });

    markersLayer.appendChild(frag);
  }

  function applyFilters() {
    markersLayer.querySelectorAll('.marker').forEach((marker) => {
      const group = marker.dataset.group;
      marker.classList.toggle('is-hidden', !state.filters[group]);
    });
  }

  // Mescla coordenadas visuais do dados-mapa.json com dados ao vivo de GET /api/properties
  function mergeMapWithApiProperties(mapData, apiProperties) {
    const byId = new Map((apiProperties || []).map((p) => [p.id, p]));

    const casas = (mapData.casas || []).map((c) => {
      const live = byId.get(c.id);
      return {
        ...c,
        tipo: 'casa',
        localizacao: live ? live.location : c.localizacao,
        proprietario: live ? live.owner : c.proprietario,
        aluguelSemanal: live ? live.price_or_rent : c.aluguelSemanal,
      };
    });

    const fazendas = (mapData.fazendas || []).map((f) => {
      const live = byId.get(f.id);
      return {
        ...f,
        tipo: 'fazenda',
        proprietario: live ? live.owner : '@Tesouro Monetário Espartano',
        preco: live ? live.price_or_rent : f.preco,
      };
    });

    const lotes = (mapData.lotes || []).map((l) => {
      const live = byId.get(l.id);
      return {
        ...l,
        tipo: 'lote',
        proprietario: live ? live.owner : l.proprietario,
        preco: live ? live.price_or_rent : l.preco,
      };
    });

    return { casas, fazendas, lotes };
  }

  // Shift + clique no mapa para logar coordenadas %
  viewport.addEventListener('click', (event) => {
    if (event.shiftKey) {
      logDebugCoords(event);
    }
  });

  // Pan (mouse + touch via Pointer Events)
  viewport.addEventListener('pointerdown', (event) => {
    if (event.shiftKey) return;
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    state.dragging = true;
    state.dragStartX = event.clientX;
    state.dragStartY = event.clientY;
    state.originPanX = state.panX;
    state.originPanY = state.panY;
    viewport.classList.add('is-dragging');
    viewport.setPointerCapture(event.pointerId);
  });

  viewport.addEventListener('pointermove', (event) => {
    if (!state.dragging) return;
    state.panX = state.originPanX + (event.clientX - state.dragStartX);
    state.panY = state.originPanY + (event.clientY - state.dragStartY);
    applyTransform();
  });

  const endDrag = (event) => {
    if (!state.dragging) return;
    state.dragging = false;
    viewport.classList.remove('is-dragging');
    if (viewport.hasPointerCapture(event.pointerId)) {
      viewport.releasePointerCapture(event.pointerId);
    }
  };
  viewport.addEventListener('pointerup', endDrag);
  viewport.addEventListener('pointercancel', endDrag);

  // Zoom por scroll do mouse
  viewport.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      const delta = event.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP;
      setZoom(state.zoom + delta);
    },
    { passive: false }
  );

  zoomInBtn.addEventListener('click', () => setZoom(state.zoom + ZOOM_STEP));
  zoomOutBtn.addEventListener('click', () => setZoom(state.zoom - ZOOM_STEP));
  zoomResetBtn.addEventListener('click', () => {
    state.panX = 0;
    state.panY = 0;
    setZoom(1);
  });

  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.filter;
      state.filters[key] = !state.filters[key];
      btn.classList.toggle('is-active', state.filters[key]);
      applyFilters();
    });
  });

  cardClose.addEventListener('click', closeDetailCard);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeDetailCard();
  });

  btnAcquire.addEventListener('click', async () => {
    if (!state.selectedItem) return;
    btnAcquire.disabled = true;
    setCardStatus('Enviando solicitação ao Tesouro...', 'info');
    try {
      const res = await solicitarCompra(state.selectedItem.id);
      if (res.ok && res.property) {
        state.selectedItem.proprietario = res.property.owner;
        openDetailCard(state.selectedItem, state.activeMarkerEl);
        setCardStatus(res.message, 'success');
      } else {
        setCardStatus(res.message || 'Não foi possível concluir a aquisição.', 'error');
        btnAcquire.disabled = false;
      }
    } catch (err) {
      if (err.status === 401) return;
      setCardStatus(err.message || 'Falha ao enviar solicitação. Tente novamente.', 'error');
      btnAcquire.disabled = false;
    }
  });

  window.addEventListener('resize', () => {
    syncStageAspectRatio();
    applyTransform();
  });

  if (mapImage.complete) {
    syncStageAspectRatio();
  } else {
    mapImage.addEventListener('load', syncStageAspectRatio);
  }

  async function init() {
    if (!getToken()) {
      clearSessionAndRedirect();
      return;
    }

    try {
      const [mapRes, apiData] = await Promise.all([
        fetch(DATA_URL),
        apiFetch('/api/properties'),
      ]);

      if (!mapRes.ok) throw new Error(`HTTP ${mapRes.status} ao ler dados-mapa.json`);
      const mapData = await mapRes.json();

      if (apiData.simbolo) state.symbol = apiData.simbolo;
      else if (mapData.meta && mapData.meta.simbolo) state.symbol = mapData.meta.simbolo;

      const merged = mergeMapWithApiProperties(mapData, apiData.properties);
      renderMarkers(merged);
      applyFilters();
      applyTransform();
    } catch (err) {
      if (err.status === 401) return;
      console.error('[Clareiras] Erro ao inicializar mapa:', err);
      showToast(err.message || 'Erro ao carregar propriedades da API.');
    }
  }

  init();
})();
