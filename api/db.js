'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createClient } = require('@libsql/client');
const bcrypt = require('bcryptjs');

const TREASURY_USERNAME = '@Tesouro Monetário Espartano';
const MAP_DATA_PATH = path.join(__dirname, '..', 'dados-mapa.json');

const AVAILABLE_OWNERS = new Set([
  '',
  'Tesouro Espartano',
  'Coroa de Esparta',
  TREASURY_USERNAME,
]);

const url = process.env.TURSO_DATABASE_URL || `file:${path.join(__dirname, 'tesouro.db')}`;
const authToken = process.env.TURSO_AUTH_TOKEN || undefined;

if (!process.env.TURSO_DATABASE_URL) {
  console.warn('[AVISO] TURSO_DATABASE_URL não definida — usando arquivo local tesouro.db apenas para desenvolvimento.');
}

const db = createClient({ url, authToken });

async function queryAll(sql, args = []) {
  const res = await db.execute({ sql, args });
  return res.rows;
}

async function queryOne(sql, args = []) {
  const res = await db.execute({ sql, args });
  return res.rows[0] || null;
}

async function execute(sql, args = []) {
  return db.execute({ sql, args });
}

async function initSchema() {
  await db.batch([
    `CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      balance REAL NOT NULL DEFAULT 0,
      role TEXT NOT NULL DEFAULT 'cidadao'
    )`,
    `CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender TEXT NOT NULL,
      receiver TEXT NOT NULL,
      amount REAL NOT NULL,
      type TEXT NOT NULL,
      description TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', '-3 hours'))
    )`,
    `CREATE TABLE IF NOT EXISTS properties (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('casa', 'fazenda', 'lote')),
      location TEXT NOT NULL,
      owner TEXT NOT NULL DEFAULT '${TREASURY_USERNAME}',
      price_or_rent REAL NOT NULL,
      yield_or_detail TEXT DEFAULT '',
      weekly_amount REAL NOT NULL DEFAULT 0
    )`,
    `CREATE TABLE IF NOT EXISTS inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner TEXT NOT NULL,
      shop_item_id INTEGER,
      item_name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Geral',
      description TEXT DEFAULT '',
      quantity INTEGER NOT NULL DEFAULT 1,
      acquired_at TEXT NOT NULL DEFAULT (datetime('now', '-3 hours'))
    )`,
    `CREATE TABLE IF NOT EXISTS ads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Serviços / Outros',
      price REAL,
      description TEXT NOT NULL,
      details TEXT DEFAULT '',
      author TEXT NOT NULL,
      property_id TEXT DEFAULT NULL,
      inventory_id INTEGER DEFAULT NULL,
      item_quantity INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now', '-3 hours'))
    )`,
    `CREATE TABLE IF NOT EXISTS economy_cycles (
      cycle_key TEXT PRIMARY KEY,
      ran_at TEXT NOT NULL DEFAULT (datetime('now', '-3 hours')),
      farm_payouts INTEGER NOT NULL DEFAULT 0,
      house_charges INTEGER NOT NULL DEFAULT 0,
      total_distributed REAL NOT NULL DEFAULT 0,
      total_collected REAL NOT NULL DEFAULT 0
    )`,
    `CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS news (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      content TEXT NOT NULL,
      image_url TEXT DEFAULT '',
      author TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now', '-3 hours'))
    )`,
    `CREATE TABLE IF NOT EXISTS shop_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      price REAL NOT NULL,
      category TEXT NOT NULL DEFAULT 'geral',
      stock INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now', '-3 hours'))
    )`,
  ], 'write');

  // Migrações seguras para bancos já existentes
  const migrations = [
    'ALTER TABLE properties ADD COLUMN weekly_amount REAL NOT NULL DEFAULT 0',
    "ALTER TABLE ads ADD COLUMN status TEXT NOT NULL DEFAULT 'active'",
    "ALTER TABLE ads ADD COLUMN details TEXT DEFAULT ''",
    'ALTER TABLE ads ADD COLUMN property_id TEXT DEFAULT NULL',
    'ALTER TABLE ads ADD COLUMN inventory_id INTEGER DEFAULT NULL',
    'ALTER TABLE ads ADD COLUMN item_quantity INTEGER NOT NULL DEFAULT 1',
    "ALTER TABLE shop_items ADD COLUMN image_url TEXT DEFAULT ''",
    "ALTER TABLE inventory ADD COLUMN image_url TEXT DEFAULT ''",
  ];
  for (const sql of migrations) {
    try {
      await execute(sql);
    } catch {}
  }
}

async function ensureTreasuryAccount() {
  const existing = await queryOne(
    'SELECT id FROM users WHERE username = ?',
    [TREASURY_USERNAME]
  );

  if (!existing) {
    const lockedHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
    await execute(
      'INSERT INTO users (username, password_hash, balance, role) VALUES (?, ?, 50000, ?)',
      [TREASURY_USERNAME, lockedHash, 'tesouro']
    );
  }
}

