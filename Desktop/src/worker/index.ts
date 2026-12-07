import { createServer, type Server } from 'node:net';
import { existsSync, writeFileSync, unlinkSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir, platform } from 'node:os';

const SOCKET_NAME = platform() === 'win32'
  ? '\\\\.\\pipe\\reddit-post-assistant-worker'
  : join(homedir(), '.reddit-post-assistant', 'worker.sock');
const LOCK_FILE = join(homedir(), '.reddit-post-assistant', 'worker.lock');
const POLL_INTERVAL_MS = 30000;

let server: Server | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;

function acquireLock(): boolean {
  try {
    if (existsSync(LOCK_FILE)) {
      const pid = parseInt(readFileSync(LOCK_FILE, 'utf-8').trim(), 10);
      try {
        process.kill(pid, 0);
        console.error(`Worker already running (PID ${pid}). Exiting.`);
        return false;
      } catch {
        // Process not running, stale lock
        unlinkSync(LOCK_FILE);
      }
    }
    const dir = join(homedir(), '.reddit-post-assistant');
    if (!existsSync(dir)) {
      const { mkdirSync } = require('node:fs');
      mkdirSync(dir, { recursive: true });
    }
    writeFileSync(LOCK_FILE, String(process.pid));
    return true;
  } catch (err) {
    console.error('Failed to acquire lock:', err);
    return false;
  }
}

function releaseLock(): void {
  try {
    if (existsSync(LOCK_FILE)) {
      unlinkSync(LOCK_FILE);
    }
  } catch {
    // Ignore
  }
}

function handleMessage(data: string): string {
  try {
    const msg = JSON.parse(data);
    switch (msg.type) {
      case 'status':
        return JSON.stringify({
          type: 'status',
          status: 'running',
          pid: process.pid,
          uptime: process.uptime(),
        });
      case 'stop':
        console.log('Stop requested via IPC.');
        shutdown();
        return JSON.stringify({ type: 'ack', message: 'stopping' });
      case 'ping':
        return JSON.stringify({ type: 'pong' });
      default:
        return JSON.stringify({ type: 'error', message: `Unknown message type: ${msg.type}` });
    }
  } catch (err) {
    return JSON.stringify({ type: 'error', message: 'Invalid message' });
  }
}

function startIpcServer(): void {
  // Clean up stale socket on Unix
  if (platform() !== 'win32' && existsSync(SOCKET_NAME)) {
    try { unlinkSync(SOCKET_NAME); } catch { /* ignore */ }
  }

  server = createServer((connection) => {
    let buffer = '';
    connection.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (line.trim()) {
          const response = handleMessage(line.trim());
          connection.write(response + '\n');
        }
      }
    });
  });

  server.listen(SOCKET_NAME, () => {
    console.log(`Worker IPC listening on ${SOCKET_NAME}`);
  });

  server.on('error', (err) => {
    console.error('IPC server error:', err);
  });
}

async function pollScheduledTasks(): Promise<void> {
  // This will be connected to the database to check for due tasks
  // For now, it logs that it's checking
  // In a full implementation, this reads pending schedules from SQLite
  // and executes publications that are due
}

function startScheduler(): void {
  console.log(`Scheduler started. Polling every ${POLL_INTERVAL_MS / 1000}s.`);
  pollTimer = setInterval(async () => {
    try {
      await pollScheduledTasks();
    } catch (err) {
      console.error('Scheduler poll error:', err);
    }
  }, POLL_INTERVAL_MS);

  // Initial poll
  pollScheduledTasks().catch(console.error);
}

function shutdown(): void {
  console.log('Worker shutting down...');
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (server) {
    server.close();
    server = null;
  }
  releaseLock();
  process.exit(0);
}

// Main
function main(): void {
  console.log(`Reddit Post Assistant Worker starting (PID ${process.pid})...`);

  if (!acquireLock()) {
    process.exit(1);
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  process.on('exit', releaseLock);

  startIpcServer();
  startScheduler();

  console.log('Worker is running.');
}

main();
