const express = require('express');
const jwt = require('jsonwebtoken');
const webpush = require('web-push');

const JWT_SECRET = process.env.JWT_SECRET || 'tme-dev-secret-local-change-in-production';
const VAPID_PUBLIC = process.env.VAPID_PUBLIC_KEY || '';
const VAPID_PRIVATE = process.env.VAPID_PRIVATE_KEY || '';
const VAPID_EMAIL = process.env.VAPID_EMAIL || 'mailto:admin@tesouro-espartano.github.io';

if (VAPID_PUBLIC && VAPID_PRIVATE) {
  webpush.setVapidDetails(VAPID_EMAIL, VAPID_PUBLIC, VAPID_PRIVATE);
}

module.exports = function criarModuloPush(db) {
  const router = express.Router();
  let tabelaPronta = false;

  async function garantirTabela() {
    if (tabelaPronta) return;
    await db.execute(`
      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL,
        endpoint TEXT NOT NULL UNIQUE,
        subscription_json TEXT NOT NULL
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

  // Retorna a chave pública VAPID para o frontend
  router.get('/vapid-public-key', (req, res) => {
    if (!VAPID_PUBLIC) return res.status(503).json({ erro: 'Web Push não configurado no servidor.' });
    res.json({ ok: true, publicKey: VAPID_PUBLIC });
  });

  // Salva ou atualiza a inscrição de um dispositivo
  router.post('/subscribe', async (req, res) => {
    try {
      await garantirTabela();
      const user = await obterUsuario(req);
      if (!user) return res.status(401).json({ erro: 'Não autenticado.' });

      const sub = req.body.subscription;
      if (!sub || !sub.endpoint) return res.status(400).json({ erro: 'Inscrição inválida.' });

      await db.execute({
        sql: `
          INSERT INTO push_subscriptions (username, endpoint, subscription_json)
          VALUES (?, ?, ?)
          ON CONFLICT(endpoint) DO UPDATE SET username = excluded.username, subscription_json = excluded.subscription_json
        `,
        args: [String(user.username), String(sub.endpoint), JSON.stringify(sub)],
      });

      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ erro: err.message });
    }
  });

  // Função auxiliar para disparar push para um usuário específico (ex.: transferência recebida)
  async function enviarPushUsuario(username, payload) {
    if (!VAPID_PUBLIC || !VAPID_PRIVATE) return;
    await garantirTabela();
    const res = await db.execute({
      sql: 'SELECT endpoint, subscription_json FROM push_subscriptions WHERE LOWER(username) = LOWER(?)',
      args: [String(username)],
    });
    const body = JSON.stringify(payload);
    for (const row of res.rows) {
      try {
        await webpush.sendNotification(JSON.parse(row.subscription_json), body);
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) {
          await db.execute({ sql: 'DELETE FROM push_subscriptions WHERE endpoint = ?', args: [row.endpoint] });
        }
      }
    }
  }

  // Função auxiliar para disparar push para todos (ex.: notícia publicada)
  async function enviarPushTodos(payload) {
    if (!VAPID_PUBLIC || !VAPID_PRIVATE) return;
    await garantirTabela();
    const res = await db.execute('SELECT endpoint, subscription_json FROM push_subscriptions');
    const body = JSON.stringify(payload);
    for (const row of res.rows) {
      try {
        await webpush.sendNotification(JSON.parse(row.subscription_json), body);
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) {
          await db.execute({ sql: 'DELETE FROM push_subscriptions WHERE endpoint = ?', args: [row.endpoint] });
        }
      }
    }
  }

  return { router, enviarPushUsuario, enviarPushTodos };
};
