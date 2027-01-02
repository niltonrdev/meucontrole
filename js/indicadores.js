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
  cicloEhFechado,
  diasAte,
  noIntervalo,
  partesDeIso,
  periodoMesCalendario,
  semanaSegundaADomingo,
  semanaSextaAQuinta,
} from './ciclo.js';
import { chaveMes } from './fuso.js';

export const VISAO_PRINCIPAL_PADRAO = 'ciclo';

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
 * `dataRefIso` escolhe o ciclo (navegação para ciclos anteriores). Sem ela, usa `hojeIso`.
 *
 * Ciclo fechado (já passou do fim): não reaproveita saldo atual, dias até o pagamento
 * nem disponível por dia — equivalentes do período: entradas, total gasto e média semanal.
 */
export function indicadoresDoCiclo({ lancamentos, gastosPorMes, hojeIso, dataRefIso }) {
  const ref = dataRefIso || hojeIso;
  const ciclo = cicloDoSalario(ref);
  const fechado = cicloEhFechado(ciclo, hojeIso);

  const noCiclo = lancamentosNoPeriodo(lancamentos, ciclo.inicio, ciclo.fim);
  const totaisCiclo = totaisDoPeriodo(noCiclo, lancamentos);
  const fimGastos = fechado ? ciclo.fim : hojeIso < ciclo.fim ? hojeIso : ciclo.fim;
  const gastosCicloCentavos = gastosVariaveisNoPeriodo(lancamentos, ciclo.inicio, fimGastos).reduce(
    (acc, l) => acc + valorGastoNiltonCentavos(l, lancamentos),
    0,
  );
  const diasMedia = fechado
    ? Math.max(1, diasAte(ciclo.inicio, ciclo.fim) + 1)
    : Math.max(1, diasAte(ciclo.inicio, hojeIso) + 1);
  const mediaSemanalCentavos = Math.round(gastosCicloCentavos / (diasMedia / 7));

  const semana = fechado ? semanaSextaAQuinta(ciclo.fim) : semanaSegundaADomingo(hojeIso);
  const gastoSemanaCentavos = gastosVariaveisNoPeriodo(lancamentos, semana.inicio, semana.fim).reduce(
    (acc, l) => acc + valorGastoNiltonCentavos(l, lancamentos),
    0,
  );

  if (fechado) {
    return {
      ciclo,
      semana,
      cicloFechado: true,
      saldoAtualCentavos: null,
      reservadoFaturaCentavos: null,
      fixosPendentesCentavos: null,
      diasAtePagamento: null,
      disponivelPorDiaCentavos: null,
      metaSemanaCentavos: null,
      mediaSemanalCentavos,
      gastoSemanaCentavos,
      gastosCicloCentavos,
      entradasCicloCentavos: totaisCiclo.entradasCentavos,
      totaisCiclo,
      gastosDoDiaCentavos: null,
      acimaDaMeta: false,
      diferencaMetaCentavos: 0,
    };
  }

  const saldoAtualCentavos = saldoTotalCentavos(lancamentos);
  const reservadoFaturaCentavos = valorReservadoFatura(lancamentos);
  const fixosPendentesCentavos = fixosAPagarNoCicloCentavos(gastosPorMes, ciclo);
  const diasAtePagamento = Math.max(0, diasAte(hojeIso, ciclo.proximoPagamento));
  const numerador = saldoAtualCentavos - fixosPendentesCentavos - reservadoFaturaCentavos;
  const disponivelPorDiaCentavos = diasAtePagamento > 0 ? Math.round(numerador / diasAtePagamento) : numerador;
  const metaSemanaCentavos = disponivelPorDiaCentavos * 7;
  const acimaDaMeta = mediaSemanalCentavos > metaSemanaCentavos;
  const diferencaMetaCentavos = mediaSemanalCentavos - metaSemanaCentavos;

  return {
    ciclo,
    semana,
    cicloFechado: false,
    saldoAtualCentavos,
    reservadoFaturaCentavos,
    fixosPendentesCentavos,
    diasAtePagamento,
    disponivelPorDiaCentavos,
    metaSemanaCentavos,
    mediaSemanalCentavos,
    gastoSemanaCentavos,
    gastosCicloCentavos,
    entradasCicloCentavos: totaisCiclo.entradasCentavos,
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
