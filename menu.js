(() => {
  'use strict';

  // Troque pela URL do Render quando publicar o back-end
  const API_URL = 'https://economia-espartana.onrender.com';

  const STORAGE_KEYS = {
    session: 'tme_session',
    token: 'tme_token',
    username: 'tme_username',
  };

  const CURRENCY = {
    name: 'dracma-real',
    plural: 'dracmas-reais',
    symbol: 'Dρ',
  };

  const AVAILABLE_OWNERS = new Set([
    '',
    'Tesouro Espartano',
    'Coroa de Esparta',
    '@Tesouro Monetário Espartano',
  ]);

  // Faixas oficiais de ativos do império
  const ASSET_RANGES = {
    casa: { label: 'Casas', singular: 'Casa', min: 1, max: 39 },
    fazenda: { label: 'Fazendas', singular: 'Fazenda', min: 1, max: 9 },
    lote: { label: 'Lotes Minerais', singular: 'Lote Mineral', min: 1, max: 11 },
  };

  // Dados auxiliares/mockados apenas para seções ainda sem rota dedicada no back-end
  const MOCK_DATA = {
    cidadaos: ['Leonidas', 'Gorgo', 'Brasidas', 'Lisandro', 'Pausanias', 'Aegis'],
    meusAtivos: [
      { categoria: 'casa', ativoId: 7, nome: 'Casa #07', referencia: 510 },
      { categoria: 'fazenda', ativoId: 2, nome: 'Fazenda #02', referencia: 980 },
      { categoria: 'lote', ativoId: 5, nome: 'Lote Mineral #05', referencia: 1420 },
    ],
    investimentos: [
      { categoria: 'casa', ativoId: 18, nome: 'Fundo Residencial — Casa #18', retorno: '+6,5% / ciclo', minimo: 150, detalhe: 'Reforma e arrendamento de moradias (Casas 1–39).' },
      { categoria: 'fazenda', ativoId: 6, nome: 'Safra Coletiva — Fazenda #06', retorno: '+9,2% / ciclo', minimo: 250, detalhe: 'Financiamento da colheita de verão (Fazendas 1–9).' },
      { categoria: 'lote', ativoId: 8, nome: 'Expedição Mineral — Lote #08', retorno: '+13,0% / ciclo', minimo: 400, detalhe: 'Extração compartilhada de terras raras (Lotes 1–11).' },
    ],
    anuncios: [
      { titulo: 'Vendo Casa #15 reformada', categoria: 'Casas (1–39)', autor: 'Brasidas', preco: 540, descricao: 'Aceito propostas em Dρ à vista ou parte em grãos.' },
      { titulo: 'Arrendo parte da Fazenda #03', categoria: 'Fazendas (1–9)', autor: 'Gorgo', preco: 210, descricao: 'Contrato sazonal para cultivo de oliveiras.' },
      { titulo: 'Compra de minério bruto', categoria: 'Lotes Minerais (1–11)', autor: 'Lisandro', preco: 180, descricao: 'Pago por lote entregue diretamente no arsenal.' },
    ],
    noticias: [
      { titulo: 'Safra das Clareiras supera expectativa', tag: 'Alta', tagClass: 'alta', data: '26/12/2026', resumo: 'As Fazendas 1–9 registraram colheita acima da média, elevando o retorno previsto das cotas agrícolas.' },
      { titulo: 'Procura por Casas 1–39 segue aquecida', tag: 'Estável', tagClass: 'estavel', data: '25/12/2026', resumo: 'O conselho manteve o imposto residencial inalterado enquanto novos guerreiros disputam lotes próximos à ágora.' },
      { titulo: 'Escavação intensa nos Lotes Minerais', tag: 'Atenção', tagClass: 'atencao', data: '24/12/2026', resumo: 'Os Lotes 1–11 passam por reavaliação de reservas antes do próximo leilão oficial em dracmas-reais.' },
    ],
  };

  const loggedUserEl = document.getElementById('logged-user');
  const balanceEl = document.getElementById('user-balance');
  const actionButtons = document.querySelectorAll('.menu-btn[data-action], .rail-btn[data-action], .hotspot-btn[data-action], .cart-fab[data-action]');
  const btnLogout = document.getElementById('btn-logout');
  const btnMap = document.getElementById('btn-map');
  const btnAdmin = document.getElementById('btn-admin');

  const modalBackdrop = document.getElementById('modal-backdrop');
  const modalKicker = document.getElementById('modal-kicker');
  const modalTitle = document.getElementById('modal-title');
  const modalBody = document.getElementById('modal-body');
  const modalFeedback = document.getElementById('modal-feedback');
  const modalClose = document.getElementById('modal-close');

  let currentUsername = '';
  let currentRole = 'cidadao';
  let currentModalAction = null;

  /**
   * Utilitário seguro para criação de elementos DOM (evita XSS).
   */
  function h(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([key, value]) => {
      if (value === null || value === undefined || value === false) return;
      if (key === 'class') node.className = value;
      else if (key.startsWith('on') && typeof value === 'function') {
        node.addEventListener(key.slice(2).toLowerCase(), value);
      } else if (key === 'text') {
        node.textContent = value;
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

  function formatDracma(value) {
    const num = Number(value) || 0;
    return `${CURRENCY.symbol} ${new Intl.NumberFormat('pt-BR').format(num)}`;
  }

  function padAssetId(id) {
    return String(id).padStart(2, '0');
  }

  function updateUserUI(username) {
    loggedUserEl.textContent = username || '—';
  }

  function updateBalanceUI(balance) {
    const formatted = new Intl.NumberFormat('pt-BR').format(Number(balance) || 0);
    balanceEl.textContent = `${CURRENCY.symbol} ${formatted}`;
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

  function getUsuarioLogado() {
    const direct = localStorage.getItem(STORAGE_KEYS.username);
    if (direct) return direct;
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.session);
      const session = raw ? JSON.parse(raw) : null;
      return session && (session.username || session.user) ? (session.username || session.user) : '';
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
      const err = new Error(data.error || 'Erro ao processar requisição.');
      err.status = res.status;
      throw err;
    }

    return data;
  }

  /**
   * Lê usuário e saldo oficial em dracma-real (Dρ) via GET /api/me.
   */
  async function getSaldo() {
    const data = await apiFetch('/api/me');
    const user = data.user || {};
    if (user.username) {
      currentUsername = user.username;
      localStorage.setItem(STORAGE_KEYS.username, user.username);
      updateUserUI(user.username);
    }
    currentRole = user.role || 'cidadao';
    if (btnAdmin) {
      btnAdmin.hidden = user.role !== 'admin';
    }
    return {
      saldo: Number(user.balance) || 0,
      role: currentRole,
      moeda: data.moeda || CURRENCY.name,
      simbolo: data.simbolo || CURRENCY.symbol,
    };
  }

  /**
   * Envia a intenção de transação para a API do Tesouro.
   * Não altera o saldo localmente — atualiza apenas com o retorno oficial do servidor.
   */
  async function enviarTransacao(tipo, payload) {
    try {
      if (tipo === 'transferir') {
        const data = await apiFetch('/api/transfer', {
          method: 'POST',
          body: JSON.stringify({
            receiver: payload.destinatario,
            amount: payload.valor,
            description: payload.nota || '',
          }),
        });
        updateBalanceUI(data.balance);
        const protocolo = data.transaction ? `AS-${data.transaction.id}` : 'OK';
        const taxInfo =
          data.tax_amount > 0
            ? ` Taxa imperial (${data.tax_rate}%): ${formatDracma(data.tax_amount)}. Líquido: ${formatDracma(data.net_amount)}.`
            : '';
        return {
          ok: true,
          protocolo,
          message: `Transferência concluída (${protocolo}).${taxInfo} Saldo atualizado: ${formatDracma(data.balance)}.`,
        };
      }

      if (tipo === 'comprar') {
        const propertyId = payload.propertyId || `${payload.categoria}-${padAssetId(payload.ativoId)}`;
        const data = await apiFetch('/api/properties/buy', {
          method: 'POST',
          body: JSON.stringify({ propertyId }),
        });
        updateBalanceUI(data.balance);
        const protocolo = data.transaction ? `AS-${data.transaction.id}` : 'OK';
        return {
          ok: true,
          protocolo,
          message: `${data.property.name} adquirida (${protocolo}). Saldo atualizado: ${formatDracma(data.balance)}.`,
        };
      }

      return {
        ok: true,
        message: 'Ação registrada localmente (aguardando rota dedicada na API).',
      };
    } catch (err) {
      if (err.status === 401) throw err;
      return {
        ok: false,
        message: err.message || 'Erro ao enviar transação.',
      };
    }
  }

  function setFeedback(text, kind = 'info') {
    modalFeedback.textContent = text;
    modalFeedback.className = 'modal-feedback';
    if (text && kind) modalFeedback.classList.add(`is-${kind}`);
  }

  function clearFeedback() {
    setFeedback('', '');
  }

  function buildAssetNumberOptions(categoria) {
    const range = ASSET_RANGES[categoria];
    const options = [];
    for (let i = range.min; i <= range.max; i += 1) {
      options.push(
        h('option', { value: String(i) }, `${range.singular} #${padAssetId(i)}`)
      );
    }
    return options;
  }

  // --- Builders de conteúdo dos modais ---

  function renderTransferir() {
    const inputDestino = h('input', {
      type: 'text',
      list: 'cidadaos-list',
      placeholder: 'Ex: Leonidas',
      required: true,
    });
    const datalist = h(
      'datalist',
      { id: 'cidadaos-list' },
      MOCK_DATA.cidadaos.map((c) => h('option', { value: c }))
    );
    const inputValor = h('input', {
      type: 'number',
      min: '0.01',
      step: 'any',
      placeholder: '100',
      required: true,
    });
    const inputNota = h('input', {
      type: 'text',
      maxlength: '160',
      placeholder: 'Ex: Pagamento de suprimentos',
    });
    const cmdPreview = h('div', { class: 'cmd-preview' }, '.pay @cidadao 0');
    const submitBtn = h('button', { type: 'submit', class: 'action-btn' }, 'Enviar transferência');

    const updatePreview = () => {
      const target = inputDestino.value.trim().replace(/^@/, '') || 'cidadao';
      const val = Number(inputValor.value) || 0;
      cmdPreview.textContent = `.pay @${target} ${val} (${CURRENCY.symbol})`;
    };
    inputDestino.addEventListener('input', updatePreview);
    inputValor.addEventListener('input', updatePreview);

    const form = h(
      'form',
      {
        class: 'modal-form',
        onSubmit: async (event) => {
          event.preventDefault();
          const destinatario = inputDestino.value.trim();
          const valor = Number(inputValor.value);
          if (!destinatario || !Number.isFinite(valor) || valor <= 0) {
            setFeedback('Informe um cidadão válido e um valor maior que zero.', 'error');
            return;
          }
          submitBtn.disabled = true;
          setFeedback('Enviando ordem ao Tesouro...', 'info');
          try {
            const res = await enviarTransacao('transferir', {
              comando: '.pay',
              destinatario,
              valor,
              moeda: CURRENCY.name,
              nota: inputNota.value.trim(),
            });
            setFeedback(res.message, res.ok ? 'success' : 'error');
            if (res.ok) {
              form.reset();
              updatePreview();
            }
          } catch {
            // 401 já redireciona
          } finally {
            submitBtn.disabled = false;
          }
        },
      },
      h('p', { class: 'modal-note' }, 'Envie dracmas-reais (Dρ) para outro cidadão (equivalente ao comando .pay).'),
      h(
        'div',
        { class: 'form-grid' },
        h('label', { class: 'field' }, h('span', {}, 'Cidadão destinatário'), inputDestino, datalist),
        h('label', { class: 'field' }, h('span', {}, 'Valor (Dρ)'), inputValor)
      ),
      h('label', { class: 'field' }, h('span', {}, 'Motivo (opcional)'), inputNota),
      cmdPreview,
      submitBtn
    );

    modalBody.appendChild(form);
  }

  function renderInvestir() {
    let filtro = 'todos';
    const listWrap = h('div', { class: 'card-list' });
    const tabsWrap = h('div', { class: 'tab-row' });

    const filtros = [
      { key: 'todos', label: 'Todos' },
      { key: 'casa', label: 'Casas (1–39)' },
      { key: 'fazenda', label: 'Fazendas (1–9)' },
      { key: 'lote', label: 'Lotes Minerais (1–11)' },
    ];

    const renderList = () => {
      listWrap.replaceChildren();
      const items = MOCK_DATA.investimentos.filter(
        (item) => filtro === 'todos' || item.categoria === filtro
      );
      items.forEach((item) => {
        const valorInput = h('input', {
          type: 'number',
          min: String(item.minimo),
          step: '10',
          value: String(item.minimo),
          style: 'width: 110px; padding: 0.36rem 0.5rem; border-radius: 4px; border: 1px solid rgba(214,162,76,.34); background: rgba(255,255,255,.06); color: #f4ecdd;',
          'aria-label': `Valor em Dρ para ${item.nome}`,
        });
        const btn = h(
          'button',
          {
            type: 'button',
            class: 'action-btn action-btn--sm',
            onClick: async () => {
              const valor = Number(valorInput.value);
              if (!Number.isFinite(valor) || valor < item.minimo) {
                setFeedback(`O aporte mínimo para ${item.nome} é ${formatDracma(item.minimo)}.`, 'error');
                return;
              }
              btn.disabled = true;
              setFeedback('Enviando intenção de aporte...', 'info');
              const res = await enviarTransacao('investir', {
                categoria: item.categoria,
                ativoId: item.ativoId,
                nome: item.nome,
                valor,
                moeda: CURRENCY.name,
              });
              setFeedback(res.message, res.ok ? 'success' : 'error');
              btn.disabled = false;
            },
          },
          'Investir'
        );

        listWrap.appendChild(
          h(
            'div',
            { class: 'item-card' },
            h(
              'div',
              { class: 'item-meta' },
              h('strong', { class: 'item-title' }, item.nome),
              h('span', { class: 'item-sub' }, item.detalhe),
              h('span', { class: 'tag tag--alta' }, `Retorno est.: ${item.retorno}`)
            ),
            h(
              'div',
              { class: 'item-right' },
              h('span', { class: 'item-sub' }, `Mín: ${formatDracma(item.minimo)}`),
              h('div', { style: 'display:flex; gap:0.4rem; align-items:center;' }, valorInput, btn)
            )
          )
        );
      });
    };

    filtros.forEach((f) => {
      const tab = h(
        'button',
        {
          type: 'button',
          class: `tab-btn${f.key === filtro ? ' is-active' : ''}`,
          onClick: () => {
            filtro = f.key;
            tabsWrap.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('is-active'));
            tab.classList.add('is-active');
            renderList();
          },
        },
        f.label
      );
      tabsWrap.appendChild(tab);
    });

    modalBody.append(
      h('p', { class: 'modal-note' }, 'Aportes simulados em Casas (1–39), Fazendas (1–9) e Lotes Minerais (1–11).'),
      tabsWrap,
      listWrap
    );
    renderList();
  }

  async function renderComprar() {
    let filtro = 'todos';
    let properties = [];
    const listWrap = h('div', { class: 'card-list' });
    const tabsWrap = h('div', { class: 'tab-row' });

    const filtros = [
      { key: 'todos', label: 'Todos' },
      { key: 'casa', label: 'Casas (1–39)' },
      { key: 'fazenda', label: 'Fazendas (1–9)' },
      { key: 'lote', label: 'Lotes Minerais (1–11)' },
    ];

    const renderList = () => {
      listWrap.replaceChildren();
      const items = properties.filter(
        (item) => filtro === 'todos' || item.category === filtro
      );
      if (items.length === 0) {
        listWrap.appendChild(h('p', { class: 'modal-note' }, 'Nenhuma propriedade encontrada.'));
        return;
      }

      items.forEach((item) => {
        const disponivel = AVAILABLE_OWNERS.has(item.owner);
        const btn = h(
          'button',
          {
            type: 'button',
            class: 'action-btn action-btn--sm',
            disabled: !disponivel,
            onClick: async () => {
              btn.disabled = true;
              setFeedback('Enviando ordem de compra...', 'info');
              try {
                const res = await enviarTransacao('comprar', { propertyId: item.id });
                setFeedback(res.message, res.ok ? 'success' : 'error');
                if (res.ok) {
                  item.owner = currentUsername || 'Você';
                  renderList();
                } else {
                  btn.disabled = false;
                }
              } catch {
                // 401 já redireciona
              }
            },
          },
          disponivel ? 'Solicitar compra' : 'Indisponível'
        );

        listWrap.appendChild(
          h(
            'div',
            { class: 'item-card' },
            h(
              'div',
              { class: 'item-meta' },
              h('strong', { class: 'item-title' }, item.name),
              h('span', { class: 'item-sub' }, `${item.location} · ${item.yield_or_detail || ''}`),
              h('span', { class: 'item-sub' }, `Proprietário: ${item.owner}`)
            ),
            h(
              'div',
              { class: 'item-right' },
              h('span', { class: 'item-price' }, formatDracma(item.price_or_rent)),
              btn
            )
          )
        );
      });
    };

    filtros.forEach((f) => {
      const tab = h(
        'button',
        {
          type: 'button',
          class: `tab-btn${f.key === filtro ? ' is-active' : ''}`,
          onClick: () => {
            filtro = f.key;
            tabsWrap.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('is-active'));
            tab.classList.add('is-active');
            renderList();
          },
        },
        f.label
      );
      tabsWrap.appendChild(tab);
    });

    listWrap.appendChild(h('p', { class: 'modal-note' }, 'Carregando propriedades do Tesouro...'));
    modalBody.append(
      h('p', { class: 'modal-note' }, 'Propriedades oficiais: Casas (1–39), Fazendas (1–9) e Lotes Minerais (1–11).'),
      tabsWrap,
      listWrap
    );

    try {
      const data = await apiFetch('/api/properties');
      properties = data.properties || [];
      renderList();
    } catch (err) {
      if (err.status === 401) return;
      listWrap.replaceChildren(
        h('p', { class: 'modal-note' }, err.message || 'Erro ao carregar propriedades da API.')
      );
      setFeedback('Não foi possível carregar o catálogo da API.', 'error');
    }
  }

  function renderVender() {
    const selectCategoria = h(
      'select',
      {},
      h('option', { value: 'casa' }, 'Casas (1–39)'),
      h('option', { value: 'fazenda' }, 'Fazendas (1–9)'),
      h('option', { value: 'lote' }, 'Lotes Minerais (1–11)')
    );
    const selectAtivo = h('select', {}, buildAssetNumberOptions('casa'));
    const inputPreco = h('input', {
      type: 'number',
      min: '1',
      step: '1',
      placeholder: '500',
      required: true,
    });
    const submitBtn = h('button', { type: 'submit', class: 'action-btn' }, 'Publicar ordem de venda');

    selectCategoria.addEventListener('change', () => {
      selectAtivo.replaceChildren(...buildAssetNumberOptions(selectCategoria.value));
    });

    const form = h(
      'form',
      {
        class: 'modal-form',
        onSubmit: async (event) => {
          event.preventDefault();
          const preco = Number(inputPreco.value);
          if (!Number.isFinite(preco) || preco <= 0) {
            setFeedback('Informe um preço válido em dracmas-reais (Dρ).', 'error');
            return;
          }
          submitBtn.disabled = true;
          setFeedback('Enviando ordem de venda...', 'info');
          const res = await enviarTransacao('vender', {
            categoria: selectCategoria.value,
            ativoId: Number(selectAtivo.value),
            preco,
            moeda: CURRENCY.name,
          });
          setFeedback(res.message, res.ok ? 'success' : 'error');
          submitBtn.disabled = false;
        },
      },
      h(
        'div',
        { class: 'form-grid' },
        h('label', { class: 'field' }, h('span', {}, 'Categoria'), selectCategoria),
        h('label', { class: 'field' }, h('span', {}, 'Ativo'), selectAtivo),
        h('label', { class: 'field' }, h('span', {}, 'Preço pedido (Dρ)'), inputPreco)
      ),
      submitBtn
    );

    const ownedWrap = h('div', { class: 'card-list' });
    MOCK_DATA.meusAtivos.forEach((item) => {
      ownedWrap.appendChild(
        h(
          'div',
          { class: 'item-card' },
          h(
            'div',
            { class: 'item-meta' },
            h('strong', { class: 'item-title' }, item.nome),
            h('span', { class: 'item-sub' }, `Referência de mercado: ${formatDracma(item.referencia)}`)
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'action-btn action-btn--sm',
              onClick: () => {
                selectCategoria.value = item.categoria;
                selectAtivo.replaceChildren(...buildAssetNumberOptions(item.categoria));
                selectAtivo.value = String(item.ativoId);
                inputPreco.value = String(item.referencia);
                inputPreco.focus();
                setFeedback(`${item.nome} selecionado no formulário acima.`, 'info');
              },
            },
            'Selecionar'
          )
        )
      );
    });

    modalBody.append(
      h('p', { class: 'modal-note' }, 'Registre uma intenção de venda para Casas (1–39), Fazendas (1–9) ou Lotes Minerais (1–11).'),
      form,
      h('hr', { class: 'section-divider' }),
      h('span', { class: 'badge-label' }, 'Ativos simulados em posse'),
      ownedWrap
    );
  }

  function renderAnunciar() {
    const inputTitulo = h('input', {
      type: 'text',
      maxlength: '60',
      placeholder: 'Ex: Vendo cota da Fazenda #02',
      required: true,
    });
    const selectCat = h(
      'select',
      {},
      h('option', { value: 'Casas (1–39)' }, 'Casas (1–39)'),
      h('option', { value: 'Fazendas (1–9)' }, 'Fazendas (1–9)'),
      h('option', { value: 'Lotes Minerais (1–11)' }, 'Lotes Minerais (1–11)'),
      h('option', { value: 'Serviços / Outros' }, 'Serviços / Outros')
    );
    const inputPreco = h('input', {
      type: 'number',
      min: '0',
      step: '1',
      placeholder: 'Opcional (Dρ)',
    });
    const inputDesc = h('textarea', {
      maxlength: '200',
      placeholder: 'Descreva condições, troca ou detalhes da oferta.',
      required: true,
    });
    const submitBtn = h('button', { type: 'submit', class: 'action-btn' }, 'Publicar anúncio');
    const listWrap = h('div', { class: 'card-list' });

    const loadAds = async () => {
      listWrap.replaceChildren(h('p', { class: 'modal-note' }, 'Carregando mural...'));
      try {
        const res = await fetch(`${API_URL}/api/ads`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Erro ao carregar anúncios.');

        const ads = data.ads || [];
        listWrap.replaceChildren();
        if (ads.length === 0) {
          listWrap.appendChild(h('p', { class: 'modal-note' }, 'Nenhum anúncio publicado ainda.'));
          return;
        }

        ads.forEach((anuncio) => {
          const precoTexto = anuncio.price !== null && anuncio.price !== undefined
            ? formatDracma(anuncio.price)
            : 'A combinar';

          listWrap.appendChild(
            h(
              'div',
              { class: 'item-card item-card--stack' },
              h(
                'div',
                { style: 'display:flex; justify-content:space-between; gap:0.6rem; align-items:center;' },
                h('strong', { class: 'item-title' }, anuncio.title),
                h('span', { class: 'item-price' }, precoTexto)
              ),
              h('span', { class: 'item-sub' }, anuncio.description),
              h('span', { class: 'item-sub' }, `${anuncio.category} · por @${anuncio.author}`)
            )
          );
        });
      } catch (err) {
        listWrap.replaceChildren(
          h('p', { class: 'modal-note' }, err.message || 'Não foi possível carregar o mural.')
        );
      }
    };

    const form = h(
      'form',
      {
        class: 'modal-form',
        onSubmit: async (event) => {
          event.preventDefault();
          const title = inputTitulo.value.trim();
          const description = inputDesc.value.trim();
          if (!title || !description) {
            setFeedback('Preencha título e descrição do anúncio.', 'error');
            return;
          }

          submitBtn.disabled = true;
          setFeedback('Publicando anúncio no mural...', 'info');
          try {
            await apiFetch('/api/ads', {
              method: 'POST',
              body: JSON.stringify({
                title,
                category: selectCat.value,
                price: inputPreco.value === '' ? null : Number(inputPreco.value),
                description,
              }),
            });
            setFeedback('Anúncio publicado com sucesso!', 'success');
            form.reset();
            await loadAds();
          } catch (err) {
            if (err.status !== 401) {
              setFeedback(err.message || 'Erro ao publicar anúncio.', 'error');
            }
          } finally {
            submitBtn.disabled = false;
          }
        },
      },
      h('label', { class: 'field' }, h('span', {}, 'Título'), inputTitulo),
      h(
        'div',
        { class: 'form-grid' },
        h('label', { class: 'field' }, h('span', {}, 'Categoria'), selectCat),
        h('label', { class: 'field' }, h('span', {}, 'Valor sugerido (Dρ)'), inputPreco)
      ),
      h('label', { class: 'field' }, h('span', {}, 'Descrição'), inputDesc),
      submitBtn
    );

    modalBody.append(
      form,
      h('hr', { class: 'section-divider' }),
      h('span', { class: 'badge-label' }, 'Mural recente'),
      listWrap
    );

    loadAds();
  }

  function renderRegistro() {
    let scope = 'me';
    const listWrap = h('div', {});
    const tabsWrap = h('div', { class: 'tab-row' });

    const scopes = [
      { key: 'me', label: 'Minhas transações' },
      { key: 'all', label: 'Registro geral' },
    ];

    const loadTransactions = async () => {
      listWrap.replaceChildren(h('p', { class: 'modal-note' }, 'Consultando archeía-synallagón...'));
      try {
        const data = await apiFetch(`/api/transactions?scope=${scope}`);
        const rows = data.transactions || [];
        listWrap.replaceChildren();

        if (rows.length === 0) {
          listWrap.appendChild(h('p', { class: 'modal-note' }, 'Nenhuma transação registrada ainda.'));
          return;
        }

        rows.forEach((entry) => {
          const isIncoming = entry.receiver.toLowerCase() === currentUsername.toLowerCase();
          const sinal = isIncoming ? '+' : '−';
          const priceClass = isIncoming ? 'item-price item-price--in' : 'item-price item-price--out';
          const titulo = `${entry.sender} → ${entry.receiver}`;
          const detalhe = [entry.description || entry.type, entry.created_at].filter(Boolean).join(' · ');

          listWrap.appendChild(
            h(
              'div',
              { class: 'ledger-row' },
              h('strong', { class: 'item-title' }, titulo),
              h('span', { class: priceClass }, `${sinal} ${formatDracma(entry.amount)}`),
              h('span', { class: 'item-sub' }, detalhe),
              h('span', { class: 'ledger-id' }, `#${entry.protocolo || `AS-${entry.id}`}`)
            )
          );
        });
      } catch (err) {
        if (err.status === 401) return;
        listWrap.replaceChildren(
          h('p', { class: 'modal-note' }, err.message || 'Erro ao carregar histórico.')
        );
        setFeedback('Não foi possível consultar o histórico na API.', 'error');
      }
    };

    scopes.forEach((s) => {
      const tab = h(
        'button',
        {
          type: 'button',
          class: `tab-btn${s.key === scope ? ' is-active' : ''}`,
          onClick: () => {
            scope = s.key;
            tabsWrap.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('is-active'));
            tab.classList.add('is-active');
            loadTransactions();
          },
        },
        s.label
      );
      tabsWrap.appendChild(tab);
    });

    modalBody.append(
      h(
        'div',
        { class: 'ledger-head' },
        h('span', {}, 'archeía-synallagón · ἀρχεῖα συναλλαγῶν'),
        h('span', {}, 'Livro Razão')
      ),
      tabsWrap,
      listWrap
    );
    loadTransactions();
  }

  async function renderNoticias() {
    const listWrap = h('div', { class: 'card-list' },
      h('p', { class: 'modal-note' }, 'Carregando manchetes do Império Espartano...')
    );
    modalBody.append(
      h('p', { class: 'modal-note' }, 'Boletins oficiais do Tesouro Monetário Espartano. Clique em uma manchete para ler na íntegra.'),
      listWrap
    );

    try {
      const res = await fetch(`${API_URL}/api/news`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao carregar notícias.');

      const items = data.news || [];
      listWrap.replaceChildren();
      if (items.length === 0) {
        listWrap.appendChild(h('p', { class: 'modal-note' }, 'Nenhuma manchete publicada ainda.'));
        return;
      }

      items.forEach((news) => {
        const hasImg = Boolean(news.image_url);
        const card = h(
          'a',
          {
            href: `./noticia.html?id=${encodeURIComponent(news.id)}`,
            class: hasImg ? 'news-card' : 'news-card news-card--no-img',
          },
          hasImg ? h('img', { src: news.image_url, alt: news.title, class: 'news-thumb', loading: 'lazy' }) : null,
          h(
            'div',
            { class: 'news-copy' },
            h('strong', { class: 'item-title' }, news.title),
            h('span', { class: 'item-sub' }, news.summary),
            h('span', { class: 'news-read' }, 'Ler notícia completa →')
          )
        );
        listWrap.appendChild(card);
      });
    } catch (err) {
      listWrap.replaceChildren(
        h('p', { class: 'modal-note' }, err.message || 'Erro ao consultar notícias da API.')
      );
      setFeedback('Não foi possível carregar as manchetes.', 'error');
    }
  }

  async function renderLeaderboard() {
    const listWrap = h(
      'div',
      { class: 'card-list' },
      h('p', { class: 'modal-note' }, 'Consultando o tesouro imperial...')
    );

    modalBody.append(
      h('p', { class: 'modal-note' }, 'Ranking oficial dos guerreiros por saldo em dracmas-reais (Dρ).'),
      listWrap
    );

    try {
      const res = await fetch(`${API_URL}/api/leaderboard`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao carregar ranking.');

      const rows = data.leaderboard || [];
      listWrap.replaceChildren();

      if (rows.length === 0) {
        listWrap.appendChild(h('p', { class: 'modal-note' }, 'Nenhum guerreiro registrado ainda.'));
        return;
      }

      rows.forEach((entry) => {
        const isMe = entry.username.toLowerCase() === currentUsername.toLowerCase();
        listWrap.appendChild(
          h(
            'div',
            {
              class: 'item-card',
              style: isMe ? 'border-color: var(--gold-bright); background: rgba(214, 162, 76, 0.12);' : '',
            },
            h(
              'div',
              { class: 'item-meta' },
              h('strong', { class: 'item-title' }, `#${entry.rank} — ${entry.username}${isMe ? ' (você)' : ''}`),
              h('span', { class: 'item-sub' }, entry.role === 'admin' ? 'Administrador' : 'Cidadão')
            ),
            h(
              'div',
              { class: 'item-right' },
              h('span', { class: 'item-price' }, formatDracma(entry.balance))
            )
          )
        );
      });
    } catch (err) {
      listWrap.replaceChildren(
        h('p', { class: 'modal-note' }, err.message || 'Erro ao consultar o ranking.')
      );
      setFeedback('Não foi possível carregar o leaderboard.', 'error');
    }
  }

  // Catálogo base da Loja do Tesouro (valores base multiplicados pelo fator de inflação)
  const BASE_MONEY_SUPPLY = 10000;
  let currentInflation = {
    factor: 1.0,
    totalSupply: BASE_MONEY_SUPPLY,
    source: 'estimado',
  };

  const TREASURY_SUPPLIES = [
    { id: 'semente-oliva', nome: 'Sementes de Oliveira', categoria: 'Semente', basePrice: 25, detalhe: 'Plantio básico para Fazendas (1–9).' },
    { id: 'semente-trigo', nome: 'Sementes de Trigo', categoria: 'Semente', basePrice: 40, detalhe: 'Colheita rápida em Fazendas (1–9).' },
    { id: 'pa-ferro', nome: 'Pá de Ferro', categoria: 'Ferramenta', basePrice: 60, detalhe: 'Aumenta o rendimento da preparação de solo.' },
    { id: 'picareta-bronze', nome: 'Picareta de Bronze', categoria: 'Ferramenta', basePrice: 95, detalhe: 'Essencial para extração em Lotes Minerais (1–11).' },
  ];

  const GOVERNMENT_BUYBACK = [
    { id: 'minerio-ferro', nome: 'Minério de Ferro', basePrice: 30, detalhe: 'Compra direta pelo Tesouro Nacional.' },
    { id: 'terra-rara', nome: 'Terras Raras', basePrice: 120, detalhe: 'Minério estratégico dos Lotes 1–11.' },
    { id: 'saca-trigo', nome: 'Saca de Trigo', basePrice: 22, detalhe: 'Colheita das Fazendas 1–9.' },
  ];

  function applyInflation(basePrice) {
    return Math.max(1, Math.round((Number(basePrice) || 0) * currentInflation.factor));
  }

  async function fetchInflation() {
    let totalCirculante = 0;
    try {
      const lbRes = await fetch(`${API_URL}/api/leaderboard`);
      if (lbRes.ok) {
        const lbData = await lbRes.json();
        const rows = lbData.leaderboard || [];
        totalCirculante = rows.reduce((acc, r) => acc + (Number(r.balance) || 0), 0);
      }
    } catch {}

    try {
      const res = await fetch(`${API_URL}/api/shop`);
      if (res.ok) {
        const data = await res.json();
        const minted = Number(
          data.total_minted ?? data.minted_total ?? data.circulating_supply ?? data.total_supply
        );
        const baseline = Number(
          data.baseline_supply ?? data.base_supply ?? BASE_MONEY_SUPPLY
        );
        if (Number.isFinite(minted) && minted > 0 && Number.isFinite(baseline) && baseline > 0) {
          currentInflation = {
            factor: Math.max(1.0, minted / baseline),
            totalSupply: minted,
            source: 'emissão',
          };
          return currentInflation;
        }
        const rate = Number(data.inflation_rate);
        // Só usa o inflation_rate da API se ele for maior que 0
        if (Number.isFinite(rate) && rate > 0) {
          currentInflation = {
            factor: Math.max(1.0, 1 + rate / 100),
            totalSupply: totalCirculante,
            source: totalCirculante > 0 ? 'circulação' : 'api',
          };
          return currentInflation;
        }
      }
    } catch {}

    // Fallback automático: usa a soma real em circulação dividida pelo BASE_MONEY_SUPPLY (10000)
    currentInflation = {
      factor: Math.max(1.0, totalCirculante / BASE_MONEY_SUPPLY),
      totalSupply: totalCirculante,
      source: 'circulação',
    };
    return currentInflation;
  }

  async function renderLoja() {
    let section = 'tesouro'; // 'tesouro' | 'mercado'
    let sub = 'propriedades'; // tesouro: 'propriedades' | nome da categoria dinâmica
    let shopItemsCache = [];
    let dynamicCategories = [];

    const inflationEl = h(
      'div',
      { class: 'inflation-banner' },
      h('span', {}, 'Calculando índice de inflação imperial...')
    );
    const sectionsWrap = h('div', { class: 'shop-sections' });
    const subtabsWrap = h('div', { class: 'shop-subtabs' });
    const contentWrap = h('div', { class: 'card-list' });

    const normalizeCat = (raw) => String(raw || 'Geral').trim() || 'Geral';

    const loadShopCategories = async () => {
      try {
        const res = await fetch(`${API_URL}/api/shop`);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.items) && data.items.length > 0) {
            shopItemsCache = data.items.map((it) => ({
              id: it.id,
              nome: it.name,
              categoria: normalizeCat(it.category),
              basePrice: Number(it.base_price ?? it.price) || 0,
              adjustedPrice: Number(it.adjusted_price ?? it.price) || 0,
              stock: Number(it.stock ?? 0),
              detalhe: it.description || 'Item oficial do Tesouro.',
            }));
          } else {
            shopItemsCache = [];
          }
        }
      } catch {
        shopItemsCache = [];
      }

      // Agrupa categorias únicas sem duplicar (ignorando maiúsculas/minúsculas)
      const mapCats = new Map();
      shopItemsCache.forEach((it) => {
        const key = it.categoria.toLowerCase();
        if (!mapCats.has(key)) {
          mapCats.set(key, it.categoria);
        }
      });
      dynamicCategories = Array.from(mapCats.entries()).map(([key, label]) => ({
        key: `cat:${key}`,
        label,
      }));
    };

    const getSubOptions = () => {
      if (section === 'tesouro') {
        return [
          { key: 'propriedades', label: 'Propriedades' },
          ...dynamicCategories,
        ];
      }
      return [
        { key: 'venda', label: 'À Venda (Players)' },
        { key: 'vender', label: 'Vender ao Tesouro / Anunciar' },
      ];
    };

    const renderInflationBanner = () => {
      const pct = ((currentInflation.factor - 1) * 100).toFixed(1);
      const sinal = Number(pct) >= 0 ? `+${pct}%` : `${pct}%`;
      const fonte = currentInflation.source === 'emissão' ? 'emissão oficial' : 'em circulação';
      inflationEl.replaceChildren(
        h('span', {}, 'Inflação automática ', h('strong', {}, `${currentInflation.factor.toFixed(2)}x (${sinal})`)),
        h('span', { class: 'item-sub' }, `Base (${fonte}): ${formatDracma(currentInflation.totalSupply)}`)
      );
    };

    const renderSectionButtons = () => {
      sectionsWrap.replaceChildren();
      [
        { key: 'tesouro', label: 'Tesouro (Governo)' },
        { key: 'mercado', label: 'Mercado (Players)' },
      ].forEach((s) => {
        sectionsWrap.appendChild(
          h(
            'button',
            {
              type: 'button',
              class: `shop-section-btn${section === s.key ? ' is-active' : ''}`,
              onClick: () => {
                section = s.key;
                const opts = getSubOptions();
                sub = opts[0].key;
                renderSectionButtons();
                renderSubtabs();
                renderContent();
              },
            },
            s.label
          )
        );
      });
    };

    const renderSubtabs = () => {
      subtabsWrap.replaceChildren();
      getSubOptions().forEach((st) => {
        subtabsWrap.appendChild(
          h(
            'button',
            {
              type: 'button',
              class: `tab-btn${sub === st.key ? ' is-active' : ''}`,
              onClick: () => {
                sub = st.key;
                renderSubtabs();
                renderContent();
              },
            },
            st.label
          )
        );
      });
    };

    const renderContent = async () => {
      contentWrap.replaceChildren();

      if (section === 'tesouro' && sub === 'propriedades') {
        contentWrap.appendChild(h('p', { class: 'modal-note' }, 'Carregando propriedades do Tesouro...'));
        try {
          const data = await apiFetch('/api/properties');
          const properties = data.properties || [];
          contentWrap.replaceChildren();
          if (properties.length === 0) {
            contentWrap.appendChild(h('p', { class: 'modal-note' }, 'Nenhuma propriedade disponível.'));
            return;
          }
          properties.forEach((item) => {
            const disponivel = AVAILABLE_OWNERS.has(item.owner);
            const precoFinal = applyInflation(item.price_or_rent);
            const btn = h(
              'button',
              {
                type: 'button',
                class: 'action-btn action-btn--sm',
                disabled: !disponivel,
                onClick: async () => {
                  btn.disabled = true;
                  setFeedback('Enviando ordem de compra...', 'info');
                  try {
                    const res = await enviarTransacao('comprar', { propertyId: item.id });
                    setFeedback(res.message, res.ok ? 'success' : 'error');
                    if (res.ok) {
                      item.owner = currentUsername || 'Você';
                      renderContent();
                    } else {
                      btn.disabled = false;
                    }
                  } catch {
                    // 401 já redireciona
                  }
                },
              },
              disponivel ? 'Comprar' : 'Indisponível'
            );

            contentWrap.appendChild(
              h(
                'div',
                { class: 'item-card' },
                h(
                  'div',
                  { class: 'item-meta' },
                  h('strong', { class: 'item-title' }, item.name),
                  h('span', { class: 'item-sub' }, `${item.location} · ${item.yield_or_detail || ''}`),
                  h('span', { class: 'item-sub' }, `Proprietário: ${item.owner}`)
                ),
                h(
                  'div',
                  { class: 'item-right' },
                  h('span', { class: 'item-price' }, formatDracma(precoFinal)),
                  btn
                )
              )
            );
          });
        } catch (err) {
          if (err.status === 401) return;
          contentWrap.replaceChildren(
            h('p', { class: 'modal-note' }, err.message || 'Erro ao carregar propriedades.')
          );
        }
        return;
      }

      if (section === 'tesouro' && sub.startsWith('cat:')) {
        const catKey = sub.slice(4);
        const items = shopItemsCache.filter((it) => it.categoria.toLowerCase() === catKey);
        if (items.length === 0) {
          contentWrap.appendChild(h('p', { class: 'modal-note' }, 'Nenhum item nesta categoria.'));
          return;
        }
        items.forEach((item) => {
          const precoFinal = item.adjustedPrice ? item.adjustedPrice : applyInflation(item.basePrice);
          const btn = h(
            'button',
            {
              type: 'button',
              class: 'action-btn action-btn--sm',
              onClick: async () => {
                btn.disabled = true;
                setFeedback(`Enviando compra de ${item.nome}...`, 'info');
                const res = await enviarTransacao('suprimento', {
                  itemId: item.id,
                  nome: item.nome,
                  preco: precoFinal,
                  fatorInflacao: currentInflation.factor,
                });
                setFeedback(
                  res.ok
                    ? `${item.nome} solicitado por ${formatDracma(precoFinal)} (aguardando rota /api/shop/buy no backend).`
                    : res.message,
                  res.ok ? 'info' : 'error'
                );
                btn.disabled = false;
              },
            },
            'Comprar'
          );

          contentWrap.appendChild(
            h(
              'div',
              { class: 'item-card' },
              h(
                'div',
                { class: 'item-meta' },
                h('strong', { class: 'item-title' }, item.nome),
                h('span', { class: 'item-sub' }, item.detalhe),
                h('span', { class: 'tag tag--estavel' }, item.categoria)
              ),
              h(
                'div',
                { class: 'item-right' },
                h('span', { class: 'item-price' }, formatDracma(precoFinal)),
                h('span', { class: 'item-sub' }, `Base: ${formatDracma(item.basePrice)}`),
                btn
              )
            )
          );
        });
        return;
      }

      if (section === 'mercado' && sub === 'venda') {
        contentWrap.appendChild(h('p', { class: 'modal-note' }, 'Carregando anúncios dos players...'));
        try {
          const data = await apiFetch('/api/ads');
          const anuncios = Array.isArray(data) ? data : (data.ads || []);
          contentWrap.replaceChildren();

          if (anuncios.length === 0) {
            contentWrap.appendChild(h('p', { class: 'modal-note' }, 'Nenhum anúncio no Mural da Ágora.'));
            return;
          }

          anuncios.forEach((anuncio) => {
            const isOwner =
              String(anuncio.author || '').toLowerCase() === String(currentUsername || '').toLowerCase();
            const canDelete = isOwner || currentRole === 'admin';

            const deleteBtn = canDelete
              ? h(
                  'button',
                  {
                    type: 'button',
                    class: 'action-btn action-btn--sm',
                    onClick: async () => {
                      if (!window.confirm(`Apagar o anúncio "${anuncio.title}"?`)) return;
                      deleteBtn.disabled = true;
                      setFeedback('Apagando anúncio...', 'info');
                      try {
                        await apiFetch(`/api/ads/${anuncio.id}`, { method: 'DELETE' });
                        setFeedback('Anúncio removido do Mural.', 'success');
                        renderContent();
                      } catch (err) {
                        if (err.status !== 401) {
                          setFeedback(err.message || 'Erro ao apagar anúncio.', 'error');
                          deleteBtn.disabled = false;
                        }
                      }
                    },
                  },
                  'Apagar'
                )
              : null;

            contentWrap.appendChild(
              h(
                'div',
                { class: 'item-card item-card--stack' },
                h(
                  'div',
                  { style: 'display:flex; justify-content:space-between; gap:0.6rem; align-items:center;' },
                  h('strong', { class: 'item-title' }, anuncio.title),
                  h('span', { class: 'item-price' }, formatDracma(anuncio.price))
                ),
                h('span', { class: 'item-sub' }, anuncio.description || ''),
                h(
                  'div',
                  { style: 'display:flex; justify-content:space-between; gap:0.6rem; align-items:center;' },
                  h('span', { class: 'item-sub' }, `${anuncio.category || 'Geral'} · por @${anuncio.author || 'player'}`),
                  deleteBtn
                )
              )
            );
          });
        } catch (err) {
          if (err.status === 401) return;
          contentWrap.replaceChildren(
            h('p', { class: 'modal-note' }, err.message || 'Erro ao carregar anúncios.')
          );
        }
        return;
      }

      if (section === 'mercado' && sub === 'vender') {
        contentWrap.appendChild(
          h('p', { class: 'modal-note' }, 'Venda minérios e colheitas diretamente ao Tesouro (valores ajustados pela inflação):')
        );
        GOVERNMENT_BUYBACK.forEach((item) => {
          const precoPago = applyInflation(item.basePrice);
          const btn = h(
            'button',
            {
              type: 'button',
              class: 'action-btn action-btn--sm',
              onClick: () => {
                setFeedback(
                  `Cotação atual do Tesouro para ${item.nome}: ${formatDracma(precoPago)} (aguardando rota de venda no backend).`,
                  'info'
                );
              },
            },
            'Vender'
          );
          contentWrap.appendChild(
            h(
              'div',
              { class: 'item-card' },
              h(
                'div',
                { class: 'item-meta' },
                h('strong', { class: 'item-title' }, item.nome),
                h('span', { class: 'item-sub' }, item.detalhe)
              ),
              h(
                'div',
                { class: 'item-right' },
                h('span', { class: 'item-price item-price--in' }, formatDracma(precoPago)),
                btn
              )
            )
          );
        });
      }
    };

    modalBody.append(inflationEl, sectionsWrap, subtabsWrap, contentWrap);
    await Promise.all([fetchInflation(), loadShopCategories()]);
    renderInflationBanner();
    renderSectionButtons();
    renderSubtabs();
    renderContent();
  }

  const ACTIONS = {
    transferir: { kicker: 'Remessa Oficial · .pay', title: 'Transferir', render: renderTransferir },
    comprar: { kicker: 'Mercado do Império', title: 'Comprar', render: renderComprar },
    vender: { kicker: 'Mercado do Império', title: 'Vender', render: renderVender },
    anunciar: { kicker: 'Mural da Ágora', title: 'Anunciar', render: renderAnunciar },
    registro: { kicker: 'archeía-synallagón', title: 'Registro de transações', render: renderRegistro },
    noticias: { kicker: 'Portal do Império Espartano', title: 'Notícias econômicas', render: renderNoticias },
    leaderboard: { kicker: 'Glória de Esparta', title: 'Ranking de Guerreiros', render: renderLeaderboard },
    loja: { kicker: 'Comércio & Inflação Automática', title: 'Loja do Império', render: renderLoja },
  };

  function openActionModal(actionKey) {
    const config = ACTIONS[actionKey];
    if (!config) return;

    currentModalAction = actionKey;
    modalKicker.textContent = config.kicker;
    modalTitle.textContent = config.title;
    modalBody.replaceChildren();
    clearFeedback();
    config.render();

    modalBackdrop.classList.add('is-open');
    modalBackdrop.setAttribute('aria-hidden', 'false');
    if (modalClose) modalClose.focus();
  }

  function closeModal() {
    if (!modalBackdrop.classList.contains('is-open')) return;
    modalBackdrop.classList.remove('is-open');
    modalBackdrop.setAttribute('aria-hidden', 'true');
    currentModalAction = null;
    clearFeedback();
  }

  function navigateWithFade(url) {
    document.body.classList.add('is-exiting');
    window.setTimeout(() => {
      window.location.href = url;
    }, 460);
  }

  actionButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.action;
      const isOpen = modalBackdrop.classList.contains('is-open');

      if (isOpen && currentModalAction === action) {
        closeModal();
        return;
      }

      openActionModal(action);
    });
  });

  if (modalClose) {
    modalClose.addEventListener('click', closeModal);
  }

  modalBackdrop.addEventListener('click', (event) => {
    if (event.target === modalBackdrop) closeModal();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modalBackdrop.classList.contains('is-open')) {
      closeModal();
    }
  });

  btnMap.addEventListener('click', (event) => {
    event.preventDefault();
    navigateWithFade('./mapa.html');
  });

  btnLogout.addEventListener('click', () => {
    localStorage.removeItem(STORAGE_KEYS.session);
    localStorage.removeItem(STORAGE_KEYS.token);
    localStorage.removeItem(STORAGE_KEYS.username);
    navigateWithFade('./index.html');
  });

  async function loadHomeNews() {
    const wrap = document.getElementById('home-news-list');
    if (!wrap) return;
    try {
      const res = await fetch(`${API_URL}/api/news`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao carregar notícias.');
      const items = (data.news || []).slice(0, 3);
      wrap.replaceChildren();
      if (items.length === 0) {
        wrap.appendChild(h('p', { class: 'modal-note' }, 'Nenhuma manchete publicada ainda.'));
        return;
      }
      items.forEach((news) => {
        const hasImg = Boolean(news.image_url);
        wrap.appendChild(
          h(
            'a',
            {
              href: `./noticia.html?id=${encodeURIComponent(news.id)}`,
              class: hasImg ? 'news-card' : 'news-card news-card--no-img',
            },
            hasImg ? h('img', { src: news.image_url, alt: news.title, class: 'news-thumb', loading: 'lazy' }) : null,
            h(
              'div',
              { class: 'news-copy' },
              h('strong', { class: 'item-title' }, news.title),
              h('span', { class: 'item-sub' }, news.summary),
              h('span', { class: 'news-read' }, 'Ler notícia completa →')
            )
          )
        );
      });
    } catch {
      wrap.replaceChildren(h('p', { class: 'modal-note' }, 'Não foi possível carregar as notícias agora.'));
    }
  }

  async function init() {
    if (!getToken()) {
      clearSessionAndRedirect();
      return;
    }

    currentUsername = getUsuarioLogado();
    updateUserUI(currentUsername || '...');

    loadHomeNews();

    try {
      const info = await getSaldo();
      updateBalanceUI(info.saldo);
    } catch (err) {
      if (err.status === 401) return;
      balanceEl.textContent = `Saldo: ${CURRENCY.symbol} erro ao carregar`;
    }
  }

  init();
})();