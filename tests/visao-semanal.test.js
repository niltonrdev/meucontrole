import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cicloDoSalario, semanaSextaAQuinta } from '../js/ciclo.js';
import { criarLancamento } from '../js/modelo.js';
import { aliasesAposJuncao } from '../js/itens.js';
import {
  SEM_CATEGORIA_ID,
  drilldown,
  gradeSemanal,
  kpisSemanaDetalhada,
  resumoConsolidado,
} from '../js/visao-semanal.js';

function saida(data, valorCentavos, categoria, id, extra = {}) {
  const campos = {
    id: extra.id || `aaaaaaaa-bbbb-4ccc-8ddd-${String(id).padStart(12, '0')}`,
    tipo: 'saida',
    data,
    valorCentavos,
    contaId: extra.contaId || 'bb',
    categoria: categoria || 'outros',
    formaPagamento: extra.formaPagamento || 'debito_pix_bb',
    descricao: extra.descricao || categoria || 'gasto',
  };
  if (extra.itens) campos.itens = extra.itens;
  if (extra.pagamentoFatura) campos.pagamentoFatura = true;
  const lanc = criarLancamento(campos);
  if (categoria == null) lanc.categoria = '';
  return lanc;
}

describe('grade semanal categorias nativas (RN-27, US-17)', () => {
  it('soma das linhas = soma das colunas = total da semana', () => {
    const semana = semanaSextaAQuinta('2026-11-10');
    const lancamentos = [
      saida('2026-11-06', 5000, 'mercado', 1),
      saida('2026-11-07', 3000, 'comida_fora', 2),
      saida('2026-11-08', 2000, 'lazer', 3),
      saida('2026-11-10', 1000, 'mercado', 4),
      saida('2026-11-10', 400, null, 5),
    ];
    const grade = gradeSemanal({ lancamentos, semana });
    assert.equal(grade.invarianteOk, true);
    const somaDias = grade.totaisPorDia.reduce((a, n) => a + n, 0);
    const somaCats = grade.linhas.reduce((a, l) => a + l.totalCentavos, 0);
    assert.equal(somaDias, 11400);
    assert.equal(somaCats, 11400);
    assert.equal(grade.totalSemanaCentavos, 11400);
    assert.ok(grade.linhas.some((l) => l.id === SEM_CATEGORIA_ID && l.totalCentavos === 400));
    assert.ok(grade.linhas.some((l) => l.id === 'mercado' && l.totalCentavos === 6000));
  });

  it('exclui transferências internas e pagamento de fatura (RN-31)', () => {
    const semana = semanaSextaAQuinta('2026-11-10');
    const lancamentos = [
      saida('2026-11-06', 5000, 'mercado', 1),
      criarLancamento({
        id: 'aaaaaaaa-bbbb-4ccc-8ddd-000000000099',
        tipo: 'transferencia',
        data: '2026-11-06',
        valorCentavos: 90000,
        contaId: 'nubank-pj',
        contaDestinoId: 'mercado-pago',
        descricao: 'interna',
      }),
      saida('2026-11-07', 8000, 'outros', 2, {
        pagamentoFatura: true,
        formaPagamento: 'debito_pix_bb',
        descricao: 'fatura',
      }),
    ];
    const grade = gradeSemanal({ lancamentos, semana });
    assert.equal(grade.totalSemanaCentavos, 5000);
    const kpis = kpisSemanaDetalhada({ lancamentos, gastosPorMes: {}, semana });
    assert.equal(kpis.totalCentavos, 5000);
    assert.equal(kpis.qtdLancamentos, 1);
    assert.equal(kpis.mediaPorDiaCentavos, Math.round(5000 / 7));
  });
});

