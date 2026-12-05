import { reaisParaCentavos } from './modelo.js';
import { valorGastoNiltonCentavos } from './reembolso.js';
import {
  gastosDoDia,
  saldoTotalCentavos,
  totaisDoPeriodo,
  valorReservadoFatura,
} from './saldo.js';
import {
  cicloDoSalario,
  diasAte,
  noIntervalo,
  partesDeIso,
  periodoMesCalendario,
  semanaSegundaADomingo,
} from './ciclo.js';

export const VISAO_PRINCIPAL_PADRAO = 'ciclo';
import { chaveMes } from './fuso.js';

function valorMinhaParteCentavos(gasto) {
  const reais = gasto.dividido ? Number(gasto.valor) / 2 : Number(gasto.valor);
  return reaisParaCentavos(reais);
}

/** Fixos ainda a pagar no ciclo: pendentes do mês calendário do próximo pagamento (RN-09). */
export function fixosAPagarNoCicloCentavos(gastosPorMes, ciclo) {
  const { year, month } = partesDeIso(ciclo.proximoPagamento);
  const lista = gastosPorMes?.[chaveMes(year, month)] || [];
  return lista
    .filter((g) => g.status === 'pendente' && g.status !== 'quitado')
    .reduce((acc, g) => acc + valorMinhaParteCentavos(g), 0);
}

export function lancamentosNoPeriodo(lancamentos, inicio, fim) {
  return (lancamentos || []).filter((l) => noIntervalo(l.data, inicio, fim));
}

export function gastosVariaveisNoPeriodo(lancamentos, inicio, fim) {
  return lancamentosNoPeriodo(lancamentos, inicio, fim).filter(
    (l) => l.tipo === 'saida' && !l.pagamentoFatura,
  );
}

/**
 * Indicadores da visão principal do ciclo (US-06, RN-08, RN-09, RN-13, RN-14).
 */
export function indicadoresDoCiclo({ lancamentos, gastosPorMes, hojeIso }) {
  const ciclo = cicloDoSalario(hojeIso);
  const saldoAtualCentavos = saldoTotalCentavos(lancamentos);
  const reservadoFaturaCentavos = valorReservadoFatura(lancamentos);
  const fixosPendentesCentavos = fixosAPagarNoCicloCentavos(gastosPorMes, ciclo);
  const diasAtePagamento = Math.max(0, diasAte(hojeIso, ciclo.proximoPagamento));
  const numerador = saldoAtualCentavos - fixosPendentesCentavos - reservadoFaturaCentavos;
  const disponivelPorDiaCentavos = diasAtePagamento > 0 ? Math.round(numerador / diasAtePagamento) : numerador;
  const metaSemanaCentavos = disponivelPorDiaCentavos * 7;

  const noCiclo = lancamentosNoPeriodo(lancamentos, ciclo.inicio, ciclo.fim);
  const totaisCiclo = totaisDoPeriodo(noCiclo, lancamentos);
  const gastosCicloAteHoje = gastosVariaveisNoPeriodo(
    lancamentos,
    ciclo.inicio,
    hojeIso < ciclo.fim ? hojeIso : ciclo.fim,
  ).reduce((acc, l) => acc + valorGastoNiltonCentavos(l, lancamentos), 0);
  const diasDecorridos = Math.max(1, diasAte(ciclo.inicio, hojeIso) + 1);
  const mediaSemanalCentavos = Math.round(gastosCicloAteHoje / (diasDecorridos / 7));

  const semana = semanaSegundaADomingo(hojeIso);
  const gastoSemanaCentavos = gastosVariaveisNoPeriodo(lancamentos, semana.inicio, semana.fim).reduce(
    (acc, l) => acc + valorGastoNiltonCentavos(l, lancamentos),
    0,
  );

  const acimaDaMeta = mediaSemanalCentavos > metaSemanaCentavos;
  const diferencaMetaCentavos = mediaSemanalCentavos - metaSemanaCentavos;

  return {
    ciclo,
    semana,
    saldoAtualCentavos,
    reservadoFaturaCentavos,
    fixosPendentesCentavos,
    diasAtePagamento,
    disponivelPorDiaCentavos,
    metaSemanaCentavos,
    mediaSemanalCentavos,
    gastoSemanaCentavos,
    totaisCiclo,
    gastosDoDiaCentavos: gastosDoDia(lancamentos, hojeIso),
    acimaDaMeta,
    diferencaMetaCentavos,
  };
}

/**
 * Visão complementar do mês calendário (US-11, RN-08): entradas recebidas, gastos do Nilton
 * e resultado. Transferências internas e ajustes ficam de fora das entradas/saídas.
 */
export function totaisDoMesCalendario(lancamentos, year, month) {
  const periodo = periodoMesCalendario(year, month);
  const noMes = lancamentosNoPeriodo(lancamentos, periodo.inicio, periodo.fim);
  return {
    ...periodo,
    year,
    month,
    ...totaisDoPeriodo(noMes, lancamentos),
  };
}
