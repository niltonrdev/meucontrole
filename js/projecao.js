import { chavesDeMesNoDocumento } from './modelo.js';
import { chaveMes, somarMeses } from './fuso.js';
import { entraNosTotaisAPagar } from './parcelas.js';

function partesDeChaveMes(chave) {
  const [year, month] = String(chave).split('-').map(Number);
  return { year, month };
}

function deltaMeses(deChave, ateChave) {
  const a = partesDeChaveMes(deChave);
  const b = partesDeChaveMes(ateChave);
  return b.year * 12 + (b.month - 1) - (a.year * 12 + (a.month - 1));
}

function chaveDedupe(gasto) {
  const nome = String(gasto?.descricao || '')
    .trim()
    .toLowerCase();
  const total = Number.isInteger(gasto?.parcelaTotal) ? gasto.parcelaTotal : 0;
  const cartao = String(gasto?.cartao || gasto?.titular || '')
    .trim()
    .toLowerCase();
  return `${nome}|${total}|${cartao}`;
}

function chaveOrigemMaisRecente(gastosPorMes, chaveAlvo) {
  return chavesDeMesNoDocumento(gastosPorMes)
    .filter((chave) => chave < chaveAlvo)
    .sort()
    .reverse()
    .find((chave) => {
      const lista = gastosPorMes[chave];
      return Array.isArray(lista) && lista.some(entraNosTotaisAPagar);
    });
}

function projetarUm(gasto, passos) {
  if (!entraNosTotaisAPagar(gasto)) return null;
  const copia = {
    ...gasto,
    status: gasto.status === 'pago' ? 'pendente' : gasto.status,
  };
  if (Number.isInteger(gasto.parcelaAtual) && Number.isInteger(gasto.parcelaTotal)) {
    const proxima = gasto.parcelaAtual + passos;
    if (proxima > gasto.parcelaTotal) return null;
    copia.parcelaAtual = proxima;
    copia.status = 'pendente';
  }
  return copia;
}

/**
 * US-21: projeta fixos recorrentes e parcelas X/Y para um mês futuro,
 * sem duplicar o que já está gravado (manual ou importado) nesse mês.
 */
export function projetarGastosDoMes(gastosPorMes, chaveAlvo) {
  const existentes = Array.isArray(gastosPorMes?.[chaveAlvo]) ? gastosPorMes[chaveAlvo] : [];
  const origemChave = chaveOrigemMaisRecente(gastosPorMes, chaveAlvo);
  if (!origemChave) {
    return { gastos: existentes.slice(), projetado: false, origemChave: null };
  }
  const passos = deltaMeses(origemChave, chaveAlvo);
  if (passos <= 0) {
    return { gastos: existentes.slice(), projetado: false, origemChave };
  }
  const origem = (gastosPorMes[origemChave] || []).filter(entraNosTotaisAPagar);
  const jaTem = new Set(existentes.filter(entraNosTotaisAPagar).map(chaveDedupe));
  const projetados = [];
  for (const gasto of origem) {
    const proximo = projetarUm(gasto, passos);
    if (!proximo) continue;
    const chave = chaveDedupe(proximo);
    if (jaTem.has(chave)) continue;
    jaTem.add(chave);
    projetados.push(proximo);
  }
  if (existentes.length > 0) {
    return {
      gastos: existentes.concat(projetados),
      projetado: projetados.length > 0,
      origemChave,
      soProjecao: false,
    };
  }
  return { gastos: projetados, projetado: true, origemChave, soProjecao: true };
}

/** Lista para a tela: mês já gravado (não vazio) ou projeção de mês futuro. */
export function gastosDoMesComProjecao(gastosPorMes, chaveAlvo) {
  const existentes = Array.isArray(gastosPorMes?.[chaveAlvo]) ? gastosPorMes[chaveAlvo] : [];
  const temGravado = existentes.some(entraNosTotaisAPagar);
  if (temGravado) {
    return { gastos: existentes, projetado: false, origemChave: null, soProjecao: false };
  }
  return projetarGastosDoMes(gastosPorMes, chaveAlvo);
}

export function chaveMesFuturo(year, month) {
  return chaveMes(year, month);
}

export { somarMeses, chaveDedupe };