describe('drill-down categoria e produto (US-18, US-19, RN-17)', () => {
  it('os três recortes (semana / ciclo / mês) com normalização de item', () => {
    const hojeIso = '2026-11-10';
    const semana = semanaSextaAQuinta(hojeIso);
    const ciclo = cicloDoSalario(hojeIso);
    const lancamentos = [
      saida('2026-11-07', 650, 'mercado', 1, {
        descricao: 'Mercado',
        itens: [{ nome: 'Gatorade', valor: 650 }],
      }),
      saida('2026-11-08', 700, 'mercado', 2, {
        descricao: 'Mercado',
        itens: [{ nome: 'gatorades', valor: 700 }],
      }),
      saida('2026-10-30', 400, 'mercado', 3, {
        descricao: 'Mercado',
        itens: [{ nome: 'Gatorade', valor: 400 }],
      }),
      saida('2026-11-01', 300, 'mercado', 4, {
        descricao: 'Mercado',
        itens: [{ nome: 'Gatorade', valor: 300 }],
      }),
      saida('2026-11-16', 800, 'mercado', 5, {
        descricao: 'Mercado',
        itens: [{ nome: 'Gatorade', valor: 800 }],
      }),
      criarLancamento({
        id: 'aaaaaaaa-bbbb-4ccc-8ddd-000000000088',
        tipo: 'transferencia',
        data: '2026-11-07',
        valorCentavos: 1000,
        contaId: 'bb',
        contaDestinoId: 'mercado-pago',
        descricao: 'não entra',
      }),
    ];
    const itemChave = 'gatorade';
    const semanaView = drilldown({
      lancamentos,
      tipoRecorte: 'semana',
      semana,
      categoriaId: 'mercado',
      itemChave,
    });
    assert.equal(semanaView.totalCentavos, 1350);
    assert.equal(semanaView.quantidade, 2);

    const cicloView = drilldown({
      lancamentos,
      tipoRecorte: 'ciclo',
      ciclo,
      hojeIso,
      categoriaId: 'mercado',
      itemChave,
    });
    assert.equal(cicloView.totalCentavos, 2850);

    const mesView = drilldown({
      lancamentos,
      tipoRecorte: 'mes',
      year: 2026,
      month: 11,
      categoriaId: 'mercado',
      itemChave,
    });
    assert.equal(mesView.totalCentavos, 2450);

    const aliases = aliasesAposJuncao({}, 'gatorade 500ml', 'gatorade');
    const extra = saida('2026-11-09', 500, 'mercado', 6, {
      descricao: 'Mercado',
      itens: [{ nome: 'gatorade 500ml', valor: 500 }],
    });
    const comAlias = drilldown({
      lancamentos: [...lancamentos, extra],
      tipoRecorte: 'semana',
      semana,
      categoriaId: 'mercado',
      itemChave,
      aliases,
    });
    assert.equal(comAlias.totalCentavos, 1850);
  });
});

describe('resumo consolidado do ciclo/mês (US-20)', () => {
  it('soma variáveis por semana Sex–Qui e não conta transferência', () => {
    const ciclo = cicloDoSalario('2026-11-10');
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
      saida('2026-11-07', 5000, 'mercado', 1),
      criarLancamento({
        id: 'aaaaaaaa-bbbb-4ccc-8ddd-000000000077',
        tipo: 'transferencia',
        data: '2026-11-07',
        valorCentavos: 20000,
        contaId: 'nubank-pj',
        contaDestinoId: 'bb',
        descricao: 'interna',
      }),
    ];
    const gastosPorMes = {
      '2026-11': [
        { descricao: 'Aluguel', valor: 200, status: 'pendente', dividido: false },
        {
          descricao: 'Seguro Carro',
          valor: 150,
          status: 'pendente',
          dividido: false,
          parcelaAtual: 2,
          parcelaTotal: 10,
          cartao: 'Nubank',
        },
        {
          descricao: 'Fatura Luiza',
          valor: 80,
          status: 'pendente',
          dividido: false,
          parcelaAtual: 1,
          parcelaTotal: 3,
          titular: 'Luiza',
        },
      ],
    };
    const consolidado = resumoConsolidado({
      lancamentos,
      gastosPorMes,
      ciclo,
      year: 2026,
      month: 11,
    });
    assert.equal(consolidado.entradasCentavos, 430000);
    assert.equal(consolidado.fixasCentavos, 20000);
    assert.equal(consolidado.variaveisCentavos, 5000);
    assert.ok(consolidado.variaveisPorSemana.some((s) => s.totalCentavos === 5000));
    assert.ok(consolidado.parcelasFaturas.some((p) => p.titular === 'Luiza'));
    assert.equal(consolidado.parcelasFaturasCentavos, 23000);
  });
});
