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
// 13-dic-2026: la hoja oficial define el fondo de las placas y la tinta del riel.
const hoja = readFileSync(path.join(carpeta, 'diseno-3g', 'diseno-3g.css'), 'utf8');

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

// 13-dic-2026: la entrada necesita el mismo SVG blanco en cualquier tema.
test('la entrada muestra el logo blanco recortado de hasta 260 px en la placa compacta', () => {
    assert.match(entrada, /<span class="g3-logo-placa">\s*<img src="\/admin\/diseno-3g\/marca\/logotipo-horizontal-blanco-recortado\.svg" alt="3G Arquitectura Textil"[^>]*class="g3a-login-logo"[^>]*>\s*<\/span>/);
    assert.match(estilos, /\[data-diseno="3g"\] \.g3a-login \.g3a-login-logo \{\s*width: 260px;[^}]*min-width: 160px;/);
    assert.doesNotMatch(estilos, /\.g3a-login-logo\s*\{[^}]*\bcontent\s*:/);
    for (const archivo of ['logotipo-horizontal-recortado.svg', 'logotipo-horizontal-blanco-recortado.svg']) {
        const logo = readFileSync(path.join(carpeta, 'diseno-3g', 'marca', archivo), 'utf8');
        assert.match(logo, /<svg\b[^>]*viewBox="57\.6 57\.6 976\.4 344\.8"/);
        if (archivo === 'logotipo-horizontal-blanco-recortado.svg') {
            assert.match(logo, /fill="#FFFFFF"/);
            assert.match(logo, /fill="#BE202E"/);
        }
    }
});

// 13-dic-2026: fija el contraste del logo frente al fondo del riel, del cajón y de la entrada.
test('el riel, el cajón y la entrada usan placas Gris profundo con tinta blanca', () => {
    assert.match(hoja, /\[data-diseno="3g"\] \.g3-logo\.g3-logo--completo\s*\{[^}]*background: var\(--g3-logo-placa, #0E1414\);/);
    assert.match(hoja, /\.g3-logo--completo \.g3-logo-completo,\s*\[data-diseno="3g"\] \.g3-logo-placa \.g3-logo-completo\s*\{\s*color: #FAFCFC;/);
    assert.match(hoja, /\[data-diseno="3g"\] \.g3-logo-placa\s*\{[^}]*background: var\(--g3-logo-placa, #0E1414\);/);
    assert.match(estilos, /\.r2a-riel-cab > \.g3-logo\.g3-logo--completo\s*\{[^}]*margin-inline: 0;/);
});

// 13-dic-2026: la huella comprueba que la placa viene del paquete oficial.
test('la hoja del paquete es la copia oficial de Diseño 3G v2.2.1', () => {
    assert.equal(createHash('sha256').update(hoja).digest('hex'), '773fc3f9ad60d59a09972d617ff187fb3992a869aa018103b0a6794cd23a208d');
});
