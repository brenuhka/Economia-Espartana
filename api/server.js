'use strict';

const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const {
  db,
  queryAll,
  queryOne,
  execute,
  initDb,
  TREASURY_USERNAME,
  AVAILABLE_OWNERS,
  getSettingNumber,
  getSettingsMap,
} = require('./db');

const PORT = Number(process.env.PORT) || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'tme-dev-secret-local-change-in-production';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
const CURRENCY_META = { moeda: 'dracma-real', simbolo: 'Dρ' };
const VALID_CATEGORIES = new Set(['casa', 'fazenda', 'lote']);
const MAX_IMAGE_LENGTH = 3_500_000;

if (!process.env.JWT_SECRET) {
  console.warn('[AVISO] JWT_SECRET não definido — usando fallback local apenas para desenvolvimento.');
}

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

function publicUser(row) {
  return {
    id: Number(row.id),
    username: row.username,
    balance: Number(row.balance) || 0,
    role: row.role,
  };
}

function signToken(user) {
  return jwt.sign(
    { sub: user.id, username: user.username, role: user.role },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

function parseAmount(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  const rounded = Math.round(num * 100) / 100;
  return rounded > 0 ? rounded : null;
}

function sanitizeImageUrl(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (value.length > MAX_IMAGE_LENGTH) {
    throw httpError(400, 'Imagem muito grande. Use uma imagem menor ou URL externa.');
  }
  const isHttp = /^https?:\/\//i.test(value);
  const isRelative = /^\.?\/[a-zA-Z0-9_\-./]+$/.test(value);
  const isBase64Img = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(value);
  if (!isHttp && !isRelative && !isBase64Img) {
    throw httpError(400, 'Formato de imagem inválido (use URL http/https, caminho relativo ou base64 de imagem).');
  }
  return value;
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// Middleware JWT
async function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token Bearer ausente.' });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: 'Token inválido.' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = await queryOne(
      'SELECT id, username, balance, role FROM users WHERE id = ?',
      [payload.sub]
    );

    if (!user || user.role === 'tesouro') {
      return res.status(401).json({ error: 'Sessão inválida.' });
    }

    req.user = publicUser(user);
    return next();
  } catch {
    return res.status(401).json({ error: 'Token expirado ou inválido.' });
  }
}

// Middleware exclusivo de Admin
function adminMiddleware(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Acesso restrito a administradores do Império Espartano.' });
  }
  return next();
}

// Health check público
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'tesouro-monetario-espartano', db: 'turso', ...CURRENCY_META });
});

// ==================== AUTENTICAÇÃO ====================

