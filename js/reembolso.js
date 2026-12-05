import { criarLancamento } from './modelo.js';

export const PREFIXO_REEMBOLSO = 'reemb-';

export function idEntradaReembolso(saidaId) {
  return `${PREFIXO_REEMBOLSO}${saidaId}`;
}

export function validarValorReembolso(gastoCentavos, aReceberCentavos) {
  if (!Number.isInteger(aReceberCentavos) || aReceberCentavos <= 0) {
    return 'informe o valor a receber, maior que zero.';
  }
  if (aReceberCentavos > gastoCentavos) {
    return 'o reembolso a receber não pode ser maior que o total do gasto.';
  }
  return null;
}

export function criarEntradaReembolsoPrevista({ saida, valorAReceberCentavos, contaId = 'bb' }) {
  const erro = validarValorReembolso(saida.valorCentavos, valorAReceberCentavos);
  if (erro) throw new Error(erro);
  return criarLancamento({
    id: idEntradaReembolso(saida.id),
    tipo: 'entrada',
    data: saida.data,
    valorCentavos: valorAReceberCentavos,
    contaId: contaId || 'bb',
    origemEntrada: 'reembolso',
    situacao: 'prevista',
    descricao: `Reembolso: ${saida.descricao || 'gasto'}`,
  });
}

export function entradaReembolsoDoGasto(saida, lancamentos) {
  if (!saida?.id) return null;
  const id = idEntradaReembolso(saida.id);
  return (lancamentos || []).find((l) => l.id === id && l.tipo === 'entrada') || null;
}

export function valorAReceberCentavos(saida, lancamentos) {
  const entrada = entradaReembolsoDoGasto(saida, lancamentos);
  return entrada ? entrada.valorCentavos : 0;
}

/** RN-06: no gasto do Nilton só entra total − a receber. */
export function valorGastoNiltonCentavos(saida, lancamentos) {
  if (!saida || saida.tipo !== 'saida' || saida.pagamentoFatura) return 0;
  return saida.valorCentavos - valorAReceberCentavos(saida, lancamentos);
}

export function reembolsosPendentes(lancamentos) {
  return (lancamentos || []).filter(
    (l) => l.tipo === 'entrada' && l.origemEntrada === 'reembolso' && l.situacao === 'prevista',
  );
}
