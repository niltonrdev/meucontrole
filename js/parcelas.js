import { chavesDeMesNoDocumento } from './modelo.js';
import { partesDeIso, ultimaQuintaDoMes } from './ciclo.js';
import { chaveMes, somarMeses } from './fuso.js';

export function validarParcela(atual, total) {
  if (!Number.isInteger(atual) || !Number.isInteger(total)) {
    return 'parcela atual e total devem ser inteiros.';
  }
  if (atual < 1 || atual > total) {
    return 'informe valores válidos (1 ≤ atual ≤ total).';
  }
  return null;
}

/**
 * RN-22: fração atual/total no final da descrição, inteiros, 1 ≤ atual ≤ total e total ≥ 2.
 * Fração no meio do texto ou 3/2 inválido não converte.
 */
export function analisarDescricaoParcela(descricao) {
  const texto = String(descricao || '').trim();
  const m = texto.match(/^(.*)\s+(\d+)\/(\d+)$/);
  if (!m) {
    return {
      convertivel: false,
      ambigua: /\d+\s*\/\s*\d+/.test(texto),
      descricao: texto,
    };
  }
  const nome = m[1].trim();
  const atual = Number(m[2]);
  const total = Number(m[3]);
  if (/\d+\s*\/\s*\d+/.test(nome)) {
    return { convertivel: false, ambigua: true, descricao: texto };
  }
  if (!Number.isInteger(atual) || !Number.isInteger(total) || total < 2 || atual < 1 || atual > total) {
    return { convertivel: false, ambigua: true, descricao: texto };
  }
  return {
    convertivel: true,
    ambigua: false,
    descricao: texto,
    descricaoLimpa: nome,
    parcelaAtual: atual,
    parcelaTotal: total,
  };
}

export function sugerirMigracaoParcelas(gastos) {
  return (gastos || []).map((gasto, index) => ({
    index,
    gasto,
    analise: analisarDescricaoParcela(gasto.descricao),
    jaConvertido: Number.isInteger(gasto.parcelaAtual) && Number.isInteger(gasto.parcelaTotal),
  }));
}

export function aplicarMigracaoConfirmada(gasto, analise, cicloAtualId) {
  const ciclos = Array.isArray(gasto.ciclosAvancados) ? [...gasto.ciclosAvancados] : [];
  if (cicloAtualId && !ciclos.includes(cicloAtualId)) ciclos.push(cicloAtualId);
  return {
    ...gasto,
    descricao: analise.descricaoLimpa,
    parcelaAtual: analise.parcelaAtual,
    parcelaTotal: analise.parcelaTotal,
    cicloDaParcela: cicloAtualId || gasto.cicloDaParcela,
    ciclosAvancados: ciclos,
  };
}

/** Ciclo cuja abertura corresponde ao salário (última quinta do mês da data da entrada). */
export function cicloIdDoSalario(dataIso) {
  const { year, month } = partesDeIso(dataIso);
  return ultimaQuintaDoMes(year, month);
}

export function proximoInicioDeCiclo(cicloInicioId) {
  const { year, month } = partesDeIso(cicloInicioId);
  const seguinte = somarMeses(year, month, 1);
  return ultimaQuintaDoMes(seguinte.year, seguinte.month);
}

export function iniciosDeCicloApos(ultimoCicloId, cicloAlvoId) {
  if (!cicloAlvoId) return [];
  if (!ultimoCicloId) return [cicloAlvoId];
  if (cicloAlvoId <= ultimoCicloId) return [];
  const starts = [];
  let cursor = ultimoCicloId;
  while (cursor < cicloAlvoId) {
    const proximo = proximoInicioDeCiclo(cursor);
    if (proximo <= cursor) break;
    starts.push(proximo);
    cursor = proximo;
    if (starts.length > 48) break;
  }
  return starts.filter((id) => id <= cicloAlvoId);
}

function aplicarUmPasso(gasto, cicloId) {
  const g = {
    ...gasto,
    ciclosAvancados: [...(gasto.ciclosAvancados || [])],
  };
  if (g.ciclosAvancados.includes(cicloId)) return g;
  g.ciclosAvancados.push(cicloId);
  g.cicloDaParcela = cicloId;

  if (g.status === 'removido') return g;

  if (g.status === 'quitado') {
    g.status = 'removido';
    g.removidoAposCiclo = cicloId;
    return g;
  }

  const atual = Number(g.parcelaAtual);
  const total = Number(g.parcelaTotal);
  if (!Number.isInteger(atual) || !Number.isInteger(total)) return g;

  if (atual < total) {
    g.parcelaAtual = atual + 1;
    g.status = 'pendente';
    return g;
  }

  g.status = 'quitado';
  g.quitadoNoCiclo = cicloId;
  return g;
}

export function avancarParcelaDeUmGasto(gasto, cicloId) {
  if (!gasto || !Number.isInteger(gasto.parcelaAtual) || !Number.isInteger(gasto.parcelaTotal)) {
    return gasto;
  }
  const ultimo = gasto.cicloDaParcela || null;
  if ((gasto.ciclosAvancados || []).includes(cicloId)) return gasto;
  const passos = iniciosDeCicloApos(ultimo, cicloId);
  let atual = gasto;
  for (const id of passos) {
    atual = aplicarUmPasso(atual, id);
  }
  return atual;
}

/**
 * Avança parcelas nos meses a partir do ciclo (não reescreve histórico anterior).
 * Cópia mensal não chama isto.
 */
export function avancarParcelasNoDocumento(dados, cicloId) {
  const saida = { ...dados };
  const { year, month } = partesDeIso(cicloId);
  const chaveMinima = chaveMes(year, month);
  const meses = chavesDeMesNoDocumento(saida).sort();
  let algum = false;

  const mesesAlvo = meses.filter((chave) => chave >= chaveMinima);
  if (mesesAlvo.length === 0 && meses.length > 0) {
    mesesAlvo.push(meses[meses.length - 1]);
  }

  for (const chave of mesesAlvo) {
    const lista = Array.isArray(saida[chave]) ? saida[chave].map((g) => ({ ...g })) : [];
    saida[chave] = lista.map((gasto) => {
      const proximo = avancarParcelaDeUmGasto(gasto, cicloId);
      if (proximo !== gasto) algum = true;
      return proximo;
    });
  }
  return { dados: saida, alterou: algum };
}

export function rotuloParcela(gasto) {
  if (!Number.isInteger(gasto?.parcelaAtual) || !Number.isInteger(gasto?.parcelaTotal)) return '';
  return `${gasto.parcelaAtual}/${gasto.parcelaTotal}`;
}

export function entraNosTotaisAPagar(gasto) {
  return gasto && gasto.status !== 'quitado' && gasto.status !== 'removido';
}