// POST /api/register
app.post('/api/register', async (req, res) => {
  try {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');

    if (username.length < 3 || username.length > 32) {
      return res.status(400).json({ error: 'Usuário deve ter entre 3 e 32 caracteres.' });
    }
    if (username.startsWith('@') || username.toLowerCase() === TREASURY_USERNAME.toLowerCase()) {
      return res.status(400).json({ error: 'Nome de usuário reservado.' });
    }
    if (password.length < 4 || password.length > 128) {
      return res.status(400).json({ error: 'Senha deve ter entre 4 e 128 caracteres.' });
    }

    const existingUser = await queryOne(
      'SELECT id FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1',
      [username]
    );
    if (existingUser) {
      return res.status(409).json({ error: 'Este guerreiro já está registrado.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const hasAdmin = await queryOne("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
    const assignedRole = hasAdmin ? 'cidadao' : 'admin';

    const info = await execute(
      'INSERT INTO users (username, password_hash, balance, role) VALUES (?, ?, 0, ?)',
      [username, passwordHash, assignedRole]
    );

    const created = await queryOne(
      'SELECT id, username, balance, role FROM users WHERE id = ?',
      [Number(info.lastInsertRowid)]
    );
    const user = publicUser(created);
    const token = signToken(user);

    return res.status(201).json({ token, user, ...CURRENCY_META });
  } catch (err) {
    if (String(err?.message || '').includes('UNIQUE')) {
      return res.status(409).json({ error: 'Este guerreiro já está registrado.' });
    }
    console.error('[POST /api/register]', err);
    return res.status(500).json({ error: 'Erro interno ao registrar conta.' });
  }
});

// POST /api/login
app.post('/api/login', async (req, res) => {
  try {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');

    if (!username || !password) {
      return res.status(400).json({ error: 'Informe usuário e senha.' });
    }

    let row = await queryOne(
      'SELECT id, username, password_hash, balance, role FROM users WHERE username = ?',
      [username]
    );
    if (!row) {
      row = await queryOne(
        'SELECT id, username, password_hash, balance, role FROM users WHERE LOWER(username) = LOWER(?)',
        [username]
      );
    }

    if (!row || row.role === 'tesouro') {
      return res.status(401).json({ error: 'Credenciais inválidas.' });
    }

    const valid = await bcrypt.compare(password, row.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Credenciais inválidas.' });
    }

    const user = publicUser(row);
    const token = signToken(user);

    return res.json({ token, user, ...CURRENCY_META });
  } catch (err) {
    console.error('[POST /api/login]', err);
    return res.status(500).json({ error: 'Erro interno ao autenticar.' });
  }
});

// ==================== ROTAS PÚBLICAS / INFORMAÇÃO ====================

// GET /api/settings
app.get('/api/settings', async (_req, res) => {
  try {
    const settings = await getSettingsMap();
    return res.json({ ...settings, ...CURRENCY_META });
  } catch (err) {
    console.error('[GET /api/settings]', err);
    return res.status(500).json({ error: 'Erro ao consultar configurações.' });
  }
});

// GET /api/news
app.get('/api/news', async (req, res) => {
  try {
    const rawLimit = Number(req.query.limit);
    const limit = Number.isInteger(rawLimit) ? Math.max(1, Math.min(100, rawLimit)) : 50;
    const rows = await queryAll(
      'SELECT id, title, summary, image_url, author, created_at FROM news ORDER BY id DESC LIMIT ?',
      [limit]
    );

    return res.json({ news: rows });
  } catch (err) {
    console.error('[GET /api/news]', err);
    return res.status(500).json({ error: 'Erro ao listar notícias.' });
  }
});

// GET /api/news/:id
app.get('/api/news/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID de notícia inválido.' });
    }

    const article = await queryOne(
      'SELECT id, title, summary, content, image_url, author, created_at FROM news WHERE id = ?',
      [id]
    );

    if (!article) {
      return res.status(404).json({ error: 'Notícia não encontrada.' });
    }

    return res.json({ article });
  } catch (err) {
    console.error('[GET /api/news/:id]', err);
    return res.status(500).json({ error: 'Erro ao carregar notícia.' });
  }
});

// GET /api/ads — lista anúncios do Mural da Ágora
app.get('/api/ads', async (_req, res) => {
  try {
    const rows = await queryAll(
      'SELECT id, title, category, price, description, author, created_at FROM ads ORDER BY id DESC LIMIT 50'
    );
    return res.json({ ads: rows || [] });
  } catch (err) {
    console.error('[GET /api/ads]', err);
    return res.status(500).json({ error: 'Erro ao carregar anúncios.' });
  }
});

// GET /api/shop — preços ajustados pela inflação atual
app.get('/api/shop', async (_req, res) => {
  try {
    const inflationRate = await getSettingNumber('inflation_rate', 0);
    const rows = await queryAll(
      'SELECT id, name, description, price, category, stock, created_at FROM shop_items ORDER BY id DESC'
    );

    const factor = 1 + inflationRate / 100;
    const items = rows.map((item) => ({
      ...item,
      id: Number(item.id),
      stock: Number(item.stock),
      base_price: Number(item.price),
      adjusted_price: Math.max(0.01, Math.round(Number(item.price) * factor * 100) / 100),
    }));

    return res.json({ inflation_rate: inflationRate, ...CURRENCY_META, items });
  } catch (err) {
    console.error('[GET /api/shop]', err);
    return res.status(500).json({ error: 'Erro ao listar itens da loja.' });
  }
});

// GET /api/leaderboard — ranking de guerreiros por saldo
app.get('/api/leaderboard', async (_req, res) => {
  try {
    const rows = await queryAll(
      "SELECT id, username, balance, role FROM users WHERE role != 'tesouro' ORDER BY balance DESC, username ASC"
    );

    return res.json({
      ...CURRENCY_META,
      leaderboard: rows.map((row, idx) => ({
        rank: idx + 1,
        ...publicUser(row),
      })),
    });
  } catch (err) {
    console.error('[GET /api/leaderboard]', err);
    return res.status(500).json({ error: 'Erro ao carregar leaderboard.' });
  }
});

