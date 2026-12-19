const fs = require('node:fs');
const path = require('node:path');

function sleepSync(ms) {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {
    const end = Date.now() + ms;
    while (Date.now() < end) { /* busy wait fallback */ }
  }
}

function isRetryableRename(error) {
  return Boolean(error && ['EPERM', 'EBUSY', 'EACCES'].includes(error.code));
}

/**
 * Атомарная замена файла: temp + fsync + rename.
 * На Windows rename поверх открытого файла (антивирус, читатель) может
 * вернуть EPERM/EBUSY — делаем несколько коротких повторов, не теряя атомарность.
 */
function writeJsonAtomic(file, value, { mode = 0o600, attempts = 10, delayMs = 25 } = {}) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const temp = path.join(dir, '.' + path.basename(file) + '.' + process.pid + '.' + Date.now() + '.' + Math.random().toString(16).slice(2, 8) + '.tmp');
  let fd;
  try {
    fd = fs.openSync(temp, 'wx', mode);
    try {
      fs.writeFileSync(fd, JSON.stringify(value, null, 2) + '\n', 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
      fd = undefined;
    }
    let lastError;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        fs.renameSync(temp, file);
        return;
      } catch (error) {
        lastError = error;
        if (!isRetryableRename(error) || attempt === attempts) throw error;
        sleepSync(delayMs);
      }
    }
    throw lastError;
  } catch (error) {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch { /* ignore */ }
    }
    try { fs.unlinkSync(temp); } catch { /* ignore */ }
    throw error;
  }
}

module.exports = { writeJsonAtomic, isRetryableRename, sleepSync };
