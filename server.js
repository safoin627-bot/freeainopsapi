require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { db, encrypt, getAllProviders, getUsageCounts, logRequest } = require('./db');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const UNIFIED_API_KEY = process.env.UNIFIED_API_KEY || 'sk-freellm-local-12345';

app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Auth middleware for OpenAI-compatible endpoints
function requireUnifiedKey(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (token !== UNIFIED_API_KEY) {
    return res.status(401).json({
      error: { message: 'Invalid unified API key', type: 'authentication_error' }
    });
  }
  next();
}

function resolveBaseUrl(provider) {
  let url = provider.baseUrl.replace(/\/+$/, '');
  if (url.includes('{ACCOUNT_ID}')) {
    url = url.replace('{ACCOUNT_ID}', provider.accountId || '');
  }
  return url;
}

// --- OpenAI-Compatible Endpoints ---

app.get('/v1/models', requireUnifiedKey, (req, res) => {
  const providers = getAllProviders(false).filter((p) => p.enabled && p.hasKey);
  const data = [
    { id: 'auto', object: 'model', created: Math.floor(Date.now() / 1000), owned_by: 'freellm-proxy' },
    ...providers.map((p) => ({
      id: `${p.id}/${p.defaultModel}`,
      object: 'model',
      created: Math.floor(Date.now() / 1000),
      owned_by: p.id
    }))
  ];
  res.json({ object: 'list', data });
});