// ==================== ROTAS AUTENTICADAS ====================

// GET /api/me (protegida)
app.get('/api/me', authMiddleware, (req, res) => {
  return res.json({ user: req.user, ...CURRENCY_META });
});

// POST /api/ads — publica novo anúncio no Mural da Ágora
app.post('/api/ads', authMiddleware, async (req, res) => {
  try {
    const title = String(req.body?.title || '').trim();
    const category = String(req.body?.category || 'Serviços / Outros').trim();
    const description = String(req.body?.description || '').trim();
    const rawPrice = req.body?.price;
    const price = rawPrice === null || rawPrice === '' || rawPrice === undefined ? null : Number(rawPrice);
    const author = req.user.username;

    if (!title || !description) {
      return res.status(400).json({ error: 'Título e descrição são obrigatórios.' });
    }
    if (price !== null && (!Number.isFinite(price) || price < 0)) {
      return res.status(400).json({ error: 'Preço inválido.' });
    }

    const insert = await execute(
      'INSERT INTO ads (title, category, price, description, author) VALUES (?, ?, ?, ?, ?)',
      [title.slice(0, 60), category.slice(0, 60), price, description.slice(0, 200), author]
    );

    return res.status(201).json({
      ok: true,
      ad: {
        id: Number(insert.lastInsertRowid),
        title: title.slice(0, 60),
        category: category.slice(0, 60),
        price,
        description: description.slice(0, 200),
        author,
      },
    });
  } catch (err) {
    console.error('[POST /api/ads]', err);
    return res.status(500).json({ error: 'Erro ao publicar anúncio.' });
  }
});

// DELETE /api/ads/:id — apaga anúncio (dono ou admin)
app.delete('/api/ads/:id', authMiddleware, async (req, res) => {
  try {
    const adId = Number(req.params.id);
    if (!Number.isInteger(adId) || adId <= 0) {
      return res.status(400).json({ error: 'ID de anúncio inválido.' });
    }

    const ad = await queryOne('SELECT id, author FROM ads WHERE id = ?', [adId]);
    if (!ad) {
      return res.status(404).json({ error: 'Anúncio não encontrado.' });
    }

    const isOwner = String(ad.author || '').toLowerCase() === String(req.user.username || '').toLowerCase();
    const isAdmin = req.user.role === 'admin';
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ error: 'Apenas o dono ou administrador pode apagar este anúncio.' });
    }

    await execute('DELETE FROM ads WHERE id = ?', [adId]);
    return res.json({ ok: true, id: adId });
  } catch (err) {
    console.error('[DELETE /api/ads/:id]', err);
    return res.status(500).json({ error: 'Erro ao apagar anúncio.' });
  }
});

