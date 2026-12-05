import { CONTAS_PADRAO } from './modelo.js';
import { valorGastoNiltonCentavos } from './reembolso.js';

/**
 * RN-07: só entrada recebida conta no saldo.
 * Transferências, fatura e saídas entram nos PRs seguintes.
 */
export function efeitoNoSaldoDaConta(lancamento, contaId) {
  if (!lancamento) return 0;
  if (lancamento.tipo === 'entrada' && lancamento.situacao === 'recebida' && lancamento.contaId === contaId) {
    return lancamento.valorCentavos;
  }
  if (lancamento.tipo === 'saida' && lancamento.contaId === contaId) {
    if (lancamento.formaPagamento === 'credito_mercado_pago' && !lancamento.pagamentoFatura) {
      return 0;
    }
    return -lancamento.valorCentavos;
  }
  if (lancamento.tipo === 'transferencia') {
    if (lancamento.contaId === contaId) return -lancamento.valorCentavos;
    if (lancamento.contaDestinoId === contaId) return lancamento.valorCentavos;
  }
  if (lancamento.tipo === 'ajuste' && lancamento.contaId === contaId) {
    return lancamento.valorCentavos;
  }
  return 0;
}

export function saldosPorConta(lancamentos, contas = CONTAS_PADRAO) {
  const mapa = {};
  for (const conta of contas) mapa[conta.id] = 0;
  for (const lancamento of lancamentos || []) {
    if (lancamento.tipo === 'entrada' && lancamento.situacao === 'recebida') {
      if (mapa[lancamento.contaId] === undefined) mapa[lancamento.contaId] = 0;
      mapa[lancamento.contaId] += lancamento.valorCentavos;
    } else if (lancamento.tipo === 'saida') {
      if (mapa[lancamento.contaId] === undefined) mapa[lancamento.contaId] = 0;
      if (lancamento.formaPagamento === 'credito_mercado_pago' && !lancamento.pagamentoFatura) {
        // RN-03/RN-05: compra no crédito não sai do caixa agora; fica reservada para a fatura.
      } else {
        mapa[lancamento.contaId] -= lancamento.valorCentavos;
      }
    } else if (lancamento.tipo === 'transferencia') {
      if (mapa[lancamento.contaId] === undefined) mapa[lancamento.contaId] = 0;
      if (mapa[lancamento.contaDestinoId] === undefined) mapa[lancamento.contaDestinoId] = 0;
      mapa[lancamento.contaId] -= lancamento.valorCentavos;
      mapa[lancamento.contaDestinoId] += lancamento.valorCentavos;
    } else if (lancamento.tipo === 'ajuste') {
      if (mapa[lancamento.contaId] === undefined) mapa[lancamento.contaId] = 0;
      mapa[lancamento.contaId] += lancamento.valorCentavos;
    }
  }
  return mapa;
}

export function saldoTotalCentavos(lancamentos, contas = CONTAS_PADRAO) {
  return Object.values(saldosPorConta(lancamentos, contas)).reduce((acc, n) => acc + n, 0);
}

/** Totais do período: entradas recebidas. Saídas e transferências nos PRs seguintes. */
export function totaisDoPeriodo(lancamentos, todosLancamentos = lancamentos) {
  let entradasCentavos = 0;
  let saidasCentavos = 0;
  for (const lancamento of lancamentos || []) {
    if (lancamento.tipo === 'entrada' && lancamento.situacao === 'recebida') {
      entradasCentavos += lancamento.valorCentavos;
    } else if (lancamento.tipo === 'saida' && !lancamento.pagamentoFatura) {
      saidasCentavos += valorGastoNiltonCentavos(lancamento, todosLancamentos);
    }
  }
  return {
    entradasCentavos,
    saidasCentavos,
    resultadoCentavos: entradasCentavos - saidasCentavos,
  };
}

/** RN-05: compras no crédito ainda não cobertas pelo pagamento da fatura. */
export function valorReservadoFatura(lancamentos) {
  let compras = 0;
  let pagos = 0;
  for (const lancamento of lancamentos || []) {
    if (lancamento.tipo !== 'saida') continue;
    if (lancamento.pagamentoFatura) pagos += lancamento.valorCentavos;
    else if (lancamento.formaPagamento === 'credito_mercado_pago') compras += lancamento.valorCentavos;
  }
  return Math.max(0, compras - pagos);
}

export function gastosPorCategoria(lancamentos, todosLancamentos = lancamentos) {
  const mapa = {};
  for (const lancamento of lancamentos || []) {
    if (lancamento.tipo !== 'saida' || lancamento.pagamentoFatura) continue;
    const cat = lancamento.categoria || 'outros';
    mapa[cat] = (mapa[cat] || 0) + valorGastoNiltonCentavos(lancamento, todosLancamentos);
  }
  return mapa;
}

export function gastosDoDia(lancamentos, dataIso) {
  return (lancamentos || [])
    .filter((l) => l.tipo === 'saida' && !l.pagamentoFatura && l.data === dataIso)
    .reduce((acc, l) => acc + valorGastoNiltonCentavos(l, lancamentos), 0);
}

export function formatarReaisDeCentavos(centavos) {
  return (Number(centavos) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
