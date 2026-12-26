'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

const TREASURY_USERNAME = '@Tesouro Monetário Espartano';
const DB_PATH = path.join(__dirname, 'tesouro.db');
const MAP_DATA_PATH = path.join(__dirname, '..', 'dados-mapa.json');

const AVAILABLE_OWNERS = new Set([
  '',
  'Tesouro Espartano',
  'Coroa de Esparta',
  TREASURY_USERNAME,
]);

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      balance REAL NOT NULL DEFAULT 0,
      role TEXT NOT NULL DEFAULT 'cidadao'
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender TEXT NOT NULL,
      receiver TEXT NOT NULL,
      amount REAL NOT NULL,
      type TEXT NOT NULL,
      description TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS properties (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('casa', 'fazenda', 'lote')),
      location TEXT NOT NULL,
      owner TEXT NOT NULL DEFAULT '${TREASURY_USERNAME}',
      price_or_rent REAL NOT NULL,
      yield_or_detail TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS news (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      content TEXT NOT NULL,
      image_url TEXT DEFAULT '',
      author TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS shop_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      price REAL NOT NULL,
      category TEXT NOT NULL DEFAULT 'geral',
      stock INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

function ensureTreasuryAccount() {
  const existing = db
    .prepare('SELECT id FROM users WHERE username = ?')
    .get(TREASURY_USERNAME);

  if (!existing) {
    // Senha aleatória inutilizável: conta de sistema não permite login
    const lockedHash = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 10);
    db.prepare(
      'INSERT INTO users (username, password_hash, balance, role) VALUES (?, ?, 0, ?)'
    ).run(TREASURY_USERNAME, lockedHash, 'tesouro');
  }
}

function seedSettings() {
  const insert = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  insert.run('tax_rate', '5');
  insert.run('inflation_rate', '0');
}

function seedNewsIfEmpty() {
  const { total } = db.prepare('SELECT COUNT(*) AS total FROM news').get();
  if (total > 0) return;

  const insert = db.prepare(
    'INSERT INTO news (title, summary, content, image_url, author) VALUES (?, ?, ?, ?, ?)'
  );
  insert.run(
    'Safra das Clareiras supera expectativa do Império',
    'As Fazendas 1–9 registraram colheita acima da média, elevando o retorno previsto das cotas agrícolas.',
    'O Tesouro Monetário Espartano informa que a produção agrícola das Clareiras superou as projeções do último ciclo. O excedente de grãos, oliveiras e azeite fortalece as reservas do Império Espartano e estabiliza o poder de compra da dracma-real (Dρ) nos mercados locais.\n\nCidadãos interessados em investir ou adquirir lotes produtivos podem consultar o mapa oficial das Clareiras diretamente pelo terminal.',
    './assets/mapa.jpg',
    TREASURY_USERNAME
  );
  insert.run(
    'Diretriz fiscal do Tesouro Monetário Espartano',
    'A alíquota base de transferência foi fixada em 5% para financiar a infraestrutura e as reservas imperiais.',
    'Por determinação do conselho econômico do Império Espartano, todas as transferências entre cidadãos passam a ter a taxa imperial aplicada automaticamente no momento da liquidação.\n\nOs valores arrecadados são destinados integralmente à conta @Tesouro Monetário Espartano e ficam registrados de forma transparente no archeía-synallagón.',
    '',
    TREASURY_USERNAME
  );
}

function seedShopIfEmpty() {
  const { total } = db.prepare('SELECT COUNT(*) AS total FROM shop_items').get();
  if (total > 0) return;

  const insert = db.prepare(
    'INSERT INTO shop_items (name, description, price, category, stock) VALUES (?, ?, ?, ?, ?)'
  );
  insert.run(
    'Escudo de Bronze Espartano',
    'Equipamento forjado para patrulhas e cerimônias oficiais do Império.',
    220,
    'Equipamento',
    15
  );
  insert.run(
    'Suprimento de Azeite Imperial',
    'Ânfora selada proveniente das Fazendas das Clareiras.',
    45,
    'Mantimentos',
    40
  );
}