// Transação atômica de transferência com imposto imperial (tax_rate)
async function executeTransfer(senderId, receiverUsername, amount, description) {
  const tx = await db.transaction('write');
  try {
    const senderRes = await tx.execute({
      sql: 'SELECT id, username, balance FROM users WHERE id = ?',
      args: [senderId],
    });
    const sender = senderRes.rows[0];
    if (!sender) throw httpError(404, 'Remetente não encontrado.');

    const receiverRes = await tx.execute({
      sql: 'SELECT id, username, balance FROM users WHERE LOWER(username) = LOWER(?)',
      args: [receiverUsername],
    });
    const receiver = receiverRes.rows[0];
    if (!receiver) throw httpError(404, 'Destinatário não encontrado.');

    if (Number(sender.id) === Number(receiver.id)) {
      throw httpError(400, 'Não é possível transferir para a própria conta.');
    }

    if (Number(sender.balance) < amount) {
      throw httpError(400, 'Saldo insuficiente em dracmas-reais (Dρ).');
    }

    const rawTaxRes = await tx.execute({
      sql: 'SELECT value FROM settings WHERE key = ?',
      args: ['tax_rate'],
    });
    const rawTaxRate = rawTaxRes.rows[0] ? Number(rawTaxRes.rows[0].value) : 5;
    const taxRate = Math.max(0, Math.min(50, Number.isFinite(rawTaxRate) ? rawTaxRate : 5));

    const isToTreasury = receiver.username === TREASURY_USERNAME;
    const taxAmount = isToTreasury ? 0 : Math.round(amount * (taxRate / 100) * 100) / 100;
    const netAmount = Math.round((amount - taxAmount) * 100) / 100;

    if (netAmount <= 0) {
      throw httpError(400, 'O valor da transferência deve ser maior que a taxa imperial.');
    }

    const debit = await tx.execute({
      sql: 'UPDATE users SET balance = ROUND(balance - ?, 2) WHERE id = ? AND balance >= ?',
      args: [amount, sender.id, amount],
    });
    if (debit.rowsAffected !== 1) {
      throw httpError(400, 'Saldo insuficiente em dracmas-reais (Dρ).');
    }

    await tx.execute({
      sql: 'UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?',
      args: [netAmount, receiver.id],
    });

    const taxNote =
      taxAmount > 0 ? `Taxa imperial (${taxRate}%): Dρ ${taxAmount.toFixed(2)}` : '';
    const finalDescription = [description, taxNote].filter(Boolean).join(' · ');

    const txInfo = await tx.execute({
      sql: 'INSERT INTO transactions (sender, receiver, amount, type, description) VALUES (?, ?, ?, ?, ?)',
      args: [sender.username, receiver.username, netAmount, 'transfer', finalDescription],
    });

    if (taxAmount > 0) {
      const treasuryRes = await tx.execute({
        sql: 'SELECT id, username FROM users WHERE username = ?',
        args: [TREASURY_USERNAME],
      });
      const treasury = treasuryRes.rows[0];
      if (treasury) {
        await tx.execute({
          sql: 'UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?',
          args: [taxAmount, treasury.id],
        });
        await tx.execute({
          sql: 'INSERT INTO transactions (sender, receiver, amount, type, description) VALUES (?, ?, ?, ?, ?)',
          args: [
            sender.username,
            treasury.username,
            taxAmount,
            'tax',
            `Imposto imperial (${taxRate}%) sobre transferência para ${receiver.username}`,
          ],
        });
      }
    }

    const updatedSenderRes = await tx.execute({
      sql: 'SELECT balance FROM users WHERE id = ?',
      args: [sender.id],
    });
    const transactionRes = await tx.execute({
      sql: 'SELECT id, sender, receiver, amount, type, description, created_at FROM transactions WHERE id = ?',
      args: [Number(txInfo.lastInsertRowid)],
    });

    await tx.commit();

    return {
      balance: Number(updatedSenderRes.rows[0].balance),
      tax_rate: taxRate,
      tax_amount: taxAmount,
      net_amount: netAmount,
      gross_amount: amount,
      transaction: transactionRes.rows[0],
    };
  } catch (err) {
    await tx.rollback();
    throw err;
  }
}

// POST /api/transfer (protegida)
app.post('/api/transfer', authMiddleware, async (req, res) => {
  try {
    const receiver = String(req.body?.receiver || '').trim().replace(/^@(?![Tt]esouro)/, '');
    const amount = parseAmount(req.body?.amount);
    const description = String(req.body?.description || '').trim().slice(0, 160);

    if (!receiver) {
      return res.status(400).json({ error: 'Informe o destinatário.' });
    }
    if (!amount) {
      return res.status(400).json({ error: 'Informe um valor positivo válido em Dρ.' });
    }

    const result = await executeTransfer(req.user.id, receiver, amount, description);
    return res.status(201).json({ ok: true, ...result, ...CURRENCY_META });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('[POST /api/transfer]', err);
    return res.status(500).json({ error: 'Erro interno na transferência.' });
  }
});

// GET /api/transactions (protegida) — estilo archeía-synallagón
app.get('/api/transactions', authMiddleware, async (req, res) => {
  try {
    const scope = req.query.scope === 'all' ? 'all' : 'me';
    const rawLimit = Number(req.query.limit);
    const limit = Number.isInteger(rawLimit) ? Math.max(1, Math.min(100, rawLimit)) : 50;

    let rows;
    if (scope === 'all') {
      rows = await queryAll(
        'SELECT id, sender, receiver, amount, type, description, created_at FROM transactions ORDER BY id DESC LIMIT ?',
        [limit]
      );
    } else {
      rows = await queryAll(
        'SELECT id, sender, receiver, amount, type, description, created_at FROM transactions WHERE sender = ? OR receiver = ? ORDER BY id DESC LIMIT ?',
        [req.user.username, req.user.username, limit]
      );
    }

    return res.json({
      registro: 'archeía-synallagón',
      scope,
      ...CURRENCY_META,
      transactions: rows.map((row) => ({
        ...row,
        id: Number(row.id),
        amount: Number(row.amount),
        protocolo: `AS-${row.id}`,
      })),
    });
  } catch (err) {
    console.error('[GET /api/transactions]', err);
    return res.status(500).json({ error: 'Erro ao consultar histórico.' });
  }
});

