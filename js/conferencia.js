import { CONTAS_PADRAO, criarLancamento } from './modelo.js';
import { gastosPorCategoria, saldosPorConta } from './saldo.js';

export function diferencaConferenciaCentavos(saldoCalculadoCentavos, saldoExtratoCentavos) {
  return saldoExtratoCentavos - saldoCalculadoCentavos;
}

export function criarAjusteConferencia({ data, contaId, diferencaCentavos, id, descricao }) {
  if (!Number.isInteger(diferencaCentavos) || diferencaCentavos === 0) return null;
  return criarLancamento({
    id,
    tipo: 'ajuste',
    data,
    valorCentavos: diferencaCentavos,
    contaId,
    categoria: 'outros',
    formaPagamento: '',
    descricao: descricao || 'Ajuste de conferência',
  });
}

/**
 * RN-13 / US-14: confere o saldo calculado com o extrato.
 * Diferença vira ajuste (muda o saldo, fora das categorias). Zero diferença só registra.
 */
export function confirmarConferencia({
  lancamentos = [],
  data,
  extratosCentavos = {},
  historico = [],
  contas = CONTAS_PADRAO,
  idsPorConta = {},
}) {
  if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    return { erro: 'Informe a data da conferência (AAAA-MM-DD).' };
  }
  if ((historico || []).some((c) => c.data === data)) {
    return { erro: 'Esta data já foi conferida.' };
  }
  const contasComExtrato = contas.filter((c) => Number.isInteger(extratosCentavos[c.id]));
  if (contasComExtrato.length === 0) {
    return { erro: 'Informe o saldo do extrato de pelo menos uma conta.' };
  }
  const saldos = saldosPorConta(lancamentos, contas);
  const ajustes = [];
  const contasResultado = [];
  for (const conta of contasComExtrato) {
    const calculado = saldos[conta.id] || 0;
    const extrato = extratosCentavos[conta.id];
    const diferenca = diferencaConferenciaCentavos(calculado, extrato);
    const ajuste =
      diferenca === 0
        ? null
        : criarAjusteConferencia({
            data,
            contaId: conta.id,
            diferencaCentavos: diferenca,
            id: idsPorConta[conta.id],
            descricao: `Ajuste de conferência (${conta.nome})`,
          });
    if (ajuste) ajustes.push(ajuste);
    contasResultado.push({
      contaId: conta.id,
      saldoCalculadoCentavos: calculado,
      saldoExtratoCentavos: extrato,
      diferencaCentavos: diferenca,
      ajusteId: ajuste?.id || null,
    });
  }
  const conferencia = { data, contas: contasResultado };
  return {
    ajustes,
    conferencia,
    historico: [conferencia, ...(historico || [])],
  };
}

export function totaisCategoriaAposConferencia(lancamentos, ajustes) {
  return gastosPorCategoria([...(lancamentos || []), ...(ajustes || [])]);
}
