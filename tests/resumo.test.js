import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { diaDaSemanaIso, semanaFechada, semanasEncerradasDoCiclo, cicloDoSalario } from '../js/ciclo.js';
import { criarLancamento } from '../js/modelo.js';
import { resumoDaSemana, resumoSemanalDoApp, tresMaioresCategorias } from '../js/resumo.js';

function saida(data, valorCentavos, categoria, id) {
  return criarLancamento({
    id: `aaaaaaaa-bbbb-4ccc-8ddd-${id.padStart(12, '0')}`,
    tipo: 'saida',
    data,
    valorCentavos,
    contaId: 'bb',
    categoria,
    formaPagamento: 'debito_pix_bb',
    descricao: categoria,
  });
}

describe('fechamento da semana (RN-18, US-08)', () => {
  it('no domingo a semana de hoje fecha; na quinta vale a anterior', () => {
    assert.equal(diaDaSemanaIso('2026-11-15'), 0);
    const noDomingo = semanaFechada('2026-11-15');
    assert.equal(noDomingo.inicio, '2026-11-09');
    assert.equal(noDomingo.fim, '2026-11-15');
    const naQuinta = semanaFechada('2026-11-12');
    assert.equal(naQuinta.inicio, '2026-11-02');
    assert.equal(naQuinta.fim, '2026-11-08');
  });

  it('o gasto da semana fechada não inclui o dia seguinte e lista as três maiores categorias', () => {
    const lancamentos = [
      criarLancamento({
        tipo: 'entrada',
        data: '2026-10-29',
        valorCentavos: 430000,
        contaId: 'bb',
        situacao: 'recebida',
        origemEntrada: 'salario',
        descricao: 'Salário',
      }),
      saida('2026-11-10', 5000, 'mercado', '1'),
      saida('2026-11-11', 3000, 'comida_fora', '2'),
      saida('2026-11-12', 2000, 'lazer', '3'),
      saida('2026-11-12', 1000, 'transporte', '4'),
      saida('2026-11-16', 9000, 'mercado', '5'),
    ];
    const resumo = resumoDaSemana({
      lancamentos,
      gastosPorMes: { '2026-11': [{ descricao: 'Aluguel', valor: 200, status: 'pendente', dividido: false }] },
      domingoIso: '2026-11-15',
    });
    assert.equal(resumo.semana.inicio, '2026-11-09');
    assert.equal(resumo.semana.fim, '2026-11-15');
    assert.equal(resumo.gastoSemanaCentavos, 11000);
    assert.equal(resumo.categorias[0].id, 'mercado');
    assert.equal(resumo.categorias[0].centavos, 5000);
    assert.equal(resumo.categorias.length, 3);
    assert.equal(resumo.diasAtePagamento, 11);
    assert.equal(resumo.metaSemanaCentavos, resumo.disponivelPorDiaCentavos * 7);
  });

  it('o histórico lista as semanas anteriores do ciclo, sem a semana fechada atual', () => {
    const ciclo = cicloDoSalario('2026-11-15');
    const encerradas = semanasEncerradasDoCiclo(ciclo, '2026-11-15');
    assert.equal(encerradas[0].fim, '2026-11-15');
    assert.ok(encerradas.some((s) => s.inicio === '2026-11-02'));
    const app = resumoSemanalDoApp({ lancamentos: [], gastosPorMes: {}, hojeIso: '2026-11-15' });
    assert.equal(app.atual.semana.fim, '2026-11-15');
    assert.equal(app.historico.some((h) => h.semana.fim === '2026-11-15'), false);
    assert.ok(app.historico.some((h) => h.semana.inicio === '2026-11-02'));
  });
});

describe('três maiores categorias', () => {
  it('ordena por valor e corta em três', () => {
    const top = tresMaioresCategorias([
      saida('2026-11-10', 100, 'lazer', '1'),
      saida('2026-11-10', 400, 'mercado', '2'),
      saida('2026-11-10', 300, 'comida_fora', '3'),
      saida('2026-11-10', 200, 'transporte', '4'),
    ]);
    assert.deepEqual(
      top.map((c) => c.id),
      ['mercado', 'comida_fora', 'transporte'],
    );
  });
});