// GET /api/properties (protegida)
app.get('/api/properties', authMiddleware, async (req, res) => {
  try {
    const category = req.query.category ? String(req.query.category).toLowerCase() : '';
    let rows;

    if (category) {
      if (!VALID_CATEGORIES.has(category)) {
        return res.status(400).json({ error: 'Categoria inválida. Use casa, fazenda ou lote.' });
      }
      rows = await queryAll(
        'SELECT id, name, category, location, owner, price_or_rent, yield_or_detail FROM properties WHERE category = ? ORDER BY id ASC',
        [category]
      );
    } else {
      rows = await queryAll(
        'SELECT id, name, category, location, owner, price_or_rent, yield_or_detail FROM properties ORDER BY category ASC, id ASC'
      );
    }

    return res.json({ ...CURRENCY_META, properties: rows });
  } catch (err) {
    console.error('[GET /api/properties]', err);
    return res.status(500).json({ error: 'Erro ao listar propriedades.' });
  }
});

// Transação atômica de compra/aluguel de propriedade
async function executePropertyPurchase(buyerId, propertyId) {
  const tx = await db.transaction('write');
  try {
    const buyerRes = await tx.execute({
      sql: 'SELECT id, username, balance FROM users WHERE id = ?',
      args: [buyerId],
    });
    const buyer = buyerRes.rows[0];
    if (!buyer) throw httpError(404, 'Usuário não encontrado.');

    const propRes = await tx.execute({
      sql: 'SELECT id, name, category, location, owner, price_or_rent, yield_or_detail FROM properties WHERE id = ?',
      args: [propertyId],
    });
    const property = propRes.rows[0];
    if (!property) throw httpError(404, 'Propriedade não encontrada.');

    if (!AVAILABLE_OWNERS.has(property.owner)) {
      throw httpError(409, 'Esta propriedade já possui proprietário.');
    }

    const price = Number(property.price_or_rent);
    if (Number(buyer.balance) < price) {
      throw httpError(400, 'Saldo insuficiente em dracmas-reais (Dρ).');
    }

    const treasuryRes = await tx.execute({
      sql: 'SELECT id, username FROM users WHERE username = ?',
      args: [TREASURY_USERNAME],
    });
    const treasury = treasuryRes.rows[0];
    if (!treasury) throw httpError(500, 'Conta do Tesouro não encontrada.');

    const debit = await tx.execute({
      sql: 'UPDATE users SET balance = ROUND(balance - ?, 2) WHERE id = ? AND balance >= ?',
      args: [price, buyer.id, price],
    });
    if (debit.rowsAffected !== 1) {
      throw httpError(400, 'Saldo insuficiente em dracmas-reais (Dρ).');
    }

    const claim = await tx.execute({
      sql: 'UPDATE properties SET owner = ? WHERE id = ? AND owner = ?',
      args: [buyer.username, property.id, property.owner],
    });
    if (claim.rowsAffected !== 1) {
      throw httpError(409, 'Propriedade não está mais disponível.');
    }

    await tx.execute({
      sql: 'UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?',
      args: [price, treasury.id],
    });

    const txInfo = await tx.execute({
      sql: 'INSERT INTO transactions (sender, receiver, amount, type, description) VALUES (?, ?, ?, ?, ?)',
      args: [
        buyer.username,
        treasury.username,
        price,
        'property_buy',
        `Aquisição: ${property.name} (${property.category})`,
      ],
    });

    const updatedBuyerRes = await tx.execute({
      sql: 'SELECT balance FROM users WHERE id = ?',
      args: [buyer.id],
    });
    const updatedPropRes = await tx.execute({
      sql: 'SELECT id, name, category, location, owner, price_or_rent, yield_or_detail FROM properties WHERE id = ?',
      args: [property.id],
    });
    const transactionRes = await tx.execute({
      sql: 'SELECT id, sender, receiver, amount, type, description, created_at FROM transactions WHERE id = ?',
      args: [Number(txInfo.lastInsertRowid)],
    });

    await tx.commit();

    return {
      balance: Number(updatedBuyerRes.rows[0].balance),
      property: updatedPropRes.rows[0],
      transaction: transactionRes.rows[0],
    };
  } catch (err) {
    await tx.rollback();
    throw err;
  }
}

