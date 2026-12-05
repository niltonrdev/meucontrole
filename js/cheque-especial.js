import { formatarReaisDeCentavos } from './saldo.js';

export const LEMBRETE_CUSTO_CHEQUE_ESPECIAL = 'Custa 8% ao mês.';

export function limiteChequeEspecialBbCentavos(contas) {
  const bb = (contas || []).find((c) => c.id === 'bb');
  const n = bb?.limiteChequeEspecialCentavos;
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

export function definirLimiteChequeEspecialBb(contas, limiteCentavos) {
  const lista = Array.isArray(contas) ? contas.map((c) => ({ ...c })) : [];
  const idx = lista.findIndex((c) => c.id === 'bb');
  const valor = Number.isInteger(limiteCentavos) && limiteCentavos >= 0 ? limiteCentavos : 0;
  if (idx >= 0) {
    lista[idx] = { ...lista[idx], limiteChequeEspecialCentavos: valor };
  } else {
    lista.push({ id: 'bb', nome: 'BB', limiteChequeEspecialCentavos: valor });
  }
  return lista;
}

/**
 * RN-10 / US-07: destaque só enquanto o saldo calculado do BB estiver abaixo de zero.
 */
export function alertaChequeEspecial({
  saldoBbCentavos,
  limiteCentavos = 0,
  formatar = formatarReaisDeCentavos,
}) {
  const limite = Number.isInteger(limiteCentavos) && limiteCentavos >= 0 ? limiteCentavos : 0;
  if (!Number.isInteger(saldoBbCentavos) || saldoBbCentavos >= 0) {
    return {
      ativo: false,
      usadoCentavos: 0,
      limiteCentavos: limite,
      mensagem: '',
      lembrete: '',
    };
  }
  const usadoCentavos = -saldoBbCentavos;
  return {
    ativo: true,
    usadoCentavos,
    limiteCentavos: limite,
    mensagem: `cheque especial em uso: ${formatar(usadoCentavos)} de ${formatar(limite)}`,
    lembrete: LEMBRETE_CUSTO_CHEQUE_ESPECIAL,
  };
}
