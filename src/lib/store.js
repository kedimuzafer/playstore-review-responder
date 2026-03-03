import fs from 'fs/promises';
import path from 'path';

const STATE_FILE = 'reply-state.json';
const REPORTS_DIR = 'reports';

export async function ensureDir(dirPath) {
  await fs.mkdir(dirPath, { recursive: true });
}

export async function loadReplyState(dataDir) {
  const statePath = path.join(dataDir, STATE_FILE);
  try {
    const raw = await fs.readFile(statePath, 'utf8');
    return JSON.parse(raw);
  } catch (error) {
    if (error.code === 'ENOENT') return { replied: {} };
    throw error;
  }
}

export async function saveReplyState(dataDir, state) {
  await ensureDir(dataDir);
  const statePath = path.join(dataDir, STATE_FILE);
  await fs.writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}

export async function appendRunReport(dataDir, report) {
  const reportsDir = path.join(dataDir, REPORTS_DIR);
  await ensureDir(reportsDir);
  const day = report.runAt.slice(0, 10);
  const reportPath = path.join(reportsDir, `${day}.jsonl`);
  await fs.appendFile(reportPath, `${JSON.stringify(report)}\n`, 'utf8');
}
