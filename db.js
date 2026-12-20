const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const { DEFAULT_PROVIDERS } = require('./providers');

const dbPath = process.env.DB_PATH || path.join(__dirname, 'data', 'proxy.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

// Derive a 32-byte key from MASTER_KEY
const secret = process.env.MASTER_KEY || 'dev-insecure-default-master-key-change-me';
const ENC_KEY = crypto.createHash('sha256').update(secret).digest();

function encrypt(text) {
  if (!text) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENC_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decrypt(payload) {
  if (!payload) return null;
  const [ivHex, tagHex, encHex] = payload.split(':');
  if (!ivHex || !tagHex || !encHex) return null;
  const decipher = crypto.createDecipheriv('aes-256-gcm', ENC_KEY, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return decipher.update(encHex, 'hex', 'utf8') + decipher.final('utf8');
}

function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS providers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      base_url TEXT NOT NULL,
      default_model TEXT NOT NULL,
      api_key_enc TEXT,
      account_id TEXT,
      enabled INTEGER DEFAULT 0,
      priority INTEGER NOT NULL,
      rpm_limit INTEGER DEFAULT 20,
      rpd_limit INTEGER DEFAULT 500,
      notes TEXT,
      last_error TEXT,
      cooldown_until INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS request_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      provider_id TEXT NOT NULL,
      model TEXT,
      status_code INTEGER,
      success INTEGER NOT NULL,
      latency_ms INTEGER,
      prompt_tokens INTEGER DEFAULT 0,
      completion_tokens INTEGER DEFAULT 0,
      error_message TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_logs_provider_time ON request_logs(provider_id, created_at);
  `);

  const insert = db.prepare(`
    INSERT OR IGNORE INTO providers
      (id, name, base_url, default_model, priority, rpm_limit, rpd_limit, notes)
    VALUES
      (@id, @name, @baseUrl, @defaultModel, @priority, @rpmLimit, @rpdLimit, @notes)
  `);

  const tx = db.transaction(() => {
    for (const p of DEFAULT_PROVIDERS) {
      insert.run(p);
    }
  });
  tx();
}

function getAllProviders(includeSecrets = false) {
  const rows = db.prepare('SELECT * FROM providers ORDER BY priority ASC').all();
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    baseUrl: r.base_url,
    defaultModel: r.default_model,
    hasKey: Boolean(r.api_key_enc),
    apiKey: includeSecrets ? decrypt(r.api_key_enc) : undefined,
    accountId: r.account_id || '',
    enabled: Boolean(r.enabled),
    priority: r.priority,
    rpmLimit: r.rpm_limit,
    rpdLimit: r.rpd_limit,
    notes: r.notes || '',
    lastError: r.last_error || '',
    cooldownUntil: r.cooldown_until || 0
  }));
}

function getUsageCounts(providerId) {
  const now = Date.now();
  const oneMinAgo = now - 60_000;
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const rpm = db.prepare(
    'SELECT COUNT(*) as c FROM request_logs WHERE provider_id = ? AND created_at >= ?'
  ).get(providerId, oneMinAgo).c;

  const rpd = db.prepare(
    'SELECT COUNT(*) as c FROM request_logs WHERE provider_id = ? AND created_at >= ?'
  ).get(providerId, startOfDay.getTime()).c;

  return { rpm, rpd };
}

function logRequest({ providerId, model, statusCode, success, latencyMs, promptTokens = 0, completionTokens = 0, errorMessage = '' }) {
  db.prepare(`
    INSERT INTO request_logs
      (provider_id, model, status_code, success, latency_ms, prompt_tokens, completion_tokens, error_message, created_at)
    VALUES
      (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(providerId, model, statusCode, success ? 1 : 0, latencyMs, promptTokens, completionTokens, errorMessage.slice(0, 500), Date.now());
}

initDb();

module.exports = {
  db,
  encrypt,
  decrypt,
  getAllProviders,
  getUsageCounts,
  logRequest
};
