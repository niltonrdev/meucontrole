import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { criarLancamento } from '../js/modelo.js';
import { gastosPorCategoria, saldosPorConta } from '../js/saldo.js';
import { resumoDaSemana } from '../js/resumo.js';
import { confirmarConferencia } from '../js/conferencia.js';

const ID_ENTRADA = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000001';
const ID_SAIDA = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000002';
const ID_AJUSTE = 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000aa';

function lancamentosBase() {
  return [
    criarLancamento({
      id: ID_ENTRADA,
      tipo: 'entrada',
      data: '2026-11-10',
      valorCentavos: 25000,
      contaId: 'bb',
      situacao: 'recebida',
      origemEntrada: 'servico',
      descricao: 'serviço',
    }),
    criarLancamento({
      id: ID_SAIDA,
      tipo: 'saida',
      data: '2026-11-12',
      valorCentavos: 4000,
      contaId: 'bb',
      categoria: 'comida_fora',
      formaPagamento: 'debito_pix_bb',
      descricao: 'almoço',
    }),
  ];
}

describe('conferência de domingo (US-14, RN-13)', () => {
  it('BB calculado 210,00 e extrato 200,00 gera ajuste de −10,00; saldo vira 200,00 e categoria não muda', () => {
    const lista = lancamentosBase();
    assert.equal(saldosPorConta(lista).bb, 21000);
    const categoriasAntes = { ...gastosPorCategoria(lista) };
    const { ajustes, conferencia, historico } = confirmarConferencia({
      lancamentos: lista,
      data: '2026-11-15',
      extratosCentavos: { bb: 20000 },
      idsPorConta: { bb: ID_AJUSTE },
    });
    assert.equal(ajustes.length, 1);
    assert.equal(ajustes[0].tipo, 'ajuste');
    assert.equal(ajustes[0].valorCentavos, -1000);
    assert.equal(ajustes[0].contaId, 'bb');
    assert.equal(ajustes[0].data, '2026-11-15');
    assert.equal(conferencia.contas[0].ajusteId, ID_AJUSTE);
    const depois = [...lista, ...ajustes];
    assert.equal(saldosPorConta(depois).bb, 20000);
    assert.deepEqual(gastosPorCategoria(depois), categoriasAntes);
    assert.equal(historico[0].data, '2026-11-15');
  });

  it('sem diferença registra a conferência sem ajuste', () => {
    const lista = lancamentosBase();
    const { ajustes, conferencia } = confirmarConferencia({
      lancamentos: lista,
      data: '2026-11-15',
      extratosCentavos: { bb: 21000 },
    });
    assert.equal(ajustes.length, 0);
    assert.equal(conferencia.contas[0].diferencaCentavos, 0);
    assert.equal(conferencia.contas[0].ajusteId, null);
  });

  it('ajuste não entra no resumo semanal por categoria nem no gasto da semana', () => {
    const lista = lancamentosBase();
    const { ajustes } = confirmarConferencia({
      lancamentos: lista,
      data: '2026-11-15',
      extratosCentavos: { bb: 20000 },
      idsPorConta: { bb: ID_AJUSTE },
    });
    const depois = [...lista, ...ajustes];
    const resumo = resumoDaSemana({ lancamentos: depois, gastosPorMes: {}, domingoIso: '2026-11-15' });
    assert.equal(resumo.gastoSemanaCentavos, 4000);
    assert.equal(resumo.categorias.length, 1);
    assert.equal(resumo.categorias[0].id, 'comida_fora');
    assert.equal(resumo.categorias[0].centavos, 4000);
  });
});
