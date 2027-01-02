import { cicloDoSalario, isoDePartes, semanaSextaAQuinta } from './ciclo.js';

/** RN-17: maiúsculas, acentos, espaços extras e plural simples não diferenciam o item. */
export function normalizarNomeItem(nome) {
  const base = String(nome || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  if (!base) return '';
  return base
    .split(' ')
    .map((token) => (token.length > 3 && token.endsWith('s') ? token.slice(0, -1) : token))
    .join(' ');
}

export function chaveCanonico(nome, aliases = {}) {
  let atual = normalizarNomeItem(nome);
  const visto = new Set();
  while (aliases[atual] && !visto.has(atual)) {
    visto.add(atual);
    atual = aliases[atual];
  }
  return atual;
}

/**
 * RN-17: nome parecido (ex. "gatorade 500ml") só entra no mesmo grupo
 * depois que o Nilton associa a variação ao item.
 */
export function aliasesAposJuncao(aliases, nomeOrigem, nomeDestino) {
  const origem = chaveCanonico(nomeOrigem, aliases);
  const destino = chaveCanonico(nomeDestino, aliases);
  if (!origem || !destino || origem === destino) return { ...(aliases || {}) };
  const next = { ...(aliases || {}), [origem]: destino };
  for (const [chave, alvo] of Object.entries(next)) {
    if (alvo === origem) next[chave] = destino;
  }
  return next;
}

/**
 * Recorte da visão aberta: semana Sex–Qui selecionada, ciclo selecionado ou mês do período.
 * Sem `semana`/`ciclo`, usa a janela de `hojeIso`.
 */
export function periodoDaVisaoAberta(tipo, { hojeIso, year, month, semana, ciclo } = {}) {
  if (tipo === 'semana') {
    if (semana?.inicio && semana?.fim) return { inicio: semana.inicio, fim: semana.fim };
    return semanaSextaAQuinta(hojeIso);
  }
  if (tipo === 'ciclo') {
    const c = ciclo || cicloDoSalario(hojeIso);
    return { inicio: c.inicio, fim: c.fim };
  }
  const ancora = semana?.inicio || ciclo?.inicio || hojeIso;
  const partes = ancora ? String(ancora).split('-').map(Number) : [];
  const y = year ?? partes[0];
  const m = month ?? partes[1];
  const inicio = isoDePartes(y, m, 1);
  const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { inicio, fim: isoDePartes(y, m, ultimo) };
}

function noPeriodo(dataIso, inicio, fim) {
  return dataIso >= inicio && dataIso <= fim;
}

/**
 * Totais por item (RN-17/RN-18) nos lançamentos do período.
 * Só conta linhas de `itens`; gasto sem itens não entra.
 */
export function totaisPorItem(lancamentos, { inicio, fim, aliases = {} } = {}) {
  const mapa = new Map();
  for (const lancamento of lancamentos || []) {
    if (lancamento.tipo !== 'saida' || lancamento.pagamentoFatura) continue;
    if (inicio && fim && !noPeriodo(lancamento.data, inicio, fim)) continue;
    const itens = Array.isArray(lancamento.itens) ? lancamento.itens : [];
    for (const item of itens) {
      const chave = chaveCanonico(item.nome, aliases);
      if (!chave || !Number.isInteger(item.valor)) continue;
      let grupo = mapa.get(chave);
      if (!grupo) {
        grupo = { chave, nome: String(item.nome).trim(), totalCentavos: 0, compras: [] };
        mapa.set(chave, grupo);
      }
      grupo.totalCentavos += item.valor;
      grupo.compras.push({
        data: lancamento.data,
        nome: item.nome,
        valorCentavos: item.valor,
        lancamentoId: lancamento.id,
        descricao: lancamento.descricao || '',
      });
    }
  }
  return [...mapa.values()].sort(
    (a, b) => b.totalCentavos - a.totalCentavos || a.nome.localeCompare(b.nome, 'pt-BR'),
  );
}
