import { CATEGORIAS } from './modelo.js';
import { gastosPorCategoria, saldoTotalCentavos, valorReservadoFatura } from './saldo.js';
import {
  cicloDoSalario,
  diasAte,
  semanaFechada,
  semanaSegundaADomingo,
  semanasEncerradasDoCiclo,
} from './ciclo.js';
import { fixosAPagarNoCicloCentavos, gastosVariaveisNoPeriodo } from './indicadores.js';

function lancamentosAte(lancamentos, dataIso) {
  return (lancamentos || []).filter((l) => l.data <= dataIso);
}

export function tresMaioresCategorias(lancamentos) {
  const mapa = gastosPorCategoria(lancamentos);
  return Object.entries(mapa)
    .map(([id, centavos]) => ({
      id,
      nome: CATEGORIAS.find((c) => c.id === id)?.nome || id,
      centavos,
    }))
    .sort((a, b) => b.centavos - a.centavos || a.nome.localeCompare(b.nome, 'pt-BR'))
    .slice(0, 3);
}

/**
 * Números da semana (segunda a domingo) no fechamento do domingo (US-08, RN-14, RN-18).
 * Saldo e disponível usam os lançamentos até esse domingo.
 */
export function resumoDaSemana({ lancamentos, gastosPorMes, domingoIso }) {
  const semana = semanaSegundaADomingo(domingoIso);
  const ateDomingo = lancamentosAte(lancamentos, semana.fim);
  const ciclo = cicloDoSalario(semana.fim);
  const saldoCentavos = saldoTotalCentavos(ateDomingo);
  const reservadoFaturaCentavos = valorReservadoFatura(ateDomingo);
  const fixosPendentesCentavos = fixosAPagarNoCicloCentavos(gastosPorMes, ciclo);
  const diasAtePagamento = Math.max(0, diasAte(semana.fim, ciclo.proximoPagamento));
  const numerador = saldoCentavos - fixosPendentesCentavos - reservadoFaturaCentavos;
  const disponivelPorDiaCentavos =
    diasAtePagamento > 0 ? Math.round(numerador / diasAtePagamento) : numerador;
  const metaSemanaCentavos = disponivelPorDiaCentavos * 7;
  const gastosSemana = gastosVariaveisNoPeriodo(lancamentos, semana.inicio, semana.fim);
  const gastoSemanaCentavos = gastosSemana.reduce((acc, l) => acc + l.valorCentavos, 0);
  const diferencaMetaCentavos = gastoSemanaCentavos - metaSemanaCentavos;
  return {
    semana,
    ciclo,
    saldoCentavos,
    reservadoFaturaCentavos,
    fixosPendentesCentavos,
    diasAtePagamento,
    disponivelPorDiaCentavos,
    metaSemanaCentavos,
    gastoSemanaCentavos,
    diferencaMetaCentavos,
    acimaDaMeta: gastoSemanaCentavos > metaSemanaCentavos,
    categorias: tresMaioresCategorias(gastosSemana),
  };
}

export function resumoSemanalDoApp({ lancamentos, gastosPorMes, hojeIso }) {
  const fechada = semanaFechada(hojeIso);
  const ciclo = cicloDoSalario(hojeIso);
  const encerradas = semanasEncerradasDoCiclo(ciclo, hojeIso);
  const atual = resumoDaSemana({ lancamentos, gastosPorMes, domingoIso: fechada.fim });
  const historico = encerradas
    .filter((s) => s.fim !== fechada.fim)
    .map((s) => resumoDaSemana({ lancamentos, gastosPorMes, domingoIso: s.fim }));
  return { ciclo, fechada, atual, historico };
}
