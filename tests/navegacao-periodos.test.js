import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  cicloAnterior,
  cicloDoSalario,
  cicloEhFechado,
  cicloLimiteParaTras,
  cicloSeguinte,
  dataIsoMaisAntiga,
  deslocarSemanaSextaAQuinta,
  fatiamentoConsecutivo,
  formatarPeriodoBr,
  limitarCicloNavegavel,
  limitarSemanaNavegavel,
  podeAvancarCiclo,
  podeAvancarSemana,
  podeVoltarCiclo,
  podeVoltarSemana,
  semanaLimiteParaTras,
  semanaMaximaNavegavel,
  semanaSextaAQuinta,
  semanasNavegaveisSextaAQuinta,
  somarDiasIso,
} from '../js/ciclo.js';
import { periodoDaVisaoAberta } from '../js/itens.js';
import { drilldown, periodoDoRecorte } from '../js/visao-semanal.js';
import { criarLancamento } from '../js/modelo.js';

function saida(data, valorCentavos, id) {
  return criarLancamento({
    id: `aaaaaaaa-bbbb-4ccc-8ddd-${String(id).padStart(12, '0')}`,
    tipo: 'saida',
    data,
    valorCentavos,
    contaId: 'bb',
    categoria: 'mercado',
    formaPagamento: 'debito_pix_bb',
    descricao: 'gasto sintético',
  });
}

describe('navegação de semanas Sex–Qui atravessando ciclos (RN-25)', () => {
  it('volta de jan/2027 para dez/2026 sem pular nem sobrepor dias', () => {
    const semanaJan = semanaSextaAQuinta('2027-01-02');
    assert.equal(semanaJan.inicio, '2027-01-01');
    assert.equal(semanaJan.fim, '2027-01-07');
    const semanaDez = deslocarSemanaSextaAQuinta(semanaJan, -1);
    assert.equal(semanaDez.inicio, '2026-12-25');
    assert.equal(semanaDez.fim, '2026-12-31');
    assert.equal(somarDiasIso(semanaDez.fim, 1), semanaJan.inicio);
    assert.equal(semanaDez.inicio < semanaJan.inicio, true);

    const cicloDez = cicloDoSalario('2026-12-20');
    const cicloJan = cicloDoSalario('2027-01-02');
    assert.equal(cicloDez.inicio, '2026-11-26');
    assert.equal(cicloDez.fim, '2026-12-30');
    assert.equal(cicloJan.inicio, '2026-12-31');
    assert.equal(cicloJan.fim, '2027-01-27');
    assert.equal(cicloSeguinte(cicloDez).inicio, cicloJan.inicio);
    assert.equal(cicloAnterior(cicloJan).inicio, cicloDez.inicio);

    const lancamentos = [saida('2026-11-28', 1000, 1), saida('2027-01-02', 2000, 2)];
    const semanas = semanasNavegaveisSextaAQuinta(lancamentos, '2027-01-02');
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
    assert.ok(semanas.some((s) => s.inicio === '2026-12-25' && s.fim === '2026-12-31'));
    assert.ok(semanas.some((s) => s.inicio === '2027-01-01' && s.fim === '2027-01-07'));
    const idxJan = semanas.findIndex((s) => s.inicio === '2027-01-01');
    assert.equal(semanas[idxJan - 1].fim, '2026-12-31');
  });

  it('o limite para trás é a semana do lançamento mais antigo; sem lançamentos, a semana atual', () => {
    const hojeIso = '2027-01-02';
    const atual = semanaSextaAQuinta(hojeIso);
    assert.deepEqual(semanaLimiteParaTras([], hojeIso), atual);
    assert.equal(podeVoltarSemana(atual, semanaLimiteParaTras([], hojeIso)), false);

    const lancamentos = [saida('2026-11-10', 1500, 1), saida('2026-12-20', 800, 2)];
    assert.equal(dataIsoMaisAntiga(lancamentos), '2026-11-10');
    const limite = semanaLimiteParaTras(lancamentos, hojeIso);
    assert.equal(limite.inicio, semanaSextaAQuinta('2026-11-10').inicio);
    assert.equal(limite.inicio, '2026-11-06');
    assert.equal(podeVoltarSemana(atual, limite), true);

    const antesDoLimite = deslocarSemanaSextaAQuinta(limite, -1);
    const limitada = limitarSemanaNavegavel(antesDoLimite, lancamentos, hojeIso);
    assert.equal(limitada.inicio, limite.inicio);
    assert.equal(podeVoltarSemana(limitada, limite), false);

    const maxima = semanaMaximaNavegavel(hojeIso);
    assert.equal(podeAvancarSemana(atual, maxima), true);
  });
});

