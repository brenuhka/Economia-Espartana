const express = require('express');
const jwt = require('jsonwebtoken');
const router = express.Router();

const JWT_SECRET = process.env.JWT_SECRET || 'tme-dev-secret-local-change-in-production';

const CULTURAS = {
  1: { id: 1, nome: 'Café', semente: 3.0, venda: 6.5 },
  2: { id: 2, nome: 'Trigo', semente: 1.0, venda: 2.3 },
  3: { id: 3, nome: 'Algodão', semente: 2.0, venda: 4.5 },
  4: { id: 4, nome: 'Feijão', semente: 1.5, venda: 3.4 },
  5: { id: 5, nome: 'Milho', semente: 1.2, venda: 2.7 },
  6: { id: 6, nome: 'Cana-de-açúcar', semente: 1.3, venda: 2.95 },
  7: { id: 7, nome: 'Arroz', semente: 1.4, venda: 3.15 },
  8: { id: 8, nome: 'Soja', semente: 2.2, venda: 4.9 },
  9: { id: 9, nome: 'Mandioca', semente: 1.1, venda: 2.5 },
};

const PRECO_AGROTOXICO = 1.0;
const PRECO_ADUBO = 0.5;
const DURACAO_BASE_MS = 7 * 24 * 60 * 60 * 1000;
const REDUCAO_ADUBO_MS = 48 * 60 * 60 * 1000;
const CHANCE_PERDA = 0.05;

const DONOS_DISPONIVEIS = new Set(['', 'tesouro', 'tme', 'governo', 'disponivel', 'disponível', 'estado', 'none', 'null']);

