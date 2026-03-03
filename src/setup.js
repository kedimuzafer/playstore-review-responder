import fs from 'fs/promises';
import path from 'path';
import readline from 'readline/promises';
import { stdin as input, stdout as output } from 'process';
import { GooglePlayClient } from './lib/google-play.js';

function providerDefaults(choice) {
  if (choice === '2') {
    return { provider: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' };
  }
  if (choice === '3') {
    return { provider: 'custom', baseUrl: 'https://your-endpoint.example.com/v1', model: 'your-model' };
  }
  return { provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' };
}

function parseHours(value) {
  return String(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => Number(item))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 23);
}

function toCronSchedules(hours) {
  return hours.map((h) => `0 ${h} * * *`).join('|');
}

async function writeFileIfMissing(filePath, content) {
  try {
    await fs.access(filePath);
    return false;
  } catch {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, content, 'utf8');
    return true;
  }
}

export async function runSetup() {
  const root = process.cwd();
  const rl = readline.createInterface({ input, output });

  try {
    console.log('Playstore Review Responder setup');

    const providerChoice = (await rl.question('AI provider (1: OpenAI, 2: OpenRouter, 3: Custom) [1]: ')).trim() || '1';
    const defaults = providerDefaults(providerChoice);
    const baseUrl = (await rl.question(`OpenAI-compatible base URL [${defaults.baseUrl}]: `)).trim() || defaults.baseUrl;
    const model = (await rl.question(`Model [${defaults.model}]: `)).trim() || defaults.model;
    const apiKey = (await rl.question('API key: ')).trim();

    const serviceJson = (await rl.question('Google Play service account JSON absolute path: ')).trim();
    const supportEmail = (await rl.question('Support email [support@example.com]: ')).trim() || 'support@example.com';
    const timezone = (await rl.question('Timezone [Europe/Istanbul]: ')).trim() || 'Europe/Istanbul';
    const runOnStart = ((await rl.question('Run immediately on daemon start? (y/n) [y]: ')).trim().toLowerCase() || 'y') === 'y';
    const runHoursRaw = (await rl.question('Daily run hours (24h, comma-separated) [9,21]: ')).trim() || '9,21';
    const runHours = parseHours(runHoursRaw);
    const cronSchedules = toCronSchedules(runHours.length > 0 ? runHours : [9, 21]);

    const dryRun = ((await rl.question('Dry run mode? (y/n) [y]: ')).trim().toLowerCase() || 'y') === 'y';

    const envContent = [
      `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON=${serviceJson}`,
      `OPENAI_API_KEY=${apiKey}`,
      `OPENAI_BASE_URL=${baseUrl}`,
      `OPENAI_MODEL=${model}`,
      `AI_PROVIDER=${defaults.provider}`,
      'APPS_CONFIG_PATH=./config/apps.json',
      'DATA_DIR=./data',
      'MAX_REVIEWS_PER_PAGE=100',
      'MAX_PAGES_PER_RUN=20',
      'REPLY_CHAR_LIMIT=350',
      'REQUEST_TIMEOUT_MS=45000',
      `SUPPORT_EMAIL=${supportEmail}`,
      `DRY_RUN=${dryRun}`,
      `CRON_SCHEDULES=${cronSchedules}`,
      `TIMEZONE=${timezone}`,
      `RUN_ON_START=${runOnStart}`,
      ''
    ].join('\n');

    await fs.mkdir(path.join(root, 'config'), { recursive: true });
    await fs.mkdir(path.join(root, 'data'), { recursive: true });
    await fs.writeFile(path.join(root, '.env'), envContent, 'utf8');

    let apps = [];
    const autoFetchApps = ((await rl.question('Auto-fetch accessible Google Play apps now? (y/n) [y]: ')).trim().toLowerCase() || 'y') === 'y';

    if (autoFetchApps) {
      try {
        const playClient = new GooglePlayClient({ keyFile: serviceJson });
        await playClient.init();
        const fetched = await playClient.listAccessibleApps();
        apps = fetched.map((item) => ({
          enabled: true,
          name: item.name,
          packageName: item.packageName,
          replyStyle: 'Warm, concise, helpful',
          appPurpose: '',
          storePositioning: '',
          ratingGoal: 'Build trust and retention',
          supportEmail,
          metadataLanguages: ['en-US']
        }));
      } catch (error) {
        console.log(`Auto-fetch failed: ${error.message}`);
      }
    }

    if (apps.length === 0) {
      const manualPackage = (await rl.question('No apps fetched. Enter one package name (e.g. com.example.app): ')).trim();
      if (manualPackage) {
        apps.push({
          enabled: true,
          name: manualPackage,
          packageName: manualPackage,
          replyStyle: 'Warm, concise, helpful',
          appPurpose: '',
          storePositioning: '',
          ratingGoal: 'Build trust and retention',
          supportEmail,
          metadataLanguages: ['en-US']
        });
      }
    }

    const appsConfig = { apps };
    await fs.writeFile(path.join(root, 'config', 'apps.json'), `${JSON.stringify(appsConfig, null, 2)}\n`, 'utf8');

    const installed = await writeFileIfMissing(
      path.join(root, '.install-cron.sh'),
      `#!/usr/bin/env bash\nset -e\n( crontab -l 2>/dev/null; echo \"# playstore-review-responder\"; echo \"${runHours.map((h) => `0 ${h} * * * cd ${root} && npx playstore-review-responder run >> ${root}/data/cron.log 2>&1`).join('\\n')}\" ) | crontab -\necho \"Cron installed.\"\n`
    );

    if (installed) {
      await fs.chmod(path.join(root, '.install-cron.sh'), 0o755);
    }

    console.log('Setup complete.');
    console.log('1) npx playstore-review-responder validate');
    console.log('2) npx playstore-review-responder preview');
    console.log('3) npx playstore-review-responder run');
    console.log('4) Optional scheduler install: bash ./.install-cron.sh');
  } finally {
    rl.close();
  }
}
