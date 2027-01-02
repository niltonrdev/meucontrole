import { CATEGORIAS, reaisParaCentavos } from './modelo.js';
import { valorGastoNiltonCentavos } from './reembolso.js';
import {
  formatarReaisDeCentavos,
  saldoTotalCentavos,
  totaisDoPeriodo,
  valorReservadoFatura,
} from './saldo.js';
import {
  cicloDoSalario,
  diasAte,
  diasDaSemanaSextaAQuinta,
  noIntervalo,
  partesDeIso,
  periodoMesCalendario,
  semanaSextaAQuinta,
  semanasSextaAQuintaDoCiclo,
} from './ciclo.js';
import { chaveMes } from './fuso.js';
import { chaveCanonico, normalizarNomeItem } from './itens.js';
import { fixosAPagarNoCicloCentavos } from './indicadores.js';
import { entraNosTotaisAPagar, rotuloParcela } from './parcelas.js';

export const SEM_CATEGORIA_ID = 'sem_categoria';
export const SEM_CATEGORIA_NOME = 'Sem categoria';

export function chaveCategoriaNativa(lancamento) {
  const cat = lancamento?.categoria;
  if (cat == null || cat === '') return SEM_CATEGORIA_ID;
  return String(cat);
}

export function nomeCategoriaNativa(chave) {
  if (!chave || chave === SEM_CATEGORIA_ID) return SEM_CATEGORIA_NOME;
  return CATEGORIAS.find((c) => c.id === chave)?.nome || String(chave);
}

export function ehGastoVariavel(lancamento) {
  return Boolean(lancamento) && lancamento.tipo === 'saida' && !lancamento.pagamentoFatura;
}

function lancamentosAte(lancamentos, dataIso) {
  return (lancamentos || []).filter((l) => l.data <= dataIso);
}

export function gastosVariaveisNoPeriodo(lancamentos, inicio, fim) {
  return (lancamentos || []).filter(
    (l) => ehGastoVariavel(l) && noIntervalo(l.data, inicio, fim),
  );
}

export function valorLancamentoCentavos(lancamento, todos = []) {
  if (!ehGastoVariavel(lancamento)) return 0;
  return valorGastoNiltonCentavos(lancamento, todos);
}

/** Meta da semana: disponível por dia × 7, com saldo até o fim da janela (centavos inteiros). */
export function metaDaSemanaCentavos({ lancamentos, gastosPorMes, dataRefIso }) {
  const ate = lancamentosAte(lancamentos, dataRefIso);
  const ciclo = cicloDoSalario(dataRefIso);
  const saldoCentavos = saldoTotalCentavos(ate);
  const reservadoFaturaCentavos = valorReservadoFatura(ate);
  const fixosPendentesCentavos = fixosAPagarNoCicloCentavos(gastosPorMes, ciclo);
  const diasAtePagamento = Math.max(0, diasAte(dataRefIso, ciclo.proximoPagamento));
  const numerador = saldoCentavos - fixosPendentesCentavos - reservadoFaturaCentavos;
  const disponivelPorDiaCentavos =
    diasAtePagamento > 0 ? Math.round(numerador / diasAtePagamento) : numerador;
  return disponivelPorDiaCentavos * 7;
}

export function kpisSemanaDetalhada({ lancamentos, gastosPorMes, semana }) {
  const gastos = gastosVariaveisNoPeriodo(lancamentos, semana.inicio, semana.fim);
  const totalCentavos = gastos.reduce((acc, l) => acc + valorLancamentoCentavos(l, lancamentos), 0);
  const qtdLancamentos = gastos.length;
  const mediaPorDiaCentavos = Math.round(totalCentavos / 7);
  const metaCentavos = metaDaSemanaCentavos({
    lancamentos,
    gastosPorMes,
    dataRefIso: semana.fim,
  });
  return {
    totalCentavos,
    metaCentavos,
    qtdLancamentos,
    mediaPorDiaCentavos,
    acimaDaMeta: totalCentavos > metaCentavos,
    diferencaMetaCentavos: totalCentavos - metaCentavos,
  };
}

/**
 * Grade Categoria nativa × 7 dias (Sex–Qui) + total da semana.
 * RN-27: soma dos totais por dia = soma dos totais por categoria = total da semana.
 */
