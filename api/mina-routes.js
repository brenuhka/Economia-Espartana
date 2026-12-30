const express = require('express');
const jwt = require('jsonwebtoken');

const DONOS_DISPONIVEIS = new Set(['', 'tesouro', 'tme', 'governo', 'disponivel', 'disponível', 'estado', 'none', 'null']);
const JWT_SECRET = process.env.JWT_SECRET || 'tme-dev-secret-local-change-in-production';

const TEMPOS_DIAS = { 1: 7, 2: 6, 3: 5, 4: 3 };
const PRECO_CARRINHO = { 2: 80, 3: 180, 4: 350 };
const PRECO_PICARETA = { 2: 120, 3: 300 };

const TABELA_DROP = {
  1: [
    { nome: 'Cascalho / Pedra', peso: 55, preco: 1.5, qtd: [6, 12] },
    { nome: 'Carvão', peso: 28, preco: 4, qtd: [3, 7] },
    { nome: 'Minério de Ferro', peso: 14, preco: 9, qtd: [2, 5] },
    { nome: 'Ouro', peso: 2.8, preco: 25, qtd: [1, 2] },
    { nome: 'Diamante', peso: 0.2, preco: 80, qtd: [1, 1] },
  ],
  2: [
    { nome: 'Cascalho / Pedra', peso: 35, preco: 1.5, qtd: [5, 10] },
    { nome: 'Carvão', peso: 30, preco: 4, qtd: [4, 8] },
    { nome: 'Minério de Ferro', peso: 25, preco: 9, qtd: [3, 6] },
    { nome: 'Ouro', peso: 8, preco: 25, qtd: [1, 3] },
    { nome: 'Diamante', peso: 2, preco: 80, qtd: [1, 1] },
  ],
  3: [
    { nome: 'Cascalho / Pedra', peso: 15, preco: 1.5, qtd: [4, 8] },
    { nome: 'Carvão', peso: 25, preco: 4, qtd: [4, 9] },
    { nome: 'Minério de Ferro', peso: 35, preco: 9, qtd: [4, 8] },
    { nome: 'Ouro', peso: 18, preco: 25, qtd: [2, 4] },
    { nome: 'Diamante', peso: 7, preco: 80, qtd: [1, 2] },
  ],
};