async function seedSettings() {
  await db.batch([
    { sql: 'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', args: ['tax_rate', '5'] },
    { sql: 'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', args: ['inflation_rate', '0'] },
    { sql: 'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', args: ['cycle_interval_hours', '168'] },
  ], 'write');
}

async function seedNewsIfEmpty() {
  const row = await queryOne('SELECT COUNT(*) AS total FROM news');
  if (Number(row?.total || 0) > 0) return;

  await db.batch([
    {
      sql: 'INSERT INTO news (title, summary, content, image_url, author) VALUES (?, ?, ?, ?, ?)',
      args: [
        'Safra das Clareiras supera expectativa do Império',
        'As Fazendas 1–9 registraram colheita acima da média, elevando o retorno previsto das cotas agrícolas.',
        'O Tesouro Monetário Espartano informa que a produção agrícola das Clareiras superou as projeções do último ciclo. O excedente de grãos, oliveiras e azeite fortalece as reservas do Império Espartano e estabiliza o poder de compra da dracma-real (Dρ) nos mercados locais.\n\nCidadãos interessados em investir ou adquirir lotes produtivos podem consultar o mapa oficial das Clareiras diretamente pelo terminal.',
        './assets/mapa.jpg',
        TREASURY_USERNAME,
      ],
    },
    {
      sql: 'INSERT INTO news (title, summary, content, image_url, author) VALUES (?, ?, ?, ?, ?)',
      args: [
        'Diretriz fiscal do Tesouro Monetário Espartano',
        'A alíquota base de transferência foi fixada em 5% para financiar a infraestrutura e as reservas imperiais.',
        'Por determinação do conselho econômico do Império Espartano, todas as transferências entre cidadãos passam a ter a taxa imperial aplicada automaticamente no momento da liquidação.\n\nOs valores arrecadados são destinados integralmente à conta @Tesouro Monetário Espartano e ficam registrados de forma transparente no archeía-synallagón.',
        '',
        TREASURY_USERNAME,
      ],
    },
  ], 'write');
}

async function seedShopIfEmpty() {
  const row = await queryOne('SELECT COUNT(*) AS total FROM shop_items');
  if (Number(row?.total || 0) > 0) return;

  await db.batch([
    {
      sql: 'INSERT INTO shop_items (name, description, price, category, stock) VALUES (?, ?, ?, ?, ?)',
      args: [
        'Escudo de Bronze Espartano',
        'Equipamento forjado para patrulhas e cerimônias oficiais do Império.',
        220,
        'Equipamento',
        15,
      ],
    },
    {
      sql: 'INSERT INTO shop_items (name, description, price, category, stock) VALUES (?, ?, ?, ?, ?)',
      args: [
        'Suprimento de Azeite Imperial',
        'Ânfora selada proveniente das Fazendas das Clareiras.',
        45,
        'Mantimentos',
        40,
      ],
    },
  ], 'write');
}

async function checkAdminBootstrap() {
  const envAdmin = String(process.env.ADMIN_USERNAME || '').trim();
  if (envAdmin) {
    const info = await execute(
      "UPDATE users SET role = 'admin' WHERE LOWER(username) = LOWER(?) AND role != 'tesouro'",
      [envAdmin]
    );
    if (info.rowsAffected > 0) {
      console.log(`[TME DB] Usuário "${envAdmin}" promovido a admin via ADMIN_USERNAME.`);
    }
  }

  const admin = await queryOne("SELECT id, username FROM users WHERE role = 'admin' LIMIT 1");
  if (!admin) {
    const anyCitizen = await queryOne(
      "SELECT id, username FROM users WHERE role != 'tesouro' ORDER BY id ASC LIMIT 1"
    );
    if (anyCitizen) {
      console.warn(
        `[TME DB] Nenhum admin encontrado. Defina ADMIN_USERNAME=${anyCitizen.username} no Render para promovê-lo.`
      );
    } else {
      console.log('[TME DB] Nenhum admin ainda — o primeiro cidadão registrado receberá role = "admin".');
    }
  }
}

function normalizeOwner(rawOwner) {
  if (!rawOwner || AVAILABLE_OWNERS.has(rawOwner)) {
    return TREASURY_USERNAME;
  }
  return rawOwner;
}

