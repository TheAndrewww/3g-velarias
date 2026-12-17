'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const leer = nombre => fs.readFileSync(path.join(__dirname, '../src/admin-public', nombre), 'utf8');
const app = leer('app.js');
const abrir = app.slice(app.indexOf('function abrirObraDeDireccion'), app.indexOf('async function fetchProjects'));
const login = leer('login.html').split('<script>').find(t => t.includes("setItem('obra-direccion'")).split('</script>')[0];

function prueba(hash) {
    const acciones = [];
    const memoria = new Map();
    const ctx = {
        location: { hash, pathname: '/admin', search: '' }, history: { replaceState() {} },
        sessionStorage: { getItem: k => memoria.get(k), setItem: (k, v) => memoria.set(k, v), removeItem: k => memoria.delete(k) },
        currentTab: 'residential', G3_ON: false, alert: () => acciones.push('aviso'),
        projects: { residentialProjects: [{id: 12}], industrialProjects: [{id: 23}] },
        window: { switchTab: t => acciones.push(t), editProject: id => acciones.push(id) },
    };
    return { acciones, ctx, abrir: () => vm.runInNewContext(abrir + '\nabrirObraDeDireccion()', ctx) };
}
test('El enlace selecciona la obra solo en su catálogo, incluso al volver del login', () => {
    const a = prueba('#obra/residential/12');
    a.abrir();
    assert.deepEqual(a.acciones,[12]);
    const b = prueba('#obra/industrial/23');
    vm.runInNewContext(login,b.ctx);
    b.ctx.location.hash = '';
    b.abrir();
    b.abrir();
    assert.deepEqual(b.acciones,['industrial',23]);
});
test('No abre obras inexistentes, otros enlaces ni destinos arbitrarios', () => {
    for (const hash of ['#obra/residential/23','#obra/industrial/12']) {
        const a = prueba(hash);
        a.abrir();
        assert.deepEqual(a.acciones,['aviso']);
    }
    for (const hash of ['','#obra/otro/12','#obra/residential/12x','#obra/industrial/0','#https://ejemplo.invalid']) {
        const a = prueba(hash);
        a.abrir();
        assert.deepEqual(a.acciones,[]);
    }
});
