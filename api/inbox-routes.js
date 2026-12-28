const express = require('express');
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'tme-dev-secret-local-change-in-production';

module.exports = function criarRotasInbox(db) {
  const router = express.Router();
  let tabelaPronta = false;

  async function garantirTabela() {
    if (tabelaPronta) return;
    await db.execute(`
      CREATE TABLE IF NOT EXISTS inbox_leitura (
        user_id TEXT PRIMARY KEY,
        last_tx_id INTEGER NOT NULL DEFAULT 0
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
        sql: 'SELECT id, username FROM users WHERE id = ? OR LOWER(username) = LOWER(?) LIMIT 1',
        args: [userId, String(payload.username || userId)],
      });
      return res.rows[0] || null;
    } catch {
      return null;
    }
  }

  // Retorna apenas transferências/recebimentos ainda não vistos (para o modal "Bem-vindo de volta")
  router.get('/pendentes', async (req, res) => {
    try {
      await garantirTabela();
      const user = await obterUsuario(req);
      if (!user) return res.status(401).json({ erro: 'Não autenticado.' });

      const rLeitura = await db.execute({
        sql: 'SELECT last_tx_id FROM inbox_leitura WHERE user_id = ?',
        args: [String(user.id)],
      });
      const lastTxId = rLeitura.rows.length > 0 ? Number(rLeitura.rows[0].last_tx_id || 0) : 0;

      const rTx = await db.execute({
        sql: `
          SELECT id, sender, receiver, amount, type, description
          FROM transactions
          WHERE LOWER(receiver) = LOWER(?) AND id > ?
          ORDER BY id DESC
          LIMIT 25
        `,
        args: [String(user.username), lastTxId],
      });

      const maiorId = rTx.rows.length > 0 ? Math.max(...rTx.rows.map(t => Number(t.id))) : lastTxId;

      res.json({
        ok: true,
        pendentes: rTx.rows,
        total_pendentes: rTx.rows.length,
        ultimo_id: maiorId,
      });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  // Retorna o histórico completo de recebimentos para a Caixa de Entrada
  router.get('/historico', async (req, res) => {
    try {
      await garantirTabela();
      const user = await obterUsuario(req);
      if (!user) return res.status(401).json({ erro: 'Não autenticado.' });

      const rTx = await db.execute({
        sql: `
          SELECT id, sender, receiver, amount, type, description
          FROM transactions
          WHERE LOWER(receiver) = LOWER(?)
          ORDER BY id DESC
          LIMIT 40
        `,
        args: [String(user.username)],
      });

      res.json({ ok: true, itens: rTx.rows });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  // Marca tudo como lido até o ultimo_id informado
  router.post('/marcar-lidas', async (req, res) => {
    try {
      await garantirTabela();
      const user = await obterUsuario(req);
      if (!user) return res.status(401).json({ erro: 'Não autenticado.' });

      let ultimoId = Number(req.body.ultimo_id || 0);
      if (!ultimoId) {
        const rMax = await db.execute({
          sql: 'SELECT MAX(id) AS max_id FROM transactions WHERE LOWER(receiver) = LOWER(?)',
          args: [String(user.username)],
        });
        ultimoId = Number((rMax.rows[0] && rMax.rows[0].max_id) || 0);
      }

      await db.execute({
        sql: `
          INSERT INTO inbox_leitura (user_id, last_tx_id)
          VALUES (?, ?)
          ON CONFLICT(user_id) DO UPDATE SET last_tx_id = MAX(last_tx_id, excluded.last_tx_id)
        `,
        args: [String(user.id), ultimoId],
      });

      res.json({ ok: true, ultimo_id: ultimoId });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  return router;
};
