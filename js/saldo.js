import { CONTAS_PADRAO } from './modelo.js';

/**
 * RN-07: só entrada recebida conta no saldo.
 * Transferências, fatura e saídas entram nos PRs seguintes.
 */
export function efeitoNoSaldoDaConta(lancamento, contaId) {
  if (!lancamento || lancamento.contaId !== contaId) return 0;
  if (lancamento.tipo === 'entrada' && lancamento.situacao === 'recebida') {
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
    }
  }
  return mapa;
}

export function saldoTotalCentavos(lancamentos, contas = CONTAS_PADRAO) {
  return Object.values(saldosPorConta(lancamentos, contas)).reduce((acc, n) => acc + n, 0);
}

/** Totais do período: entradas recebidas. Saídas e transferências nos PRs seguintes. */
export function totaisDoPeriodo(lancamentos) {
  let entradasCentavos = 0;
  let saidasCentavos = 0;
  for (const lancamento of lancamentos || []) {
    if (lancamento.tipo === 'entrada' && lancamento.situacao === 'recebida') {
      entradasCentavos += lancamento.valorCentavos;
    }
  }
  return {
    entradasCentavos,
    saidasCentavos,
    resultadoCentavos: entradasCentavos - saidasCentavos,
  };
}

export function formatarReaisDeCentavos(centavos) {
  return (Number(centavos) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