module.exports = function criarRotasFazenda(db) {
  let tabelaPronta = false;

  async function garantirTabela() {
    if (tabelaPronta) return;
    await db.execute(`
      CREATE TABLE IF NOT EXISTS fazendas_web (
        user_id TEXT NOT NULL,
        fazenda_id INTEGER NOT NULL,
        cultura_id INTEGER NOT NULL,
        possui INTEGER DEFAULT 0,
        quantidade INTEGER DEFAULT 0,
        plantado_em INTEGER,
        colheita_em INTEGER,
        com_agrotoxico INTEGER DEFAULT 0,
        adubo_aplicado INTEGER DEFAULT 0,
        PRIMARY KEY (user_id, fazenda_id)
      )
    `);
    tabelaPronta = true;
  }

  function getPeriodo(hora) {
    if (hora >= 6 && hora < 12) return 'manha';
    if (hora >= 12 && hora < 18) return 'tarde';
    return 'noite';
  }

  function ehDisponivel(owner) {
    if (owner === null || owner === undefined) return true;
    const norm = String(owner).trim().toLowerCase();
    return DONOS_DISPONIVEIS.has(norm);
  }

  function ehDono(prop, user) {
    if (!prop || !user) return false;
    if (prop.owner_id !== null && prop.owner_id !== undefined) {
      return Number(prop.owner_id) === Number(user.id);
    }
    return String(prop.owner || '').toLowerCase() === String(user.username).toLowerCase();
  }

  async function obterUsuario(req) {
    const auth = req.headers.authorization || '';
    if (auth.startsWith('Bearer ')) {
      try {
        const payload = jwt.verify(auth.slice(7), JWT_SECRET);
        const r = await db.execute({
          sql: 'SELECT id, username, balance FROM users WHERE id = ? OR username = ?',
          args: [payload.id || payload.userId || -1, payload.username || ''],
        });
        if (r.rows[0]) return r.rows[0];
      } catch (_) {}
    }
    return null;
  }

  async function obterFazendaReal(fazendaIdx) {
    try {
      const r = await db.execute({
        sql: "SELECT * FROM properties WHERE category = 'fazenda' ORDER BY id ASC",
        args: [],
      });
      const idx = Math.max(0, Number(fazendaIdx) - 1);
      return r.rows[idx] || null;
    } catch (_) {
      return null;
    }
  }

  async function debitarSaldo(user, valor, descricao) {
    const d = await db.execute({
      sql: 'UPDATE users SET balance = ROUND(balance - ?, 2) WHERE id = ? AND balance >= ?',
      args: [valor, user.id, valor],
    });
    if (d.rowsAffected !== 1) return false;
    try {
      await db.execute({
        sql: 'INSERT INTO transactions (sender, receiver, amount, type, description) VALUES (?, ?, ?, ?, ?)',
        args: [user.username, 'TESOURO', valor, 'farm_expense', descricao],
      });
    } catch (_) {}
    return true;
  }

  async function creditarSaldo(user, valor, descricao) {
    await db.execute({
      sql: 'UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?',
      args: [valor, user.id],
    });
    try {
      await db.execute({
        sql: 'INSERT INTO transactions (sender, receiver, amount, type, description) VALUES (?, ?, ?, ?, ?)',
        args: ['TESOURO', user.username, valor, 'farm_harvest', descricao],
      });
    } catch (_) {}
  }

  router.get('/estado', async (req, res) => {
    try {
      await garantirTabela();
      const user = await obterUsuario(req);
      const userKey = user ? String(user.id) : 'demo';
      const fazendaId = Number(req.query.fazenda_id || 1);
      const agora = new Date();

      const prop = await obterFazendaReal(fazendaId);
      const donoReal = prop ? prop.owner : null;
      const disponivel = prop ? ehDisponivel(donoReal) : false;
      const ehMinha = Boolean(
        prop && user && (
          (prop.owner_id !== null && prop.owner_id !== undefined && Number(prop.owner_id) === Number(user.id)) ||
          ((prop.owner_id === null || prop.owner_id === undefined) && String(donoReal || '').toLowerCase() === String(user.username).toLowerCase())
        )
      );
      const precoReal = prop ? Number(prop.price || prop.base_price || 0) : null;

      let result = await db.execute({
        sql: 'SELECT * FROM fazendas_web WHERE user_id = ? AND fazenda_id = ?',
        args: [userKey, fazendaId],
      });
      let row = result.rows[0];

      if (!row) {
        const culturaId = CULTURAS[fazendaId] ? fazendaId : 1;
        await db.execute({
          sql: 'INSERT INTO fazendas_web (user_id, fazenda_id, cultura_id, possui, quantidade) VALUES (?, ?, ?, 0, 0)',
          args: [userKey, fazendaId, culturaId],
        });
        result = await db.execute({
          sql: 'SELECT * FROM fazendas_web WHERE user_id = ? AND fazenda_id = ?',
          args: [userKey, fazendaId],
        });
        row = result.rows[0];
      }

      const cultura = CULTURAS[row.cultura_id] || CULTURAS[1];
      res.json({
        usuario: user ? { username: user.username, balance: Number(user.balance) } : null,
        servidor: {
          timestamp: agora.getTime(),
          hora_formatada: agora.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }),
          periodo: getPeriodo(Number(agora.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hour12: false }))),
        },
        cultura: {
          ...cultura,
          precoFazenda: precoReal,
        },
        propriedade: prop
          ? {
              id: prop.id,
              name: prop.name || `Fazenda #${fazendaId}`,
              owner: donoReal,
              price: precoReal,
              disponivel,
              ehMinha,
            }
          : null,
        fazenda: {
          ...row,
          possui: ehMinha ? 1 : 0,
        },
        loja: {
          culturas: Object.values(CULTURAS),
          preco_agrotoxico: PRECO_AGROTOXICO,
          preco_adubo: PRECO_ADUBO,
        },
      });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  router.post('/comprar-fazenda', async (req, res) => {
    try {
      await garantirTabela();
      const user = await obterUsuario(req);
      if (!user) return res.status(401).json({ erro: 'Faça login no site para adquirir uma fazenda.' });

      const fId = Number(req.body.fazenda_id || 1);
      const prop = await obterFazendaReal(fId);
      if (!prop) return res.status(404).json({ erro: 'Propriedade não encontrada no banco.' });

      if (!ehDisponivel(prop.owner)) {
        return res.status(400).json({ erro: `Esta fazenda já pertence a ${prop.owner}.` });
      }

      const preco = Number(prop.price || prop.base_price || 0);
      const ok = await debitarSaldo(user, preco, `Compra da propriedade: ${prop.name}`);
      if (!ok) return res.status(400).json({ erro: `Saldo insuficiente. Necessário ${preco.toFixed(2)} Dρ.` });

      await db.execute({
        sql: 'UPDATE properties SET owner = ?, owner_id = ? WHERE id = ?',
        args: [user.username, user.id, prop.id],
      });

      res.json({
        ok: true,
        mensagem: `${prop.name} adquirida por ${preco.toFixed(2)} Dρ!`,
      });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  router.post('/plantar', async (req, res) => {
    try {
      await garantirTabela();
      const user = await obterUsuario(req);
      if (!user) return res.status(401).json({ erro: 'Faça login para plantar.' });

      const fId = Number(req.body.fazenda_id || 1);
      const prop = await obterFazendaReal(fId);
      if (!ehDono(prop, user)) {
        return res.status(403).json({ erro: 'Você não é o dono desta fazenda.' });
      }

      const existente = await db.execute({
        sql: "SELECT quantidade FROM fazendas_web WHERE user_id = ? AND fazenda_id = ?",
        args: [String(user.id), fId],
      });
      if (existente.rows[0] && Number(existente.rows[0].quantidade) > 0) {
        return res.status(400).json({ erro: "Já existe uma safra ativa nesta fazenda. Aguarde e colha antes de plantar novamente." });
      }

      const qtd = Math.max(1, Math.floor(Number(req.body.quantidade || 100)));
      const cultura = CULTURAS[fId] || CULTURAS[1];
      const custo = +(qtd * cultura.semente).toFixed(2);

      const ok = await debitarSaldo(user, custo, `Plantio: ${qtd} sementes de ${cultura.nome}`);
      if (!ok) return res.status(400).json({ erro: `Saldo insuficiente. Necessário ${custo} Dρ.` });

      const agora = Date.now();
      await db.execute({
        sql: `
          INSERT INTO fazendas_web (user_id, fazenda_id, cultura_id, possui, quantidade, plantado_em, colheita_em, com_agrotoxico, adubo_aplicado)
          VALUES (?, ?, ?, 1, ?, ?, ?, 0, 0)
          ON CONFLICT(user_id, fazenda_id) DO UPDATE SET
            cultura_id = excluded.cultura_id,
            quantidade = excluded.quantidade,
            plantado_em = excluded.plantado_em,
            colheita_em = excluded.colheita_em,
            com_agrotoxico = 0,
            adubo_aplicado = 0
        `,
        args: [String(user.id), fId, cultura.id, qtd, agora, agora + DURACAO_BASE_MS],
      });

      res.json({
        ok: true,
        custo,
        mensagem: `${qtd} sementes de ${cultura.nome} plantadas (${custo} Dρ • 7 dias).`,
      });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  router.post('/agrotoxico', async (req, res) => {
    try {
      await garantirTabela();
      const user = await obterUsuario(req);
      if (!user) return res.status(401).json({ erro: 'Faça login para aplicar agrotóxico.' });

      const fId = Number(req.body.fazenda_id || 1);
      const prop = await obterFazendaReal(fId);
      if (!ehDono(prop, user)) {
        return res.status(403).json({ erro: 'Você não é o dono desta fazenda.' });
      }

      const result = await db.execute({
        sql: 'SELECT * FROM fazendas_web WHERE user_id = ? AND fazenda_id = ?',
        args: [String(user.id), fId],
      });
      const row = result.rows[0];
      if (!row || !row.quantidade) return res.status(400).json({ erro: 'Nenhuma safra ativa.' });
      if (row.com_agrotoxico) return res.status(400).json({ erro: 'Agrotóxico já aplicado.' });

      const custo = +(Number(row.quantidade) * PRECO_AGROTOXICO).toFixed(2);
      const ok = await debitarSaldo(user, custo, `Agrotóxico na Fazenda #${fId}`);
      if (!ok) return res.status(400).json({ erro: `Saldo insuficiente. Necessário ${custo} Dρ.` });

      await db.execute({
        sql: 'UPDATE fazendas_web SET com_agrotoxico = 1 WHERE user_id = ? AND fazenda_id = ?',
        args: [String(user.id), fId],
      });

      res.json({
        ok: true,
        custo,
        mensagem: `Agrotóxico aplicado (${custo} Dρ)! Risco de perda zerado (0%), venda reduzida em 20%.`,
      });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  router.post('/adubo', async (req, res) => {
    try {
      await garantirTabela();
      const user = await obterUsuario(req);
      if (!user) return res.status(401).json({ erro: 'Faça login para aplicar adubo.' });

      const fId = Number(req.body.fazenda_id || 1);
      const prop = await obterFazendaReal(fId);
      if (!ehDono(prop, user)) {
        return res.status(403).json({ erro: 'Você não é o dono desta fazenda.' });
      }

      const result = await db.execute({
        sql: 'SELECT * FROM fazendas_web WHERE user_id = ? AND fazenda_id = ?',
        args: [String(user.id), fId],
      });
      const row = result.rows[0];
      if (!row || !row.quantidade) return res.status(400).json({ erro: 'Nenhuma safra ativa.' });
      if (row.adubo_aplicado) return res.status(400).json({ erro: 'Adubo já aplicado nesta safra.' });

      const custo = +(Number(row.quantidade) * PRECO_ADUBO).toFixed(2);
      const ok = await debitarSaldo(user, custo, `Adubo na Fazenda #${fId}`);
      if (!ok) return res.status(400).json({ erro: `Saldo insuficiente. Necessário ${custo} Dρ.` });

      const novaColheita = Math.max(Date.now(), Number(row.colheita_em) - REDUCAO_ADUBO_MS);
      await db.execute({
        sql: 'UPDATE fazendas_web SET adubo_aplicado = 1, colheita_em = ? WHERE user_id = ? AND fazenda_id = ?',
        args: [novaColheita, String(user.id), fId],
      });

      res.json({
        ok: true,
        custo,
        mensagem: `Adubo aplicado (${custo} Dρ)! Tempo de colheita reduzido em 2 dias (48h).`,
      });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  router.post('/colher', async (req, res) => {
    try {
      await garantirTabela();
      const user = await obterUsuario(req);
      if (!user) return res.status(401).json({ erro: 'Faça login para colher.' });

      const fId = Number(req.body.fazenda_id || 1);
      const prop = await obterFazendaReal(fId);
      if (!ehDono(prop, user)) {
        return res.status(403).json({ erro: 'Você não é o dono desta fazenda.' });
      }

      const result = await db.execute({
        sql: 'SELECT * FROM fazendas_web WHERE user_id = ? AND fazenda_id = ?',
        args: [String(user.id), fId],
      });
      const row = result.rows[0];
      if (!row || !row.quantidade) return res.status(400).json({ erro: 'Nada para colher.' });
      if (Date.now() < Number(row.colheita_em)) {
        return res.status(400).json({ erro: 'A safra ainda não está pronta.' });
      }

      const cultura = CULTURAS[row.cultura_id];
      const perdeu = !row.com_agrotoxico && Math.random() < CHANCE_PERDA;

      await db.execute({
        sql: `
          UPDATE fazendas_web
          SET quantidade = 0, plantado_em = NULL, colheita_em = NULL, com_agrotoxico = 0, adubo_aplicado = 0
          WHERE user_id = ? AND fazenda_id = ?
        `,
        args: [String(user.id), fId],
      });

      if (perdeu) {
        return res.json({
          ok: true,
          perdeu: true,
          ganho: 0,
          mensagem: 'Praga severa! Você perdeu toda a plantação (5% de chance).',
        });
      }

      const precoUnit = +(row.com_agrotoxico ? cultura.venda * 0.8 : cultura.venda).toFixed(2);
      const nomeItem = cultura.nome + (row.com_agrotoxico ? " (c/ Agrotóxico)" : "");
      const descItem = `Safra agrícola. Venda ao governo: ${precoUnit} Dρ/un.`;
      const qtdColhida = Number(row.quantidade);
      const ownerName = String(user.username);

      const existente = await db.execute({
        sql: "SELECT id FROM inventory WHERE (owner_id = ? OR (owner_id IS NULL AND LOWER(owner) = LOWER(?))) AND item_name = ? AND category = 'Agrícola' LIMIT 1",
        args: [user.id, ownerName, nomeItem],
      });

      if (existente.rows.length > 0) {
        await db.execute({
          sql: "UPDATE inventory SET quantity = quantity + ?, description = ? WHERE id = ?",
          args: [qtdColhida, descItem, existente.rows[0].id],
        });
      } else {
        await db.execute({
          sql: "INSERT INTO inventory (owner, owner_id, item_name, category, description, quantity) VALUES (?, ?, ?, 'Agrícola', ?, ?)",
          args: [ownerName, user.id, nomeItem, descItem, qtdColhida],
        });
      }

      res.json({
        ok: true,
        perdeu: false,
        quantidade: qtdColhida,
        nome: nomeItem,
        mensagem: `Colheita concluída! +${qtdColhida}x ${nomeItem} adicionado(s) ao seu inventário do menu.`,
      });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  // Listar itens agrícolas do inventário oficial do menu
  router.get('/inventario', async (req, res) => {
    try {
      const user = await obterUsuario(req);
      if (!user) return res.status(401).json({ erro: 'Faça login para ver o inventário.' });

      const result = await db.execute({
        sql: "SELECT id AS item_id, item_name AS nome, category AS categoria, quantity AS quantidade, description FROM inventory WHERE (owner_id = ? OR (owner_id IS NULL AND LOWER(owner) = LOWER(?))) AND category = 'Agrícola' AND quantity > 0",
        args: [user.id, String(user.username)],
      });

      const itens = result.rows.map(r => {
        const match = String(r.description || '').match(/([0-9]+(?:\.[0-9]+)?)\s*Dρ/);
        return {
          item_id: r.item_id,
          nome: r.nome,
          categoria: r.categoria,
          quantidade: Number(r.quantidade),
          preco_governo: match ? Number(match[1]) : 0,
        };
      });

      res.json({ ok: true, itens });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  // Vender item agrícola do inventário oficial para o governo
  router.post('/vender-governo', async (req, res) => {
    try {
      const user = await obterUsuario(req);
      if (!user) return res.status(401).json({ erro: 'Faça login para vender itens.' });

      const invId = Number(req.body.item_id);
      const qtd = Math.floor(Number(req.body.quantidade || 0));
      if (!invId || qtd <= 0) return res.status(400).json({ erro: 'Informe o item e uma quantidade válida.' });

      const result = await db.execute({
        sql: "SELECT * FROM inventory WHERE id = ? AND (owner_id = ? OR (owner_id IS NULL AND LOWER(owner) = LOWER(?))) AND category = 'Agrícola'",
        args: [invId, user.id, String(user.username)],
      });
      const item = result.rows[0];
      if (!item || Number(item.quantity) < qtd) {
        return res.status(400).json({ erro: 'Quantidade insuficiente no inventário.' });
      }

      const match = String(item.description || '').match(/([0-9]+(?:\.[0-9]+)?)\s*Dρ/);
      const precoUnit = match ? Number(match[1]) : 0;
      const ganho = +(qtd * precoUnit).toFixed(2);

      const novaQtd = Number(item.quantity) - qtd;
      if (novaQtd <= 0) {
        await db.execute({ sql: "DELETE FROM inventory WHERE id = ?", args: [invId] });
      } else {
        await db.execute({ sql: "UPDATE inventory SET quantity = ? WHERE id = ?", args: [novaQtd, invId] });
      }

      await creditarSaldo(user, ganho, `Venda ao governo: ${qtd}x ${item.item_name}`);

      res.json({
        ok: true,
        ganho,
        mensagem: `Você vendeu ${qtd}x ${item.item_name} ao governo por ${ganho} Dρ!`,
      });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  return router;
};
