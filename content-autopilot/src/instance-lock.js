const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DEFAULT_STALE_MS = 5 * 60 * 1000;
const HEARTBEAT_MS = 30 * 1000;
const PROCESS_STARTED_AT = Date.now();

function readLock(lockPath) {
  try {
    const raw = fs.readFileSync(lockPath, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error && error.code === 'EPERM';
  }
}

function isStale(lock, stat) {
  if (!lock) return Date.now() - stat.mtimeMs > DEFAULT_STALE_MS;
  if (lock.hostname && lock.hostname !== os.hostname()) return true;
  if (lock.pid === process.pid) {
    // В контейнере после рестарта PID 1 может совпасть. Свой же lock,
    // взятый этим процессом, старше не бывает; чужой — записан до старта.
    const lockTime = Date.parse(lock.startedAt || '');
    return !Number.isFinite(lockTime) || lockTime < PROCESS_STARTED_AT;
  }
  if (!pidAlive(lock.pid)) return true;
  return Date.now() - stat.mtimeMs > DEFAULT_STALE_MS;
}

/**
 * Один экземпляр сервиса на каталог данных: JSON-состояние не имеет
 * распределённой блокировки, два процесса могут опубликовать пост дважды.
 * Lock-файл в PERSISTENT_DATA_DIR; при падении процесса устаревший lock
 * определяется по PID/hostname/времени и заменяется.
 */
function acquireInstanceLock(dataDir, { lockFile, staleMs = DEFAULT_STALE_MS, logger = console } = {}) {
  if (!dataDir) throw new Error('PERSISTENT_DATA_DIR is required for the instance lock');
  const lockPath = lockFile || path.join(dataDir, '.taina-smm.lock');
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const fd = fs.openSync(lockPath, 'wx', 0o600);
      try {
        fs.writeFileSync(fd, JSON.stringify({
          pid: process.pid,
          hostname: os.hostname(),
          startedAt: new Date().toISOString(),
        }), 'utf8');
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      const heartbeat = setInterval(() => {
        try {
          const now = new Date();
          fs.utimesSync(lockPath, now, now);
        } catch { /* lock может быть уже удалён при остановке */ }
      }, HEARTBEAT_MS);
      if (typeof heartbeat.unref === 'function') heartbeat.unref();
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        clearInterval(heartbeat);
        try {
          const current = readLock(lockPath);
          if (!current || (current.pid === process.pid && current.hostname === os.hostname())) {
            fs.unlinkSync(lockPath);
          }
        } catch (error) {
          if (error.code !== 'ENOENT') logger.error('[instance-lock] release failed:', error.message);
        }
      };
      return { lockPath, release };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      let stat;
      try {
        stat = fs.statSync(lockPath);
      } catch {
        continue;
      }
      const lock = readLock(lockPath);
      const stale = isStale(lock, stat) || (Date.now() - stat.mtimeMs > staleMs);
      if (stale) {
        try {
          fs.unlinkSync(lockPath);
          logger.warn('[instance-lock] removed stale lock from previous process');
          continue;
        } catch (unlinkError) {
          if (unlinkError.code === 'ENOENT') continue;
          throw unlinkError;
        }
      }
      throw new Error('Another TAINA SMM instance is already running for this data directory (single instance required)');
    }
  }
  throw new Error('Could not acquire the single-instance lock');
}

module.exports = { acquireInstanceLock, DEFAULT_STALE_MS };
