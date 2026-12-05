import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  lancamentosParaGravar,
  parseItensFinancas,
  parseLinhaFinancas,
  parseValorBr,
  previewImportacao,
} from '../js/importacao.js';

const mercado =
  'fin-mercado-20261112;2026-11-12;18,50;saida;mercado;debito_pix_bb;bb;Mercado;nao;leite:6,00|banana:6,00|gatorade:6,50';

describe('parser do Finanças (seção 6)', () => {
  it('aceita vírgula decimal e monta os itens', () => {
    assert.equal(parseValorBr('18,50'), 1850);
    assert.equal(parseValorBr('6.50'), 650);
    const itens = parseItensFinancas('leite:6,00|banana:6,00|gatorade:6,50');
    assert.deepEqual(
      itens.map((i) => i.valor),
      [600, 600, 650],
    );
  });

  it('importa o gasto confirmado com os três itens (US-09)', () => {
    const { lancamento, erros } = parseLinhaFinancas(mercado, 1);
    assert.equal(erros, undefined);
    assert.equal(lancamento.id, 'fin-mercado-20261112');
    assert.equal(lancamento.tipo, 'saida');
    assert.equal(lancamento.valorCentavos, 1850);
    assert.equal(lancamento.itens.length, 3);
  });

  it('rejeita categoria ou forma fora da RN-11 e soma de itens diferente do total (RN-16)', () => {
    const cat = parseLinhaFinancas(
      'fin-xxxx-0001;2026-11-12;10,00;saida;viagem;debito_pix_bb;bb;x;nao;',
      2,
    );
    assert.match(cat.erros.join(' '), /categoria/i);
    const soma = parseLinhaFinancas(
      'fin-xxxx-0002;2026-11-12;18,50;saida;mercado;debito_pix_bb;bb;Mercado;nao;leite:6,00|banana:6,00',
      3,
    );
    assert.match(soma.erros.join(' '), /não bate/);
  });
});

describe('prévia e idempotência (RN-12)', () => {
  it('mostra erros por linha e não inclui inválidos para gravar', () => {
    const texto = `${mercado}
abc;2026-11-12;10,00;saida;mercado;debito_pix_bb;bb;x;nao;
`;
    const preview = previewImportacao(texto, []);
    assert.equal(preview.qtdOk, 1);
    assert.equal(preview.qtdErro, 1);
    assert.equal(lancamentosParaGravar(preview).length, 1);
  });

  it('reenvio com o mesmo id é ignorado e não duplica', () => {
    const preview = previewImportacao(`${mercado}\n${mercado}`, ['fin-mercado-20261112']);
    assert.equal(preview.qtdOk, 0);
    assert.equal(preview.qtdIgnorado, 2);
    assert.equal(lancamentosParaGravar(preview).length, 0);

    const segundoArquivo = previewImportacao(mercado, ['fin-mercado-20261112']);
    assert.equal(segundoArquivo.linhas[0].status, 'ignorado');
    assert.match(segundoArquivo.linhas[0].erros[0], /já existe/);
  });

  it('ignora o cabeçalho e aceita gasto sem itens', () => {
    const texto = `id;data;valor;tipo;categoria;forma_pagamento;conta;descricao;reembolso_a_receber;itens
fin-almoco-20261112;2026-11-12;32,00;saida;comida_fora;debito_pix_bb;bb;almoço;nao;
`;
    const preview = previewImportacao(texto, []);
    assert.equal(preview.qtdOk, 1);
    assert.equal(preview.novos[0].valorCentavos, 3200);
    assert.equal(preview.novos[0].itens, undefined);
  });
});
