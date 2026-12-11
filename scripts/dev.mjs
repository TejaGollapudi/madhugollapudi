import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)));

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
};

export function startServer({ port = Number(process.env.PORT || 4173), host = '127.0.0.1' } = {}) {
    const server = http.createServer(async (req, res) => {
        const cleanPath = decodeURIComponent((req.url || '/').split('?')[0]);
        const target = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
        const filePath = resolve(ROOT_DIR, target);

        if (!filePath.startsWith(ROOT_DIR + '/')) {
            res.writeHead(403).end('Forbidden');
            return;
        }

        try {
            const body = await readFile(filePath);
            const contentType = MIME_TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream';
            res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
            res.end(body);
        } catch {
            res.writeHead(404).end('Not Found');
        }
    });

    return new Promise((resolveReady, rejectReady) => {
        server.once('error', rejectReady);
        server.listen(port, host, () => {
            const { port: boundPort } = server.address();
            resolveReady({
                url: `http://${host}:${boundPort}`,
                close: () => new Promise((done) => server.close(() => done())),
            });
        });
    });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const { url } = await startServer();
    console.log(`Serving madhugollapudi at ${url}`);
}