// POST /api/properties/buy (protegida)
app.post('/api/properties/buy', authMiddleware, async (req, res) => {
  try {
    const propertyId = String(req.body?.propertyId || '').trim();
    if (!propertyId) {
      return res.status(400).json({ error: 'Informe propertyId.' });
    }

    const result = await executePropertyPurchase(req.user.id, propertyId);
    return res.status(200).json({
      ok: true,
      balance: result.balance,
      property: result.property,
      transaction: result.transaction,
      ...CURRENCY_META,
    });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('[POST /api/properties/buy]', err);
    return res.status(500).json({ error: 'Erro interno na aquisição.' });
  }
});

// ==================== ROTAS EXCLUSIVAS DE ADMIN ====================

// POST /api/admin/mint — imprimir dracmas-reais e enviar para uma conta pelo nome
app.post('/api/admin/mint', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const targetUsername = String(req.body?.username || '').trim().replace(/^@(?![Tt]esouro)/, '');
    const amount = parseAmount(req.body?.amount);
    const description = String(req.body?.description || '').trim().slice(0, 160) || 'Emissão oficial do Tesouro Imperial';

    if (!targetUsername) {
      return res.status(400).json({ error: 'Informe o nome do guerreiro.' });
    }
    if (!amount) {
      return res.status(400).json({ error: 'Informe um valor positivo válido em Dρ.' });
    }

    const tx = await db.transaction('write');
    try {
      const targetRes = await tx.execute({
        sql: 'SELECT id, username, balance, role FROM users WHERE LOWER(username) = LOWER(?)',
        args: [targetUsername],
      });
      const target = targetRes.rows[0];
      if (!target) {
        throw httpError(404, `Guerreiro "${targetUsername}" não encontrado.`);
      }

      await tx.execute({
        sql: 'UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?',
        args: [amount, target.id],
      });
      const txInfo = await tx.execute({
        sql: 'INSERT INTO transactions (sender, receiver, amount, type, description) VALUES (?, ?, ?, ?, ?)',
        args: ['Casa da Moeda (Admin)', target.username, amount, 'mint', description],
      });

      const updatedRes = await tx.execute({
        sql: 'SELECT id, username, balance, role FROM users WHERE id = ?',
        args: [target.id],
      });
      const txRowRes = await tx.execute({
        sql: 'SELECT id, sender, receiver, amount, type, description, created_at FROM transactions WHERE id = ?',
        args: [Number(txInfo.lastInsertRowid)],
      });

      await tx.commit();
      const txRow = txRowRes.rows[0];
      return res.status(201).json({
        ok: true,
        user: publicUser(updatedRes.rows[0]),
        transaction: { ...txRow, id: Number(txRow.id), amount: Number(txRow.amount), protocolo: `AS-${txRow.id}` },
        ...CURRENCY_META,
      });
    } catch (err) {
      await tx.rollback();
      throw err;
    }
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('[POST /api/admin/mint]', err);
    return res.status(500).json({ error: 'Erro ao imprimir dracmas-reais.' });
  }
});

