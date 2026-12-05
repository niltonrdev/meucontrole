import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  aliasesAposJuncao,
  chaveCanonico,
  normalizarNomeItem,
  periodoDaVisaoAberta,
  totaisPorItem,
} from '../js/itens.js';

function saida(data, itens, id = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee') {
  return {
    id,
    tipo: 'saida',
    data,
    valorCentavos: itens.reduce((acc, i) => acc + i.valor, 0),
    contaId: 'bb',
    categoria: 'mercado',
    formaPagamento: 'debito_pix_bb',
    descricao: 'Mercado',
    itens,
  };
}

describe('normalização do nome do item (RN-17)', () => {
  it('ignora maiúsculas, acentos, espaços e plural simples', () => {
    assert.equal(normalizarNomeItem('Gatorade'), 'gatorade');
    assert.equal(normalizarNomeItem('gatorades'), 'gatorade');
    assert.equal(normalizarNomeItem('  Café  '), 'cafe');
    assert.equal(normalizarNomeItem('leites'), 'leite');
    assert.equal(chaveCanonico('Gatorade'), chaveCanonico('gatorades'));
  });

  it('não junta nome parecido até o Nilton associar a variação', () => {
    assert.notEqual(normalizarNomeItem('gatorade'), normalizarNomeItem('gatorade 500ml'));
    const separados = totaisPorItem(
      [
        saida('2026-11-12', [{ nome: 'gatorade', valor: 650 }], '1'),
        saida('2026-11-13', [{ nome: 'gatorade 500ml', valor: 700 }], '2'),
      ],
      { inicio: '2026-11-09', fim: '2026-11-15' },
    );
    assert.equal(separados.length, 2);
    const aliases = aliasesAposJuncao({}, 'gatorade 500ml', 'gatorade');
    const juntos = totaisPorItem(
      [
        saida('2026-11-12', [{ nome: 'gatorade', valor: 650 }], '1'),
        saida('2026-11-13', [{ nome: 'gatorade 500ml', valor: 700 }], '2'),
      ],
      { inicio: '2026-11-09', fim: '2026-11-15', aliases },
    );
    assert.equal(juntos.length, 1);
    assert.equal(juntos[0].totalCentavos, 1350);
  });
});

describe('total por item na visão aberta (RN-18, US-13)', () => {
  it('na semana soma Gatorade e gatorades (R$ 13,50) e lista as compras', () => {
    const lancamentos = [
      saida('2026-11-12', [{ nome: 'Gatorade', valor: 650 }], '1'),
      saida('2026-11-14', [{ nome: 'gatorades', valor: 700 }], '2'),
      saida('2026-11-16', [{ nome: 'gatorade', valor: 800 }], '3'),
    ];
    const semana = periodoDaVisaoAberta('semana', { hojeIso: '2026-11-12' });
    assert.equal(semana.inicio, '2026-11-09');
    assert.equal(semana.fim, '2026-11-15');
    const totais = totaisPorItem(lancamentos, semana);
    assert.equal(totais.length, 1);
    assert.equal(totais[0].totalCentavos, 1350);
    assert.equal(totais[0].compras.length, 2);
  });

  it('no ciclo e no mês usa o recorte aberto, não a semana', () => {
    const lancamentos = [
      saida('2026-11-03', [{ nome: 'leite', valor: 600 }], '1'),
      saida('2026-11-12', [{ nome: 'leite', valor: 600 }], '2'),
      saida('2026-10-30', [{ nome: 'leite', valor: 400 }], '3'),
    ];
    const ciclo = periodoDaVisaoAberta('ciclo', { hojeIso: '2026-11-12' });
    assert.equal(ciclo.inicio, '2026-10-29');
    assert.equal(ciclo.fim, '2026-11-25');
    const totalCiclo = totaisPorItem(lancamentos, ciclo);
    assert.equal(totalCiclo[0].totalCentavos, 1600);

    const mes = periodoDaVisaoAberta('mes', { hojeIso: '2026-11-12', year: 2026, month: 11 });
    assert.equal(mes.inicio, '2026-11-01');
    assert.equal(mes.fim, '2026-11-30');
    const totalMes = totaisPorItem(lancamentos, mes);
    assert.equal(totalMes[0].totalCentavos, 1200);
  });
});
