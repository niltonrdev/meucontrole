import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { criarLancamento } from '../js/modelo.js';
import {
  efeitoNoSaldoDaConta,
  formatarReaisDeCentavos,
  gastosDoDia,
  gastosPorCategoria,
  saldoTotalCentavos,
  saldosPorConta,
  totaisDoPeriodo,
  valorReservadoFatura,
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

describe('saldo — gastos variáveis (US-02, RN-11)', () => {
  function saida(campos) {
    return criarLancamento({
      tipo: 'saida',
      data: '2026-11-10',
      contaId: 'bb',
      categoria: 'comida_fora',
      formaPagamento: 'debito_pix_bb',
      valorCentavos: 3200,
      descricao: 'almoço',
      ...campos,
    });
  }

  it('desconta o gasto do saldo da conta e soma nos totais do dia e da categoria', () => {
    const almoço = saida({ valorCentavos: 3200, data: '2026-11-10' });
    const mercado = saida({
      valorCentavos: 1850,
      data: '2026-11-10',
      categoria: 'mercado',
      descricao: 'feira',
    });
    const transporte = saida({
      valorCentavos: 500,
      data: '2026-11-11',
      categoria: 'transporte',
      descricao: 'ônibus',
    });
    const salario = entrada({ valorCentavos: 430000, situacao: 'recebida', contaId: 'bb' });
    const lista = [salario, almoço, mercado, transporte];
    assert.equal(saldosPorConta(lista).bb, 430000 - 3200 - 1850 - 500);
    assert.equal(totaisDoPeriodo(lista).saidasCentavos, 5550);
    assert.equal(gastosDoDia(lista, '2026-11-10'), 5050);
    assert.equal(gastosPorCategoria(lista).comida_fora, 3200);
    assert.equal(gastosPorCategoria(lista).mercado, 1850);
    assert.equal(gastosPorCategoria(lista).transporte, 500);
  });
});

describe('saldo — transferências internas (RN-02, US-04)', () => {
  it('não conta transferência como entrada nem saída; só move o saldo das contas', () => {
    const salario = entrada({ contaId: 'nubank-pj', valorCentavos: 430000, situacao: 'recebida' });
    const transferencia = criarLancamento({
      tipo: 'transferencia',
      data: '2026-10-30',
      valorCentavos: 430000,
      contaId: 'nubank-pj',
      contaDestinoId: 'mercado-pago',
      descricao: 'PJ → Mercado Pago',
    });
    const lista = [salario, transferencia];
    const saldos = saldosPorConta(lista);
    assert.equal(saldos['nubank-pj'], 0);
    assert.equal(saldos['mercado-pago'], 430000);
    assert.equal(totaisDoPeriodo(lista).entradasCentavos, 430000);
    assert.equal(totaisDoPeriodo(lista).saidasCentavos, 0);
    assert.equal(saldoTotalCentavos(lista), 430000);
  });

  it('reproduz o resultado de outubro sem a distorção das transferências internas', () => {
    const lancamentos = [
      entrada({ data: '2026-10-31', contaId: 'nubank-pj', valorCentavos: 678379, situacao: 'recebida' }),
      criarLancamento({
        tipo: 'saida',
        data: '2026-10-15',
        valorCentavos: 693627,
        contaId: 'bb',
        categoria: 'outros',
        formaPagamento: 'debito_pix_bb',
        descricao: 'saídas do mês (agregado)',
      }),
      criarLancamento({
        tipo: 'transferencia',
        data: '2026-10-31',
        valorCentavos: 275136,
        contaId: 'nubank-pj',
        contaDestinoId: 'mercado-pago',
        descricao: 'internas agregadas',
      }),
    ];
    const totais = totaisDoPeriodo(lancamentos);
    assert.equal(totais.entradasCentavos, 678379);
    assert.equal(totais.saidasCentavos, 693627);
    assert.equal(totais.resultadoCentavos, -15248);
    const ingenuoComoGasto = totais.resultadoCentavos - 275136;
    assert.equal(ingenuoComoGasto, -290384);
  });
});

describe('saldo — crédito e fatura (RN-03, RN-04, RN-05, US-05)', () => {
  it('compra no crédito conta no dia e reserva a fatura, sem sair do caixa', () => {
    const caixa = entrada({ contaId: 'mercado-pago', valorCentavos: 20000, situacao: 'recebida' });
    const compra = criarLancamento({
      tipo: 'saida',
      data: '2026-11-10',
      valorCentavos: 8000,
      contaId: 'mercado-pago',
      categoria: 'lazer',
      formaPagamento: 'credito_mercado_pago',
      descricao: 'compra crédito',
    });
    const lista = [caixa, compra];
    assert.equal(gastosDoDia(lista, '2026-11-10'), 8000);
    assert.equal(valorReservadoFatura(lista), 8000);
    assert.equal(saldosPorConta(lista)['mercado-pago'], 20000);
    assert.equal(totaisDoPeriodo(lista).saidasCentavos, 8000);
  });

  it('pagamento da fatura sai do caixa, não duplica o gasto e zera o reservado das compras pagas', () => {
    const caixa = entrada({ contaId: 'mercado-pago', valorCentavos: 20000, situacao: 'recebida' });
    const compra = criarLancamento({
      tipo: 'saida',
      data: '2026-11-10',
      valorCentavos: 8000,
      contaId: 'mercado-pago',
      categoria: 'lazer',
      formaPagamento: 'credito_mercado_pago',
      descricao: 'compra crédito',
    });
    const fatura = criarLancamento({
      tipo: 'saida',
      data: '2026-12-05',
      valorCentavos: 8000,
      contaId: 'mercado-pago',
      categoria: 'outros',
      formaPagamento: 'debito_pix_bb',
      descricao: 'Pagamento da fatura',
      pagamentoFatura: true,
    });
    const lista = [caixa, compra, fatura];
    assert.equal(totaisDoPeriodo(lista).saidasCentavos, 8000);
    assert.equal(gastosPorCategoria(lista).lazer, 8000);
    assert.equal(valorReservadoFatura(lista), 0);
    assert.equal(saldosPorConta(lista)['mercado-pago'], 12000);
  });
});
