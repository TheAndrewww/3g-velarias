// Pruebas de la ida a Cuentas 3G (src/cuentas3g): siempre empieza en el host de CUENTAS3G_REGRESO.
// La cookie temporal de la ida (__Host-sitio_c3g_ida) es del host donde se crea; si la ida empezara en otro (p. ej. el
// dominio de Railway), el regreso no la vería y diría «vencida». Sin red y sin base de datos (direcciones de ejemplo).
//   npm test   (node --test)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const crearCuentas3G = require('../src/cuentas3g');

const callado = () => {};
const sinRed = () => Promise.reject(new Error('sin red en las pruebas'));
const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'sitio-c3g-prueba-'));
test.after(() => fs.rmSync(carpeta, { recursive: true, force: true }));

const CASA = 'admin.ejemplo.test';
const env = (modo, extra = {}) => ({
    CUENTAS3G_MODO: modo,
    CUENTAS3G_EMISOR: 'https://cuentas.ejemplo.test',
    CUENTAS3G_CLIENTE_ID: 'sitio',
    CUENTAS3G_CLIENTE_SECRETO: 'solo-para-pruebas',
    CUENTAS3G_REGRESO: `https://${CASA}/admin/entrar/regreso`,
    CUENTAS3G_LISTA_ARCHIVO: path.join(carpeta, `lista-${modo}.json`),
    ...extra,
});

/** Levanta el router en 127.0.0.1 y pide la ida con el Host (y encabezados) que se le den. */
async function conServidor(modo, fn, { confiarProxy = false, extra } = {}) {
    const c3g = crearCuentas3G({ env: env(modo, extra), jwtSecret: 'x'.repeat(40), produccion: false, raizAdmin: carpeta, anotar: callado, pedir: sinRed });
    const app = express();
    if (confiarProxy) app.set('trust proxy', 1);
    app.use(c3g.router);
    app.use((req, res) => res.status(404).end());
    const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
    const pedir = (ruta, encabezados) => new Promise((resolve, reject) => {
        const req = http.request({ host: '127.0.0.1', port: srv.address().port, path: ruta, headers: encabezados }, (res) => {
            res.resume();
            res.on('end', () => resolve({ estado: res.statusCode, lugar: res.headers.location || '', cookies: res.headers['set-cookie'] || [] }));
        });
        req.on('error', reject);
        req.end();
    });
    try {
        await c3g.listo();
        return await fn(pedir);
    } finally {
        c3g.detener();
        await new Promise((r) => srv.close(r));
    }
}

test('desde otro host (el de Railway): manda al mismo camino en el host del regreso, sin cookie', async () => {
    await conServidor('ambos', async (pedir) => {
        const r = await pedir('/admin/entrar/cuentas3g', { Host: 'sitio-de-paso.ejemplo.test' });
        assert.equal(r.estado, 302);
        assert.equal(r.lugar, `https://${CASA}/admin/entrar/cuentas3g?de-otro-host=1`);
        assert.deepEqual(r.cookies, [], 'la cookie temporal NO se crea en el host de paso');
    });
});

test('en el host del regreso: va a Cuentas 3G con la cookie temporal, como siempre', async () => {
    await conServidor('ambos', async (pedir) => {
        for (const host of [CASA, CASA.toUpperCase(), `${CASA}:443`]) {
            const r = await pedir('/admin/entrar/cuentas3g', { Host: host });
            assert.equal(r.estado, 302, host);
            const u = new URL(r.lugar);
            assert.equal(u.origin + u.pathname, 'https://cuentas.ejemplo.test/autorizar', host);
            assert.equal(u.searchParams.get('client_id'), 'sitio');
            assert.equal(u.searchParams.get('redirect_uri'), `https://${CASA}/admin/entrar/regreso`);
            assert.equal(r.cookies.length, 1, host);
            assert.match(r.cookies[0], /^sitio_c3g_ida=/);
        }
    });
});

test('nunca da vueltas: si al volver el host sigue sin coincidir, hace la ida ahí mismo (como antes)', async () => {
    await conServidor('ambos', async (pedir) => {
        const r = await pedir('/admin/entrar/cuentas3g?de-otro-host=1', { Host: 'interno.ejemplo.test' });
        assert.equal(r.estado, 302);
        assert.ok(r.lugar.startsWith('https://cuentas.ejemplo.test/autorizar?'), r.lugar);
        assert.equal(r.cookies.length, 1);
    });
});

test('detrás del proxy (trust proxy, como en producción) cuenta el host que vio la persona', async () => {
    await conServidor('ambos', async (pedir) => {
        const enCasa = await pedir('/admin/entrar/cuentas3g', { Host: 'interno.ejemplo.test', 'X-Forwarded-Host': CASA });
        assert.ok(enCasa.lugar.startsWith('https://cuentas.ejemplo.test/autorizar?'), enCasa.lugar);
        const dePaso = await pedir('/admin/entrar/cuentas3g', { Host: CASA, 'X-Forwarded-Host': 'sitio-de-paso.ejemplo.test' });
        assert.equal(dePaso.lugar, `https://${CASA}/admin/entrar/cuentas3g?de-otro-host=1`);
    }, { confiarProxy: true });
});

test('«solo» hace lo mismo', async () => {
    await conServidor('solo', async (pedir) => {
        const r = await pedir('/admin/entrar/cuentas3g', { Host: 'sitio-de-paso.ejemplo.test' });
        assert.equal(r.lugar, `https://${CASA}/admin/entrar/cuentas3g?de-otro-host=1`);
    });
});

test('apagado (o configuración incompleta): la ruta no existe en ningún host, igual que hoy', async () => {
    await conServidor('apagado', async (pedir) => {
        for (const host of [CASA, 'sitio-de-paso.ejemplo.test']) {
            const r = await pedir('/admin/entrar/cuentas3g', { Host: host });
            assert.equal(r.estado, 404, host);
        }
    });
    await conServidor('ambos', async (pedir) => {
        const r = await pedir('/admin/entrar/cuentas3g', { Host: 'sitio-de-paso.ejemplo.test' });
        assert.equal(r.estado, 404);
    }, { extra: { CUENTAS3G_REGRESO: '' } });
});
