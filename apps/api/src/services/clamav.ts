import { Socket } from 'node:net';
import { env } from '../config/env.js';

/**
 * Minimal client for clamd's documented INSTREAM command
 * (https://docs.clamav.net/manual/Usage/Scanning.html#clamd): the payload is sent as
 * length-prefixed chunks terminated by a zero-length chunk, and clamd replies with
 * "stream: OK" or "stream: <signature> FOUND". Size, archive-recursion and decompression limits
 * are enforced by clamd's own configuration (StreamMaxLength, MaxRecursion, MaxScanSize).
 */
export type ScanResult = { clean: true } | { clean: false; signature: string };

const CHUNK_SIZE = 64 * 1024;
const TIMEOUT_MS = 60_000;

export function scanBuffer(data: Buffer): Promise<ScanResult> {
  return new Promise((resolve, reject) => {
    const socket = new Socket();
    let response = '';
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error('clamd scan timed out'));
    }, TIMEOUT_MS);

    socket.on('data', (chunk) => {
      response += chunk.toString('utf8');
    });
    socket.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    socket.on('close', () => {
      clearTimeout(timer);
      const text = response.replace(/\0/g, '').trim();
      if (text.endsWith('OK')) resolve({ clean: true });
      else if (text.endsWith('FOUND'))
        resolve({
          clean: false,
          signature: text.replace(/^stream:\s*/, '').replace(/\s*FOUND$/, ''),
        });
      else reject(new Error(`unexpected clamd response: ${text.slice(0, 120)}`));
    });

    socket.connect(env.CLAMAV_PORT, env.CLAMAV_HOST, () => {
      socket.write('zINSTREAM\0');
      for (let offset = 0; offset < data.length; offset += CHUNK_SIZE) {
        const chunk = data.subarray(offset, offset + CHUNK_SIZE);
        const size = Buffer.alloc(4);
        size.writeUInt32BE(chunk.length, 0);
        socket.write(size);
        socket.write(chunk);
      }
      socket.end(Buffer.alloc(4));
    });
  });
}

/** Health probe: clamd answers "PONG". */
export function pingClamd(): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new Socket();
    let response = '';
    socket.setTimeout(3_000, () => {
      socket.destroy();
      resolve(false);
    });
    socket.on('data', (c) => (response += c.toString()));
    socket.on('error', () => resolve(false));
    socket.on('close', () => resolve(response.includes('PONG')));
    socket.connect(env.CLAMAV_PORT, env.CLAMAV_HOST, () => socket.end('zPING\0'));
  });
}