export function gradeSemanal({ lancamentos, semana }) {
  const dias = diasDaSemanaSextaAQuinta(semana);
  const gastos = gastosVariaveisNoPeriodo(lancamentos, semana.inicio, semana.fim);
  const totaisPorDia = dias.map(() => 0);
  const porCategoria = new Map();

  const garantirLinha = (chave) => {
    if (!porCategoria.has(chave)) {
      porCategoria.set(chave, {
        id: chave,
        nome: nomeCategoriaNativa(chave),
        porDia: dias.map(() => 0),
        totalCentavos: 0,
      });
    }
    return porCategoria.get(chave);
  };

  for (const lanc of gastos) {
    const chave = chaveCategoriaNativa(lanc);
    const linha = garantirLinha(chave);
    const indice = dias.findIndex((d) => d.iso === lanc.data);
    if (indice < 0) continue;
    const valor = valorLancamentoCentavos(lanc, lancamentos);
    linha.porDia[indice] += valor;
    linha.totalCentavos += valor;
    totaisPorDia[indice] += valor;
  }

  const linhas = [...porCategoria.values()].sort((a, b) => {
    if (a.id === SEM_CATEGORIA_ID) return 1;
    if (b.id === SEM_CATEGORIA_ID) return -1;
    return b.totalCentavos - a.totalCentavos || a.nome.localeCompare(b.nome, 'pt-BR');
  });

  const totalSemanaCentavos = totaisPorDia.reduce((acc, n) => acc + n, 0);
  const somaLinhas = linhas.reduce((acc, l) => acc + l.totalCentavos, 0);
  return {
    dias,
    linhas,
    totaisPorDia,
    totalSemanaCentavos,
    invarianteOk: somaLinhas === totalSemanaCentavos,
  };
}

export function diarioDaSemana({ lancamentos, semana }) {
  const dias = diasDaSemanaSextaAQuinta(semana);
  return dias.map((dia) => {
    const itens = (lancamentos || [])
      .filter((l) => ehGastoVariavel(l) && l.data === dia.iso)
      .map((l) => ({
        id: l.id,
        data: l.data,
        descricao: l.descricao || '',
        categoriaId: chaveCategoriaNativa(l),
        categoriaNome: nomeCategoriaNativa(chaveCategoriaNativa(l)),
        contaId: l.contaId,
        formaPagamento: l.formaPagamento || '',
        valorCentavos: valorLancamentoCentavos(l, lancamentos),
        itens: Array.isArray(l.itens) ? l.itens : [],
      }))
      .sort((a, b) => a.descricao.localeCompare(b.descricao, 'pt-BR') || a.id.localeCompare(b.id));
    const totalCentavos = itens.reduce((acc, i) => acc + i.valorCentavos, 0);
    return { ...dia, lancamentos: itens, totalCentavos };
  });
}

export function mesDoPeriodoSelecionado({ semana, ciclo, year, month, hojeIso } = {}) {
  if (Number.isInteger(year) && Number.isInteger(month)) return { year, month };
  const ancora = semana?.inicio || ciclo?.inicio || hojeIso;
  const partes = partesDeIso(ancora);
  return { year: partes.year, month: partes.month };
}

export function periodoDoRecorte(tipo, { semana, ciclo, year, month, hojeIso } = {}) {
  if (tipo === 'ciclo') {
    const c = ciclo || cicloDoSalario(hojeIso);
    return { inicio: c.inicio, fim: c.fim };
  }
  if (tipo === 'mes') {
    const mes = mesDoPeriodoSelecionado({ semana, ciclo, year, month, hojeIso });
    return periodoMesCalendario(mes.year, mes.month);
  }
  const s = semana || semanaSextaAQuinta(hojeIso);
  return { inicio: s.inicio, fim: s.fim };
}

function bateItem(lancamento, itemChave, aliases) {
  if (!itemChave) return true;
  const itens = Array.isArray(lancamento.itens) ? lancamento.itens : [];
  if (itens.length) {
    return itens.some((item) => chaveCanonico(item.nome, aliases) === itemChave);
  }
  return chaveCanonico(lancamento.descricao, aliases) === itemChave;
}

export function chipsSubitens(lancamentosFiltrados, aliases = {}) {
  const mapa = new Map();
  for (const lanc of lancamentosFiltrados) {
    const itens = Array.isArray(lanc.itens) ? lanc.itens : [];
    if (itens.length) {
      for (const item of itens) {
        const chave = chaveCanonico(item.nome, aliases);
        if (!chave) continue;
        const atual = mapa.get(chave) || { chave, nome: String(item.nome).trim(), totalCentavos: 0 };
        atual.totalCentavos += Number.isInteger(item.valor) ? item.valor : 0;
        mapa.set(chave, atual);
      }
    } else {
      const chave = chaveCanonico(lanc.descricao, aliases);
      if (!chave) continue;
      const atual = mapa.get(chave) || {
        chave,
        nome: String(lanc.descricao || '').trim(),
        totalCentavos: 0,
      };
      atual.totalCentavos += valorLancamentoCentavos(lanc, lancamentosFiltrados);
      mapa.set(chave, atual);
    }
  }
  return [...mapa.values()].sort(
    (a, b) => b.totalCentavos - a.totalCentavos || a.nome.localeCompare(b.nome, 'pt-BR'),
  );
}

/**
 * Drill-down por categoria nativa e/ou produto (RN-17). Recortes: semana | ciclo | mês.
 * Transferências internas ficam de fora (RN-31).
 */
