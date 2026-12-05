import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { criarLancamento } from '../js/modelo.js';
import {
  criarEntradaReembolsoPrevista,
  idEntradaReembolso,
  reembolsosPendentes,
  valorGastoNiltonCentavos,
} from '../js/reembolso.js';
import {
  gastosDoDia,
  gastosPorCategoria,
  saldoTotalCentavos,
  saldosPorConta,
  totaisDoPeriodo,
} from '../js/saldo.js';
import { indicadoresDoCiclo } from '../js/indicadores.js';
import { resumoDaSemana } from '../js/resumo.js';
import { lancamentosParaGravar, parseLinhaFinancas, previewImportacao } from '../js/importacao.js';

function saidaComReembolso() {
  const saida = criarLancamento({
    id: 'gasto-jantar-100',
    tipo: 'saida',
    data: '2026-11-10',
    valorCentavos: 10000,
    contaId: 'bb',
    categoria: 'comida_fora',
    formaPagamento: 'debito_pix_bb',
    descricao: 'jantar',
    reembolsoAReceber: true,
  });
  const prevista = criarEntradaReembolsoPrevista({
    saida,
    valorAReceberCentavos: 6000,
    contaId: 'bb',
  });
  return { saida, prevista };
}

describe('reembolso a receber (US-03, RN-06)', () => {
  it('gasto de 100,00 com 60,00 a receber conta 40,00 e gera 60,00 de entrada prevista', () => {
    const { saida, prevista } = saidaComReembolso();
    assert.equal(prevista.id, idEntradaReembolso(saida.id));
    assert.equal(prevista.tipo, 'entrada');
    assert.equal(prevista.situacao, 'prevista');
    assert.equal(prevista.origemEntrada, 'reembolso');
    assert.equal(prevista.valorCentavos, 6000);
    assert.equal(prevista.contaId, 'bb');

    const lista = [saida, prevista];
    assert.equal(valorGastoNiltonCentavos(saida, lista), 4000);
    assert.equal(totaisDoPeriodo(lista).saidasCentavos, 4000);
    assert.equal(gastosPorCategoria(lista).comida_fora, 4000);
    assert.equal(gastosDoDia(lista, '2026-11-10'), 4000);
    assert.equal(reembolsosPendentes(lista).length, 1);

    const ind = indicadoresDoCiclo({ lancamentos: lista, gastosPorMes: {}, hojeIso: '2026-11-10' });
    assert.equal(ind.gastoSemanaCentavos, 4000);
    const resumo = resumoDaSemana({ lancamentos: lista, gastosPorMes: {}, domingoIso: '2026-11-15' });
    assert.equal(resumo.gastoSemanaCentavos, 4000);
    assert.equal(resumo.categorias[0].centavos, 4000);

    assert.equal(saldoTotalCentavos(lista), -10000);
    assert.equal(totaisDoPeriodo(lista).entradasCentavos, 0);
  });

  it('ao marcar recebido, o saldo sobe 60,00 uma vez e não aparece entrada duplicada', () => {
    const { saida, prevista } = saidaComReembolso();
    const caixa = criarLancamento({
      tipo: 'entrada',
      data: '2026-11-01',
      valorCentavos: 20000,
      contaId: 'bb',
      origemEntrada: 'servico',
      situacao: 'recebida',
      descricao: 'caixa',
    });
    const antes = [caixa, saida, prevista];
    assert.equal(saldosPorConta(antes).bb, 10000);

    const recebida = { ...prevista, situacao: 'recebida', contaId: 'bb' };
    const depois = [caixa, saida, recebida];
    assert.equal(saldosPorConta(depois).bb, 16000);
    assert.equal(saldoTotalCentavos(depois) - saldoTotalCentavos(antes), 6000);
    assert.equal(depois.filter((l) => l.origemEntrada === 'reembolso').length, 1);
    assert.equal(depois.filter((l) => l.tipo === 'entrada').length, 2);
    assert.equal(reembolsosPendentes(depois).length, 0);
    assert.equal(totaisDoPeriodo(depois).saidasCentavos, 4000);
    assert.equal(totaisDoPeriodo(depois).entradasCentavos, 26000);
  });

  it('rejeita a receber maior que o total', () => {
    const saida = criarLancamento({
      tipo: 'saida',
      data: '2026-11-10',
      valorCentavos: 10000,
      contaId: 'bb',
      categoria: 'comida_fora',
      formaPagamento: 'debito_pix_bb',
      descricao: 'jantar',
    });
    assert.throws(
      () => criarEntradaReembolsoPrevista({ saida, valorAReceberCentavos: 10001 }),
      /não pode ser maior/,
    );
  });
});

describe('importação com reembolso (PR-09 + RN-06)', () => {
  const linha =
    'fin-jantar-20261110;2026-11-10;100,00;saida;comida_fora;debito_pix_bb;bb;jantar;60,00;';

  it('importação com reembolso aplica a mesma regra (40,00 no gasto e 60,00 prevista)', () => {
    const parsed = parseLinhaFinancas(linha, 1);
    assert.equal(parsed.erros, undefined);
    assert.equal(parsed.lancamento.valorCentavos, 10000);
    assert.equal(parsed.lancamento.reembolsoAReceber, true);
    assert.equal(parsed.extras.length, 1);
    assert.equal(parsed.extras[0].valorCentavos, 6000);
    assert.equal(parsed.extras[0].situacao, 'prevista');
    assert.equal(parsed.extras[0].id, idEntradaReembolso(parsed.lancamento.id));

    const preview = previewImportacao(linha, []);
    const gravar = lancamentosParaGravar(preview);
    assert.equal(gravar.length, 2);
    assert.equal(valorGastoNiltonCentavos(gravar[0], gravar), 4000);
    assert.equal(totaisDoPeriodo(gravar).saidasCentavos, 4000);
  });

  it('reimportar a mesma linha continua idempotente', () => {
    const primeira = previewImportacao(linha, []);
    const ids = lancamentosParaGravar(primeira).map((l) => l.id);
    assert.equal(ids.length, 2);
    const segunda = previewImportacao(linha, ids);
    assert.equal(segunda.linhas[0].status, 'ignorado');
    assert.equal(lancamentosParaGravar(segunda).length, 0);
    assert.equal(previewImportacao(`${linha}\n${linha}`, ids).novos.length, 0);
  });

  it('sim sem valor é erro; nao continua sem entrada extra', () => {
    const sim = parseLinhaFinancas(
      'fin-jantar-20261111;2026-11-10;100,00;saida;comida_fora;debito_pix_bb;bb;jantar;sim;',
      1,
    );
    assert.match(sim.erros.join(' '), /valor do reembolso/i);
    const nao = parseLinhaFinancas(
      'fin-jantar-20261112;2026-11-10;100,00;saida;comida_fora;debito_pix_bb;bb;jantar;nao;',
      1,
    );
    assert.equal(nao.extras, undefined);
    assert.equal(nao.lancamento.reembolsoAReceber, false);
  });
});
