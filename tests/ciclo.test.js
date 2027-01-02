import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  cicloDoSalario,
  diaDaSemanaIso,
  diasAte,
  semanaSegundaADomingo,
  ultimaQuintaDoMes,
} from '../js/ciclo.js';
import { criarLancamento } from '../js/modelo.js';
import { indicadoresDoCiclo } from '../js/indicadores.js';

describe('ciclo do salário e última quinta (RN-08)', () => {
  it('acha a última quinta de outubro, novembro e dezembro de 2026', () => {
    assert.equal(ultimaQuintaDoMes(2026, 10), '2026-10-29');
    assert.equal(ultimaQuintaDoMes(2026, 11), '2026-11-26');
    assert.equal(ultimaQuintaDoMes(2026, 12), '2026-12-31');
    assert.equal(diaDaSemanaIso('2026-11-26'), 4);
  });

  it('o ciclo que contém 10/11 vai de 29/10 a 25/11, com pagamento em 26/11', () => {
    const ciclo = cicloDoSalario('2026-11-10');
    assert.equal(ciclo.inicio, '2026-10-29');
    assert.equal(ciclo.fim, '2026-11-25');
    assert.equal(ciclo.proximoPagamento, '2026-11-26');
    assert.equal(diasAte('2026-11-10', '2026-11-26'), 16);
  });

  it('a partir da última quinta o ciclo novo começa', () => {
    const ciclo = cicloDoSalario('2026-11-26');
    assert.equal(ciclo.inicio, '2026-11-26');
    assert.equal(ciclo.fim, '2026-12-30');
    assert.equal(ciclo.proximoPagamento, '2026-12-31');
  });

  it('a semana vai de segunda a domingo', () => {
    assert.equal(diaDaSemanaIso('2026-11-09'), 1);
    const semana = semanaSegundaADomingo('2026-11-12');
    assert.equal(semana.inicio, '2026-11-09');
    assert.equal(semana.fim, '2026-11-15');
  });
});

describe('indicadores do ciclo (RN-09, RN-14, US-06)', () => {
  it('calcula saldo, dias, disponível por dia e meta da semana', () => {
    const lancamentos = [
      criarLancamento({
        tipo: 'entrada',
        data: '2026-10-29',
        valorCentavos: 430000,
        contaId: 'nubank-pj',
        situacao: 'recebida',
        origemEntrada: 'salario',
        descricao: 'Salário',
      }),
      criarLancamento({
        tipo: 'saida',
        data: '2026-11-10',
        valorCentavos: 8000,
        contaId: 'mercado-pago',
        categoria: 'lazer',
        formaPagamento: 'credito_mercado_pago',
        descricao: 'crédito',
      }),
    ];
    const gastosPorMes = {
      '2026-11': [{ descricao: 'Aluguel', valor: 200, status: 'pendente', dividido: false }],
    };
    const ind = indicadoresDoCiclo({ lancamentos, gastosPorMes, hojeIso: '2026-11-10' });
    assert.equal(ind.diasAtePagamento, 16);
    assert.equal(ind.saldoAtualCentavos, 430000);
    assert.equal(ind.reservadoFaturaCentavos, 8000);
    assert.equal(ind.fixosPendentesCentavos, 20000);
    const numerador = 430000 - 20000 - 8000;
    assert.equal(ind.disponivelPorDiaCentavos, Math.round(numerador / 16));
    assert.equal(ind.metaSemanaCentavos, ind.disponivelPorDiaCentavos * 7);
    assert.equal(ind.ciclo.proximoPagamento, '2026-11-26');
    assert.equal(ind.cicloFechado, false);
  });

  it('destaca quando a média semanal real passa da meta', () => {
    const lancamentos = [
      criarLancamento({
        tipo: 'entrada',
        data: '2026-10-29',
        valorCentavos: 10000,
        contaId: 'bb',
        situacao: 'recebida',
        origemEntrada: 'servico',
        descricao: 'serviço',
      }),
      criarLancamento({
        tipo: 'saida',
        data: '2026-11-10',
        valorCentavos: 9000,
        contaId: 'bb',
        categoria: 'comida_fora',
        formaPagamento: 'debito_pix_bb',
        descricao: 'fora',
      }),
    ];
    const ind = indicadoresDoCiclo({ lancamentos, gastosPorMes: {}, hojeIso: '2026-11-10' });
    assert.equal(ind.acimaDaMeta, true);
    assert.ok(ind.diferencaMetaCentavos > 0);
  });

  it('ciclo passado troca saldo/dias/disponível por equivalentes do período fechado', () => {
    const lancamentos = [
      criarLancamento({
        tipo: 'entrada',
        data: '2026-10-29',
        valorCentavos: 430000,
        contaId: 'bb',
        situacao: 'recebida',
        origemEntrada: 'salario',
        descricao: 'Salário sintético',
      }),
      criarLancamento({
        tipo: 'saida',
        data: '2026-11-10',
        valorCentavos: 7000,
        contaId: 'bb',
        categoria: 'comida_fora',
        formaPagamento: 'debito_pix_bb',
        descricao: 'almoco',
      }),
      criarLancamento({
        tipo: 'saida',
        data: '2026-12-02',
        valorCentavos: 50000,
        contaId: 'bb',
        categoria: 'outros',
        formaPagamento: 'debito_pix_bb',
        descricao: 'depois do ciclo',
      }),
    ];
    const ind = indicadoresDoCiclo({
      lancamentos,
      gastosPorMes: {},
      hojeIso: '2026-12-05',
      dataRefIso: '2026-11-10',
    });
    assert.equal(ind.cicloFechado, true);
    assert.equal(ind.ciclo.inicio, '2026-10-29');
    assert.equal(ind.ciclo.fim, '2026-11-25');
    assert.equal(ind.entradasCicloCentavos, 430000);
    assert.equal(ind.gastosCicloCentavos, 7000);
    assert.equal(ind.saldoAtualCentavos, null);
    assert.equal(ind.diasAtePagamento, null);
    assert.equal(ind.disponivelPorDiaCentavos, null);
    assert.equal(ind.metaSemanaCentavos, null);
    const dias = 28;
    assert.equal(ind.mediaSemanalCentavos, Math.round(7000 / (dias / 7)));
  });
});
