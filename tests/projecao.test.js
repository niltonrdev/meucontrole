import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { gastosDoMesComProjecao, projetarGastosDoMes } from '../js/projecao.js';

describe('projeção de meses futuros (US-21)', () => {
  it('projeta fixos recorrentes e parcelas X/Y em janeiro/2027 sem duplicar gravados', () => {
    const gastosPorMes = {
      '2026-12': [
        { descricao: 'Aluguel', valor: 200, status: 'pendente', dividido: false },
        {
          descricao: 'Seguro Carro',
          valor: 150,
          status: 'pendente',
          dividido: false,
          parcelaAtual: 4,
          parcelaTotal: 10,
          cartao: 'Nubank',
        },
        {
          descricao: 'Wellhub',
          valor: 70,
          status: 'pendente',
          dividido: false,
          parcelaAtual: 12,
          parcelaTotal: 12,
        },
        { descricao: 'Quitado', valor: 10, status: 'quitado', dividido: false },
      ],
    };
    const jan = projetarGastosDoMes(gastosPorMes, '2027-01');
    assert.equal(jan.projetado, true);
    const nomes = jan.gastos.map((g) => g.descricao).sort();
    assert.deepEqual(nomes, ['Aluguel', 'Seguro Carro']);
    const seguro = jan.gastos.find((g) => g.descricao === 'Seguro Carro');
    assert.equal(seguro.parcelaAtual, 5);
    assert.equal(seguro.parcelaTotal, 10);
    assert.equal(seguro.cartao, 'Nubank');

    const jaGravado = {
      ...gastosPorMes,
      '2027-01': [
        {
          descricao: 'Aluguel',
          valor: 200,
          status: 'pendente',
          dividido: false,
        },
      ],
    };
    const semDup = gastosDoMesComProjecao(jaGravado, '2027-01');
    assert.equal(semDup.projetado, false);
    assert.equal(semDup.gastos.filter((g) => g.descricao === 'Aluguel').length, 1);

    const soSeguroGravado = {
      ...gastosPorMes,
      '2027-01': [
        {
          descricao: 'Seguro Carro',
          valor: 150,
          status: 'pendente',
          dividido: false,
          parcelaAtual: 5,
          parcelaTotal: 10,
          cartao: 'Nubank',
        },
      ],
    };
    const mistura = projetarGastosDoMes(soSeguroGravado, '2027-01');
    assert.equal(mistura.gastos.filter((g) => g.descricao === 'Seguro Carro').length, 1);
    assert.ok(mistura.gastos.some((g) => g.descricao === 'Aluguel'));
  });

  it('mês já preenchido não é zerado nem substituído pela projeção', () => {
    const dados = {
      '2026-12': [{ descricao: 'Aluguel', valor: 200, status: 'pendente', dividido: false }],
      '2027-01': [{ descricao: 'Internet', valor: 99, status: 'pendente', dividido: false }],
    };
    const resultado = gastosDoMesComProjecao(dados, '2027-01');
    assert.equal(resultado.projetado, false);
    assert.equal(resultado.gastos.length, 1);
    assert.equal(resultado.gastos[0].descricao, 'Internet');
  });
});
