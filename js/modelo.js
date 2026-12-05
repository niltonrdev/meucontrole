import { ehChaveMes } from './fuso.js';

/** Versão do esquema gravada no documento do usuário (campos novos, opcionais). */
export const SCHEMA_VERSION = 1;

/** RN-01: tipos de lançamento. */
export const TIPOS_LANCAMENTO = Object.freeze(['entrada', 'saida', 'transferencia', 'ajuste']);

export const CATEGORIAS = Object.freeze([
  { id: 'comida_fora', nome: 'Comida fora' },
  { id: 'mercado', nome: 'Mercado' },
  { id: 'transporte', nome: 'Transporte' },
  { id: 'lazer', nome: 'Lazer' },
  { id: 'outros', nome: 'Outros' },
]);

export const CATEGORIA_IDS = Object.freeze(CATEGORIAS.map((c) => c.id));

/** Contas previstas para PRs seguintes (não há tela de lançamento neste PR). */
export const CONTAS_PADRAO = Object.freeze([
  { id: 'bb', nome: 'BB' },
  { id: 'nubank-pj', nome: 'Nubank PJ' },
  { id: 'mercado-pago', nome: 'Mercado Pago' },
]);

export const CONTA_IDS = Object.freeze(CONTAS_PADRAO.map((c) => c.id));

/** RN-07: só a entrada recebida entra no saldo atual. */
export const SITUACOES_ENTRADA = Object.freeze(['prevista', 'recebida']);

export const ORIGENS_ENTRADA = Object.freeze([
  { id: 'salario', nome: 'Salário' },
  { id: 'esposa', nome: 'Parte da esposa' },
  { id: 'servico', nome: 'Serviço avulso' },
  { id: 'reembolso', nome: 'Reembolso' },
]);

export const ORIGEM_ENTRADA_IDS = Object.freeze(ORIGENS_ENTRADA.map((o) => o.id));

export const FORMAS_PAGAMENTO = Object.freeze([
  { id: 'debito_pix_bb', nome: 'Débito/Pix BB' },
  { id: 'credito_mercado_pago', nome: 'Crédito Mercado Pago' },
]);

export const FORMA_PAGAMENTO_IDS = Object.freeze(FORMAS_PAGAMENTO.map((f) => f.id));

/**
 * Lançamentos NÃO ficam no documento users/{uid}.
 * O botão "Salvar Alterações" faz setDoc do documento inteiro (sem merge).
 * Uma subcoleção users/{uid}/lancamentos/{id} não é apagada por esse save.
 */
export const COLECAO_USUARIOS = 'users';
export const SUBCOLECAO_LANCAMENTOS = 'lancamentos';

function gerarId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  throw new Error('crypto.randomUUID não está disponível neste ambiente.');
}

/** RNF-03: valor monetário dos lançamentos em centavos inteiros. */
export function reaisParaCentavos(reais) {
  const n = Number(reais);
  if (!Number.isFinite(n)) {
    throw new TypeError('Valor em reais inválido.');
  }
  return Math.round(n * 100);
}

export function centavosParaReais(centavos) {
  if (!Number.isInteger(centavos)) {
    throw new TypeError('Centavos devem ser um inteiro.');
  }
  return centavos / 100;
}

/**
 * Monta um lançamento novo. Não grava no Firestore (sem tela neste PR).
 * @param {object} campos
 */
export function criarLancamento(campos = {}) {
  const tipo = campos.tipo;
  const categoria = campos.categoria || (tipo === 'entrada' || tipo === 'transferencia' || tipo === 'ajuste' ? 'outros' : campos.categoria);
  const valorCentavos = campos.valorCentavos;
  const itens = Array.isArray(campos.itens)
    ? campos.itens.map((item) => ({
        nome: String(item.nome ?? ''),
        valor: Number.isInteger(item.valor) ? item.valor : reaisParaCentavos(item.valor),
      }))
    : [];

  const lancamento = {
    id: campos.id || gerarId(),
    tipo,
    data: campos.data,
    valorCentavos,
    contaId: campos.contaId,
    categoria,
    formaPagamento: campos.formaPagamento ?? '',
    descricao: campos.descricao ?? '',
    reembolsoAReceber: Boolean(campos.reembolsoAReceber),
  };

  if (tipo === 'entrada') {
    lancamento.situacao = campos.situacao;
    lancamento.origemEntrada = campos.origemEntrada;
  }
  if (tipo === 'transferencia' && campos.contaDestinoId) {
    lancamento.contaDestinoId = campos.contaDestinoId;
  }
  if (campos.pagamentoFatura) {
    lancamento.pagamentoFatura = true;
  }

  if (itens.length > 0) {
    lancamento.itens = itens;
  }

  const erro = validarLancamento(lancamento);
  if (erro) {
    throw new Error(erro);
  }
  return lancamento;
}

