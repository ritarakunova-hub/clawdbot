const fs = require('fs');
const path = require('path');

// Неизменяемый журнал решений: кто, когда и что решил. Только добавление.
const LOG_PATH = process.env.DECISION_LOG_FILE || path.join(__dirname, '..', 'data', 'decisions.jsonl');

function appendDecision(entry) {
  const record = {
    at: new Date().toISOString(),
    ...entry,
  };
  fs.mkdirSync(path.dirname(LOG_PATH), { recursive: true });
  fs.appendFileSync(LOG_PATH, JSON.stringify(record) + '\n', { encoding: 'utf-8', mode: 0o600 });
  return record;
}

function readDecisions(limit = 50) {
  if (!fs.existsSync(LOG_PATH)) return [];
  const lines = fs.readFileSync(LOG_PATH, 'utf-8').split('\n').filter(Boolean);
  return lines.slice(-limit).map((line) => JSON.parse(line));
}

module.exports = { appendDecision, readDecisions, LOG_PATH };