function checkAdminBootstrap() {
  const envAdmin = String(process.env.ADMIN_USERNAME || '').trim();
  if (envAdmin) {
    const info = db
      .prepare("UPDATE users SET role = 'admin' WHERE username = ? AND role != 'tesouro'")
      .run(envAdmin);
    if (info.changes > 0) {
      console.log(`[TME DB] Usuário "${envAdmin}" promovido a admin via ADMIN_USERNAME.`);
    }
  }

  const admin = db.prepare("SELECT id, username FROM users WHERE role = 'admin' LIMIT 1").get();
  if (!admin) {
    const anyCitizen = db
      .prepare("SELECT id, username FROM users WHERE role != 'tesouro' ORDER BY id ASC LIMIT 1")
      .get();
    if (anyCitizen) {
      console.warn(
        `[TME DB] Nenhum admin encontrado. Para promover "${anyCitizen.username}", defina ADMIN_USERNAME=${anyCitizen.username} ou execute: UPDATE users SET role = 'admin' WHERE username = '${anyCitizen.username}';`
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
      items.push({
        id: c.id,
        name: `Casa #${String(c.numero).padStart(2, '0')}`,
        category: 'casa',
        location: c.localizacao || 'Esparta',
        owner: normalizeOwner(c.proprietario),
        price_or_rent: Number(c.aluguelSemanal) || 90,
        yield_or_detail: `Aluguel semanal em dracmas-reais (status: ${c.status || 'Disponível'})`,
      });
    }

    for (const f of data.fazendas || []) {
      items.push({
        id: f.id,
        name: `Fazenda #${String(f.numero).padStart(2, '0')}`,
        category: 'fazenda',
        location: 'Clareiras',
        owner: TREASURY_USERNAME,
        price_or_rent: Number(f.preco) || 980,
        yield_or_detail: `${f.producao || 'Produção agrícola'} · Lucro est.: Dρ ${f.lucroSemanal || 180}/sem`,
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
    items.push({
      id: `casa-${String(i).padStart(2, '0')}`,
      name: `Casa #${String(i).padStart(2, '0')}`,
      category: 'casa',
      location: 'Setor Urbano de Esparta',
      owner: TREASURY_USERNAME,
      price_or_rent: 85 + (i % 6) * 10,
      yield_or_detail: 'Aluguel semanal em dracmas-reais',
    });
  }
  for (let i = 1; i <= 9; i += 1) {
    items.push({
      id: `fazenda-${String(i).padStart(2, '0')}`,
      name: `Fazenda #${String(i).padStart(2, '0')}`,
      category: 'fazenda',
      location: 'Clareiras',
      owner: TREASURY_USERNAME,
      price_or_rent: 900 + i * 40,
      yield_or_detail: `Lucro est.: Dρ ${165 + i * 10}/sem`,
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
      yield_or_detail: `Extrativismo mineral · Cor ${lotColors[i - 1]}`,
    });
  }
  return items;
}

function seedPropertiesIfEmpty() {
  const { total } = db.prepare('SELECT COUNT(*) AS total FROM properties').get();
  if (total > 0) return;

  const items = buildSeedPropertiesFromMapFile() || buildFallbackSeedProperties();
  const insert = db.prepare(`
    INSERT INTO properties (id, name, category, location, owner, price_or_rent, yield_or_detail)
    VALUES (@id, @name, @category, @location, @owner, @price_or_rent, @yield_or_detail)
  `);

  const insertMany = db.transaction((rows) => {
    for (const row of rows) {
      insert.run(row);
    }
  });
  insertMany(items);
}

function getSettingNumber(key, fallback = 0) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  if (!row) return fallback;
  const num = Number(row.value);
  return Number.isFinite(num) ? num : fallback;
}

function getSettingsMap() {
  return {
    tax_rate: getSettingNumber('tax_rate', 5),
    inflation_rate: getSettingNumber('inflation_rate', 0),
  };
}

initSchema();
ensureTreasuryAccount();
seedSettings();
seedNewsIfEmpty();
seedShopIfEmpty();
seedPropertiesIfEmpty();
checkAdminBootstrap();

module.exports = {
  db,
  TREASURY_USERNAME,
  AVAILABLE_OWNERS,
  getSettingNumber,
  getSettingsMap,
};