// POST /api/admin/burn — retirar dracmas-reais de uma conta pelo nome
app.post('/api/admin/burn', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const targetUsername = String(req.body?.username || '').trim().replace(/^@(?![Tt]esouro)/, '');
    const amount = parseAmount(req.body?.amount);
    const description = String(req.body?.description || '').trim().slice(0, 160) || 'Retirada administrativa do Tesouro Imperial';

    if (!targetUsername) {
      return res.status(400).json({ error: 'Informe o nome do guerreiro.' });
    }
    if (!amount) {
      return res.status(400).json({ error: 'Informe um valor positivo válido em Dρ.' });
    }

    const tx = await db.transaction('write');
    try {
      const targetRes = await tx.execute({
        sql: 'SELECT id, username, balance, role FROM users WHERE LOWER(username) = LOWER(?)',
        args: [targetUsername],
      });
      const target = targetRes.rows[0];
      if (!target) {
        throw httpError(404, `Guerreiro "${targetUsername}" não encontrado.`);
      }
      if (Number(target.balance) < amount) {
        throw httpError(400, `Saldo insuficiente na conta de "${target.username}" (atual: Dρ ${Number(target.balance).toFixed(2)}).`);
      }

      const debit = await tx.execute({
        sql: 'UPDATE users SET balance = ROUND(balance - ?, 2) WHERE id = ? AND balance >= ?',
        args: [amount, target.id, amount],
      });
      if (debit.rowsAffected !== 1) {
        throw httpError(400, 'Não foi possível debitar o valor informado.');
      }

      const txInfo = await tx.execute({
        sql: 'INSERT INTO transactions (sender, receiver, amount, type, description) VALUES (?, ?, ?, ?, ?)',
        args: [target.username, 'Casa da Moeda (Admin)', amount, 'burn', description],
      });

      const updatedRes = await tx.execute({
        sql: 'SELECT id, username, balance, role FROM users WHERE id = ?',
        args: [target.id],
      });
      const txRowRes = await tx.execute({
        sql: 'SELECT id, sender, receiver, amount, type, description, created_at FROM transactions WHERE id = ?',
        args: [Number(txInfo.lastInsertRowid)],
      });

      await tx.commit();
      const txRow = txRowRes.rows[0];
      return res.status(200).json({
        ok: true,
        user: publicUser(updatedRes.rows[0]),
        transaction: { ...txRow, id: Number(txRow.id), amount: Number(txRow.amount), protocolo: `AS-${txRow.id}` },
        ...CURRENCY_META,
      });
    } catch (err) {
      await tx.rollback();
      throw err;
    }
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('[POST /api/admin/burn]', err);
    return res.status(500).json({ error: 'Erro ao retirar dracmas-reais.' });
  }
});

// PUT /api/admin/settings
app.put('/api/admin/settings', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const taxRate = Number(req.body?.tax_rate);
    const inflationRate = Number(req.body?.inflation_rate);

    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 50) {
      return res.status(400).json({ error: 'Imposto (tax_rate) deve estar entre 0% e 50%.' });
    }
    if (!Number.isFinite(inflationRate) || inflationRate < -50 || inflationRate > 500) {
      return res.status(400).json({ error: 'Inflação (inflation_rate) deve estar entre -50% e 500%.' });
    }

    await db.batch([
      {
        sql: 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        args: ['tax_rate', String(Math.round(taxRate * 100) / 100)],
      },
      {
        sql: 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        args: ['inflation_rate', String(Math.round(inflationRate * 100) / 100)],
      },
    ], 'write');

    const settings = await getSettingsMap();
    return res.json({ ok: true, ...settings, ...CURRENCY_META });
  } catch (err) {
    console.error('[PUT /api/admin/settings]', err);
    return res.status(500).json({ error: 'Erro ao atualizar configurações.' });
  }
});

// POST /api/admin/news
app.post('/api/admin/news', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const title = String(req.body?.title || '').trim();
    const summary = String(req.body?.summary || '').trim();
    const content = String(req.body?.content || '').trim();
    const imageUrl = sanitizeImageUrl(req.body?.image_url);

    if (title.length < 3 || title.length > 140) {
      return res.status(400).json({ error: 'Título deve ter entre 3 e 140 caracteres.' });
    }
    if (summary.length < 5 || summary.length > 320) {
      return res.status(400).json({ error: 'Resumo deve ter entre 5 e 320 caracteres.' });
    }
    if (content.length < 10) {
      return res.status(400).json({ error: 'Texto completo deve ter ao menos 10 caracteres.' });
    }

    const info = await execute(
      'INSERT INTO news (title, summary, content, image_url, author) VALUES (?, ?, ?, ?, ?)',
      [title, summary, content, imageUrl, req.user.username]
    );

    const article = await queryOne(
      'SELECT id, title, summary, content, image_url, author, created_at FROM news WHERE id = ?',
      [Number(info.lastInsertRowid)]
    );

    return res.status(201).json({ ok: true, article });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('[POST /api/admin/news]', err);
    return res.status(500).json({ error: 'Erro ao publicar notícia.' });
  }
});

// DELETE /api/admin/news/:id
app.delete('/api/admin/news/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID inválido.' });
    }

    const info = await execute('DELETE FROM news WHERE id = ?', [id]);
    if (info.rowsAffected === 0) {
      return res.status(404).json({ error: 'Notícia não encontrada.' });
    }

    return res.json({ ok: true });
  } catch (err) {
    console.error('[DELETE /api/admin/news/:id]', err);
    return res.status(500).json({ error: 'Erro ao apagar notícia.' });
  }
});

