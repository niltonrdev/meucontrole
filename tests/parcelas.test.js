import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  analisarDescricaoParcela,
  avancarParcelaDeUmGasto,
  avancarParcelasNoDocumento,
  cicloIdDoSalario,
  iniciosDeCicloApos,
  sugerirMigracaoParcelas,
  validarParcela,
} from '../js/parcelas.js';

describe('migração N/M no final da descrição (RN-22, US-16)', () => {
  it('converte Seguro Carro 2/10, Wellhub 3/12 e Gran Cursos 5/9', () => {
    const lista = sugerirMigracaoParcelas([
      { descricao: 'Seguro Carro 2/10', valor: 1, status: 'pendente' },
      { descricao: 'Wellhub 3/12', valor: 1, status: 'pendente' },
      { descricao: 'Gran Cursos 5/9', valor: 1, status: 'pendente' },
    ]);
    assert.equal(lista[0].analise.descricaoLimpa, 'Seguro Carro');
    assert.deepEqual([lista[0].analise.parcelaAtual, lista[0].analise.parcelaTotal], [2, 10]);
    assert.deepEqual([lista[1].analise.parcelaAtual, lista[1].analise.parcelaTotal], [3, 12]);
    assert.deepEqual([lista[2].analise.parcelaAtual, lista[2].analise.parcelaTotal], [5, 9]);
    assert.ok(lista.every((i) => i.analise.convertivel));
  });

  it('não converte fração no meio do texto nem 3/2 inválido', () => {
    assert.equal(analisarDescricaoParcela('Parcela 2/10 extra').convertivel, false);
    assert.equal(analisarDescricaoParcela('Parcela 2/10 extra').ambigua, true);
    assert.equal(analisarDescricaoParcela('Algo 3/2').convertivel, false);
    assert.equal(analisarDescricaoParcela('Algo 3/2').ambigua, true);
    assert.equal(analisarDescricaoParcela('Aluguel').convertivel, false);
  });
});

describe('validação manual da parcela (RN-23)', () => {
  it('grava só se 1 ≤ atual ≤ total', () => {
    assert.equal(validarParcela(2, 10), null);
    assert.equal(validarParcela(12, 12), null);
    assert.match(validarParcela(11, 10), /1 ≤ atual ≤ total/);
    assert.match(validarParcela(0, 10), /1 ≤ atual ≤ total/);
  });
});

describe('avanço da parcela no ciclo do salário (RN-20, RN-21, RN-24, P18–P21)', () => {
  it('um passo quando o salário do ciclo seguinte é marcado como recebido', () => {
    const gasto = {
      descricao: 'Seguro Carro',
      parcelaAtual: 2,
      parcelaTotal: 10,
      status: 'pendente',
      cicloDaParcela: '2026-10-29',
      ciclosAvancados: ['2026-10-29'],
    };
    const proximo = avancarParcelaDeUmGasto(gasto, cicloIdDoSalario('2026-11-26'));
    assert.equal(proximo.parcelaAtual, 3);
    assert.equal(proximo.parcelaTotal, 10);
    assert.equal(proximo.descricao, 'Seguro Carro');
    assert.equal(proximo.status, 'pendente');
  });

  it('não avança se o salário não foi marcado (ciclo alvo não é aplicado)', () => {
    const gasto = {
      descricao: 'Seguro Carro',
      parcelaAtual: 2,
      parcelaTotal: 10,
      cicloDaParcela: '2026-10-29',
      ciclosAvancados: ['2026-10-29'],
      status: 'pendente',
    };
    assert.equal(gasto.parcelaAtual, 2);
    assert.deepEqual(iniciosDeCicloApos('2026-10-29', '2026-10-29'), []);
  });

  it('dois ciclos sem marcação: 2/10 vira 4/10 (P18)', () => {
    const gasto = {
      descricao: 'Seguro Carro',
      parcelaAtual: 2,
      parcelaTotal: 10,
      cicloDaParcela: '2026-10-29',
      ciclosAvancados: ['2026-10-29'],
      status: 'pendente',
    };
    const proximo = avancarParcelaDeUmGasto(gasto, '2026-12-31');
    assert.equal(proximo.parcelaAtual, 4);
    assert.ok(proximo.ciclosAvancados.includes('2026-11-26'));
    assert.ok(proximo.ciclosAvancados.includes('2026-12-31'));
  });

  it('Wellhub 12/12 fica quitado no ciclo seguinte e sai no posterior (P16, P20)', () => {
    const ultima = {
      descricao: 'Wellhub',
      parcelaAtual: 12,
      parcelaTotal: 12,
      cicloDaParcela: '2026-10-29',
      ciclosAvancados: ['2026-10-29'],
      status: 'pendente',
    };
    const quitado = avancarParcelaDeUmGasto(ultima, '2026-11-26');
    assert.equal(quitado.status, 'quitado');
    assert.equal(quitado.parcelaAtual, 12);
    const fora = avancarParcelaDeUmGasto(quitado, '2026-12-31');
    assert.equal(fora.status, 'removido');
  });

  it('desmarcar e marcar de novo, ou o mesmo ciclo, não avança outra vez (P21, RN-24)', () => {
    const gasto = {
      descricao: 'Seguro Carro',
      parcelaAtual: 3,
      parcelaTotal: 10,
      cicloDaParcela: '2026-11-26',
      ciclosAvancados: ['2026-10-29', '2026-11-26'],
      status: 'pendente',
    };
    const deNovo = avancarParcelaDeUmGasto(gasto, '2026-11-26');
    assert.equal(deNovo.parcelaAtual, 3);
    assert.equal(deNovo.ciclosAvancados.length, 2);
  });

  it('cópia para o próximo mês não é avanço: a função do documento só corre com o ciclo do salário', () => {
    const dados = {
      '2026-10': [
        {
          descricao: 'Seguro Carro',
          parcelaAtual: 2,
          parcelaTotal: 10,
          cicloDaParcela: '2026-10-29',
          ciclosAvancados: ['2026-10-29'],
          status: 'pago',
        },
      ],
    };
    const copiado = JSON.parse(JSON.stringify(dados['2026-10']));
    copiado[0].status = 'pendente';
    assert.equal(copiado[0].parcelaAtual, 2);
    const { alterou } = avancarParcelasNoDocumento(dados, '2026-10-29');
    assert.equal(alterou, false);
  });
});
