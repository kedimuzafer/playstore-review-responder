import fs from 'fs/promises';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config();

function asNum(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function asBool(value, fallback) {
  if (value === undefined) return fallback;
  return String(value).toLowerCase() === 'true';
}

function asList(value, sep = '|') {
  if (!value) return [];
  return String(value)
    .split(sep)
    .map((item) => item.trim())
    .filter(Boolean);
}

async function readAppsConfig(appsConfigPath) {
  const resolvedPath = path.resolve(appsConfigPath);
  const raw = await fs.readFile(resolvedPath, 'utf8');
  const parsed = JSON.parse(raw);

  if (!Array.isArray(parsed.apps) || parsed.apps.length === 0) {
    throw new Error(`No apps found in ${resolvedPath}.`);
  }

  return {
    path: resolvedPath,
    apps: parsed.apps.filter((app) => app && app.enabled !== false),
  };
}

export async function loadConfig({ requireOpenAi = true } = {}) {
  const config = {
    googlePlayServiceAccountJson: process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON,
    openAiApiKey: process.env.OPENAI_API_KEY,
    openAiBaseUrl: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
    openAiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    appsConfigPath: process.env.APPS_CONFIG_PATH || './config/apps.json',
    dataDir: path.resolve(process.env.DATA_DIR || './data'),
    maxReviewsPerPage: asNum(process.env.MAX_REVIEWS_PER_PAGE, 100),
    maxPagesPerRun: asNum(process.env.MAX_PAGES_PER_RUN, 20),
    replyCharLimit: asNum(process.env.REPLY_CHAR_LIMIT, 350),
    requestTimeoutMs: asNum(process.env.REQUEST_TIMEOUT_MS, 45000),
    supportEmail: process.env.SUPPORT_EMAIL || 'support@example.com',
    dryRun: asBool(process.env.DRY_RUN, true),
    cronSchedules: asList(process.env.CRON_SCHEDULES || '0 09 * * *|0 21 * * *'),
    timezone: process.env.TIMEZONE || 'Europe/Istanbul',
    runOnStart: asBool(process.env.RUN_ON_START, true),
  };

  if (!config.googlePlayServiceAccountJson) {
    throw new Error('Missing GOOGLE_PLAY_SERVICE_ACCOUNT_JSON');
  }

  if (requireOpenAi && !config.openAiApiKey) {
    throw new Error('Missing OPENAI_API_KEY');
  }

  config.appsConfig = await readAppsConfig(config.appsConfigPath);
  return config;
}