// POST /api/admin/shop
app.post('/api/admin/shop', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const description = String(req.body?.description || '').trim().slice(0, 300);
    const price = parseAmount(req.body?.price);
    const category = String(req.body?.category || 'Geral').trim().slice(0, 60) || 'Geral';
    const rawStock = Number(req.body?.stock);
    const stock = Number.isInteger(rawStock) && rawStock >= 0 ? rawStock : 0;

    if (name.length < 2 || name.length > 100) {
      return res.status(400).json({ error: 'Nome do item deve ter entre 2 e 100 caracteres.' });
    }
    if (!price) {
      return res.status(400).json({ error: 'Preço deve ser um valor positivo em Dρ.' });
    }

    const info = await execute(
      'INSERT INTO shop_items (name, description, price, category, stock) VALUES (?, ?, ?, ?, ?)',
      [name, description, price, category, stock]
    );

    const item = await queryOne(
      'SELECT id, name, description, price, category, stock, created_at FROM shop_items WHERE id = ?',
      [Number(info.lastInsertRowid)]
    );

    return res.status(201).json({ ok: true, item });
  } catch (err) {
    console.error('[POST /api/admin/shop]', err);
    return res.status(500).json({ error: 'Erro ao criar item na loja.' });
  }
});

// DELETE /api/admin/shop/:id
app.delete('/api/admin/shop/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID inválido.' });
    }

    const info = await execute('DELETE FROM shop_items WHERE id = ?', [id]);
    if (info.rowsAffected === 0) {
      return res.status(404).json({ error: 'Item não encontrado.' });
    }

    return res.json({ ok: true });
  } catch (err) {
    console.error('[DELETE /api/admin/shop/:id]', err);
    return res.status(500).json({ error: 'Erro ao remover item da loja.' });
  }
});

// PUT /api/admin/transactions/:id
app.put('/api/admin/transactions/:id', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID de transação inválido.' });
    }

    const existing = await queryOne(
      'SELECT id, sender, receiver, amount, type, description, created_at FROM transactions WHERE id = ?',
      [id]
    );

    if (!existing) {
      return res.status(404).json({ error: 'Registro não encontrado.' });
    }

    const nextDescription =
      req.body?.description !== undefined
        ? String(req.body.description).trim().slice(0, 240)
        : existing.description;
    const nextType =
      req.body?.type !== undefined
        ? String(req.body.type).trim().slice(0, 40) || existing.type
        : existing.type;
    let nextAmount = Number(existing.amount);
    if (req.body?.amount !== undefined) {
      const parsed = parseAmount(req.body.amount);
      if (!parsed) {
        return res.status(400).json({ error: 'Valor inválido para o registro.' });
      }
      nextAmount = parsed;
    }

    await execute(
      'UPDATE transactions SET description = ?, amount = ?, type = ? WHERE id = ?',
      [nextDescription, nextAmount, nextType, id]
    );

    const updated = await queryOne(
      'SELECT id, sender, receiver, amount, type, description, created_at FROM transactions WHERE id = ?',
      [id]
    );

    return res.json({
      ok: true,
      transaction: { ...updated, id: Number(updated.id), amount: Number(updated.amount), protocolo: `AS-${updated.id}` },
    });
  } catch (err) {
    console.error('[PUT /api/admin/transactions/:id]', err);
    return res.status(500).json({ error: 'Erro ao atualizar registro.' });
  }
});

// 404 padrão
app.use((_req, res) => {
  res.status(404).json({ error: 'Rota não encontrada.' });
});

// Tratamento global de erros
app.use((err, _req, res, _next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON inválido na requisição.' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Payload muito grande (reduza o tamanho da imagem).' });
  }
  console.error('[Erro não tratado]', err);
  return res.status(500).json({ error: 'Erro interno do servidor.' });
});

let server;
initDb()
  .then(() => {
    server = app.listen(PORT, () => {
      console.log(`[TME API] Servidor rodando em http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('[TME API] Falha ao inicializar banco de dados Turso:', err);
    process.exit(1);
  });

function shutdown() {
  if (server) {
    server.close(() => {
      db.close();
      process.exit(0);
    });
  } else {
    db.close();
    process.exit(0);
  }
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);