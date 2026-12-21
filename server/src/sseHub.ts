import type { ServerResponse } from 'node:http';
import { SSE_KEEPALIVE_MS, type SseEventMessage } from '@himig-karaoke/shared';

interface SseSubscriber {
  id: string;
  clientId: string;
  res: ServerResponse;
}

export class SseHub {
  private readonly subscribers = new Map<string, SseSubscriber>();
  private keepaliveTimer: NodeJS.Timeout | null = null;
  private nextId = 1;

  start(): void {
    if (this.keepaliveTimer) return;
    this.keepaliveTimer = setInterval(() => {
      for (const [id, sub] of this.subscribers) {
        if (sub.res.writableEnded || sub.res.destroyed) {
          this.subscribers.delete(id);
          continue;
        }
        try {
          sub.res.write(': keepalive\n\n');
        } catch {
          this.subscribers.delete(id);
        }
      }
    }, SSE_KEEPALIVE_MS);
    this.keepaliveTimer.unref?.();
  }

  stop(): void {
    if (this.keepaliveTimer) {
      clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
    for (const sub of this.subscribers.values()) {
      try {
        sub.res.end();
      } catch {
        // ignore close errors
      }
    }
    this.subscribers.clear();
  }

  addClient(clientId: string, res: ServerResponse, initialEvents: SseEventMessage[] = []): () => void {
    const id = `sse_${this.nextId++}`;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();
    res.write('retry: 2500\n\n');

    this.subscribers.set(id, { id, clientId, res });

    for (const evt of initialEvents) {
      this.sendTo(res, evt);
    }

    const cleanup = () => {
      this.subscribers.delete(id);
    };
    res.on('close', cleanup);
    res.on('error', cleanup);
    return cleanup;
  }

  broadcast(event: SseEventMessage): void {
    const frame = this.formatFrame(event);
    for (const [id, sub] of this.subscribers) {
      if (sub.res.writableEnded || sub.res.destroyed) {
        this.subscribers.delete(id);
        continue;
      }
      try {
        sub.res.write(frame);
      } catch {
        this.subscribers.delete(id);
      }
    }
  }

  disconnectClient(clientId: string): void {
    for (const [id, sub] of this.subscribers) {
      if (sub.clientId === clientId) {
        this.subscribers.delete(id);
        try {
          sub.res.end();
        } catch {
          // ignore
        }
      }
    }
  }

  get clientCount(): number {
    return this.subscribers.size;
  }

  private sendTo(res: ServerResponse, event: SseEventMessage): void {
    try {
      res.write(this.formatFrame(event));
    } catch {
      // handled on next write/close
    }
  }

  private formatFrame(event: SseEventMessage): string {
    return `event: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`;
  }
}
