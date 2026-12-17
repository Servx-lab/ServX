import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import express from 'express';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { streamController, SystemMonitor } from '../src/controllers/streamController';

// The real route (/api/v1/medic/stream) requires login, so mount the controller on a bare app.
const app = express();
app.get('/api/v1/medic/stream', streamController);

describe('SSE Stream Endpoint: /api/v1/medic/stream', () => {
    let server: Server;
    let url: string;
    let abort: AbortController;

    beforeEach(async () => {
        server = await new Promise<Server>((resolve) => {
            const s = app.listen(0, '127.0.0.1', () => resolve(s));
        });
        url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/medic/stream`;
        abort = new AbortController();
    });

    afterEach(async () => {
        // The stream never ends on its own: drop the client and its sockets so server.close() can finish.
        abort.abort();
        server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));
    });

    it('returns a 200 OK with strict SSE headers', async () => {
        const response = await fetch(url, { signal: abort.signal });
        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toContain('text/event-stream');
        expect(response.headers.get('cache-control')).toContain('no-cache');
        expect(response.headers.get('connection')).toContain('keep-alive');
    });

    it('keeps connection alive and pushes formatted stream data on infrastructure_fault', async () => {
        const response = await fetch(url, { signal: abort.signal });
        expect(response.status).toBe(200);

        SystemMonitor.emit('infrastructure_fault', {
            level: 'critical',
            message: 'Simulated Memory Heap Spike'
        });

        const reader = response.body!.getReader();
        const decoder = new TextDecoder();
        let received = '';
        while (!received.includes('infrastructure_fault')) {
            const { value, done } = await reader.read();
            if (done) break;
            received += decoder.decode(value);
        }

        expect(received).toMatch(/^data: \{.*\}\n\n$/);
        expect(received).toContain('"message":"Simulated Memory Heap Spike"');
    });
});
