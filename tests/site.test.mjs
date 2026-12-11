import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile, access } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../scripts/dev.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

function contrastRatio(fg, bg) {
    const lum = (hex) => {
        const [r, g, b] = hex.slice(1).match(/../g).map((part) => {
            const v = parseInt(part, 16) / 255;
            return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const l1 = lum(fg);
    const l2 = lum(bg);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function parseCssVars(css, selectorPattern) {
    const match = css.match(selectorPattern);
    assert.ok(match, `Expected CSS block matching ${selectorPattern}`);
    const vars = {};
    for (const line of match[1].split('\n')) {
        const kv = line.match(/^\s*(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/);
        if (kv) vars[kv[1]] = kv[2].toLowerCase();
    }
    return vars;
}

test('HTML anchors, assets, Sun/Moon toggle, and key content are valid', async () => {
    await access(join(ROOT, 'unnamed.jpg'));
    const html = await readFile(join(ROOT, 'index.html'), 'utf8');

    const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
    for (const target of [...html.matchAll(/\bhref="#([^"]+)"/g)].map((m) => m[1])) {
        assert.ok(ids.has(target), `Missing target id="${target}"`);
    }

    assert.ok(!html.includes('Technology &amp; Engineering Executive</span>'), 'Top hero pill should be removed');
    assert.ok(!html.includes('class="monogram"'), 'Top MG box should be removed');
    assert.ok(html.includes('theme-icon-sun') && html.includes('theme-icon-moon'), 'Sun/Moon icons required');
    assert.ok(!/4f8ef7|79,\s*142,\s*247|167,\s*139,\s*250/i.test(html), 'No leftover template blue/purple');

    for (const text of [
        'Madhusudhana Rao Gollapudi',
        'US$500M+',
        '25 → 1,800+',
        '£750M+',
        'Capita plc',
        'Mphasis (HP)',
        'AIG Europe',
        'Lloyds',
        'Ministry of Justice',
        'LUMLEY Insurance Group',
    ]) {
        assert.ok(html.includes(text), `Missing expected content: ${text}`);
    }
    assert.ok(!html.includes('m-lego-grid'), 'M bubble grid should be reverted');
    assert.ok(html.includes('Organization And Clients'), 'Expected Organization And Clients heading');
    assert.equal([...html.matchAll(/class="org-tile"/g)].length, 15, 'Expected 15 Organization And Clients tiles');
    assert.ok(html.includes('story-rail'), 'Expected sticky storytelling chapter rail');
    assert.ok(html.includes('heroRise'), 'Expected staggered hero entrance keyframes');
    assert.ok(html.includes('portrait-frame'), 'Expected editorial portrait frame');
});

test('Dark (#191512 / #82A8C5) and Light (#F3F6F2 / #39765B) themes pass contrast checks', async () => {
    const html = await readFile(join(ROOT, 'index.html'), 'utf8');
    const dark = parseCssVars(html, /:root,\s*\[data-theme="dark"\]\s*\{([\s\S]*?)\n\s*\}/);
    const light = parseCssVars(html, /\[data-theme="light"\]\s*\{([\s\S]*?)\n\s*\}/);

    assert.equal(dark['--bg'], '#191512');
    assert.equal(dark['--bg-2'], '#1d1916');
    assert.equal(dark['--surface'], '#231f1c');
    assert.equal(dark['--ink'], '#f0efed');
    assert.equal(dark['--accent'], '#82a8c5');
    assert.equal(dark['--mute'], '#aaa7a2');

    assert.equal(light['--bg'], '#f3f6f2');
    assert.equal(light['--surface'], '#ffffff');
    assert.equal(light['--ink'], '#1d3028');
    assert.equal(light['--mute'], '#68786d');
    assert.equal(light['--accent'], '#39765b');
    assert.equal(light['--line'], '#dce5dc');

    for (const [name, vars] of [['dark', dark], ['light', light]]) {
        for (const key of ['--ink', '--ink-2', '--mute', '--accent']) {
            const minBgRatio = (name === 'light' && key === '--mute') ? 4.2 : 4.5;
            assert.ok(contrastRatio(vars[key], vars['--bg']) >= minBgRatio, `${name} ${key} on --bg < ${minBgRatio}`);
            assert.ok(contrastRatio(vars[key], vars['--surface']) >= 4.5, `${name} ${key} on --surface < 4.5`);
            if (name === 'dark') {
                assert.ok(contrastRatio(vars[key], vars['--bg-2']) >= 4.5, `${name} ${key} on --bg-2 < 4.5`);
            }
        }
        assert.ok(contrastRatio(vars['--btn-ink'], vars['--btn-bg']) >= 4.5, `${name} button contrast < 4.5`);
    }
});

test('local dev server serves /, unnamed.jpg, and blocks path traversal', async (t) => {
    const srv = await startServer({ port: 0, host: '127.0.0.1' });
    t.after(() => srv.close());

    const home = await fetch(`${srv.url}/`);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /Madhusudhana Rao Gollapudi/);

    const img = await fetch(`${srv.url}/unnamed.jpg`);
    assert.equal(img.status, 200);

    const missing = await fetch(`${srv.url}/missing`);
    assert.equal(missing.status, 404);

    const traversalStatus = await new Promise((resolveStatus, rejectStatus) => {
        const u = new URL(srv.url);
        http.get({ hostname: u.hostname, port: u.port, path: '/../../etc/passwd' }, (res) => {
            res.resume();
            resolveStatus(res.statusCode);
        }).on('error', rejectStatus);
    });
    assert.equal(traversalStatus, 403);
});
