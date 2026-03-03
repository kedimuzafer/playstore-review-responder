#!/usr/bin/env node
import { loadConfig } from './config.js';
import cron from 'node-cron';
import { GooglePlayClient } from './lib/google-play.js';
import { OpenAIClient } from './lib/openai.js';
import { previewUnreplied, runResponder } from './runner.js';
import { runInit } from './init.js';
import { runSetup } from './setup.js';

function printHelp() {
  console.log([
    'playstore-review-responder',
    '',
    'Commands:',
    '  init             Create .env and config/apps.json in current folder',
    '  setup            Interactive auto setup (provider, keys, apps, schedule)',
    '  validate         Validate AI endpoint + Google Play API access',
    '  preview          List unreplied reviews without replying',
    '  run              Generate and send replies (or dry-run if DRY_RUN=true)',
    '  daemon           Run on startup + CRON_SCHEDULES continuously',
    '',
    'Examples:',
    '  npx playstore-review-responder init',
    '  npx playstore-review-responder setup',
    '  npx playstore-review-responder validate',
    '  npx playstore-review-responder run',
  ].join('\n'));
}

async function createClients(config, requireOpenAi = true) {
  const playClient = new GooglePlayClient({ keyFile: config.googlePlayServiceAccountJson });
  await playClient.init();

  const openaiClient = requireOpenAi
    ? new OpenAIClient({
      apiKey: config.openAiApiKey,
      baseUrl: config.openAiBaseUrl,
      model: config.openAiModel,
      timeoutMs: config.requestTimeoutMs,
    })
    : null;

  return { playClient, openaiClient };
}

async function runValidate() {
  const config = await loadConfig({ requireOpenAi: true });
  const { playClient, openaiClient } = await createClients(config, true);

  await openaiClient.validateConnection();
  console.log('AI endpoint check: OK');

  for (const app of config.appsConfig.apps) {
    await playClient.testAccess(app.packageName);
    console.log(`Google Play access check: OK (${app.packageName})`);
  }

  console.log('Validation succeeded. You are ready to run.');
}

async function runPreview() {
  const config = await loadConfig({ requireOpenAi: false });
  const { playClient } = await createClients(config, false);
  const rows = await previewUnreplied({ config, playClient });
  console.log(JSON.stringify({ count: rows.length, items: rows }, null, 2));
}

async function runMain() {
  const config = await loadConfig({ requireOpenAi: true });
  const { playClient, openaiClient } = await createClients(config, true);
  const report = await runResponder({ config, playClient, openaiClient, reason: 'manual_once' });
  console.log(JSON.stringify(report, null, 2));
}

async function runDaemon() {
  const config = await loadConfig({ requireOpenAi: true });
  const { playClient, openaiClient } = await createClients(config, true);

  const run = async (reason) => {
    const report = await runResponder({ config, playClient, openaiClient, reason });
    console.log(JSON.stringify(report));
  };

  if (config.runOnStart) {
    await run('startup');
  }

  for (const schedule of config.cronSchedules) {
    cron.schedule(schedule, () => {
      run(`cron:${schedule}`).catch((error) => console.error(error?.message || error));
    }, { timezone: config.timezone });
    console.log(`Scheduled: ${schedule} (${config.timezone})`);
  }

  if (config.cronSchedules.length === 0) {
    console.log('No CRON_SCHEDULES configured. Exiting daemon.');
    return;
  }

  console.log('Daemon is running.');
}

const command = process.argv[2] || 'help';

try {
  if (command === 'help' || command === '--help' || command === '-h') {
    printHelp();
  } else if (command === 'init') {
    await runInit();
  } else if (command === 'setup') {
    await runSetup();
  } else if (command === 'validate') {
    await runValidate();
  } else if (command === 'preview') {
    await runPreview();
  } else if (command === 'run') {
    await runMain();
  } else if (command === 'daemon') {
    await runDaemon();
  } else {
    console.error(`Unknown command: ${command}`);
    printHelp();
    process.exit(1);
  }
} catch (error) {
  console.error(error?.message || error);
  process.exit(1);
}
