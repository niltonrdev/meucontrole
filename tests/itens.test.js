import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  criarLancamento,
  somaItensCentavos,
  validarItensDoLancamento,
  validarLancamento,
} from '../js/modelo.js';

function saida(campos = {}) {
  return {
    id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    tipo: 'saida',
    data: '2026-11-12',
    valorCentavos: 1850,
    contaId: 'bb',
    categoria: 'mercado',
    formaPagamento: 'debito_pix_bb',
    descricao: 'Mercado',
    reembolsoAReceber: false,
    ...campos,
  };
}

describe('itens opcionais no gasto (RN-15, RN-16, US-12)', () => {
  it('aceita gasto sem itens', () => {
    const lanc = criarLancamento(saida({ itens: undefined, valorCentavos: 3200, descricao: 'almoço' }));
    assert.equal(lanc.itens, undefined);
    assert.equal(validarLancamento(lanc), null);
  });

  it('aceita gasto com itens cuja soma bate com o total ao centavo', () => {
    const itens = [
      { nome: 'leite', valor: 600 },
      { nome: 'banana', valor: 600 },
      { nome: 'gatorade', valor: 650 },
    ];
    assert.equal(somaItensCentavos(itens), 1850);
    const lanc = criarLancamento(saida({ itens }));
    assert.equal(lanc.itens.length, 3);
    assert.equal(validarLancamento(lanc), null);
  });

  it('não grava se a soma dos itens não bater com o total e mostra a diferença', () => {
    const erro = validarItensDoLancamento(
      [
        { nome: 'leite', valor: 600 },
        { nome: 'banana', valor: 600 },
      ],
      1850,
    );
    assert.match(erro, /não bate/);
    assert.match(erro, /Diferença: -650/);
    assert.throws(
      () =>
        criarLancamento(
          saida({
            itens: [
              { nome: 'leite', valor: 600 },
              { nome: 'banana', valor: 600 },
            ],
          }),
        ),
      /não bate/,
    );
  });

  it('rejeita item sem nome ou com valor inválido', () => {
    assert.match(validarItensDoLancamento([{ nome: '  ', valor: 100 }], 100), /nome/);
    assert.match(validarItensDoLancamento([{ nome: 'leite', valor: 0 }], 0), /valor/);
  });
});
