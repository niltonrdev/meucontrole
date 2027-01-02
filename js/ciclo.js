import { FUSO_APP, somarMeses } from './fuso.js';

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function isoDePartes(year, month, day) {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function partesDeIso(dataIso) {
  const [year, month, day] = String(dataIso).split('-').map(Number);
  return { year, month, day };
}

/** Dia da semana do calendário AAAA-MM-DD (0=domingo), fuso America/Sao_Paulo. */
export function diaDaSemanaIso(dataIso) {
  const { year, month, day } = partesDeIso(dataIso);
  const instant = new Date(Date.UTC(year, month - 1, day, 15, 0, 0));
  const nome = new Intl.DateTimeFormat('en-US', { timeZone: FUSO_APP, weekday: 'short' }).format(instant);
  return { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[nome];
}

export function somarDiasIso(dataIso, delta) {
  const { year, month, day } = partesDeIso(dataIso);
  const utc = Date.UTC(year, month - 1, day + delta, 15, 0, 0);
  const d = new Date(utc);
  return isoDePartes(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** RN-08: última quinta-feira civil do mês. */
export function ultimaQuintaDoMes(year, month) {
  const ultimoDia = new Date(Date.UTC(year, month, 0)).getUTCDate();
  for (let dia = ultimoDia; dia >= 1; dia -= 1) {
    const iso = isoDePartes(year, month, dia);
    if (diaDaSemanaIso(iso) === 4) return iso;
  }
  throw new Error('Não foi possível achar a última quinta.');
}

/**
 * Ciclo do salário: da última quinta do mês até a véspera da última quinta do mês seguinte.
 * Se a data é antes da última quinta do próprio mês, o ciclo ainda é o que começou no mês anterior.
 */
export function cicloDoSalario(dataIso) {
  const { year, month } = partesDeIso(dataIso);
  const quintaDesteMes = ultimaQuintaDoMes(year, month);
  let inicio;
  if (dataIso >= quintaDesteMes) {
    inicio = quintaDesteMes;
  } else {
    const anterior = somarMeses(year, month, -1);
    inicio = ultimaQuintaDoMes(anterior.year, anterior.month);
  }
  const { year: yi, month: mi } = partesDeIso(inicio);
  const seguinte = somarMeses(yi, mi, 1);
  const proximoPagamento = ultimaQuintaDoMes(seguinte.year, seguinte.month);
  const fim = somarDiasIso(proximoPagamento, -1);
  return { inicio, fim, proximoPagamento };
}

/** Dias civis de `de` até `ate` (0 se for o mesmo dia). */
export function diasAte(deIso, ateIso) {
  const a = partesDeIso(deIso);
  const b = partesDeIso(ateIso);
  const ms = Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day);
  return Math.round(ms / 86400000);
}

/** Semana de segunda a domingo (P11 / RN-18) que contém a data. */
export function semanaSegundaADomingo(dataIso) {
  const wd = diaDaSemanaIso(dataIso);
  const offsetSegunda = wd === 0 ? -6 : 1 - wd;
  const inicio = somarDiasIso(dataIso, offsetSegunda);
  const fim = somarDiasIso(inicio, 6);
  return { inicio, fim };
}

const NOMES_DIA_SEXTA_QUINTA = Object.freeze(['Sex', 'Sáb', 'Dom', 'Seg', 'Ter', 'Qua', 'Qui']);

/**
 * Semana sexta a quinta-feira (RN-25) no fuso America/Sao_Paulo.
 * Sexta = início; quinta = fim. Sem toggle Seg–Dom.
 */
export function semanaSextaAQuinta(dataIso) {
  const wd = diaDaSemanaIso(dataIso);
  const offsetSexta = wd >= 5 ? 5 - wd : -(wd + 2);
  const inicio = somarDiasIso(dataIso, offsetSexta);
  const fim = somarDiasIso(inicio, 6);
  return { inicio, fim };
}

/** Os 7 dias civis da janela Sex–Qui, na ordem. */
export function diasDaSemanaSextaAQuinta(semana) {
  const inicio = semana?.inicio;
  return Array.from({ length: 7 }, (_, i) => ({
    iso: somarDiasIso(inicio, i),
    rotulo: NOMES_DIA_SEXTA_QUINTA[i],
    indice: i,
  }));
}

/**
 * Fatia o ciclo em semanas Sex–Qui consecutivas que cruzam [inicio, fim].
 * Não pula nem sobrepõe dias: cada dia civil cai em no máximo uma janela.
 */
export function semanasSextaAQuintaDoCiclo(ciclo) {
  if (!ciclo?.inicio || !ciclo?.fim) return [];
  const lista = [];
  let cursor = semanaSextaAQuinta(ciclo.inicio);
  while (cursor.inicio <= ciclo.fim) {
    if (cursor.fim >= ciclo.inicio) {
      lista.push({
        ...cursor,
        indice: lista.length,
        numero: lista.length + 1,
      });
    }
    cursor = { inicio: somarDiasIso(cursor.inicio, 7), fim: somarDiasIso(cursor.fim, 7) };
    if (lista.length > 12) break;
  }
  return lista;
}

/** Confere o fatiamento: fim da semana i + 1 dia = início da semana i+1. */
export function fatiamentoConsecutivo(semanas) {
  for (let i = 1; i < semanas.length; i += 1) {
    if (somarDiasIso(semanas[i - 1].fim, 1) !== semanas[i].inicio) return false;
    if (semanas[i].inicio <= semanas[i - 1].fim) return false;
  }
  return true;
}

/**
 * Semana já fechada (segunda a domingo). No domingo, fecha a semana de hoje;
 * nos outros dias, a última que terminou no domingo anterior.
 */
export function semanaFechada(hojeIso) {
  const atual = semanaSegundaADomingo(hojeIso);
  if (diaDaSemanaIso(hojeIso) === 0) return atual;
  return semanaSegundaADomingo(somarDiasIso(atual.inicio, -1));
}

/** Semanas (seg–dom) que cruzam o ciclo e já fecharam até `hojeIso`. Mais recente primeiro. */
export function semanasEncerradasDoCiclo(ciclo, hojeIso) {
  const fechada = semanaFechada(hojeIso);
  const lista = [];
  let cursor = semanaSegundaADomingo(ciclo.inicio);
  while (cursor.inicio <= ciclo.fim && cursor.fim <= fechada.fim) {
    if (cursor.fim >= ciclo.inicio) lista.push({ ...cursor });
    cursor = { inicio: somarDiasIso(cursor.inicio, 7), fim: somarDiasIso(cursor.fim, 7) };
  }
  return lista.reverse();
}

export function noIntervalo(dataIso, inicio, fim) {
  return dataIso >= inicio && dataIso <= fim;
}

/** Último dia civil do mês (28/29/30/31), fuso calendário AAAA-MM. */
export function ultimoDiaDoMes(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** RN-08 / US-11: mês calendário, do dia 1º ao último dia inclusive. */
export function periodoMesCalendario(year, month) {
  return {
    inicio: isoDePartes(year, month, 1),
    fim: isoDePartes(year, month, ultimoDiaDoMes(year, month)),
  };
}

export function chaveCiclo(ciclo) {
  return ciclo.inicio;
}

/** Data ISO mais antiga entre os lançamentos (ignora vazios). */
export function dataIsoMaisAntiga(lancamentos) {
  let min = null;
  for (const lanc of lancamentos || []) {
    const data = lanc?.data;
    if (!data) continue;
    if (min == null || data < min) min = data;
  }
  return min;
}

export function deslocarSemanaSextaAQuinta(semana, deltaSemanas) {
  const d = Number(deltaSemanas) * 7;
  return { inicio: somarDiasIso(semana.inicio, d), fim: somarDiasIso(semana.fim, d) };
}

/**
 * Primeira semana Sex–Qui navegável para trás: a que contém o lançamento mais antigo.
 * Sem lançamentos, a semana atual (não há histórico).
 */
export function semanaLimiteParaTras(lancamentos, hojeIso) {
  const atual = semanaSextaAQuinta(hojeIso);
  const antiga = dataIsoMaisAntiga(lancamentos);
  if (!antiga) return atual;
  const daAntiga = semanaSextaAQuinta(antiga);
  return daAntiga.inicio < atual.inicio ? daAntiga : atual;
}

/** Última semana Sex–Qui do ciclo atual (inclui a seguinte à atual, se ainda couber no ciclo). */
export function semanaMaximaNavegavel(hojeIso) {
  const ciclo = cicloDoSalario(hojeIso);
  const semanas = semanasSextaAQuintaDoCiclo(ciclo);
  if (semanas.length) return { inicio: semanas[semanas.length - 1].inicio, fim: semanas[semanas.length - 1].fim };
  const atual = semanaSextaAQuinta(hojeIso);
  return deslocarSemanaSextaAQuinta(atual, 1);
}

export function limitarSemanaNavegavel(semana, lancamentos, hojeIso) {
  const limite = semanaLimiteParaTras(lancamentos, hojeIso);
  const maxima = semanaMaximaNavegavel(hojeIso);
  let inicio = semana?.inicio || semanaSextaAQuinta(hojeIso).inicio;
  if (inicio < limite.inicio) inicio = limite.inicio;
  if (inicio > maxima.inicio) inicio = maxima.inicio;
  return semanaSextaAQuinta(inicio);
}

export function podeVoltarSemana(semana, limite) {
  return Boolean(semana?.inicio && limite?.inicio && semana.inicio > limite.inicio);
}

export function podeAvancarSemana(semana, maxima) {
  return Boolean(semana?.inicio && maxima?.inicio && semana.inicio < maxima.inicio);
}

/**
 * Semanas Sex–Qui consecutivas do limite (lançamento mais antigo) até o fim do ciclo atual.
 * Atravessa a fronteira do ciclo sem pular nem sobrepor dias.
 */
export function semanasNavegaveisSextaAQuinta(lancamentos, hojeIso) {
  const limite = semanaLimiteParaTras(lancamentos, hojeIso);
  const maxima = semanaMaximaNavegavel(hojeIso);
  const lista = [];
  let cursor = { inicio: limite.inicio, fim: limite.fim };
  while (cursor.inicio <= maxima.inicio) {
    lista.push({
      ...cursor,
      indice: lista.length,
      numero: lista.length + 1,
    });
    cursor = deslocarSemanaSextaAQuinta(cursor, 1);
    if (lista.length > 260) break;
  }
  return lista;
}

export function cicloAnterior(ciclo) {
  return cicloDoSalario(somarDiasIso(ciclo.inicio, -1));
}

export function cicloSeguinte(ciclo) {
  return cicloDoSalario(ciclo.proximoPagamento);
}

/** Ciclo do lançamento mais antigo; sem lançamentos, o ciclo atual. */
export function cicloLimiteParaTras(lancamentos, hojeIso) {
  const atual = cicloDoSalario(hojeIso);
  const antiga = dataIsoMaisAntiga(lancamentos);
  if (!antiga) return atual;
  const doAntigo = cicloDoSalario(antiga);
  return doAntigo.inicio < atual.inicio ? doAntigo : atual;
}

export function cicloEhAtual(ciclo, hojeIso) {
  return ciclo?.inicio === cicloDoSalario(hojeIso).inicio;
}

export function cicloEhFechado(ciclo, hojeIso) {
  return Boolean(ciclo?.fim && hojeIso > ciclo.fim);
}

export function limitarCicloNavegavel(ciclo, lancamentos, hojeIso) {
  const limite = cicloLimiteParaTras(lancamentos, hojeIso);
  const atual = cicloDoSalario(hojeIso);
  let escolhido = ciclo || atual;
  if (escolhido.inicio < limite.inicio) escolhido = limite;
  if (escolhido.inicio > atual.inicio) escolhido = atual;
  return escolhido;
}

export function podeVoltarCiclo(ciclo, limite) {
  return Boolean(ciclo?.inicio && limite?.inicio && ciclo.inicio > limite.inicio);
}

export function podeAvancarCiclo(ciclo, atual) {
  return Boolean(ciclo?.inicio && atual?.inicio && ciclo.inicio < atual.inicio);
}

export function formatarPeriodoBr(inicioIso, fimIso) {
  const fmt = (iso) => {
    const [y, m, d] = String(iso).split('-');
    return `${d}/${m}/${y}`;
  };
  return `De ${fmt(inicioIso)} a ${fmt(fimIso)}`;
}