export function validarLancamento(lancamento) {
  if (!lancamento || typeof lancamento !== 'object') return 'Lançamento inválido.';
  if (typeof lancamento.id !== 'string' || lancamento.id.length < 8) return 'id inválido.';
  if (!TIPOS_LANCAMENTO.includes(lancamento.tipo)) return 'tipo inválido (RN-01).';
  if (typeof lancamento.data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(lancamento.data)) {
    return 'data deve ser AAAA-MM-DD no fuso America/Sao_Paulo.';
  }
  if (!Number.isInteger(lancamento.valorCentavos)) return 'valorCentavos deve ser inteiro (RNF-03).';
  if (typeof lancamento.contaId !== 'string' || !lancamento.contaId) return 'conta inválida.';
  if (!CATEGORIA_IDS.includes(lancamento.categoria)) return 'categoria inválida.';
  if (typeof lancamento.formaPagamento !== 'string') return 'forma de pagamento inválida.';
  if (typeof lancamento.descricao !== 'string') return 'descrição inválida.';
  if (typeof lancamento.reembolsoAReceber !== 'boolean') return 'reembolsoAReceber deve ser boolean.';
  if (lancamento.tipo === 'entrada') {
    if (!SITUACOES_ENTRADA.includes(lancamento.situacao)) {
      return 'situação da entrada deve ser prevista ou recebida (RN-07).';
    }
    if (!ORIGEM_ENTRADA_IDS.includes(lancamento.origemEntrada)) {
      return 'informe a origem da entrada (salário, parte da esposa, serviço ou reembolso).';
    }
    if (lancamento.valorCentavos <= 0) return 'valor da entrada deve ser maior que zero.';
  }
  if (lancamento.tipo === 'transferencia') {
    if (!CONTA_IDS.includes(lancamento.contaId) || !CONTA_IDS.includes(lancamento.contaDestinoId)) {
      return 'transferência só entre BB, Nubank PJ e Mercado Pago.';
    }
    if (lancamento.contaId === lancamento.contaDestinoId) {
      return 'conta de destino deve ser diferente da origem.';
    }
    if (lancamento.valorCentavos <= 0) return 'valor da transferência deve ser maior que zero.';
  }
  if (lancamento.tipo === 'saida' && !lancamento.pagamentoFatura) {
    if (!lancamento.categoria || !CATEGORIA_IDS.includes(lancamento.categoria)) {
      return 'informe a categoria (comida fora, mercado, transporte, lazer ou outros).';
    }
    if (!lancamento.formaPagamento || !FORMA_PAGAMENTO_IDS.includes(lancamento.formaPagamento)) {
      return 'informe a forma de pagamento (débito/Pix BB ou crédito Mercado Pago).';
    }
    if (lancamento.valorCentavos <= 0) return 'valor do gasto deve ser maior que zero.';
  }
  if (lancamento.situacao !== undefined && lancamento.tipo !== 'entrada') {
    return 'situação só se aplica a entradas.';
  }
  if (lancamento.itens !== undefined) {
    const erroItens = validarItensDoLancamento(lancamento.itens, lancamento.valorCentavos);
    if (erroItens) return erroItens;
  }
  return null;
}

/** RN-15: itens são opcionais. Lista vazia é válida. */
export function somaItensCentavos(itens) {
  if (!Array.isArray(itens) || itens.length === 0) return 0;
  return itens.reduce((acc, item) => acc + (Number.isInteger(item.valor) ? item.valor : 0), 0);
}

/**
 * RN-16: se houver itens, a soma precisa ser igual ao total, ao centavo.
 * @returns {string|null} mensagem de erro, ou null se ok
 */
export function validarItensDoLancamento(itens, valorCentavos) {
  if (itens === undefined) return null;
  if (!Array.isArray(itens)) return 'itens deve ser uma lista.';
  if (itens.length === 0) return null;
  for (const item of itens) {
    if (!item || typeof item.nome !== 'string' || !item.nome.trim()) {
      return 'cada item precisa de um nome.';
    }
    if (!Number.isInteger(item.valor) || item.valor <= 0) {
      return 'cada item precisa de um valor em centavos maior que zero.';
    }
  }
  const soma = somaItensCentavos(itens);
  if (soma !== valorCentavos) {
    const diff = soma - valorCentavos;
    const sinal = diff > 0 ? '+' : '';
    return `A soma dos itens (${soma} centavos) não bate com o total (${valorCentavos} centavos). Diferença: ${sinal}${diff} centavos.`;
  }
  return null;
}

/**
 * Completa campos novos em memória, sem apagar chaves de mês nem gastos fixos.
 * Não envia nada ao Firestore por conta própria.
 */
export function prepararDocumentoUsuario(dadosBrutos) {
  const dados = { ...(dadosBrutos && typeof dadosBrutos === 'object' ? dadosBrutos : {}) };
  if (dados.schemaVersion == null) {
    dados.schemaVersion = SCHEMA_VERSION;
  }
  if (!Array.isArray(dados.contas) || dados.contas.length === 0) {
    dados.contas = CONTAS_PADRAO.map((c) => ({ ...c }));
  }
  return dados;
}

/** Gastos fixos do mês, no formato legado (descrição, valor em reais, status, dividido). */
export function gastosDoMes(dados, monthKey) {
  const lista = dados?.[monthKey];
  return Array.isArray(lista) ? lista : [];
}

export function chavesDeMesNoDocumento(dados) {
  return Object.keys(dados || {}).filter(ehChaveMes);
}