export function drilldown({
  lancamentos,
  tipoRecorte = 'semana',
  semana,
  ciclo,
  year,
  month,
  hojeIso,
  categoriaId,
  itemChave,
  aliases = {},
}) {
  const periodo = periodoDoRecorte(tipoRecorte, { semana, ciclo, year, month, hojeIso });
  const noPeriodo = gastosVariaveisNoPeriodo(lancamentos, periodo.inicio, periodo.fim);
  const filtrados = noPeriodo.filter((l) => {
    if (categoriaId && chaveCategoriaNativa(l) !== categoriaId) return false;
    if (itemChave && !bateItem(l, itemChave, aliases)) return false;
    return true;
  });
  const totalCentavos = filtrados.reduce((acc, l) => acc + valorLancamentoCentavos(l, lancamentos), 0);
  const quantidade = filtrados.length;
  const dias = Math.max(1, diasAte(periodo.inicio, periodo.fim) + 1);
  const mediaCentavos = Math.round(totalCentavos / dias);
  const lista = filtrados
    .slice()
    .sort((a, b) => String(a.data).localeCompare(String(b.data)) || a.id.localeCompare(b.id))
    .map((l) => ({
      id: l.id,
      data: l.data,
      descricao: l.descricao || '',
      formaPagamento: l.formaPagamento || '',
      contaId: l.contaId,
      valorCentavos: valorLancamentoCentavos(l, lancamentos),
      categoriaId: chaveCategoriaNativa(l),
    }));
  return {
    periodo,
    tipoRecorte,
    totalCentavos,
    quantidade,
    mediaCentavos,
    subitens: categoriaId && !itemChave ? chipsSubitens(filtrados, aliases) : [],
    lancamentos: lista,
  };
}

function valorFixoCentavos(gasto) {
  const reais = gasto.dividido ? Number(gasto.valor) / 2 : Number(gasto.valor);
  return reaisParaCentavos(reais);
}

/**
 * US-20: entradas, fixas, variáveis por semana Sex–Qui (categorias nativas)
 * e parcelas/faturas do mês, sem transferências e sem dupla contagem.
 */
export function resumoConsolidado({ lancamentos, gastosPorMes, ciclo, year, month }) {
  const noCiclo = (lancamentos || []).filter((l) => noIntervalo(l.data, ciclo.inicio, ciclo.fim));
  const totais = totaisDoPeriodo(
    noCiclo.filter((l) => l.tipo !== 'transferencia'),
    lancamentos,
  );
  const chave = chaveMes(year, month);
  const fixos = (gastosPorMes?.[chave] || []).filter(entraNosTotaisAPagar);
  const fixas = fixos.filter((g) => !Number.isInteger(g.parcelaAtual));
  const parcelas = fixos.filter((g) => Number.isInteger(g.parcelaAtual));
  const fixasCentavos = fixas.reduce((acc, g) => acc + valorFixoCentavos(g), 0);

  const semanas = semanasSextaAQuintaDoCiclo(ciclo);
  const variaveisPorSemana = semanas.map((semana) => {
    const grade = gradeSemanal({ lancamentos, semana });
    return {
      numero: semana.numero,
      inicio: semana.inicio,
      fim: semana.fim,
      totalCentavos: grade.totalSemanaCentavos,
      categorias: grade.linhas.map((l) => ({
        id: l.id,
        nome: l.nome,
        centavos: l.totalCentavos,
      })),
    };
  });
  const variaveisCentavos = variaveisPorSemana.reduce((acc, s) => acc + s.totalCentavos, 0);

  const periodoMes = periodoMesCalendario(year, month);
  const faturasLanc = (lancamentos || []).filter(
    (l) =>
      l.tipo === 'saida' &&
      l.pagamentoFatura &&
      noIntervalo(l.data, periodoMes.inicio, periodoMes.fim),
  );
  const parcelasFaturas = [
    ...parcelas.map((g) => ({
      origem: 'fixo',
      descricao: g.descricao || '',
      parcela: rotuloParcela(g),
      cartao: g.cartao || g.titular || '',
      titular: g.titular || '',
      centavos: valorFixoCentavos(g),
    })),
    ...faturasLanc.map((l) => ({
      origem: 'lancamento',
      descricao: l.descricao || 'Pagamento de fatura',
      parcela: '',
      cartao: l.contaId || '',
      titular: '',
      centavos: l.valorCentavos,
    })),
  ];
  const parcelasFaturasCentavos = parcelasFaturas.reduce((acc, p) => acc + p.centavos, 0);

  return {
    entradasCentavos: totais.entradasCentavos,
    fixasCentavos,
    variaveisCentavos,
    variaveisPorSemana,
    parcelasFaturasCentavos,
    parcelasFaturas,
  };
}

export function formatarDataDiaMes(iso) {
  const [, m, d] = String(iso).split('-');
  return `${d}/${m}`;
}

export { formatarReaisDeCentavos, normalizarNomeItem };
