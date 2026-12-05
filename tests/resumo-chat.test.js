import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { criarLancamento } from '../js/modelo.js';
import { formatarReaisDeCentavos } from '../js/saldo.js';
import {
  chaveResumoSemana,
  deveSugerirResumoChat,
  envioDoResumo,
  registrarEnvioResumo,
  resumoDaSemana,
  textoResumoChat,
} from '../js/resumo.js';
import { diaDaSemanaIso } from '../js/ciclo.js';

function saida(data, valorCentavos, categoria, id) {
  return criarLancamento({
    id: `aaaaaaaa-bbbb-4ccc-8ddd-${id.padStart(12, '0')}`,
    tipo: 'saida',
    data,
    valorCentavos,
    contaId: 'bb',
    categoria,
    formaPagamento: 'debito_pix_bb',
    descricao: categoria,
  });
}

describe('texto do resumo para o chat (US-08)', () => {
  it('repete os mesmos números da tela', () => {
    const lancamentos = [
      criarLancamento({
        tipo: 'entrada',
        data: '2026-10-29',
        valorCentavos: 430000,
        contaId: 'bb',
        situacao: 'recebida',
        origemEntrada: 'salario',
        descricao: 'Salário',
      }),
      saida('2026-11-10', 5000, 'mercado', '1'),
      saida('2026-11-11', 3000, 'comida_fora', '2'),
      saida('2026-11-12', 2000, 'lazer', '3'),
    ];
    const resumo = resumoDaSemana({
      lancamentos,
      gastosPorMes: { '2026-11': [{ descricao: 'Aluguel', valor: 200, status: 'pendente', dividido: false }] },
      domingoIso: '2026-11-15',
    });
    const texto = textoResumoChat(resumo);
    assert.match(texto, /09\/11 a 15\/11/);
    assert.match(texto, /segunda a domingo/);
    assert.ok(texto.includes(formatarReaisDeCentavos(resumo.saldoCentavos)));
    assert.ok(texto.includes(`Dias até o pagamento: ${resumo.diasAtePagamento}`));
    assert.ok(texto.includes(formatarReaisDeCentavos(resumo.disponivelPorDiaCentavos)));
    assert.ok(texto.includes(formatarReaisDeCentavos(resumo.gastoSemanaCentavos)));
    assert.ok(texto.includes(formatarReaisDeCentavos(resumo.metaSemanaCentavos)));
    assert.ok(texto.includes('Mercado'));
    assert.ok(texto.includes(formatarReaisDeCentavos(5000)));
  });
});

describe('não repetir o resumo na segunda (US-08)', () => {
  it('registra o envio uma vez e na segunda não sugere de novo', () => {
    assert.equal(diaDaSemanaIso('2026-11-16'), 1);
    const chave = chaveResumoSemana({ inicio: '2026-11-09', fim: '2026-11-15' });
    assert.equal(deveSugerirResumoChat({ hojeIso: '2026-11-15', envios: {}, chave }), true);
    const envios = registrarEnvioResumo({}, chave, '2026-11-15T21:05:00.000-03:00');
    assert.equal(envioDoResumo(envios, chave).enviadoEm, '2026-11-15T21:05:00.000-03:00');
    assert.equal(deveSugerirResumoChat({ hojeIso: '2026-11-16', envios, chave }), false);
    const deNovo = registrarEnvioResumo(envios, chave, '2026-11-16T08:00:00.000-03:00');
    assert.equal(deNovo[chave].enviadoEm, '2026-11-15T21:05:00.000-03:00');
  });
});