describe('navegação de ciclos anteriores', () => {
  it('limita o ciclo no lançamento mais antigo e não avança além do atual', () => {
    const hojeIso = '2027-01-02';
    const atual = cicloDoSalario(hojeIso);
    assert.equal(cicloLimiteParaTras([], hojeIso).inicio, atual.inicio);
    assert.equal(podeVoltarCiclo(atual, cicloLimiteParaTras([], hojeIso)), false);

    const lancamentos = [saida('2026-11-10', 1000, 1)];
    const limite = cicloLimiteParaTras(lancamentos, hojeIso);
    assert.equal(limite.inicio, '2026-10-29');
    assert.equal(podeVoltarCiclo(atual, limite), true);
    const anterior = cicloAnterior(atual);
    assert.equal(anterior.inicio, '2026-11-26');
    assert.equal(cicloEhFechado(anterior, hojeIso), true);
    const cedoDemais = cicloAnterior(limite);
    assert.equal(limitarCicloNavegavel(cedoDemais, lancamentos, hojeIso).inicio, limite.inicio);
    assert.equal(podeAvancarCiclo(atual, atual), false);
    assert.equal(formatarPeriodoBr(anterior.inicio, anterior.fim), 'De 26/11/2026 a 30/12/2026');
  });
});

describe('drill-down e total por item seguem o período escolhido', () => {
  it('semana / ciclo / mês usam a janela selecionada, não a atual', () => {
    const hojeIso = '2027-01-02';
    const semanaSel = semanaSextaAQuinta('2026-11-10');
    const cicloSel = cicloDoSalario('2026-11-10');
    const lancamentos = [
      saida('2026-11-07', 1000, 1),
      saida('2026-11-20', 4000, 2),
      saida('2026-12-02', 8000, 3),
      saida('2027-01-02', 16000, 4),
    ];

    const semanaView = drilldown({
      lancamentos,
      tipoRecorte: 'semana',
      semana: semanaSel,
      hojeIso,
    });
    assert.equal(semanaView.periodo.inicio, '2026-11-06');
    assert.equal(semanaView.periodo.fim, '2026-11-12');
    assert.equal(semanaView.totalCentavos, 1000);

    const cicloView = drilldown({
      lancamentos,
      tipoRecorte: 'ciclo',
      ciclo: cicloSel,
      hojeIso,
    });
    assert.equal(cicloView.periodo.inicio, '2026-10-29');
    assert.equal(cicloView.periodo.fim, '2026-11-25');
    assert.equal(cicloView.totalCentavos, 5000);

    const mesView = drilldown({
      lancamentos,
      tipoRecorte: 'mes',
      semana: semanaSel,
      ciclo: cicloSel,
      hojeIso,
    });
    assert.equal(mesView.periodo.inicio, '2026-11-01');
    assert.equal(mesView.periodo.fim, '2026-11-30');
    assert.equal(mesView.totalCentavos, 5000);

    const itensSemana = periodoDaVisaoAberta('semana', { hojeIso, semana: semanaSel });
    assert.deepEqual(itensSemana, { inicio: '2026-11-06', fim: '2026-11-12' });
    const itensCiclo = periodoDaVisaoAberta('ciclo', { hojeIso, ciclo: cicloSel });
    assert.deepEqual(itensCiclo, { inicio: '2026-10-29', fim: '2026-11-25' });
    const itensMes = periodoDaVisaoAberta('mes', { hojeIso, semana: semanaSel });
    assert.deepEqual(itensMes, { inicio: '2026-11-01', fim: '2026-11-30' });

    const recorteMes = periodoDoRecorte('mes', { semana: semanaSel, hojeIso });
    assert.deepEqual(recorteMes, itensMes);
  });
});
