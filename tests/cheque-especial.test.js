import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { criarLancamento } from '../js/modelo.js';
import { formatarReaisDeCentavos, saldosPorConta } from '../js/saldo.js';
import {
  LEMBRETE_CUSTO_CHEQUE_ESPECIAL,
  alertaChequeEspecial,
  definirLimiteChequeEspecialBb,
  limiteChequeEspecialBbCentavos,
} from '../js/cheque-especial.js';

const LIMITE_US07 = 60000;

describe('alerta de cheque especial no BB (US-07, RN-10)', () => {
  it('saldo −120,00 com limite 600,00 mostra a mensagem e o lembrete', () => {
    const alerta = alertaChequeEspecial({
      saldoBbCentavos: -12000,
      limiteCentavos: LIMITE_US07,
    });
    assert.equal(alerta.ativo, true);
    assert.equal(alerta.usadoCentavos, 12000);
    assert.equal(alerta.limiteCentavos, 60000);
    assert.equal(
      alerta.mensagem,
      `cheque especial em uso: ${formatarReaisDeCentavos(12000)} de ${formatarReaisDeCentavos(60000)}`,
    );
    assert.equal(alerta.lembrete, LEMBRETE_CUSTO_CHEQUE_ESPECIAL);
    assert.match(alerta.lembrete, /8%/);
  });

  it('saldo positivo não mostra', () => {
    const alerta = alertaChequeEspecial({
      saldoBbCentavos: 1500,
      limiteCentavos: LIMITE_US07,
    });
    assert.equal(alerta.ativo, false);
    assert.equal(alerta.mensagem, '');
    assert.equal(alerta.lembrete, '');
  });

  it('saldo zero não mostra', () => {
    const alerta = alertaChequeEspecial({
      saldoBbCentavos: 0,
      limiteCentavos: LIMITE_US07,
    });
    assert.equal(alerta.ativo, false);
  });

  it('transição de negativo para positivo remove o destaque', () => {
    const saida = criarLancamento({
      tipo: 'saida',
      data: '2026-11-10',
      valorCentavos: 12000,
      contaId: 'bb',
      categoria: 'comida_fora',
      formaPagamento: 'debito_pix_bb',
      descricao: 'pix',
    });
    const limite = limiteChequeEspecialBbCentavos(
      definirLimiteChequeEspecialBb([], LIMITE_US07),
    );
    assert.equal(limite, LIMITE_US07);

    const negativo = alertaChequeEspecial({
      saldoBbCentavos: saldosPorConta([saida]).bb,
      limiteCentavos: limite,
    });
    assert.equal(saldosPorConta([saida]).bb, -12000);
    assert.equal(negativo.ativo, true);

    const cobertura = criarLancamento({
      tipo: 'entrada',
      data: '2026-11-10',
      valorCentavos: 20000,
      contaId: 'bb',
      origemEntrada: 'servico',
      situacao: 'recebida',
      descricao: 'cobertura',
    });
    const positivo = alertaChequeEspecial({
      saldoBbCentavos: saldosPorConta([saida, cobertura]).bb,
      limiteCentavos: limite,
    });
    assert.ok(saldosPorConta([saida, cobertura]).bb > 0);
    assert.equal(positivo.ativo, false);
    assert.equal(positivo.mensagem, '');
    assert.equal(positivo.lembrete, '');
  });
});