module.exports = function criarRotasMina(db) {
  const router = express.Router();
  let tabelaPronta = false;

  async function garantirTabela() {
    if (tabelaPronta) return;
    await db.execute(`
      CREATE TABLE IF NOT EXISTS minas_web (
        user_id TEXT NOT NULL,
        mina_id INTEGER NOT NULL DEFAULT 1,
        carrinhos INTEGER NOT NULL DEFAULT 1,
        picareta_nivel INTEGER NOT NULL DEFAULT 1,
        em_expedicao INTEGER NOT NULL DEFAULT 0,
        iniciado_em INTEGER DEFAULT NULL,
        termina_em INTEGER DEFAULT NULL,
        PRIMARY KEY (user_id, mina_id)
      )
    `);
    tabelaPronta = true;
  }

  async function obterUsuario(req) {
    const auth = req.headers.authorization || '';
    if (!auth.startsWith('Bearer ')) return null;
    try {
      const payload = jwt.verify(auth.slice(7), JWT_SECRET);
      const userId = payload.id || payload.userId || payload.sub || payload.username;
      const res = await db.execute({
        sql: 'SELECT id, username, balance FROM users WHERE id = ? OR LOWER(username) = LOWER(?) LIMIT 1',
        args: [userId, String(payload.username || userId)],
      });
      return res.rows[0] || null;
    } catch {
      return null;
    }
  }


  function ehDisponivel(owner) {
    if (owner === null || owner === undefined) return true;
    const norm = String(owner).trim().toLowerCase();
    if (DONOS_DISPONIVEIS.has(norm)) return true;
    return norm.includes("tesouro") || norm.includes("dispon");
  }

  async function obterMinaReal(minaIdx) {
    try {
      const r = await db.execute({
        sql: "SELECT * FROM properties WHERE LOWER(category) = 'lote' ORDER BY id ASC",
        args: [],
      });
      const idx = Math.max(0, Number(minaIdx) - 1);
      return r.rows[idx] || null;
    } catch (_) {
      return null;
    }
  }

  function sortearMinerio(nivel) {
    const lista = TABELA_DROP[nivel] || TABELA_DROP[1];
    const total = lista.reduce((s, i) => s + i.peso, 0);
    let r = Math.random() * total;
    for (const item of lista) {
      r -= item.peso;
      if (r <= 0) {
        const [min, max] = item.qtd;
        const quantidade = min + Math.floor(Math.random() * (max - min + 1));
        return { ...item, quantidade };
      }
    }
    return { ...lista[0], quantidade: 5 };
  }

  router.get('/estado', async (req, res) => {
    try {
      await garantirTabela();
      const user = await obterUsuario(req);
      if (!user) return res.status(401).json({ erro: 'Faça login para acessar a mina.' });

      const minaId = Number(req.query.mina_id || 1);
      let resDb = await db.execute({
        sql: 'SELECT * FROM minas_web WHERE user_id = ? AND mina_id = ?',
        args: [String(user.id), minaId],
      });

      if (resDb.rows.length === 0) {
        await db.execute({
          sql: 'INSERT INTO minas_web (user_id, mina_id, carrinhos, picareta_nivel) VALUES (?, ?, 1, 1)',
          args: [String(user.id), minaId],
        });
        resDb = await db.execute({
          sql: 'SELECT * FROM minas_web WHERE user_id = ? AND mina_id = ?',
          args: [String(user.id), minaId],
        });
      }

      const row = resDb.rows[0];
      const carrinhos = Number(row.carrinhos || 1);
      const agora = Date.now();
      const pronta = Boolean(row.em_expedicao) && agora >= Number(row.termina_em || 0);

      const prop = await obterMinaReal(minaId);
      const disponivel = prop ? ehDisponivel(prop.owner) : false;
      const eDono = Boolean(
        prop && user && (
          (prop.owner_id !== null && prop.owner_id !== undefined && Number(prop.owner_id) === Number(user.id)) ||
          ((prop.owner_id === null || prop.owner_id === undefined) && String(prop.owner || '').toLowerCase() === String(user.username).toLowerCase())
        )
      );

      res.json({
        ok: true,
        saldo: Number(user.balance || 0),
        mina_id: minaId,
        propriedade: prop ? { id: prop.id, nome: prop.name || prop.title || ("Mina #" + minaId), preco: Number(prop.price_or_rent || 0), owner: prop.owner, disponivel, e_dono: eDono } : null,
        carrinhos,
        picareta_nivel: Number(row.picareta_nivel || 1),
        dias_expedicao: TEMPOS_DIAS[carrinhos] || 7,
        em_expedicao: Boolean(row.em_expedicao),
        termina_em: row.termina_em ? Number(row.termina_em) : null,
        pronta,
        agora,
        hora_servidor: new Date().getHours(),
      });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  router.post('/iniciar', async (req, res) => {
    try {
      await garantirTabela();
      const user = await obterUsuario(req);
      if (!user) return res.status(401).json({ erro: 'Faça login para iniciar expedição.' });

      const minaId = Number(req.body.mina_id || 1);
      const resDb = await db.execute({
        sql: 'SELECT * FROM minas_web WHERE user_id = ? AND mina_id = ?',
        args: [String(user.id), minaId],
      });
      const row = resDb.rows[0];
      if (!row) return res.status(400).json({ erro: 'Mina não encontrada.' });
      if (row.em_expedicao) return res.status(400).json({ erro: 'Já existe uma expedição em andamento.' });

      const dias = TEMPOS_DIAS[Number(row.carrinhos || 1)] || 7;
      const agora = Date.now();
      const terminaEm = agora + dias * 24 * 60 * 60 * 1000;

      await db.execute({
        sql: 'UPDATE minas_web SET em_expedicao = 1, iniciado_em = ?, termina_em = ? WHERE user_id = ? AND mina_id = ?',
        args: [agora, terminaEm, String(user.id), minaId],
      });

      res.json({ ok: true, termina_em: terminaEm, mensagem: `Expedição iniciada! Retorno em ${dias} dias.` });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  router.post('/descarregar', async (req, res) => {
    try {
      await garantirTabela();
      const user = await obterUsuario(req);
      if (!user) return res.status(401).json({ erro: 'Faça login para descarregar.' });

      const minaId = Number(req.body.mina_id || 1);
      const resDb = await db.execute({
        sql: 'SELECT * FROM minas_web WHERE user_id = ? AND mina_id = ?',
        args: [String(user.id), minaId],
      });
      const row = resDb.rows[0];
      if (!row || !row.em_expedicao) return res.status(400).json({ erro: 'Nenhuma expedição ativa.' });
      if (Date.now() < Number(row.termina_em || 0)) {
        return res.status(400).json({ erro: 'Os carrinhos ainda não retornaram.' });
      }

      const drop = sortearMinerio(Number(row.picareta_nivel || 1));
      const descItem = `Minério extraído. Venda ao governo: ${drop.preco} Dρ/un.`;
      const ownerName = String(user.username);

      const existente = await db.execute({
        sql: "SELECT id FROM inventory WHERE (owner_id = ? OR (owner_id IS NULL AND LOWER(owner) = LOWER(?))) AND item_name = ? AND category = 'Minério' LIMIT 1",
        args: [user.id, ownerName, drop.nome],
      });

      if (existente.rows.length > 0) {
        await db.execute({
          sql: 'UPDATE inventory SET quantity = quantity + ?, description = ? WHERE id = ?',
          args: [drop.quantidade, descItem, existente.rows[0].id],
        });
      } else {
        await db.execute({
          sql: "INSERT INTO inventory (owner, owner_id, item_name, category, description, quantity) VALUES (?, ?, ?, 'Minério', ?, ?)",
          args: [ownerName, user.id, drop.nome, descItem, drop.quantidade],
        });
      }

      await db.execute({
        sql: 'UPDATE minas_web SET em_expedicao = 0, iniciado_em = NULL, termina_em = NULL WHERE user_id = ? AND mina_id = ?',
        args: [String(user.id), minaId],
      });

      res.json({ ok: true, item: drop.nome, quantidade: drop.quantidade, mensagem: `Expedição concluída! +${drop.quantidade}x ${drop.nome} no seu inventário.` });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  router.post('/comprar-carrinho', async (req, res) => {
    try {
      await garantirTabela();
      const user = await obterUsuario(req);
      if (!user) return res.status(401).json({ erro: 'Faça login.' });

      const minaId = Number(req.body.mina_id || 1);
      const resDb = await db.execute({
        sql: 'SELECT * FROM minas_web WHERE user_id = ? AND mina_id = ?',
        args: [String(user.id), minaId],
      });
      const row = resDb.rows[0];
      if (!row) return res.status(400).json({ erro: 'Mina não encontrada.' });

      const prox = Number(row.carrinhos || 1) + 1;
      if (prox > 4) return res.status(400).json({ erro: 'Limite máximo de 4 carrinhos atingido.' });

      const custo = PRECO_CARRINHO[prox];
      if (Number(user.balance || 0) < custo) return res.status(400).json({ erro: `Saldo insuficiente. Precisa de ${custo} Dρ.` });

      await db.execute({ sql: 'UPDATE users SET balance = balance - ? WHERE id = ?', args: [custo, user.id] });
      await db.execute({
        sql: 'UPDATE minas_web SET carrinhos = ? WHERE user_id = ? AND mina_id = ?',
        args: [prox, String(user.id), minaId],
      });

      res.json({ ok: true, carrinhos: prox, dias_expedicao: TEMPOS_DIAS[prox], mensagem: `Carrinho #${prox} adquirido por ${custo} Dρ! Novo tempo: ${TEMPOS_DIAS[prox]} dias.` });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  router.post('/melhorar-picareta', async (req, res) => {
    try {
      await garantirTabela();
      const user = await obterUsuario(req);
      if (!user) return res.status(401).json({ erro: 'Faça login.' });

      const minaId = Number(req.body.mina_id || 1);
      const resDb = await db.execute({
        sql: 'SELECT * FROM minas_web WHERE user_id = ? AND mina_id = ?',
        args: [String(user.id), minaId],
      });
      const row = resDb.rows[0];
      if (!row) return res.status(400).json({ erro: 'Mina não encontrada.' });

      const prox = Number(row.picareta_nivel || 1) + 1;
      if (prox > 3) return res.status(400).json({ erro: 'Picareta já está no nível máximo (3).' });

      const custo = PRECO_PICARETA[prox];
      if (Number(user.balance || 0) < custo) return res.status(400).json({ erro: `Saldo insuficiente. Precisa de ${custo} Dρ.` });

      await db.execute({ sql: 'UPDATE users SET balance = balance - ? WHERE id = ?', args: [custo, user.id] });
      await db.execute({
        sql: 'UPDATE minas_web SET picareta_nivel = ? WHERE user_id = ? AND mina_id = ?',
        args: [prox, String(user.id), minaId],
      });

      res.json({ ok: true, picareta_nivel: prox, mensagem: `Picareta melhorada para o Nível ${prox} por ${custo} Dρ!` });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });


  router.post('/comprar-mina', async (req, res) => {
    try {
      const user = await obterUsuario(req);
      if (!user) return res.status(401).json({ erro: 'Faça login para comprar a mina.' });

      const minaId = Number(req.body.mina_id || 1);
      const prop = await obterMinaReal(minaId);
      if (!prop) return res.status(404).json({ erro: 'Propriedade de extrativismo não encontrada no banco.' });
      if (!ehDisponivel(prop.owner)) return res.status(400).json({ erro: 'Esta mina já pertence a outro jogador.' });

      const preco = Number(prop.price_or_rent || 0);
      const d = await db.execute({
        sql: 'UPDATE users SET balance = ROUND(balance - ?, 2) WHERE id = ? AND balance >= ?',
        args: [preco, user.id, preco],
      });
      if (d.rowsAffected !== 1) return res.status(400).json({ erro: `Saldo insuficiente. Precisa de ${preco} Dρ.` });

      await db.execute({
        sql: 'UPDATE properties SET owner = ? WHERE id = ?',
        args: [String(user.username), prop.id],
      });

      res.json({ ok: true, mensagem: `Mina adquirida por ${preco} Dρ!` });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  return router;
};
