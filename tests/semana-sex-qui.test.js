import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  cicloDoSalario,
  diaDaSemanaIso,
  fatiamentoConsecutivo,
  semanaSextaAQuinta,
  semanasSextaAQuintaDoCiclo,
  somarDiasIso,
} from '../js/ciclo.js';

describe('semana sexta a quinta (RN-25, US-17)', () => {
  it('uma quinta cai no fim da janela Sex–Qui', () => {
    assert.equal(diaDaSemanaIso('2026-10-29'), 4);
    const semana = semanaSextaAQuinta('2026-10-29');
    assert.equal(semana.inicio, '2026-10-23');
    assert.equal(semana.fim, '2026-10-29');
    assert.equal(diaDaSemanaIso(semana.inicio), 5);
    assert.equal(diaDaSemanaIso(semana.fim), 4);
  });

  it('uma sexta abre a janela', () => {
    assert.equal(diaDaSemanaIso('2026-10-30'), 5);
    const semana = semanaSextaAQuinta('2026-10-30');
    assert.equal(semana.inicio, '2026-10-30');
    assert.equal(semana.fim, '2026-11-05');
  });

  it('fatia o ciclo sem pular nem sobrepor dias', () => {
    const ciclo = cicloDoSalario('2026-11-10');
    assert.equal(ciclo.inicio, '2026-10-29');
    assert.equal(ciclo.fim, '2026-11-25');
    const semanas = semanasSextaAQuintaDoCiclo(ciclo);
    assert.ok(semanas.length >= 4);
    assert.equal(semanas[0].inicio, '2026-10-23');
    assert.equal(semanas[0].fim, '2026-10-29');
    assert.ok(fatiamentoConsecutivo(semanas));
    const dias = new Set();
    for (const s of semanas) {
      let cursor = s.inicio;
      while (cursor <= s.fim) {
        assert.equal(dias.has(cursor), false, `dia sobreposto: ${cursor}`);
        dias.add(cursor);
        cursor = somarDiasIso(cursor, 1);
      }
    }
    let diaCiclo = ciclo.inicio;
    while (diaCiclo <= ciclo.fim) {
      assert.ok(dias.has(diaCiclo), `dia pulado no ciclo: ${diaCiclo}`);
      diaCiclo = somarDiasIso(diaCiclo, 1);
    }
  });

  it('não há toggle: a janela nunca é segunda a domingo', () => {
    const semana = semanaSextaAQuinta('2026-11-09');
    assert.equal(diaDaSemanaIso('2026-11-09'), 1);
    assert.equal(semana.inicio, '2026-11-06');
    assert.equal(semana.fim, '2026-11-12');
    assert.notEqual(semana.inicio, '2026-11-09');
  });
});
