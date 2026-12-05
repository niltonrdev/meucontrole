import {
  CATEGORIA_IDS,
  CATEGORIAS,
  CONTA_IDS,
  CONTAS_PADRAO,
  FORMA_PAGAMENTO_IDS,
  FORMAS_PAGAMENTO,
  ORIGEM_ENTRADA_IDS,
  SITUACOES_ENTRADA,
  TIPOS_LANCAMENTO,
  criarLancamento,
  reaisParaCentavos,
  validarItensDoLancamento,
  validarLancamento,
} from './modelo.js';
import { criarEntradaReembolsoPrevista } from './reembolso.js';

export const CABECALHO_FINANCAS =
  'id;data;valor;tipo;categoria;forma_pagamento;conta;descricao;reembolso_a_receber;itens';

function chaveLookup(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

function mapaPorIdOuNome(lista, campoNome = 'nome') {
  const mapa = {};
  for (const item of lista) {
    mapa[chaveLookup(item.id)] = item.id;
    mapa[chaveLookup(item[campoNome])] = item.id;
  }
  return mapa;
}

const MAPA_TIPO = {
  saida: 'saida',
  saidas: 'saida',
  gasto: 'saida',
  gastos: 'saida',
  entrada: 'entrada',
  entradas: 'entrada',
  transferencia: 'transferencia',
  transferencias: 'transferencia',
  ajuste: 'ajuste',
  ajustes: 'ajuste',
};

const MAPA_CATEGORIA = mapaPorIdOuNome(CATEGORIAS);
const MAPA_CONTA = mapaPorIdOuNome(CONTAS_PADRAO);
const MAPA_FORMA = {
  ...mapaPorIdOuNome(FORMAS_PAGAMENTO),
  debito: 'debito_pix_bb',
  pix: 'debito_pix_bb',
  debito_pix: 'debito_pix_bb',
  credito: 'credito_mercado_pago',
};

function ehCabecalho(campos) {
  return chaveLookup(campos[0]) === 'id' && chaveLookup(campos[1] || '') === 'data';
}

/** Aceita 18,50 / 18.50 / 1.850,00. */
export function parseValorBr(texto) {
  const t = String(texto ?? '').trim();
  if (!t) throw new Error('valor vazio.');
  let n;
  if (t.includes(',') && t.includes('.')) {
    n = Number(t.replace(/\./g, '').replace(',', '.'));
  } else if (t.includes(',')) {
    n = Number(t.replace(',', '.'));
  } else {
    n = Number(t);
  }
  if (!Number.isFinite(n)) throw new Error(`valor inválido: ${texto}`);
  return reaisParaCentavos(n);
}

export function parseItensFinancas(texto) {
  const t = String(texto ?? '').trim();
  if (!t) return [];
  return t.split('|').map((parte) => {
    const idx = parte.lastIndexOf(':');
    if (idx < 0) throw new Error(`item sem valor: ${parte}`);
    const nome = parte.slice(0, idx).trim();
    const valor = parseValorBr(parte.slice(idx + 1));
    return { nome, valor };
  });
}

/**
 * RN-06 / PR-13: valor em reais (ex.: 60,00) até o total do gasto.
 * `nao` / vazio = sem reembolso. `sim` sozinho não basta — precisa do valor.
 */
export function parseReembolsoAReceber(texto, totalCentavos, tipo) {
  const k = chaveLookup(texto);
  if (!k || k === 'nao' || k === 'n' || k === 'false' || k === '0') {
    return { flag: false, centavos: 0 };
  }
  if (tipo !== 'saida') {
    throw new Error('reembolso_a_receber só se aplica a gasto.');
  }
  if (k === 'sim' || k === 's' || k === 'true' || k === '1') {
    throw new Error('informe o valor do reembolso a receber (até o total do gasto).');
  }
  const centavos = parseValorBr(texto);
  if (centavos <= 0) return { flag: false, centavos: 0 };
  if (centavos > totalCentavos) {
    throw new Error('o reembolso a receber não pode ser maior que o total do gasto.');
  }
  return { flag: true, centavos };
}

function resolverTipo(texto) {
  const id = MAPA_TIPO[chaveLookup(texto)];
  if (!id || !TIPOS_LANCAMENTO.includes(id)) throw new Error('tipo inválido (entrada, saida, transferencia ou ajuste).');
  return id;
}

function resolverConta(texto) {
  const id = MAPA_CONTA[chaveLookup(texto)];
  if (!id || !CONTA_IDS.includes(id)) throw new Error('conta inválida (bb, nubank-pj ou mercado-pago).');
  return id;
}

function resolverCategoria(texto, tipo) {
  const k = chaveLookup(texto);
  if (!k) {
    if (tipo === 'saida') throw new Error('informe a categoria (RN-11).');
    return 'outros';
  }
  const id = MAPA_CATEGORIA[k];
  if (!id || !CATEGORIA_IDS.includes(id)) throw new Error('categoria inválida (RN-11).');
  return id;
}

function resolverForma(texto, tipo) {
  const k = chaveLookup(texto);
  if (!k) {
    if (tipo === 'saida') throw new Error('informe a forma de pagamento (RN-11).');
    return '';
  }
  const id = MAPA_FORMA[k];
  if (!id || !FORMA_PAGAMENTO_IDS.includes(id)) {
    throw new Error('forma de pagamento inválida (débito/Pix BB ou crédito Mercado Pago).');
  }
  return id;
}

function contasDaColuna(texto) {
  const bruto = String(texto || '').trim();
  const partes = bruto.split(/\s*(?:>|->|→|\|)\s*/);
  if (partes.length === 2) {
    return { contaId: resolverConta(partes[0]), contaDestinoId: resolverConta(partes[1]) };
  }
  return { contaId: resolverConta(bruto) };
}

/**
 * Interpreta uma linha do formato Finanças (10 colunas; extras opcionais).
 * @returns {{ lancamento: object } | { erros: string[] }}
 */
export function parseLinhaFinancas(linha, numero = 1) {
  const erros = [];
  const campos = String(linha).split(';').map((c) => c.trim());
  if (campos.length < 9) {
    return { erros: [`linha ${numero}: faltam colunas (esperado ${CABECALHO_FINANCAS}).`] };
  }
  const [
    id,
    data,
    valorTexto,
    tipoTexto,
    categoriaTexto,
    formaTexto,
    contaTexto,
    descricao,
    reembolsoTexto,
    itensTexto = '',
    situacaoTexto = '',
    origemTexto = '',
    contaDestinoTexto = '',
  ] = campos;

  let valorCentavos;
  let tipo;
  let itens = [];
  let reembolsoAReceber = false;
  let reembolsoCentavos = 0;
  let contas = {};
  try {
    if (!id || id.length < 8) erros.push('id inválido (identificador único do Finanças, mínimo 8 caracteres).');
    tipo = resolverTipo(tipoTexto);
    valorCentavos = parseValorBr(valorTexto);
    const reemb = parseReembolsoAReceber(reembolsoTexto, valorCentavos, tipo);
    reembolsoAReceber = reemb.flag;
    reembolsoCentavos = reemb.centavos;
    itens = parseItensFinancas(itensTexto);
    contas = contasDaColuna(contaTexto);
    if (contaDestinoTexto) contas.contaDestinoId = resolverConta(contaDestinoTexto);
  } catch (erro) {
    erros.push(erro.message || String(erro));
  }

  if (erros.length) return { erros: erros.map((e) => `linha ${numero}: ${e}`) };

  const erroItens = validarItensDoLancamento(itens.length ? itens : undefined, valorCentavos);
  if (erroItens) return { erros: [`linha ${numero}: ${erroItens}`] };

  let categoria;
  let formaPagamento;
  try {
    categoria = resolverCategoria(categoriaTexto, tipo);
    formaPagamento = resolverForma(formaTexto, tipo);
  } catch (erro) {
    return { erros: [`linha ${numero}: ${erro.message || erro}`] };
  }

  const camposLanc = {
    id,
    tipo,
    data,
    valorCentavos,
    contaId: contas.contaId,
    categoria,
    formaPagamento,
    descricao: descricao || tipo,
    reembolsoAReceber,
  };
  if (itens.length) camposLanc.itens = itens;
  if (tipo === 'entrada') {
    camposLanc.situacao = SITUACOES_ENTRADA.includes(chaveLookup(situacaoTexto))
      ? chaveLookup(situacaoTexto)
      : 'recebida';
    const origem = chaveLookup(origemTexto);
    camposLanc.origemEntrada = ORIGEM_ENTRADA_IDS.includes(origem) ? origem : 'servico';
  }
  if (tipo === 'transferencia') {
    if (!contas.contaDestinoId) {
      return { erros: [`linha ${numero}: transferência precisa da conta de destino (ex.: nubank-pj>mercado-pago).`] };
    }
    camposLanc.contaDestinoId = contas.contaDestinoId;
  }

  try {
    const lancamento = criarLancamento(camposLanc);
    const erro = validarLancamento(lancamento);
    if (erro) return { erros: [`linha ${numero}: ${erro}`] };
    const extras = [];
    if (tipo === 'saida' && reembolsoCentavos > 0 && !lancamento.pagamentoFatura) {
      extras.push(
        criarEntradaReembolsoPrevista({
          saida: lancamento,
          valorAReceberCentavos: reembolsoCentavos,
          contaId: 'bb',
        }),
      );
    }
    return extras.length ? { lancamento, extras } : { lancamento };
  } catch (erro) {
    return { erros: [`linha ${numero}: ${erro.message || erro}`] };
  }
}

/**
 * Prévia da importação: valida cada linha e marca ids já existentes (RN-12, idempotência).
 */
export function previewImportacao(texto, idsExistentes = []) {
  const existentes = new Set(idsExistentes);
  const vistos = new Set();
  const linhas = [];
  const raw = String(texto || '').replace(/^\uFEFF/, '');
  const partes = raw.split(/\r?\n/);
  let numero = 0;
  for (const bruto of partes) {
    const linha = bruto.trim();
    if (!linha || linha.startsWith('#')) continue;
    numero += 1;
    const campos = linha.split(';').map((c) => c.trim());
    if (numero === 1 && ehCabecalho(campos)) {
      numero -= 1;
      continue;
    }
    const parsed = parseLinhaFinancas(linha, numero);
    if (parsed.erros) {
      linhas.push({ numero, bruto: linha, status: 'erro', erros: parsed.erros, lancamento: null, extras: [] });
      continue;
    }
    const extrasNovos = [];
    for (const extra of parsed.extras || []) {
      if (existentes.has(extra.id) || vistos.has(extra.id)) continue;
      vistos.add(extra.id);
      extrasNovos.push(extra);
    }
    const id = parsed.lancamento.id;
    if (existentes.has(id) || vistos.has(id)) {
      const motivo = existentes.has(id)
        ? 'já existe (mesmo id); será ignorado'
        : 'id repetido neste arquivo; será ignorado';
      linhas.push({
        numero,
        bruto: linha,
        status: 'ignorado',
        erros: [motivo],
        lancamento: parsed.lancamento,
        extras: extrasNovos,
      });
      continue;
    }
    vistos.add(id);
    linhas.push({
      numero,
      bruto: linha,
      status: 'ok',
      erros: [],
      lancamento: parsed.lancamento,
      extras: extrasNovos,
    });
  }
  const novos = lancamentosParaGravar({ linhas });
  return {
    linhas,
    novos,
    qtdOk: novos.length,
    qtdErro: linhas.filter((l) => l.status === 'erro').length,
    qtdIgnorado: linhas.filter((l) => l.status === 'ignorado').length,
  };
}

/** Só os lançamentos novos e válidos; reenvio com o mesmo id não entra. */
export function lancamentosParaGravar(preview) {
  const lista = [];
  for (const linha of preview?.linhas || []) {
    if (linha.status === 'ok' && linha.lancamento) lista.push(linha.lancamento);
    for (const extra of linha.extras || []) lista.push(extra);
  }
  return lista;
}