app.post('/v1/chat/completions', requireUnifiedKey, async (req, res) => {
  const body = req.body || {};
  const isStream = Boolean(body.stream);
  const requestedModel = body.model || 'auto';

  let candidates = getAllProviders(true).filter((p) => p.enabled && p.apiKey);

  // Allow explicitly pinning a provider with "providerId/modelName"
  let pinnedModel = null;
  if (requestedModel !== 'auto' && requestedModel.includes('/')) {
    const [prefix, ...rest] = requestedModel.split('/');
    const matched = candidates.find((p) => p.id === prefix);
    if (matched) {
      pinnedModel = rest.join('/');
      candidates = [matched, ...candidates.filter((p) => p.id !== prefix)];
    }
  }

  if (candidates.length === 0) {
    return res.status(503).json({
      error: { message: 'No enabled providers with API keys configured. Visit the dashboard to add keys.', type: 'server_error' }
    });
  }

  const errors = [];
  const now = Date.now();

  for (const provider of candidates) {
    // Check cooldown
    if (provider.cooldownUntil > now) {
      errors.push(`${provider.id}: in cooldown`);
      continue;
    }

    // Check local free-tier rate limits
    const usage = getUsageCounts(provider.id);
    if (usage.rpm >= provider.rpmLimit) {
      errors.push(`${provider.id}: RPM limit reached (${usage.rpm}/${provider.rpmLimit})`);
      continue;
    }
    if (usage.rpd >= provider.rpdLimit) {
      errors.push(`${provider.id}: RPD limit reached (${usage.rpd}/${provider.rpdLimit})`);
      continue;
    }

    const modelToUse = pinnedModel && provider === candidates[0] ? pinnedModel : provider.defaultModel;
    const targetUrl = `${resolveBaseUrl(provider)}/chat/completions`;
    const payload = { ...body, model: modelToUse };

    // Remove OpenRouter-specific noise for other providers, add helpful header for OpenRouter
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${provider.apiKey}`
    };
    if (provider.id === 'openrouter') {
      headers['HTTP-Referer'] = 'http://localhost:' + PORT;
      headers['X-Title'] = 'FreeLLM Local Proxy';
    }

    const start = Date.now();
    try {
      const upstream = await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(45_000)
      });

      const latencyMs = Date.now() - start;

      if (!upstream.ok) {
        const errText = await upstream.text().catch(() => '');
        // Put provider on a short cooldown if rate limited (429) or server error (5xx)
        if (upstream.status === 429) {
          db.prepare('UPDATE providers SET last_error = ?, cooldown_until = ? WHERE id = ?')
            .run(`429 Rate Limited`, Date.now() + 60_000, provider.id);
        } else {
          db.prepare('UPDATE providers SET last_error = ? WHERE id = ?')
            .run(`HTTP ${upstream.status}: ${errText.slice(0, 120)}`, provider.id);
        }
        logRequest({
          providerId: provider.id,
          model: modelToUse,
          statusCode: upstream.status,
          success: false,
          latencyMs,
          errorMessage: errText || `HTTP ${upstream.status}`
        });
        errors.push(`${provider.id}: HTTP ${upstream.status}`);
        continue;
      }

      // Clear previous error on success
      db.prepare('UPDATE providers SET last_error = NULL, cooldown_until = 0 WHERE id = ?').run(provider.id);

      // Set helpful debug headers so clients can see which provider answered
      res.setHeader('X-Proxy-Provider', provider.id);
      res.setHeader('X-Proxy-Model', modelToUse);

      if (isStream) {
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');

        const reader = upstream.body.getReader();
        const decoder = new TextDecoder();
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            res.write(decoder.decode(value, { stream: true }));
          }
        } finally {
          res.end();
        }

        logRequest({
          providerId: provider.id,
          model: modelToUse,
          statusCode: 200,
          success: true,
          latencyMs: Date.now() - start
        });
        return;
      }

      const data = await upstream.json();
      logRequest({
        providerId: provider.id,
        model: modelToUse,
        statusCode: 200,
        success: true,
        latencyMs,
        promptTokens: data?.usage?.prompt_tokens || 0,
        completionTokens: data?.usage?.completion_tokens || 0
      });
      return res.json(data);
    } catch (err) {
      const latencyMs = Date.now() - start;
      db.prepare('UPDATE providers SET last_error = ? WHERE id = ?').run(err.message, provider.id);
      logRequest({
        providerId: provider.id,
        model: modelToUse,
        statusCode: 0,
        success: false,
        latencyMs,
        errorMessage: err.message
      });
      errors.push(`${provider.id}: ${err.message}`);
    }
  }

  return res.status(502).json({
    error: {
      message: 'All configured providers failed or hit rate limits.',
      details: errors,
      type: 'proxy_failover_exhausted'
    }
  });
});

// --- Dashboard Admin API ---

app.get('/api/config', (req, res) => {
  res.json({ unifiedApiKey: UNIFIED_API_KEY, port: PORT });
});

app.get('/api/providers', (req, res) => {
  const providers = getAllProviders(false).map((p) => {
    const usage = getUsageCounts(p.id);
    return { ...p, usage };
  });
  res.json(providers);
});

app.put('/api/providers/:id', (req, res) => {
  const { id } = req.params;
  const { apiKey, defaultModel, rpmLimit, rpdLimit, enabled, accountId, baseUrl } = req.body;

  const existing = db.prepare('SELECT id FROM providers WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Provider not found' });

  if (apiKey !== undefined && apiKey !== '') {
    db.prepare('UPDATE providers SET api_key_enc = ?, enabled = 1, last_error = NULL, cooldown_until = 0 WHERE id = ?')
      .run(encrypt(apiKey.trim()), id);
  }
  if (defaultModel !== undefined) db.prepare('UPDATE providers SET default_model = ? WHERE id = ?').run(defaultModel.trim(), id);
  if (baseUrl !== undefined) db.prepare('UPDATE providers SET base_url = ? WHERE id = ?').run(baseUrl.trim(), id);
  if (accountId !== undefined) db.prepare('UPDATE providers SET account_id = ? WHERE id = ?').run(accountId.trim(), id);
  if (rpmLimit !== undefined) db.prepare('UPDATE providers SET rpm_limit = ? WHERE id = ?').run(Number(rpmLimit), id);
  if (rpdLimit !== undefined) db.prepare('UPDATE providers SET rpd_limit = ? WHERE id = ?').run(Number(rpdLimit), id);
  if (enabled !== undefined) db.prepare('UPDATE providers SET enabled = ? WHERE id = ?').run(enabled ? 1 : 0, id);

  res.json({ ok: true });
});

app.post('/api/providers/reorder', (req, res) => {
  const { order } = req.body; // array of provider IDs in desired priority order
  if (!Array.isArray(order)) return res.status(400).json({ error: 'Expected order array' });

  const stmt = db.prepare('UPDATE providers SET priority = ? WHERE id = ?');
  const tx = db.transaction(() => {
    order.forEach((id, idx) => stmt.run(idx + 1, id));
  });
  tx();
  res.json({ ok: true });
});

app.delete('/api/providers/:id/key', (req, res) => {
  db.prepare('UPDATE providers SET api_key_enc = NULL, enabled = 0 WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.get('/api/analytics', (req, res) => {
  const since = Date.now() - 24 * 60 * 60 * 1000;
  const stats = db.prepare(`
    SELECT
      provider_id,
      COUNT(*) as total,
      SUM(success) as successes,
      AVG(latency_ms) as avg_latency,
      SUM(prompt_tokens + completion_tokens) as total_tokens
    FROM request_logs
    WHERE created_at >= ?
    GROUP BY provider_id
  `).all(since);

  const recentLogs = db.prepare(`
    SELECT * FROM request_logs ORDER BY id DESC LIMIT 40
  `).all();

  res.json({ stats, recentLogs });
});

app.listen(PORT, () => {
  console.log(`\n🚀 FreeLLM Proxy running on http://localhost:${PORT}`);
  console.log(`   Dashboard:        http://localhost:${PORT}`);
  console.log(`   OpenAI Endpoint:  http://localhost:${PORT}/v1/chat/completions`);
  console.log(`   Unified API Key:  ${UNIFIED_API_KEY}\n`);
});
