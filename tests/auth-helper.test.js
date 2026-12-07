import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { FIREBASE_WEB_CONFIG } from '../js/firebase-publico.js';

const init = JSON.parse(readFileSync(new URL('../__/firebase/init.json', import.meta.url), 'utf8'));
const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));

describe('helper de login no domínio da Vercel', () => {
  it('usa o projeto meucontrolenrn e o authDomain da produção', () => {
    assert.equal(FIREBASE_WEB_CONFIG.projectId, 'meucontrolenrn');
    assert.equal(FIREBASE_WEB_CONFIG.authDomain, 'meucontrole-tawny.vercel.app');
    assert.equal(FIREBASE_WEB_CONFIG.appId, '1:959447387085:web:4d8ea1f2efe4c67b511284');
    assert.match(FIREBASE_WEB_CONFIG.apiKey, /^AIza/);
  });

  it('o init.json do helper é a mesma config pública (o handler exige apiKey no JSON)', () => {
    assert.equal(init.apiKey, FIREBASE_WEB_CONFIG.apiKey);
    assert.equal(init.authDomain, FIREBASE_WEB_CONFIG.authDomain);
    assert.equal(init.projectId, FIREBASE_WEB_CONFIG.projectId);
    assert.equal(init.appId, FIREBASE_WEB_CONFIG.appId);
    assert.equal(init.messagingSenderId, FIREBASE_WEB_CONFIG.messagingSenderId);
    assert.equal(init.storageBucket, FIREBASE_WEB_CONFIG.storageBucket);
  });

  it('a Vercel faz proxy transparente de /__/auth/* para o handler do firebaseapp.com', () => {
    const destinos = (vercel.rewrites || []).map((r) => r.destination);
    assert.ok(
      destinos.some((d) => d.includes('meucontrolenrn.firebaseapp.com/__/auth')),
      'rewrite de /__/auth para meucontrolenrn.firebaseapp.com',
    );
    const fontes = (vercel.rewrites || []).map((r) => r.source);
    assert.ok(fontes.some((s) => s.includes('/__/auth')));
  });
});
