import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { criarLancamento } from '../js/modelo.js';
import {
  efeitoNoSaldoDaConta,
  formatarReaisDeCentavos,
  saldoTotalCentavos,
  saldosPorConta,
  totaisDoPeriodo,
} from '../js/saldo.js';

function entrada(campos) {
  return criarLancamento({
    tipo: 'entrada',
    data: '2026-11-10',
    contaId: 'nubank-pj',
    origemEntrada: 'salario',
    situacao: 'recebida',
    valorCentavos: 430000,
    descricao: 'Salário',
    ...campos,
  });
}

describe('saldo — entradas previstas e recebidas (RN-07, US-01)', () => {
  it('entrada prevista não entra no saldo atual', () => {
    const prevista = entrada({ situacao: 'prevista', valorCentavos: 39800, origemEntrada: 'esposa' });
    assert.equal(efeitoNoSaldoDaConta(prevista, 'nubank-pj'), 0);
    assert.equal(saldoTotalCentavos([prevista]), 0);
    assert.equal(totaisDoPeriodo([prevista]).entradasCentavos, 0);
  });

  it('ao marcar como recebida, a entrada passa a contar no saldo da conta', () => {
    const prevista = entrada({ situacao: 'prevista', valorCentavos: 425000 });
    const recebida = { ...prevista, situacao: 'recebida' };
    assert.equal(saldoTotalCentavos([prevista]), 0);
    assert.equal(saldoTotalCentavos([recebida]), 425000);
    assert.equal(saldosPorConta([recebida])['nubank-pj'], 425000);
    assert.equal(saldosPorConta([recebida]).bb, 0);
  });

  it('soma só as recebidas e separa por conta', () => {
    const lancamentos = [
      entrada({ contaId: 'nubank-pj', valorCentavos: 430000, situacao: 'recebida' }),
      entrada({
        contaId: 'bb',
        valorCentavos: 39800,
        situacao: 'recebida',
        origemEntrada: 'esposa',
        descricao: 'Parte da esposa',
      }),
      entrada({
        contaId: 'mercado-pago',
        valorCentavos: 5000,
        situacao: 'prevista',
        origemEntrada: 'servico',
        descricao: 'Serviço',
      }),
    ];
    const saldos = saldosPorConta(lancamentos);
    assert.equal(saldos['nubank-pj'], 430000);
    assert.equal(saldos.bb, 39800);
    assert.equal(saldos['mercado-pago'], 0);
    assert.equal(saldoTotalCentavos(lancamentos), 469800);
    assert.equal(totaisDoPeriodo(lancamentos).entradasCentavos, 469800);
  });

  it('formata reais com duas casas (RNF-03)', () => {
    assert.match(formatarReaisDeCentavos(15248), /152,48/);
  });
});
