'use strict';

// 13-dic-2026: verifica que la marca completa se muestre al entrar y navegar por el administrador.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const carpeta = path.join(__dirname, '..', 'src', 'admin-public');
const panel = readFileSync(path.join(carpeta, 'index.html'), 'utf8');
const entrada = readFileSync(path.join(carpeta, 'login.html'), 'utf8');
const estilos = readFileSync(path.join(carpeta, 'diseno-3g', 'admin-3g.css'), 'utf8');

// 13-dic-2026: el cajón usa el mismo riel y el foco sigue llegando al enlace de inicio.
test('el enlace del riel y del cajón muestra la marca completa y el nombre del sistema', () => {
    const riel = panel.match(/<nav\b[^>]*id="g3-riel"[^>]*>[\s\S]*?<\/nav>/)?.[0];
    assert.ok(riel);
    const enlaces = riel.match(/<a\b[^>]*href="\/admin"[^>]*>[\s\S]*?<\/a>/g);
    assert.ok(enlaces);
    assert.equal(enlaces.length, 1);
    const enlace = enlaces[0];
    assert.match(enlace, /aria-label="Administrador del sitio 3G: inicio"/);
    assert.match(enlace, /<a class="g3-logo g3-logo--completo"/);
    assert.match(enlace, /class="g3-logo-completo" role="img" aria-label="3G Arquitectura Textil"/);
    assert.match(enlace, /class="g3-logo-sistema">Administrador del sitio<small>www\.3gvelarias\.com<\/small>/);
    assert.doesNotMatch(enlace, /g3-logo-marca|\bhidden\b/);
    assert.match(panel, /data-g3-abre="#g3-riel" aria-controls="g3-riel"/);
    assert.match(panel, /class="g3-logo g3-logo--movil"[^>]*><span class="g3-logo-marca" aria-hidden="true">3G<\/span><\/a>/);
});

// 13-dic-2026: evita que la marca quede oculta hasta que se active un atributo.
test('la marca completa está a la vista desde que se carga el administrador', () => {
    for (const contenido of [panel, entrada, estilos]) {
        assert.doesNotMatch(contenido, /data-logo-completo|r2a-logo-completo/);
        assert.doesNotMatch(contenido, /\.g3-logo-completo\b[^{}]*\{[^}]*display:\s*none\b/);
    }
});

// 13-dic-2026: comprueba el recorte y las variantes que usa la imagen de la entrada.
test('la entrada muestra el logo recortado de 260 px y usa la variante blanca en oscuro', () => {
    assert.match(entrada, /<img src="\/admin\/diseno-3g\/marca\/logotipo-horizontal-recortado\.svg" alt="3G Arquitectura Textil"[^>]*class="g3a-login-logo"/);
    assert.match(estilos, /\[data-diseno="3g"\] \.g3a-login \.g3a-login-logo \{\s*width: 260px;[^}]*min-width: 160px;/);
    assert.match(estilos, /\[data-g3-tema="oscuro"\] \.g3a-login \.g3a-login-logo \{\s*content: url\("marca\/logotipo-horizontal-blanco-recortado\.svg"\)/);
    assert.match(estilos, /@media \(prefers-color-scheme: dark\) \{\s*\[data-diseno="3g"\]\[data-g3-tema="auto"\] \.g3a-login \.g3a-login-logo \{\s*content: url\("marca\/logotipo-horizontal-blanco-recortado\.svg"\)/);
    for (const archivo of ['logotipo-horizontal-recortado.svg', 'logotipo-horizontal-blanco-recortado.svg']) {
        const logo = readFileSync(path.join(carpeta, 'diseno-3g', 'marca', archivo), 'utf8');
        assert.match(logo, /<svg\b[^>]*viewBox="57\.6 57\.6 976\.4 344\.8"/);
    }
});

// 13-dic-2026: la huella evita que una copia incompleta deje el riel sin logo.
test('la hoja del paquete es la copia oficial de Diseño 3G v2.2.0', () => {
    const hoja = readFileSync(path.join(carpeta, 'diseno-3g', 'diseno-3g.css'), 'utf8');
    assert.equal(createHash('sha256').update(hoja).digest('hex'), '431b4aacf0379e4fa538c51e82736fa27b3861117e3c2315ebd0895a9c4d63fc');
});
