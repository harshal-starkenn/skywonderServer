const fs = require('fs');
const path = require('path');

const LOGS_DIR = path.join(__dirname, '..', 'logs');

// Ensure logs directory exists
if (!fs.existsSync(LOGS_DIR)) {
  fs.mkdirSync(LOGS_DIR, { recursive: true });
}

/**
 * Get today's log file path for a given source
 */
function getLogFilePath(source) {
  const date = new Date().toISOString().slice(0, 10);
  return path.join(LOGS_DIR, `${source}_${date}.json`);
}

/**
 * Read existing log entries from file, or return empty array
 */
function readLogFile(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf8');
      return JSON.parse(content);
    }
  } catch {
    // If file is corrupted, start fresh
  }
  return [];
}

/**
 * Log a message to the appropriate JSON file
 *
 * @param {string} source - 'tcp', 'mqtt', or 'ftp'
 * @param {object} entry - The data to log
 */
function logMessage(source, entry) {
  const filePath = getLogFilePath(source);
  const logEntry = {
    timestamp: new Date().toISOString(),
    source,
    ...entry,
  };

  // Append to JSON array file
  const entries = readLogFile(filePath);
  entries.push(logEntry);
  fs.writeFileSync(filePath, JSON.stringify(entries, null, 2));

  // Also print to console
  const summary = entry.messageName || entry.event || entry.action || 'message';
  const id = entry.terminalPhone || entry.clientId || entry.username || '';
  console.log(`[${source.toUpperCase()}] ${new Date().toISOString()} | ${summary} | ${id}`);

  return logEntry;
}

module.exports = { logMessage, LOGS_DIR };