function buildSeedPropertiesFromMapFile() {
  if (!fs.existsSync(MAP_DATA_PATH)) return null;

  try {
    const raw = fs.readFileSync(MAP_DATA_PATH, 'utf8');
    const data = JSON.parse(raw);
    const items = [];

    for (const c of data.casas || []) {
      const rent = Number(c.aluguelSemanal) || 90;
      items.push({
        id: c.id,
        name: `Casa #${String(c.numero).padStart(2, '0')}`,
        category: 'casa',
        location: c.localizacao || 'Esparta',
        owner: normalizeOwner(c.proprietario),
        price_or_rent: rent,
        weekly_amount: rent,
        yield_or_detail: `Aluguel semanal em dracmas-reais (status: ${c.status || 'Disponível'})`,
      });
    }

    for (const f of data.fazendas || []) {
      const payout = Number(f.lucroSemanal) || 180;
      items.push({
        id: f.id,
        name: `Fazenda #${String(f.numero).padStart(2, '0')}`,
        category: 'fazenda',
        location: 'Clareiras',
        owner: TREASURY_USERNAME,
        price_or_rent: Number(f.preco) || 980,
        weekly_amount: payout,
        yield_or_detail: `${f.producao || 'Produção agrícola'} · Lucro est.: Dρ ${payout}/sem`,
      });
    }

    for (const l of data.lotes || []) {
      items.push({
        id: l.id,
        name: `Lote Mineral #${String(l.numero).padStart(2, '0')}`,
        category: 'lote',
        location: `Demarcação ${l.corNome || 'Especial'}`,
        owner: normalizeOwner(l.proprietario),
        price_or_rent: Number(l.preco) || 1300,
        weekly_amount: 0,
        yield_or_detail: `Extrativismo mineral · Cor ${l.corNome || l.corHex || ''}`.trim(),
      });
    }

    return items.length > 0 ? items : null;
  } catch {
    return null;
  }
}

function buildFallbackSeedProperties() {
  const items = [];
  for (let i = 1; i <= 39; i += 1) {
    const rent = 85 + (i % 6) * 10;
    items.push({
      id: `casa-${String(i).padStart(2, '0')}`,
      name: `Casa #${String(i).padStart(2, '0')}`,
      category: 'casa',
      location: 'Setor Urbano de Esparta',
      owner: TREASURY_USERNAME,
      price_or_rent: rent,
      weekly_amount: rent,
      yield_or_detail: 'Aluguel semanal em dracmas-reais',
    });
  }
  for (let i = 1; i <= 9; i += 1) {
    const payout = 165 + i * 10;
    items.push({
      id: `fazenda-${String(i).padStart(2, '0')}`,
      name: `Fazenda #${String(i).padStart(2, '0')}`,
      category: 'fazenda',
      location: 'Clareiras',
      owner: TREASURY_USERNAME,
      price_or_rent: 900 + i * 40,
      weekly_amount: payout,
      yield_or_detail: `Lucro est.: Dρ ${payout}/sem`,
    });
  }
  const lotColors = [
    'Vermelho', 'Branco', 'Amarelo-limão', 'Verde', 'Amarelo-ouro',
    'Roxo', 'Bordô', 'Laranja', 'Âmbar', 'Branco-Sul', 'Marrom',
  ];
  for (let i = 1; i <= 11; i += 1) {
    items.push({
      id: `lote-${String(i).padStart(2, '0')}`,
      name: `Lote Mineral #${String(i).padStart(2, '0')}`,
      category: 'lote',
      location: `Demarcação ${lotColors[i - 1]}`,
      owner: TREASURY_USERNAME,
      price_or_rent: 1300,
      weekly_amount: 0,
      yield_or_detail: `Extrativismo mineral · Cor ${lotColors[i - 1]}`,
    });
  }
  return items;
}

async function seedPropertiesIfEmpty() {
  const row = await queryOne('SELECT COUNT(*) AS total FROM properties');
  if (Number(row?.total || 0) > 0) return;

  const items = buildSeedPropertiesFromMapFile() || buildFallbackSeedProperties();
  const stmts = items.map((item) => ({
    sql: `INSERT OR IGNORE INTO properties (id, name, category, location, owner, price_or_rent, yield_or_detail, weekly_amount)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      item.id,
      item.name,
      item.category,
      item.location,
      item.owner,
      item.price_or_rent,
      item.yield_or_detail,
      item.weekly_amount,
    ],
  }));
  await db.batch(stmts, 'write');
}

async function getSettingNumber(key, fallback = 0) {
  const row = await queryOne('SELECT value FROM settings WHERE key = ?', [key]);
  if (!row) return fallback;
  const num = Number(row.value);
  return Number.isFinite(num) ? num : fallback;
}

async function getSettingsMap() {
  const [taxRate, inflationRate] = await Promise.all([
    getSettingNumber('tax_rate', 5),
    getSettingNumber('inflation_rate', 0),
  ]);
  return { tax_rate: taxRate, inflation_rate: inflationRate };
}

async function initDb() {
  await initSchema();
  await ensureTreasuryAccount();
  await seedSettings();
  await seedNewsIfEmpty();
  await seedShopIfEmpty();
  await seedPropertiesIfEmpty();
  await checkAdminBootstrap();
  console.log('[TME DB] Banco Turso/libSQL pronto.');
}

module.exports = {
  db,
  queryAll,
  queryOne,
  execute,
  initDb,
  TREASURY_USERNAME,
  AVAILABLE_OWNERS,
  getSettingNumber,
  getSettingsMap,
};