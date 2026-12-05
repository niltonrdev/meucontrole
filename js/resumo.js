import { CATEGORIAS } from './modelo.js';
import { formatarReaisDeCentavos, gastosPorCategoria, saldoTotalCentavos, valorReservadoFatura } from './saldo.js';
import {
  cicloDoSalario,
  diasAte,
  semanaFechada,
  semanaSegundaADomingo,
  semanasEncerradasDoCiclo,
} from './ciclo.js';
import { fixosAPagarNoCicloCentavos, gastosVariaveisNoPeriodo } from './indicadores.js';
import { valorGastoNiltonCentavos } from './reembolso.js';

function lancamentosAte(lancamentos, dataIso) {
  return (lancamentos || []).filter((l) => l.data <= dataIso);
}

export function tresMaioresCategorias(lancamentos, todosLancamentos = lancamentos) {
  const mapa = gastosPorCategoria(lancamentos, todosLancamentos);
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
  const gastoSemanaCentavos = gastosSemana.reduce(
    (acc, l) => acc + valorGastoNiltonCentavos(l, lancamentos),
    0,
  );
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
    categorias: tresMaioresCategorias(gastosSemana, lancamentos),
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

export function chaveResumoSemana(semana) {
  return semana?.inicio || '';
}

export function formatarDataDiaMes(iso) {
  const [, m, d] = String(iso).split('-');
  return `${d}/${m}`;
}

/**
 * Texto curto para o chat (US-08). Usa os mesmos números da tela de resumo.
 * O app não envia mensagem: a rotina de domingo cola este texto.
 */
export function textoResumoChat(resumo) {
  const semana = `semana ${formatarDataDiaMes(resumo.semana.inicio)} a ${formatarDataDiaMes(resumo.semana.fim)} (segunda a domingo)`;
  const cats = resumo.categorias.length
    ? resumo.categorias.map((c, i) => `${i + 1}. ${c.nome}: ${formatarReaisDeCentavos(c.centavos)}`).join('; ')
    : 'nenhum gasto variável';
  const contra = resumo.acimaDaMeta
    ? `acima da meta em ${formatarReaisDeCentavos(resumo.diferencaMetaCentavos)}`
    : `dentro da meta (${formatarReaisDeCentavos(-resumo.diferencaMetaCentavos)} de folga)`;
  return [
    `Resumo da ${semana}.`,
    `Saldo: ${formatarReaisDeCentavos(resumo.saldoCentavos)}.`,
    `Dias até o pagamento: ${resumo.diasAtePagamento}.`,
    `Disponível por dia: ${formatarReaisDeCentavos(resumo.disponivelPorDiaCentavos)}.`,
    `Gasto da semana: ${formatarReaisDeCentavos(resumo.gastoSemanaCentavos)} contra meta ${formatarReaisDeCentavos(resumo.metaSemanaCentavos)} (${contra}).`,
    `Três maiores categorias: ${cats}.`,
  ].join('\n');
}

export function envioDoResumo(envios, chave) {
  const rec = envios?.[chave];
  return rec && rec.enviadoEm ? rec : null;
}

/** Grava o primeiro envio; recópia não altera o registro original. */
export function registrarEnvioResumo(envios, chave, enviadoEm) {
  const atual = { ...(envios || {}) };
  if (atual[chave]?.enviadoEm) return atual;
  atual[chave] = { enviadoEm };
  return atual;
}

/**
 * Sugere copiar o resumo da semana fechada só se ainda não foi enviado.
 * Na segunda, se já saiu, não sugere de novo (US-08).
 */
export function deveSugerirResumoChat({ hojeIso, envios, chave }) {
  if (!chave) return false;
  if (envioDoResumo(envios, chave)) return false;
  void hojeIso;
  return true;
}
