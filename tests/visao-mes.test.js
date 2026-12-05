import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { criarLancamento } from '../js/modelo.js';
import { periodoMesCalendario, ultimoDiaDoMes } from '../js/ciclo.js';
import { gastosPorCategoria, totaisDoPeriodo } from '../js/saldo.js';
import {
  VISAO_PRINCIPAL_PADRAO,
  totaisDoMesCalendario,
} from '../js/indicadores.js';
import { criarEntradaReembolsoPrevista } from '../js/reembolso.js';

function saida(data, valorCentavos, extra = {}) {
  return criarLancamento({
    tipo: 'saida',
    data,
    valorCentavos,
    contaId: extra.contaId || 'bb',
    categoria: extra.categoria || 'comida_fora',
    formaPagamento: extra.formaPagamento || 'debito_pix_bb',
    descricao: extra.descricao || 'gasto',
    ...extra,
  });
}

describe('mês calendário de 1º ao último dia (RN-08, US-11)', () => {
  it('fevereiro, meses de 30 e 31 dias', () => {
    assert.equal(ultimoDiaDoMes(2026, 2), 28);
    assert.equal(ultimoDiaDoMes(2024, 2), 29);
    assert.deepEqual(periodoMesCalendario(2026, 2), { inicio: '2026-02-01', fim: '2026-02-28' });
    assert.deepEqual(periodoMesCalendario(2024, 2), { inicio: '2024-02-01', fim: '2024-02-29' });
    assert.deepEqual(periodoMesCalendario(2026, 4), { inicio: '2026-04-01', fim: '2026-04-30' });
    assert.deepEqual(periodoMesCalendario(2026, 11), { inicio: '2026-11-01', fim: '2026-11-30' });
    assert.deepEqual(periodoMesCalendario(2026, 12), { inicio: '2026-12-01', fim: '2026-12-31' });
  });

  it('inclui o primeiro e o último dia e exclui o dia seguinte', () => {
    const lancamentos = [
      saida('2026-11-01', 1000, { descricao: 'dia 1' }),
      saida('2026-11-30', 2000, { descricao: 'dia 30' }),
      saida('2026-12-01', 4000, { descricao: 'dezembro' }),
      saida('2026-10-31', 8000, { descricao: 'outubro' }),
    ];
    const totais = totaisDoMesCalendario(lancamentos, 2026, 11);
    assert.equal(totais.inicio, '2026-11-01');
    assert.equal(totais.fim, '2026-11-30');
    assert.equal(totais.saidasCentavos, 3000);
  });
});

describe('visão complementar do mês (US-11)', () => {
  it('ao abrir o app a visão padrão é o ciclo', () => {
    assert.equal(VISAO_PRINCIPAL_PADRAO, 'ciclo');
  });

  it('mês com transferência interna não a conta em entradas/saídas', () => {
    const salario = criarLancamento({
      tipo: 'entrada',
      data: '2026-11-10',
      valorCentavos: 430000,
      contaId: 'nubank-pj',
      origemEntrada: 'salario',
      situacao: 'recebida',
      descricao: 'Salário',
    });
    const transferencia = criarLancamento({
      tipo: 'transferencia',
      data: '2026-11-12',
      valorCentavos: 100000,
      contaId: 'nubank-pj',
      contaDestinoId: 'mercado-pago',
      descricao: 'Pix interno',
    });
    const almoço = saida('2026-11-13', 3200);
    const totais = totaisDoMesCalendario([salario, transferencia, almoço], 2026, 11);
    assert.equal(totais.entradasCentavos, 430000);
    assert.equal(totais.saidasCentavos, 3200);
    assert.equal(totais.resultadoCentavos, 430000 - 3200);
    const bruto = totaisDoPeriodo([salario, transferencia, almoço]);
    assert.equal(bruto.entradasCentavos, totais.entradasCentavos);
    assert.equal(bruto.saidasCentavos, totais.saidasCentavos);
  });

  it('reembolso e ajuste seguem as mesmas regras na visão do mês', () => {
    const gasto = saida('2026-11-10', 10000, { id: 'gasto-mes-100', reembolsoAReceber: true });
    const reembolso = criarEntradaReembolsoPrevista({
      saida: gasto,
      valorAReceberCentavos: 6000,
    });
    const credito = saida('2026-11-11', 8000, {
      formaPagamento: 'credito_mercado_pago',
      contaId: 'mercado-pago',
      categoria: 'lazer',
      descricao: 'crédito',
    });
    const fatura = saida('2026-11-20', 8000, {
      pagamentoFatura: true,
      contaId: 'mercado-pago',
      descricao: 'fatura',
    });
    const ajuste = criarLancamento({
      tipo: 'ajuste',
      data: '2026-11-15',
      valorCentavos: -1000,
      contaId: 'bb',
      descricao: 'Ajuste de conferência',
    });
    const lista = [gasto, reembolso, credito, fatura, ajuste];
    const totais = totaisDoMesCalendario(lista, 2026, 11);
    assert.equal(totais.saidasCentavos, 4000 + 8000);
    assert.equal(totais.entradasCentavos, 0);
    assert.equal(gastosPorCategoria(lista).comida_fora, 4000);
    assert.equal(gastosPorCategoria(lista).lazer, 8000);
    const recebido = { ...reembolso, situacao: 'recebida' };
    const comRecebido = totaisDoMesCalendario([gasto, recebido, credito, fatura, ajuste], 2026, 11);
    assert.equal(comRecebido.entradasCentavos, 6000);
    assert.equal(comRecebido.saidasCentavos, 12000);
  });
});
