import { initializeApp } from 'https://www.gstatic.com/firebasejs/9.17.1/firebase-app.js';
import {
  getAuth,
  onAuthStateChanged,
  GoogleAuthProvider,
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'https://www.gstatic.com/firebasejs/9.17.1/firebase-auth.js';
import {
  getFirestore,
  doc,
  collection,
  onSnapshot,
  setDoc,
  deleteDoc,
} from 'https://www.gstatic.com/firebasejs/9.17.1/firebase-firestore.js';
import { formatarMesAno, partesDataSaoPaulo, chaveMes, somarMeses, dataIsoSaoPaulo } from './fuso.js';
import {
  cicloAnterior,
  cicloDoSalario,
  cicloEhAtual,
  cicloLimiteParaTras,
  cicloSeguinte,
  diaDaSemanaIso,
  deslocarSemanaSextaAQuinta,
  formatarPeriodoBr,
  limitarCicloNavegavel,
  limitarSemanaNavegavel,
  partesDeIso,
  podeAvancarCiclo,
  podeAvancarSemana,
  podeVoltarCiclo,
  podeVoltarSemana,
  semanaFechada,
  semanaLimiteParaTras,
  semanaMaximaNavegavel,
  semanaSextaAQuinta,
  semanasSextaAQuintaDoCiclo,
} from './ciclo.js';
import { confirmarConferencia } from './conferencia.js';
import { indicadoresDoCiclo, totaisDoMesCalendario, VISAO_PRINCIPAL_PADRAO } from './indicadores.js';
import {
  chaveResumoSemana,
  deveSugerirResumoChat,
  envioDoResumo,
  registrarEnvioResumo,
  resumoSemanalDoApp,
  textoResumoChat,
} from './resumo.js';
import { aliasesAposJuncao, chaveCanonico, periodoDaVisaoAberta, totaisPorItem } from './itens.js';
import {
  aplicarMigracaoConfirmada,
  avancarParcelasNoDocumento,
  cicloIdDoSalario,
  rotuloParcela,
  sugerirMigracaoParcelas,
  validarParcela,
} from './parcelas.js';
import {
  COLECAO_USUARIOS,
  CONTAS_PADRAO,
  CATEGORIAS,
  FORMAS_PAGAMENTO,
  ORIGENS_ENTRADA,
  SUBCOLECAO_LANCAMENTOS,
  criarLancamento,
  prepararDocumentoUsuario,
  reaisParaCentavos,
} from './modelo.js';
import { formatarReaisDeCentavos, gastosPorCategoria, saldosPorConta, valorReservadoFatura } from './saldo.js';
import {
  alertaChequeEspecial,
  definirLimiteChequeEspecialBb,
  limiteChequeEspecialBbCentavos,
} from './cheque-especial.js';
import { lancamentosParaGravar, previewImportacao } from './importacao.js';
import {
  criarEntradaReembolsoPrevista,
  entradaReembolsoDoGasto,
  idEntradaReembolso,
  reembolsosPendentes,
  validarValorReembolso,
  valorAReceberCentavos,
  valorGastoNiltonCentavos,
} from './reembolso.js';
import { FIREBASE_WEB_CONFIG } from './firebase-publico.js';
import {
  diarioDaSemana,
  drilldown,
  formatarDataDiaMes,
  gradeSemanal,
  kpisSemanaDetalhada,
  mesDoPeriodoSelecionado,
  nomeCategoriaNativa,
  resumoConsolidado,
} from './visao-semanal.js';
import { gastosDoMesComProjecao } from './projecao.js';

const firebaseConfig = FIREBASE_WEB_CONFIG;

const loadingState = document.getElementById('loadingState');
const homePage = document.getElementById('homePage');
const welcomeTitle = document.getElementById('welcomeTitle');
const loginBtn = document.getElementById('loginBtn');
const logoutBtn = document.getElementById('logoutBtn');
const enterAppBtn = document.getElementById('enterAppBtn');
const appContent = document.getElementById('appContent');
const saveChangesBtn = document.getElementById('saveChangesBtn');
const saveStatusText = document.getElementById('saveStatusText');
const [
  descricaoInput,
  valorInput,
  addGastoBtn,
  tabelaGastos,
  tabelaVaziaMsg,
  totalPendenteEl,
  totalPagoEl,
  totalGeralEl,
  totalPendenteFaturaEl,
  totalPagoFaturaEl,
  totalGeralFaturaEl,
  totalEsposaEl,
  totalEsposaDivididoEl,
  currentMonthDisplay,
  prevMonthBtn,
  nextMonthBtn,
  copyMonthBtn,
] = [
  'descricao',
  'valor',
  'addGasto',
  'tabelaGastos',
  'tabelaVazia',
  'totalPendente',
  'totalPago',
  'totalGeral',
  'totalPendenteFatura',
  'totalPagoFatura',
  'totalGeralFatura',
  'totalEsposa',
  'totalEsposaDividido',
  'currentMonthDisplay',
  'prevMonthBtn',
  'nextMonthBtn',
  'copyMonthBtn',
].map((id) => document.getElementById(id));

let allData = {};
let lancamentos = [];
const hojeSp = partesDataSaoPaulo();
let visaoMes = { year: hojeSp.year, month: hojeSp.month };
let userId = null;
let db;
let auth;
let unsubscribe;
let unsubscribeLancamentos;
let hasUnsavedChanges = false;
let abaAtual = 'ciclo';
let visaoPrincipalTipo = VISAO_PRINCIPAL_PADRAO;
let visaoCalendario = { year: hojeSp.year, month: hojeSp.month };
let visaoItensTipo = 'semana';
let itemAbertoChave = null;
let resumoExibido = null;
let renderizarEntradas = () => {};
let semanaDetalheInicio = null;
let cicloRefIso = null;
let diaMobileIso = null;
let drillFiltro = { categoriaId: null, itemChave: null, recorte: 'semana', titulo: '' };
let fixosProjetadosEmTela = false;
let fixosRenderCache = [];

const formatarDataBr = (iso) => {
  const [y, m, d] = String(iso).split('-');
  return `${d}/${m}/${y}`;
};

function alertaChequeBbAtual(saldoBbCentavos) {
  return alertaChequeEspecial({
    saldoBbCentavos,
    limiteCentavos: limiteChequeEspecialBbCentavos(allData.contas),
  });
}

function preencherAlertaChequeEspecial(saldoBbCentavos, ids) {
  const alerta = alertaChequeBbAtual(saldoBbCentavos);
  const caixa = document.getElementById(ids.caixa);
  const msg = document.getElementById(ids.msg);
  const lembrete = document.getElementById(ids.lembrete);
  if (!caixa || !msg || !lembrete) return alerta;
  caixa.classList.toggle('hidden', !alerta.ativo);
  msg.textContent = alerta.mensagem;
  lembrete.textContent = alerta.lembrete;
  return alerta;
}

function aplicarSeletorVisaoPrincipal() {
  const noCiclo = visaoPrincipalTipo === 'ciclo';
  const btnCiclo = document.getElementById('visaoPrincipalCicloBtn');
  const btnMes = document.getElementById('visaoPrincipalMesBtn');
  const classe = (ativa) => `${ativa ? 'tab-ativa' : 'tab-inativa'} px-4 py-2 rounded-md text-sm font-semibold`;
  if (btnCiclo) btnCiclo.className = classe(noCiclo);
  if (btnMes) btnMes.className = classe(!noCiclo);
  document.getElementById('painelIndicadoresCiclo')?.classList.toggle('hidden', !noCiclo);
  document.getElementById('cicloMetaRodape')?.classList.toggle('hidden', !noCiclo);
  document.getElementById('painelIndicadoresMes')?.classList.toggle('hidden', noCiclo);
  document.getElementById('cicloAnteriorBtn')?.classList.toggle('hidden', !noCiclo);
  document.getElementById('cicloProximoBtn')?.classList.toggle('hidden', !noCiclo);
  document.getElementById('cicloAtualBtn')?.classList.toggle('hidden', !noCiclo || !cicloRefIso);
}

function renderizarVisaoMes() {
  const totais = totaisDoMesCalendario(lancamentos, visaoCalendario.year, visaoCalendario.month);
  const titulo = document.getElementById('visaoMesTitulo');
  const periodo = document.getElementById('visaoMesPeriodo');
  if (titulo) titulo.textContent = formatarMesAno(visaoCalendario.year, visaoCalendario.month);
  if (periodo) {
    periodo.textContent = `${formatarDataBr(totais.inicio)} a ${formatarDataBr(totais.fim)}`;
  }
  const entradas = document.getElementById('visaoMesEntradas');
  const saidas = document.getElementById('visaoMesSaidas');
  const resultado = document.getElementById('visaoMesResultado');
  if (entradas) entradas.textContent = formatarReaisDeCentavos(totais.entradasCentavos);
  if (saidas) saidas.textContent = formatarReaisDeCentavos(totais.saidasCentavos);
  if (resultado) resultado.textContent = formatarReaisDeCentavos(totais.resultadoCentavos);
}

function renderizarCiclo() {
  const periodoEl = document.getElementById('cicloPeriodo');
  if (!periodoEl) return;
  const hojeIso = dataIsoSaoPaulo();
  const cicloSel = cicloSelecionado(hojeIso);
  aplicarSeletorVisaoPrincipal();
  const ind = indicadoresDoCiclo({
    lancamentos,
    gastosPorMes: allData,
    hojeIso,
    dataRefIso: cicloSel.inicio,
  });
  const saldos = saldosPorConta(lancamentos);
  const limiteCiclo = cicloLimiteParaTras(lancamentos, hojeIso);
  const cicloHoje = cicloDoSalario(hojeIso);
  const prevCiclo = document.getElementById('cicloAnteriorBtn');
  const nextCiclo = document.getElementById('cicloProximoBtn');
  if (prevCiclo) prevCiclo.disabled = !podeVoltarCiclo(cicloSel, limiteCiclo);
  if (nextCiclo) nextCiclo.disabled = !podeAvancarCiclo(cicloSel, cicloHoje);
  const atualBtn = document.getElementById('cicloAtualBtn');
  if (atualBtn) {
    const mostrarAtual = visaoPrincipalTipo === 'ciclo' && !cicloEhAtual(cicloSel, hojeIso);
    atualBtn.classList.toggle('hidden', !mostrarAtual);
  }
  periodoEl.textContent =
    visaoPrincipalTipo === 'ciclo'
      ? `${formatarPeriodoBr(ind.ciclo.inicio, ind.ciclo.fim)}${ind.cicloFechado ? ' · ciclo encerrado' : ' · visão principal'}`
      : 'Mês calendário (visão complementar)';
  renderizarVisaoMes();
  const fechado = ind.cicloFechado;
  document.getElementById('cicloSaldoTitulo').textContent = fechado
    ? 'Entradas do ciclo'
    : 'Saldo atual (contas somadas)';
  document.getElementById('cicloSaldo').textContent = fechado
    ? formatarReaisDeCentavos(ind.entradasCicloCentavos)
    : formatarReaisDeCentavos(ind.saldoAtualCentavos);
  document.getElementById('cicloSaldosContas').textContent = fechado
    ? 'Saldo atual das contas não se aplica a um ciclo encerrado.'
    : CONTAS_PADRAO.map((c) => `${c.nome}: ${formatarReaisDeCentavos(saldos[c.id] || 0)}`).join(' · ');
  if (fechado) {
    const caixa = document.getElementById('cicloChequeEspecial');
    if (caixa) caixa.classList.add('hidden');
  } else {
    preencherAlertaChequeEspecial(saldos.bb || 0, {
      caixa: 'cicloChequeEspecial',
      msg: 'cicloChequeEspecialMsg',
      lembrete: 'cicloChequeEspecialLembrete',
    });
  }
  document.getElementById('cicloDiasTitulo').textContent = fechado
    ? 'Dias até o próximo pagamento'
    : 'Dias até o próximo pagamento';
  document.getElementById('cicloDias').textContent = fechado ? 'Não se aplica' : String(ind.diasAtePagamento);
  document.getElementById('cicloProximoPagamento').textContent = fechado
    ? `Pagamento que encerrou o ciclo: ${formatarDataBr(ind.ciclo.proximoPagamento)}`
    : `Próximo pagamento (última quinta): ${formatarDataBr(ind.ciclo.proximoPagamento)}`;
  document.getElementById('cicloDisponivelTitulo').textContent = fechado
    ? 'Total gasto no ciclo'
    : 'Disponível por dia';
  document.getElementById('cicloDisponivel').textContent = fechado
    ? formatarReaisDeCentavos(ind.gastosCicloCentavos)
    : formatarReaisDeCentavos(ind.disponivelPorDiaCentavos);
  document.getElementById('cicloDisponivelDetalhe').textContent = fechado
    ? 'Gastos variáveis do período fechado. Disponível por dia não se aplica ao passado.'
    : `Saldo ${formatarReaisDeCentavos(ind.saldoAtualCentavos)} − fixos a pagar ${formatarReaisDeCentavos(ind.fixosPendentesCentavos)} − fatura reservada ${formatarReaisDeCentavos(ind.reservadoFaturaCentavos)}`;
  document.getElementById('cicloMediaTitulo').textContent = fechado
    ? 'Média semanal do ciclo'
    : 'Média semanal × meta da semana';
  document.getElementById('cicloMedia').textContent = formatarReaisDeCentavos(ind.mediaSemanalCentavos);
  document.getElementById('cicloMeta').textContent = fechado
    ? `Ciclo fechado: média das variáveis no período. Meta (disponível × 7) não se aplica.`
    : `Meta da semana: ${formatarReaisDeCentavos(ind.metaSemanaCentavos)} (disponível por dia × 7). Gasto desta semana (seg–dom): ${formatarReaisDeCentavos(ind.gastoSemanaCentavos)}.`;
  const diffEl = document.getElementById('cicloDiferencaMeta');
  const card = document.getElementById('cicloMetaCard');
  const rodape = document.getElementById('cicloMetaRodape');
  if (rodape) {
    rodape.textContent = fechado
      ? 'Indicadores do ciclo encerrado: entradas, total gasto e média semanal. Saldo atual e disponível por dia ficam no ciclo vigente.'
      : 'A meta da semana é o disponível por dia vezes 7, para chegar ao pagamento sem estar devendo.';
  }
  if (!fechado && ind.acimaDaMeta) {
    diffEl.classList.remove('hidden');
    diffEl.textContent = `A média está ${formatarReaisDeCentavos(ind.diferencaMetaCentavos)} acima da meta.`;
    card.classList.add('ring-2', 'ring-red-500');
  } else {
    diffEl.classList.add('hidden');
    card.classList.remove('ring-2', 'ring-red-500');
  }
  renderizarTotaisItens();
  renderizarResumoSemanal();
}

function atualizarBarraChatResumo(resumo, hojeIso = dataIsoSaoPaulo()) {
  const status = document.getElementById('resumoChatStatus');
  const copiar = document.getElementById('resumoCopiarBtn');
  const deNovo = document.getElementById('resumoCopiarDeNovoBtn');
  if (!status || !copiar || !deNovo || !resumo) return;
  const chave = chaveResumoSemana(resumo.semana);
  const envios = allData.resumosSemanaisEnviados || {};
  const envio = envioDoResumo(envios, chave);
  const sugerir = deveSugerirResumoChat({ hojeIso, envios, chave });
  if (envio) {
    const quando = new Date(envio.enviadoEm).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    status.textContent = `Resumo desta semana já enviado em ${quando}.`;
    copiar.classList.add('hidden');
    deNovo.classList.remove('hidden');
    if (diaDaSemanaIso(hojeIso) === 1 && !sugerir) {
      status.textContent += ' Na segunda o resumo da semana fechada não é sugerido de novo.';
    }
  } else {
    status.textContent = 'Copie o texto para a rotina de domingo colar no chat. Nada é enviado pelo app.';
    copiar.classList.remove('hidden');
    deNovo.classList.add('hidden');
  }
}

function preencherCardResumo(resumo) {
  resumoExibido = resumo;
  atualizarBarraChatResumo(resumo);
  const saldo = document.getElementById('resumoSaldo');
  const dias = document.getElementById('resumoDias');
  const prox = document.getElementById('resumoProximoPagamento');
  const disp = document.getElementById('resumoDisponivel');
  const gasto = document.getElementById('resumoGasto');
  const meta = document.getElementById('resumoMeta');
  if (saldo) saldo.textContent = formatarReaisDeCentavos(resumo.saldoCentavos);
  if (dias) dias.textContent = String(resumo.diasAtePagamento);
  if (prox) prox.textContent = `Próximo pagamento: ${formatarDataBr(resumo.ciclo.proximoPagamento)}`;
  if (disp) disp.textContent = formatarReaisDeCentavos(resumo.disponivelPorDiaCentavos);
  if (gasto) gasto.textContent = formatarReaisDeCentavos(resumo.gastoSemanaCentavos);
  if (meta) {
    meta.textContent = `Meta: ${formatarReaisDeCentavos(resumo.metaSemanaCentavos)} (disponível por dia × 7)`;
  }
  const ul = document.getElementById('resumoCategorias');
  const vazia = document.getElementById('resumoCategoriasVazia');
  if (ul && vazia) {
    ul.innerHTML = '';
    vazia.classList.toggle('hidden', resumo.categorias.length > 0);
    resumo.categorias.forEach((cat, i) => {
      const li = document.createElement('li');
      li.textContent = `${i + 1}. ${cat.nome}: ${formatarReaisDeCentavos(cat.centavos)}`;
      ul.appendChild(li);
    });
  }
}

function corMeta(acima) {
  return acima ? 'var(--bad)' : 'var(--ok)';
}

function nomeContaOuForma(lanc) {
  const conta = CONTAS_PADRAO.find((c) => c.id === lanc.contaId)?.nome || lanc.contaId || '';
  const forma = FORMAS_PAGAMENTO.find((f) => f.id === lanc.formaPagamento)?.nome || lanc.formaPagamento || '';
  return [conta, forma].filter(Boolean).join(' · ');
}

function cicloSelecionado(hojeIso) {
  const atual = cicloDoSalario(hojeIso);
  const bruto = cicloRefIso ? cicloDoSalario(cicloRefIso) : atual;
  const escolhido = limitarCicloNavegavel(bruto, lancamentos, hojeIso);
  cicloRefIso = cicloEhAtual(escolhido, hojeIso) ? null : escolhido.inicio;
  return escolhido;
}

function semanaDetalheSelecionada(hojeIso) {
  const atual = semanaSextaAQuinta(hojeIso);
  const bruta = semanaDetalheInicio ? semanaSextaAQuinta(semanaDetalheInicio) : atual;
  const semana = limitarSemanaNavegavel(bruta, lancamentos, hojeIso);
  semanaDetalheInicio = semana.inicio === atual.inicio ? null : semana.inicio;
  const ciclo = cicloDoSalario(semana.inicio);
  const semanasCiclo = semanasSextaAQuintaDoCiclo(ciclo);
  const indiceCiclo = semanasCiclo.findIndex((s) => s.inicio === semana.inicio);
  return {
    ciclo,
    semana: {
      ...semana,
      numero: indiceCiclo >= 0 ? indiceCiclo + 1 : 1,
      indice: indiceCiclo >= 0 ? indiceCiclo : 0,
    },
    limite: semanaLimiteParaTras(lancamentos, hojeIso),
    maxima: semanaMaximaNavegavel(hojeIso),
    atual,
  };
}

function abrirDrilldown({ categoriaId = null, itemChave = null, titulo }) {
  drillFiltro = { categoriaId, itemChave, recorte: 'semana', titulo };
  renderizarDrilldown();
  const backdrop = document.getElementById('drillBackdrop');
  const panel = document.getElementById('drillPanel');
  if (!backdrop || !panel) return;
  backdrop.classList.remove('hidden');
  panel.focus();
}

function fecharDrilldown() {
  document.getElementById('drillBackdrop')?.classList.add('hidden');
}

function renderizarDrilldown() {
  const tituloEl = document.getElementById('drillTitulo');
  const kpisEl = document.getElementById('drillKpis');
  const chipsEl = document.getElementById('drillChips');
  const listaEl = document.getElementById('drillLista');
  const vazioEl = document.getElementById('drillVazio');
  const erroEl = document.getElementById('drillErro');
  if (!tituloEl || !kpisEl) return;
  const hojeIso = dataIsoSaoPaulo();
  const { ciclo: cicloSemana, semana } = semanaDetalheSelecionada(hojeIso);
  const ciclo = cicloSelecionado(hojeIso);
  const mes = mesDoPeriodoSelecionado({
    semana,
    ciclo,
    hojeIso,
    year: abaAtual === 'resumo' ? partesDeIso(semana.inicio).year : partesDeIso(ciclo.inicio).year,
    month: abaAtual === 'resumo' ? partesDeIso(semana.inicio).month : partesDeIso(ciclo.inicio).month,
  });
  tituloEl.textContent = drillFiltro.titulo || 'Detalhe';
  document.querySelectorAll('.drill-recorte').forEach((btn) => {
    const ativa = btn.dataset.recorte === drillFiltro.recorte;
    btn.className = `${ativa ? 'tab-ativa' : 'tab-inativa'} drill-recorte px-3 py-2 rounded-md text-sm font-semibold`;
  });
  if (erroEl) {
    erroEl.classList.add('hidden');
    erroEl.textContent = '';
  }
  const view = drilldown({
    lancamentos,
    tipoRecorte: drillFiltro.recorte,
    semana,
    ciclo: abaAtual === 'ciclo' ? ciclo : cicloSemana,
    year: mes.year,
    month: mes.month,
    hojeIso,
    categoriaId: drillFiltro.categoriaId,
    itemChave: drillFiltro.itemChave,
    aliases: allData.itemAliases || {},
  });
  kpisEl.textContent =
    `Total ${formatarReaisDeCentavos(view.totalCentavos)} · ${view.quantidade} lançamento(s) · média ${formatarReaisDeCentavos(view.mediaCentavos)} · ${formatarDataDiaMes(view.periodo.inicio)} a ${formatarDataDiaMes(view.periodo.fim)}`;
  chipsEl.innerHTML = '';
  view.subitens.forEach((chip) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'px-3 py-2 rounded-md text-sm border cat-hit';
    btn.style.borderColor = 'var(--border)';
    btn.style.background = 'var(--surface-raised)';
    btn.textContent = `${chip.nome} · ${formatarReaisDeCentavos(chip.totalCentavos)}`;
    btn.addEventListener('click', () => {
      drillFiltro.itemChave = chip.chave;
      drillFiltro.titulo = chip.nome;
      renderizarDrilldown();
    });
    chipsEl.appendChild(btn);
  });
  listaEl.innerHTML = '';
  vazioEl.classList.toggle('hidden', view.lancamentos.length > 0);
  view.lancamentos.forEach((item) => {
    const li = document.createElement('li');
    li.className = 'py-2 border-b';
    li.style.borderColor = 'var(--border)';
    li.innerHTML = `<button type="button" class="w-full text-left cat-hit drill-item" data-id="${escapeHtmlAttr(item.id)}">
      <span class="nums">${formatarDataBr(item.data)}</span> · ${escapeHtmlAttr(item.descricao)} · ${escapeHtmlAttr(nomeContaOuForma(item))}
      <span class="float-right font-semibold nums">${formatarReaisDeCentavos(item.valorCentavos)}</span>
    </button>`;
    listaEl.appendChild(li);
  });
}

function renderizarGradeSemanal(grade) {
  const desktop = document.getElementById('resumoGradeDesktop');
  const vazia = document.getElementById('resumoGradeVazia');
  const catsMobile = document.getElementById('resumoCatsMobile');
  const diasMobile = document.getElementById('resumoDiasMobile');
  const diaTotal = document.getElementById('resumoDiaMobileTotal');
  if (!desktop || !vazia) return;
  vazia.classList.toggle('hidden', grade.linhas.length > 0);
  if (!grade.linhas.length) {
    desktop.innerHTML = '';
    if (catsMobile) catsMobile.innerHTML = '';
    if (diasMobile) diasMobile.innerHTML = '';
    if (diaTotal) diaTotal.textContent = '';
    return;
  }
  const cabecalho = grade.dias.map((d) => `<th class="px-2 py-2 text-right text-xs text-[var(--text-3)]">${d.rotulo}<br>${formatarDataDiaMes(d.iso)}</th>`).join('');
  const linhas = grade.linhas
    .map(
      (linha) => `<tr>
        <th class="px-2 py-2 text-left"><button type="button" class="cat-hit w-full text-left font-medium grade-cat" data-cat="${escapeHtmlAttr(linha.id)}">${escapeHtmlAttr(linha.nome)}</button></th>
        ${linha.porDia.map((v) => `<td class="px-2 py-2 text-right nums">${formatarReaisDeCentavos(v)}</td>`).join('')}
        <td class="px-2 py-2 text-right font-semibold nums">${formatarReaisDeCentavos(linha.totalCentavos)}</td>
      </tr>`,
    )
    .join('');
  desktop.innerHTML = `<table class="semana-grade min-w-full text-sm">
    <thead><tr><th class="px-2 py-2 text-left text-xs text-[var(--text-3)]">Categoria</th>${cabecalho}<th class="px-2 py-2 text-right text-xs text-[var(--text-3)]">Total</th></tr></thead>
    <tbody>${linhas}</tbody>
    <tfoot><tr>
      <th class="px-2 py-2 text-left">Total</th>
      ${grade.totaisPorDia.map((v) => `<td class="px-2 py-2 text-right nums font-semibold">${formatarReaisDeCentavos(v)}</td>`).join('')}
      <td class="px-2 py-2 text-right nums font-semibold">${formatarReaisDeCentavos(grade.totalSemanaCentavos)}</td>
    </tr></tfoot>
  </table>`;
  if (catsMobile) {
    catsMobile.innerHTML = grade.linhas
      .map(
        (linha) => `<button type="button" class="cat-hit w-full text-left px-3 py-3 rounded-md flex justify-between gap-2 grade-cat" data-cat="${escapeHtmlAttr(linha.id)}" style="background:var(--surface-raised);border:1px solid var(--border)">
          <span>${escapeHtmlAttr(linha.nome)}</span>
          <span class="nums font-semibold">${formatarReaisDeCentavos(linha.totalCentavos)}</span>
        </button>`,
      )
      .join('');
  }
  if (!diaMobileIso || !grade.dias.some((d) => d.iso === diaMobileIso)) {
    diaMobileIso = grade.dias[0]?.iso || null;
  }
  if (diasMobile) {
    diasMobile.innerHTML = grade.dias
      .map((d, i) => {
        const sel = d.iso === diaMobileIso;
        return `<button type="button" class="dia-chip rounded-md px-3 py-2 text-sm" role="option" aria-selected="${sel}" data-dia="${d.iso}">
          <span class="block">${d.rotulo}</span>
          <span class="block nums text-xs">${formatarReaisDeCentavos(grade.totaisPorDia[i])}</span>
        </button>`;
      })
      .join('');
  }
  if (diaTotal && diaMobileIso) {
    const i = grade.dias.findIndex((d) => d.iso === diaMobileIso);
    const dia = grade.dias[i];
    diaTotal.textContent = dia
      ? `${dia.rotulo} ${formatarDataDiaMes(dia.iso)} · ${formatarReaisDeCentavos(grade.totaisPorDia[i] || 0)}`
      : '';
  }
}

function renderizarDiario(diario) {
  const box = document.getElementById('resumoDiario');
  const vazio = document.getElementById('resumoDiarioVazio');
  if (!box || !vazio) return;
  const tem = diario.some((d) => d.lancamentos.length > 0);
  vazio.classList.toggle('hidden', tem);
  box.innerHTML = diario
    .map((dia) => {
      const lista = dia.lancamentos.length
        ? dia.lancamentos
            .map((l) => {
              const chips = (l.itens || [])
                .map(
                  (item) =>
                    `<button type="button" class="chip-item text-xs px-2 py-1 rounded-md mt-1 mr-1" data-item="${escapeHtmlAttr(chaveCanonico(item.nome, allData.itemAliases || {}))}" data-nome="${escapeHtmlAttr(item.nome)}" style="background:var(--accent-tint);color:var(--accent-text)">${escapeHtmlAttr(item.nome)}</button>`,
                )
                .join('');
              return `<li>
                <button type="button" class="diario-item cat-hit w-full text-left py-2" data-id="${escapeHtmlAttr(l.id)}" data-cat="${escapeHtmlAttr(l.categoriaId)}" data-desc="${escapeHtmlAttr(l.descricao)}">
                  <span class="font-medium">${escapeHtmlAttr(l.descricao || 'Sem descrição')}</span>
                  <span class="block text-xs text-[var(--text-3)]">${escapeHtmlAttr(l.categoriaNome)} · ${escapeHtmlAttr(nomeContaOuForma(l))}</span>
                  <span class="nums font-semibold">${formatarReaisDeCentavos(l.valorCentavos)}</span>
                </button>
                ${chips}
              </li>`;
            })
            .join('')
        : `<li class="text-sm text-[var(--text-3)] py-2">Nenhum lançamento neste dia.</li>`;
      return `<section>
        <h3 class="font-semibold nums">${dia.rotulo} ${formatarDataDiaMes(dia.iso)} · ${formatarReaisDeCentavos(dia.totalCentavos)}</h3>
        <ul class="mt-1">${lista}</ul>
      </section>`;
    })
    .join('');
}

function renderizarConsolidado(ciclo) {
  const el = document.getElementById('resumoConsolidado');
  if (!el) return;
  const { year, month } = partesDeIso(ciclo.proximoPagamento);
  const dados = resumoConsolidado({
    lancamentos,
    gastosPorMes: allData,
    ciclo,
    year,
    month,
  });
  const semanasHtml = dados.variaveisPorSemana
    .map((s) => {
      const cats = s.categorias.length
        ? s.categorias.map((c) => `${c.nome} ${formatarReaisDeCentavos(c.centavos)}`).join(' · ')
        : 'sem variáveis';
      return `<li>Semana ${s.numero} · ${formatarDataDiaMes(s.inicio)} a ${formatarDataDiaMes(s.fim)} · <span class="font-semibold">${formatarReaisDeCentavos(s.totalCentavos)}</span><span class="block text-xs text-[var(--text-3)]">${cats}</span></li>`;
    })
    .join('');
  const parcelasHtml = dados.parcelasFaturas.length
    ? dados.parcelasFaturas
        .map((p) => {
          const extra = [p.parcela, p.cartao, p.titular].filter(Boolean).join(' · ');
          return `<li>${escapeHtmlAttr(p.descricao)}${extra ? ` · ${escapeHtmlAttr(extra)}` : ''} · <span class="font-semibold">${formatarReaisDeCentavos(p.centavos)}</span></li>`;
        })
        .join('')
    : '<li class="text-[var(--text-3)]">Nenhuma parcela ou fatura neste mês.</li>';
  el.innerHTML = `
    <p>Entradas: <span class="font-semibold">${formatarReaisDeCentavos(dados.entradasCentavos)}</span></p>
    <p>Fixas: <span class="font-semibold">${formatarReaisDeCentavos(dados.fixasCentavos)}</span></p>
    <p>Variáveis somadas por semana (Sex–Qui): <span class="font-semibold">${formatarReaisDeCentavos(dados.variaveisCentavos)}</span></p>
    <ul class="pl-1 space-y-1">${semanasHtml}</ul>
    <p class="pt-2">Parcelas / faturas do mês: <span class="font-semibold">${formatarReaisDeCentavos(dados.parcelasFaturasCentavos)}</span></p>
    <ul class="pl-1 space-y-1">${parcelasHtml}</ul>`;
}

function renderizarResumoSemanal() {
  const periodoEl = document.getElementById('resumoPeriodo');
  if (!periodoEl) return;
  const hojeIso = dataIsoSaoPaulo();
  const pacote = resumoSemanalDoApp({ lancamentos, gastosPorMes: allData, hojeIso });
  preencherCardResumo(pacote.atual);
  const { ciclo, semana, limite, maxima, atual } = semanaDetalheSelecionada(hojeIso);
  const seletor = document.getElementById('resumoSeletorSemana');
  if (seletor) {
    const atualTxt = semana.inicio === atual.inicio ? ' · esta semana' : '';
    seletor.textContent = `Semana ${semana.numero} · ${formatarDataDiaMes(semana.inicio)} a ${formatarDataDiaMes(semana.fim)}${atualTxt}`;
  }
  const prev = document.getElementById('resumoSemanaAnteriorBtn');
  const next = document.getElementById('resumoSemanaProximaBtn');
  if (prev) prev.disabled = !podeVoltarSemana(semana, limite);
  if (next) next.disabled = !podeAvancarSemana(semana, maxima);
  const atualBtn = document.getElementById('resumoSemanaAtualBtn');
  if (atualBtn) atualBtn.classList.toggle('hidden', semana.inicio === atual.inicio);
  periodoEl.textContent = `${formatarPeriodoBr(ciclo.inicio, ciclo.fim)} · Sex–Qui`;
  const kpis = kpisSemanaDetalhada({ lancamentos, gastosPorMes: allData, semana });
  document.getElementById('resumoKpiTotal').textContent = formatarReaisDeCentavos(kpis.totalCentavos);
  document.getElementById('resumoKpiMeta').textContent = formatarReaisDeCentavos(kpis.metaCentavos);
  document.getElementById('resumoKpiQtd').textContent = String(kpis.qtdLancamentos);
  document.getElementById('resumoKpiMedia').textContent = formatarReaisDeCentavos(kpis.mediaPorDiaCentavos);
  const diffEl = document.getElementById('resumoDiferenca');
  const card = document.getElementById('resumoMetaCard');
  if (kpis.acimaDaMeta) {
    diffEl.textContent = `${formatarReaisDeCentavos(kpis.diferencaMetaCentavos)} acima da meta`;
    diffEl.style.color = corMeta(true);
  } else {
    diffEl.textContent = `${formatarReaisDeCentavos(-kpis.diferencaMetaCentavos)} dentro da meta`;
    diffEl.style.color = corMeta(false);
  }
  card.style.boxShadow = 'none';
  const grade = gradeSemanal({ lancamentos, semana });
  renderizarGradeSemanal(grade);
  renderizarDiario(diarioDaSemana({ lancamentos, semana }));
  renderizarConsolidado(ciclo);
  const hist = document.getElementById('resumoHistorico');
  const histVazio = document.getElementById('resumoHistoricoVazio');
  if (hist && histVazio) {
    hist.innerHTML = '';
    histVazio.classList.toggle('hidden', pacote.historico.length > 0);
    pacote.historico.forEach((item) => {
      const li = document.createElement('li');
      li.className = 'resumo-historico-item py-3 cursor-pointer';
      li.dataset.domingo = item.semana.fim;
      const cats = item.categorias.map((c) => c.nome).join(', ') || 'sem categorias';
      li.innerHTML = `<span class="font-semibold nums">${formatarDataBr(item.semana.inicio)} a ${formatarDataBr(item.semana.fim)}</span>
        <span class="block text-sm text-[var(--text-3)]">Gasto ${formatarReaisDeCentavos(item.gastoSemanaCentavos)} · meta ${formatarReaisDeCentavos(item.metaSemanaCentavos)} · ${cats}</span>`;
      hist.appendChild(li);
    });
  }
  renderizarConferencia();
  if (!document.getElementById('drillBackdrop')?.classList.contains('hidden')) {
    renderizarDrilldown();
  }
}

function renderizarConferencia() {
  const container = document.getElementById('conferenciaContas');
  const dataEl = document.getElementById('conferenciaData');
  if (!container || !dataEl) return;
  if (!dataEl.value) dataEl.value = semanaFechada(dataIsoSaoPaulo()).fim;
  const saldos = saldosPorConta(lancamentos);
  const alertaBb = alertaChequeBbAtual(saldos.bb || 0);
  container.innerHTML = CONTAS_PADRAO.map((c) => {
    const extra =
      c.id === 'bb' && alertaBb.ativo
        ? `<p class="text-xs font-semibold text-red-700 dark:text-red-300 mt-1">${alertaBb.mensagem}</p><p class="text-xs text-red-700 dark:text-red-300">${alertaBb.lembrete}</p>`
        : '';
    return `<div class="flex flex-wrap gap-3 items-end">
      <div class="flex-1 min-w-[8rem]">
        <p class="text-sm font-medium">${c.nome}</p>
        <p class="text-xs text-gray-500">Calculado: ${formatarReaisDeCentavos(saldos[c.id] || 0)}</p>
        ${extra}
      </div>
      <div>
        <label class="text-xs" for="extrato-${c.id}">Extrato (R$)</label>
        <input type="number" step="0.01" id="extrato-${c.id}" class="conferencia-extrato mt-1 block w-36 rounded-md h-10 px-3" data-conta="${c.id}">
      </div>
    </div>`;
  }).join('');
  const hist = document.getElementById('conferenciaHistorico');
  const vazia = document.getElementById('conferenciaHistoricoVazio');
  const lista = allData.conferencias || [];
  hist.innerHTML = '';
  vazia.classList.toggle('hidden', lista.length > 0);
  lista.forEach((conf) => {
    const li = document.createElement('li');
    const detalhes = (conf.contas || [])
      .map((item) => {
        const nome = CONTAS_PADRAO.find((c) => c.id === item.contaId)?.nome || item.contaId;
        const ajuste = item.diferencaCentavos
          ? `ajuste ${formatarReaisDeCentavos(item.diferencaCentavos)}`
          : 'sem ajuste';
        return `${nome}: extrato ${formatarReaisDeCentavos(item.saldoExtratoCentavos)} (${ajuste})`;
      })
      .join(' · ');
    li.textContent = `${formatarDataBr(conf.data)} · ${detalhes}`;
    hist.appendChild(li);
  });
}

function periodoItensAtual() {
  const hojeIso = dataIsoSaoPaulo();
  const { semana } = semanaDetalheSelecionada(hojeIso);
  const ciclo = cicloSelecionado(hojeIso);
  const mes =
    abaAtual === 'resumo'
      ? partesDeIso(semana.inicio)
      : partesDeIso(ciclo.inicio);
  return periodoDaVisaoAberta(visaoItensTipo, {
    hojeIso,
    year: mes.year,
    month: mes.month,
    semana,
    ciclo,
  });
}

function gruposItensAtual() {
  return totaisPorItem(lancamentos, {
    ...periodoItensAtual(),
    aliases: allData.itemAliases || {},
  });
}

function renderizarTotaisItens() {
  const lista = document.getElementById('listaTotaisItens');
  const vazia = document.getElementById('listaTotaisItensVazia');
  const periodoEl = document.getElementById('visaoItensPeriodo');
  if (!lista || !vazia || !periodoEl) return;
  const periodo = periodoItensAtual();
  const rotulo =
    visaoItensTipo === 'semana' ? 'Semana' : visaoItensTipo === 'ciclo' ? 'Ciclo' : 'Mês';
  periodoEl.textContent = `${rotulo}: ${formatarDataBr(periodo.inicio)} a ${formatarDataBr(periodo.fim)}`;
  document.querySelectorAll('.visao-item-btn').forEach((btn) => {
    const ativa = btn.dataset.visao === visaoItensTipo;
    btn.className = `${ativa ? 'tab-ativa' : 'tab-inativa'} visao-item-btn px-3 py-1 rounded-md text-sm font-semibold`;
  });
  const grupos = gruposItensAtual();
  lista.innerHTML = '';
  vazia.classList.toggle('hidden', grupos.length > 0);
  grupos.forEach((grupo) => {
    const li = document.createElement('li');
    li.innerHTML = `<button type="button" class="item-total-btn w-full text-left py-2 flex justify-between gap-2" data-chave="${escapeHtmlAttr(grupo.chave)}">
      <span>${escapeHtmlAttr(grupo.nome)}</span>
      <span class="font-semibold">${formatarReaisDeCentavos(grupo.totalCentavos)}</span>
    </button>`;
    lista.appendChild(li);
  });
  if (itemAbertoChave) {
    const ainda = grupos.find((g) => g.chave === itemAbertoChave);
    if (ainda) mostrarDetalheItem(ainda.chave);
    else {
      itemAbertoChave = null;
      document.getElementById('detalheItem')?.classList.add('hidden');
    }
  }
}

function mostrarDetalheItem(chave) {
  const grupos = gruposItensAtual();
  const grupo = grupos.find((g) => g.chave === chave);
  const painel = document.getElementById('detalheItem');
  const select = document.getElementById('juntarItemSelect');
  if (!painel || !grupo) return;
  itemAbertoChave = chave;
  painel.classList.remove('hidden');
  document.getElementById('detalheItemTitulo').textContent = grupo.nome;
  document.getElementById('detalheItemTotal').textContent =
    `Total na visão aberta: ${formatarReaisDeCentavos(grupo.totalCentavos)}`;
  const ul = document.getElementById('detalheItemCompras');
  ul.innerHTML = '';
  grupo.compras.forEach((compra) => {
    const li = document.createElement('li');
    li.textContent = `${formatarDataBr(compra.data)} · ${compra.nome}: ${formatarReaisDeCentavos(compra.valorCentavos)}`;
    ul.appendChild(li);
  });
  select.innerHTML = grupos
    .filter((g) => g.chave !== grupo.chave)
    .map((g) => `<option value="${escapeHtmlAttr(g.chave)}">${escapeHtmlAttr(g.nome)}</option>`)
    .join('');
  select.disabled = select.options.length === 0;
  document.getElementById('juntarItemBtn').disabled = select.disabled;
}

const getMonthKey = () => chaveMes(visaoMes.year, visaoMes.month);
const formatarMoeda = (valor) => (valor || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const formatarDisplayMes = () => formatarMesAno(visaoMes.year, visaoMes.month);
const escapeHtmlAttr = (str) =>
  String(str).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const valorMinhaParte = (gasto) => (gasto.dividido ? gasto.valor / 2 : gasto.valor);
const visivelNaListaFixos = (gasto) => gasto.status !== 'removido';
const contaNosTotaisFixos = (gasto) => gasto.status !== 'quitado' && gasto.status !== 'removido';

const atualizarParteDividida = (tr, gasto) => {
  if (!tr) return;
  let parteEl = tr.querySelector('.dividido-parte');
  if (gasto.dividido) {
    const texto = `Sua parte: ${formatarMoeda(valorMinhaParte(gasto))}`;
    if (parteEl) parteEl.textContent = texto;
    else {
      parteEl = document.createElement('p');
      parteEl.className = 'dividido-parte text-xs text-indigo-600 dark:text-indigo-400 mt-0.5';
      parteEl.textContent = texto;
      tr.querySelector('.valor-cell')?.appendChild(parteEl);
    }
  } else if (parteEl) {
    parteEl.remove();
  }
};

function renderizarMigracaoParcelas(gastos) {
  const caixa = document.getElementById('migracaoParcelas');
  const listaEl = document.getElementById('listaMigracao');
  if (!caixa || !listaEl) return;
  const sugestoes = sugerirMigracaoParcelas(gastos).filter((s) => !s.jaConvertido);
  const converativeis = sugestoes.filter((s) => s.analise.convertivel);
  const ambiguas = sugestoes.filter((s) => s.analise.ambigua);
  if (converativeis.length === 0 && ambiguas.length === 0) {
    caixa.classList.add('hidden');
    listaEl.innerHTML = '';
    return;
  }
  caixa.classList.remove('hidden');
  listaEl.innerHTML = '';
  converativeis.forEach((s) => {
    const li = document.createElement('label');
    li.className = 'flex items-start gap-2 text-sm py-1';
    li.innerHTML = `<input type="checkbox" class="migrar-item h-4 w-4 mt-1" data-index="${s.index}" checked>
      <span>Converter <strong>${escapeHtmlAttr(s.gasto.descricao)}</strong> para nome “${escapeHtmlAttr(s.analise.descricaoLimpa)}” e parcela ${s.analise.parcelaAtual}/${s.analise.parcelaTotal}</span>`;
    listaEl.appendChild(li);
  });
  ambiguas.forEach((s) => {
    const p = document.createElement('p');
    p.className = 'text-xs text-gray-500 py-1';
    p.textContent = `Não convertido automaticamente (ambíguo ou inválido): ${s.gasto.descricao}`;
    listaEl.appendChild(p);
  });
}

function showSaveButton() {
  if (hasUnsavedChanges) return;
  hasUnsavedChanges = true;
  saveChangesBtn.classList.remove('hidden');
  saveStatusText.textContent = 'Você tem alterações não salvas.';
}

async function handleSaveChanges() {
  if (!hasUnsavedChanges || !userId) return;

  saveChangesBtn.disabled = true;
  saveChangesBtn.textContent = 'Salvando...';
  saveStatusText.textContent = '';

  try {
    // Mesmo contrato de antes: reescreve o documento users/{uid} inteiro
    // (gastos fixos por mês). Lançamentos futuros ficam na subcoleção e não entram aqui.
    await setDoc(doc(db, COLECAO_USUARIOS, userId), allData);
    saveChangesBtn.classList.add('hidden');
    saveStatusText.textContent = 'Salvo com sucesso!';
    hasUnsavedChanges = false;
  } catch (error) {
    console.error('Erro ao salvar:', error);
    saveStatusText.textContent = 'Erro ao salvar. Tente novamente.';
  } finally {
    saveChangesBtn.disabled = false;
    saveChangesBtn.textContent = 'Salvar Alterações';
    setTimeout(() => {
      if (!hasUnsavedChanges) saveStatusText.textContent = '';
    }, 3000);
  }
}

const handleLogin = () => {
  const provider = new GoogleAuthProvider();
  signInWithPopup(auth, provider).catch((error) => {
    if (error?.code === 'auth/popup-blocked' || error?.code === 'auth/operation-not-supported-in-this-environment') {
      return signInWithRedirect(auth, provider);
    }
    console.error('Erro no login com Google:', error);
  });
};

const handleLogout = () => {
  if (hasUnsavedChanges && !confirm('Você tem alterações não salvas. Deseja sair mesmo assim?')) {
    return;
  }
  signOut(auth).catch((error) => console.error('Erro no logout:', error));
};

const renderizarTabela = (gastos) => {
  tabelaGastos.innerHTML = '';
  const visiveis = gastos
    .map((gasto, index) => ({ gasto, index }))
    .filter(({ gasto }) => visivelNaListaFixos(gasto));
  tabelaVaziaMsg.style.display = visiveis.length === 0 ? 'block' : 'none';
  visiveis.forEach(({ gasto, index }) => {
    if (gasto.dividido === undefined) gasto.dividido = false;
    const tr = document.createElement('tr');
    const parcela = rotuloParcela(gasto);
    const classeStatus =
      gasto.status === 'pago' ? 'status-pago' : gasto.status === 'quitado' ? 'bg-gray-200 dark:bg-gray-700' : 'status-pendente';
    tr.className = `transition-colors duration-300 ${classeStatus}`;
    const parcelaHtml = Number.isInteger(gasto.parcelaAtual)
      ? `<div class="flex items-center gap-1 mt-1 text-xs">Parcela <input type="number" class="parcela-atual w-14 h-8 rounded px-1" data-index="${index}" value="${gasto.parcelaAtual}" min="1"> / <input type="number" class="parcela-total w-14 h-8 rounded px-1" data-index="${index}" value="${gasto.parcelaTotal}" min="2"></div>`
      : parcela
        ? `<p class="text-xs text-gray-500 mt-1">${parcela}</p>`
        : '';
    tr.innerHTML = `
                    <td class="table-cell"><input type="text" class="descricao-input text-sm font-medium" value="${escapeHtmlAttr(gasto.descricao)}" data-index="${index}">${parcelaHtml}</td>
                    <td class="table-cell valor-cell"><input type="number" class="valor-input" value="${gasto.valor.toFixed(2)}" data-index="${index}" step="0.01" title="Valor total da fatura">${gasto.dividido ? `<p class="dividido-parte text-xs text-indigo-600 dark:text-indigo-400 mt-0.5">Sua parte: ${formatarMoeda(valorMinhaParte(gasto))}</p>` : ''}</td>
                    <td class="table-cell text-center"><label class="inline-flex items-center justify-center cursor-pointer" title="Dividir com esposa (metade para você)"><input type="checkbox" class="dividido-checkbox h-5 w-5 rounded" data-index="${index}" ${gasto.dividido ? 'checked' : ''}><span class="sr-only">Dividido</span></label></td>
                    <td class="table-cell"><select class="status-select w-full h-10 rounded-md" data-index="${index}"><option value="pendente" ${gasto.status === 'pendente' ? 'selected' : ''}>Pendente</option><option value="pago" ${gasto.status === 'pago' ? 'selected' : ''}>Pago</option><option value="quitado" ${gasto.status === 'quitado' ? 'selected' : ''}>Quitado</option></select></td>
                    <td class="table-cell text-center"><button class="delete-btn text-red-500 hover:text-red-700" data-index="${index}"><svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 mx-auto" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" /></svg></button></td>
                `;
    tabelaGastos.appendChild(tr);
  });
  atualizarTotais(gastos);
  renderizarMigracaoParcelas(gastos);
};

const atualizarTotais = (gastos = []) => {
  const ativos = gastos.filter(contaNosTotaisFixos);
  const pendentes = ativos.filter((g) => g.status === 'pendente');
  const pagos = ativos.filter((g) => g.status === 'pago');
  const totalPendente = pendentes.reduce((acc, g) => acc + valorMinhaParte(g), 0);
  const totalPago = pagos.reduce((acc, g) => acc + valorMinhaParte(g), 0);
  const totalGeral = ativos.reduce((acc, g) => acc + valorMinhaParte(g), 0);
  const faturaPendente = pendentes.reduce((acc, g) => acc + g.valor, 0);
  const faturaPago = pagos.reduce((acc, g) => acc + g.valor, 0);
  const faturaGeral = ativos.reduce((acc, g) => acc + g.valor, 0);
  totalPendenteEl.textContent = formatarMoeda(totalPendente);
  totalPagoEl.textContent = formatarMoeda(totalPago);
  totalGeralEl.textContent = formatarMoeda(totalGeral);
  totalPendenteFaturaEl.textContent = `Faturas: ${formatarMoeda(faturaPendente)}`;
  totalPagoFaturaEl.textContent = `Faturas: ${formatarMoeda(faturaPago)}`;
  totalGeralFaturaEl.textContent = `Faturas: ${formatarMoeda(faturaGeral)}`;
  const gastosDivididos = ativos.filter((g) => g.dividido);
  const totalContasDivididas = gastosDivididos.reduce((acc, g) => acc + g.valor, 0);
  const parteEsposa = totalContasDivididas / 2;
  totalEsposaEl.textContent = formatarMoeda(parteEsposa);
  totalEsposaDivididoEl.textContent = `Contas divididas: ${formatarMoeda(totalContasDivididas)}`;
};

function garantirFixosMutaveis() {
  const monthKey = getMonthKey();
  if (fixosProjetadosEmTela) {
    allData[monthKey] = fixosRenderCache.map((g) => ({ ...g }));
    fixosProjetadosEmTela = false;
    fixosRenderCache = allData[monthKey];
    document.getElementById('fixosProjecaoAviso')?.classList.add('hidden');
  }
  if (!allData[monthKey]) allData[monthKey] = [];
  return monthKey;
}

const displayMonthData = () => {
  const monthKey = getMonthKey();
  const resultado = gastosDoMesComProjecao(allData, monthKey);
  fixosProjetadosEmTela = Boolean(resultado.soProjecao);
  if (resultado.soProjecao) {
    fixosRenderCache = resultado.gastos;
  } else {
    if (!allData[monthKey]) allData[monthKey] = [];
    fixosRenderCache = allData[monthKey];
  }
  const aviso = document.getElementById('fixosProjecaoAviso');
  if (aviso) aviso.classList.toggle('hidden', !fixosProjetadosEmTela);
  currentMonthDisplay.textContent = formatarDisplayMes();
  renderizarTabela(fixosRenderCache);
  renderizarCiclo();
};

function handleTableActions(event) {
  const target = event.target;
  const monthKey = garantirFixosMutaveis();
  const index = target.dataset.index;
  if (!allData[monthKey] || !allData[monthKey][index]) return;

  const tr = target.closest('tr');
  if (target.classList.contains('status-select')) {
    allData[monthKey][index].status = target.value;
    if (tr) {
      tr.className = `transition-colors duration-300 ${
        target.value === 'pago' ? 'status-pago' : target.value === 'quitado' ? 'bg-gray-200 dark:bg-gray-700' : 'status-pendente'
      }`;
    }
    atualizarTotais(allData[monthKey]);
  } else if (target.classList.contains('valor-input')) {
    const novoValor = parseFloat(target.value);
    if (!isNaN(novoValor) && novoValor >= 0) {
      allData[monthKey][index].valor = novoValor;
      atualizarParteDividida(target.closest('tr'), allData[monthKey][index]);
    }
    atualizarTotais(allData[monthKey]);
  } else if (target.classList.contains('dividido-checkbox')) {
    allData[monthKey][index].dividido = target.checked;
    atualizarParteDividida(target.closest('tr'), allData[monthKey][index]);
    atualizarTotais(allData[monthKey]);
  } else if (target.classList.contains('parcela-atual') || target.classList.contains('parcela-total')) {
    const atual = parseInt(tr.querySelector('.parcela-atual')?.value, 10);
    const total = parseInt(tr.querySelector('.parcela-total')?.value, 10);
    const erro = validarParcela(atual, total);
    if (erro) {
      alert(erro);
      target.value = target.classList.contains('parcela-atual')
        ? allData[monthKey][index].parcelaAtual
        : allData[monthKey][index].parcelaTotal;
      return;
    }
    allData[monthKey][index].parcelaAtual = atual;
    allData[monthKey][index].parcelaTotal = total;
  } else if (target.classList.contains('descricao-input')) {
    const novaDescricao = target.value.trim();
    if (novaDescricao !== '') {
      allData[monthKey][index].descricao = novaDescricao;
    } else {
      target.value = allData[monthKey][index].descricao;
    }
  } else if (target.closest('.delete-btn')) {
    allData[monthKey].splice(target.closest('.delete-btn').dataset.index, 1);
    displayMonthData();
  } else {
    return;
  }
  showSaveButton();
}

const adicionarGasto = () => {
  const descricao = descricaoInput.value.trim();
  const valor = parseFloat(valorInput.value);
  if (descricao === '' || isNaN(valor) || valor <= 0) {
    alert('Preencha a descrição e um valor válido.');
    return;
  }
  const monthKey = garantirFixosMutaveis();
  allData[monthKey].push({ descricao, valor, status: 'pendente', dividido: false });
  descricaoInput.value = '';
  valorInput.value = '';
  descricaoInput.focus();
  displayMonthData();
  showSaveButton();
};

const handleMonthChange = (direction) => {
  if (hasUnsavedChanges && !confirm('Você tem alterações não salvas. Deseja mudar de mês e descartá-las?')) return;
  hasUnsavedChanges = false;
  saveChangesBtn.classList.add('hidden');
  saveStatusText.textContent = '';
  visaoMes = somarMeses(visaoMes.year, visaoMes.month, direction);
  displayMonthData();
};

const handleCopyToNextMonth = () => {
  const currentMonthKey = getMonthKey();
  const gastosAtuais = (fixosRenderCache && fixosRenderCache.length ? fixosRenderCache : allData[currentMonthKey]);
  if (!gastosAtuais || gastosAtuais.length === 0) {
    alert('Não há gastos para copiar.');
    return;
  }
  const proximo = somarMeses(visaoMes.year, visaoMes.month, 1);
  const nextMonthKey = chaveMes(proximo.year, proximo.month);
  const gastosCopiados = JSON.parse(JSON.stringify(gastosAtuais)).filter((gasto) => gasto.status !== 'removido');
  gastosCopiados.forEach((gasto) => {
    if (gasto.status !== 'quitado') gasto.status = 'pendente';
  });
  allData[nextMonthKey] = gastosCopiados;
  showSaveButton();
  handleMonthChange(1);
  alert('Gastos copiados. Clique em "Salvar Alterações" para confirmar.');
};

const showUIForLoggedInUser = (user) => {
  const nome = user.displayName ? user.displayName.split(' ')[0] : 'Usuário';
  welcomeTitle.textContent = `Olá, ${nome}!`;
  loginBtn.classList.add('hidden');
  enterAppBtn.classList.remove('hidden');
  logoutBtn.classList.remove('hidden');
};

const showUIForLoggedOutUser = () => {
  welcomeTitle.textContent = 'Seu Controle Financeiro';
  loginBtn.classList.remove('hidden');
  enterAppBtn.classList.add('hidden');
  logoutBtn.classList.add('hidden');
  appContent.classList.add('hidden');
  homePage.classList.remove('hidden');
  homePage.classList.add('flex');
};

function initialize() {
  try {
    const app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
    getRedirectResult(auth).catch((error) => console.error('Erro no retorno do login:', error));

    onAuthStateChanged(auth, (user) => {
      loadingState.classList.add('hidden');
      homePage.classList.remove('hidden');
      homePage.classList.add('flex');

      if (unsubscribe) unsubscribe();
      if (unsubscribeLancamentos) unsubscribeLancamentos();

      if (user) {
        userId = user.uid;
        showUIForLoggedInUser(user);
        const userDocRef = doc(db, COLECAO_USUARIOS, userId);
        unsubscribe = onSnapshot(userDocRef, (snap) => {
          // Lê o documento legado como está. Campos novos (schemaVersion, contas)
          // só são preenchidos em memória; só sobem no Firestore no "Salvar Alterações".
          allData = prepararDocumentoUsuario(snap.exists() ? snap.data() : {});
          displayMonthData();
          renderizarCiclo();
        });
        unsubscribeLancamentos = onSnapshot(
          collection(db, COLECAO_USUARIOS, userId, SUBCOLECAO_LANCAMENTOS),
          (snap) => {
            lancamentos = snap.docs.map((d) => d.data());
            if (abaAtual === 'lancamentos') renderizarEntradas();
            renderizarCiclo();
          },
        );
      } else {
        userId = null;
        allData = prepararDocumentoUsuario({});
        lancamentos = [];
        hasUnsavedChanges = false;
        saveChangesBtn.classList.add('hidden');
        saveStatusText.textContent = '';
        showUIForLoggedOutUser();
        displayMonthData();
      }
    });

    loginBtn.addEventListener('click', handleLogin);
    logoutBtn.addEventListener('click', handleLogout);
    enterAppBtn.addEventListener('click', () => {
      visaoPrincipalTipo = VISAO_PRINCIPAL_PADRAO;
      homePage.classList.add('hidden');
      appContent.classList.remove('hidden');
      mostrarAba('ciclo');
    });
    saveChangesBtn.addEventListener('click', handleSaveChanges);
    tabelaGastos.addEventListener('change', handleTableActions);
    tabelaGastos.addEventListener('focusout', handleTableActions);
    tabelaGastos.addEventListener('click', handleTableActions);
    addGastoBtn.addEventListener('click', adicionarGasto);
    valorInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') adicionarGasto();
    });
    prevMonthBtn.addEventListener('click', () => handleMonthChange(-1));
    nextMonthBtn.addEventListener('click', () => handleMonthChange(1));
    copyMonthBtn.addEventListener('click', handleCopyToNextMonth);

    const tabCiclo = document.getElementById('tabCiclo');
    const tabResumo = document.getElementById('tabResumo');
    const tabLancamentos = document.getElementById('tabLancamentos');
    const tabFixos = document.getElementById('tabFixos');
    const tabImportar = document.getElementById('tabImportar');
    const tabConfig = document.getElementById('tabConfig');
    const voltarInicioBtn = document.getElementById('voltarInicioBtn');
    const painelCiclo = document.getElementById('painelCiclo');
    const painelResumo = document.getElementById('painelResumo');
    const painelLancamentos = document.getElementById('painelLancamentos');
    const painelFixos = document.getElementById('painelFixos');
    const painelImportar = document.getElementById('painelImportar');
    const painelConfig = document.getElementById('painelConfig');
    const addEntradaBtn = document.getElementById('addEntradaBtn');
    const tabelaEntradas = document.getElementById('tabelaEntradas');
    const classeAba = (ativa) => `${ativa ? 'tab-ativa' : 'tab-inativa'} px-4 py-2 rounded-md text-sm font-semibold`;

    const mostrarAba = (aba) => {
      abaAtual = aba;
      painelCiclo.classList.toggle('hidden', aba !== 'ciclo');
      painelResumo.classList.toggle('hidden', aba !== 'resumo');
      painelLancamentos.classList.toggle('hidden', aba !== 'lancamentos');
      painelFixos.classList.toggle('hidden', aba !== 'fixos');
      painelImportar.classList.toggle('hidden', aba !== 'importar');
      painelConfig?.classList.toggle('hidden', aba !== 'config');
      tabCiclo.className = classeAba(aba === 'ciclo');
      tabResumo.className = classeAba(aba === 'resumo');
      tabLancamentos.className = classeAba(aba === 'lancamentos');
      tabFixos.className = classeAba(aba === 'fixos');
      tabImportar.className = classeAba(aba === 'importar');
      if (tabConfig) tabConfig.className = classeAba(aba === 'config');
      if (aba === 'lancamentos') renderizarEntradas();
      if (aba === 'ciclo') renderizarCiclo();
      if (aba === 'resumo') renderizarResumoSemanal();
      if (aba === 'config') preencherConfiguracoes();
    };

    const preencherSelectsEntrada = () => {
      const contaSel = document.getElementById('entradaConta');
      const origemSel = document.getElementById('entradaOrigem');
      contaSel.innerHTML = CONTAS_PADRAO.map((c) => `<option value="${c.id}">${c.nome}</option>`).join('');
      origemSel.innerHTML = ORIGENS_ENTRADA.map((o) => `<option value="${o.id}">${o.nome}</option>`).join('');
      document.getElementById('entradaData').value = dataIsoSaoPaulo();
      document.getElementById('saidaConta').innerHTML = CONTAS_PADRAO.map((c) => `<option value="${c.id}">${c.nome}</option>`).join('');
      document.getElementById('saidaCategoria').innerHTML =
        '<option value="">Selecione</option>' + CATEGORIAS.map((c) => `<option value="${c.id}">${c.nome}</option>`).join('');
      document.getElementById('saidaForma').innerHTML =
        '<option value="">Selecione</option>' + FORMAS_PAGAMENTO.map((f) => `<option value="${f.id}">${f.nome}</option>`).join('');
      document.getElementById('saidaData').value = dataIsoSaoPaulo();
      document.getElementById('saidaConta').value = 'bb';
      document.getElementById('transfOrigem').innerHTML = CONTAS_PADRAO.map((c) => `<option value="${c.id}">${c.nome}</option>`).join('');
      document.getElementById('transfDestino').innerHTML = CONTAS_PADRAO.map((c) => `<option value="${c.id}">${c.nome}</option>`).join('');
      document.getElementById('transfOrigem').value = 'nubank-pj';
      document.getElementById('transfDestino').value = 'mercado-pago';
      document.getElementById('transfData').value = dataIsoSaoPaulo();
    };

    const nomeConta = (id) => CONTAS_PADRAO.find((c) => c.id === id)?.nome || id;

    const renderizarSaldoContas = () => {
      const cards = document.getElementById('cardsSaldoContas');
      const saldos = saldosPorConta(lancamentos);
      const alertaBb = alertaChequeBbAtual(saldos.bb || 0);
      cards.innerHTML = CONTAS_PADRAO.map((c) => {
        const destaque = c.id === 'bb' && alertaBb.ativo ? ' ring-2 ring-red-500' : '';
        const extra =
          c.id === 'bb' && alertaBb.ativo
            ? `<p class="text-xs font-semibold text-red-700 dark:text-red-300 mt-2">${alertaBb.mensagem}</p><p class="text-xs text-red-700 dark:text-red-300">${alertaBb.lembrete}</p>`
            : `<p class="text-xs text-gray-500 mt-1">Entradas recebidas menos caixa</p>`;
        return `<div class="bg-white dark:bg-gray-800 rounded-lg p-4 shadow border dark:border-gray-700${destaque}"><h3 class="text-sm text-gray-500">${c.nome}</h3><p class="text-xl font-semibold">${formatarReaisDeCentavos(saldos[c.id] || 0)}</p>${extra}</div>`;
      }).join('');
      preencherAlertaChequeEspecial(saldos.bb || 0, {
        caixa: 'lancamentosChequeEspecial',
        msg: 'lancamentosChequeEspecialMsg',
        lembrete: 'lancamentosChequeEspecialLembrete',
      });
      const reservado = document.getElementById('reservadoFatura');
      const valor = valorReservadoFatura(lancamentos);
      reservado.textContent = `Reservado para a fatura: ${formatarReaisDeCentavos(valor)}`;
    };

    const preencherConfiguracoes = () => {
      const input = document.getElementById('configLimiteCheque');
      if (!input) return;
      const limite = limiteChequeEspecialBbCentavos(allData.contas);
      input.value = limite ? (limite / 100).toFixed(2) : '';
    };

    renderizarEntradas = () => {
      const tbody = document.getElementById('tabelaEntradas');
      const vazia = document.getElementById('tabelaEntradasVazia');
      const entradas = lancamentos
        .filter((l) => l.tipo === 'entrada')
        .sort((a, b) => String(b.data).localeCompare(String(a.data)));
      tbody.innerHTML = '';
      vazia.style.display = entradas.length === 0 ? 'block' : 'none';
      entradas.forEach((entrada) => {
        const tr = document.createElement('tr');
        const prevista = entrada.situacao === 'prevista';
        tr.innerHTML = `
          <td class="table-cell text-sm">${entrada.data}</td>
          <td class="table-cell text-sm">${escapeHtmlAttr(entrada.descricao || ORIGENS_ENTRADA.find((o) => o.id === entrada.origemEntrada)?.nome || '')}</td>
          <td class="table-cell text-sm">${nomeConta(entrada.contaId)}</td>
          <td class="table-cell text-sm">${formatarReaisDeCentavos(entrada.valorCentavos)}</td>
          <td class="table-cell text-sm">${prevista ? 'Prevista (fora do saldo)' : 'Recebida'}</td>
          <td class="table-cell text-center space-x-2">
            <button type="button" class="entrada-situacao text-indigo-600 text-sm font-semibold" data-id="${entrada.id}">${prevista ? 'Marcar como recebida' : 'Desmarcar recebimento'}</button>
            <button type="button" class="entrada-excluir text-red-500 text-sm" data-id="${entrada.id}">Excluir</button>
          </td>`;
        tbody.appendChild(tr);
      });
      renderizarSaldoContas();
      renderizarSaidas();
    };

    const nomeCategoria = (id) => CATEGORIAS.find((c) => c.id === id)?.nome || id;
    const nomeForma = (id) => FORMAS_PAGAMENTO.find((f) => f.id === id)?.nome || id;

    const renderizarSaidas = () => {
      const tbody = document.getElementById('tabelaSaidas');
      const vazia = document.getElementById('tabelaSaidasVazia');
      const totaisEl = document.getElementById('totaisCategoria');
      if (!tbody) return;
      const saidas = lancamentos
        .filter((l) => l.tipo === 'saida')
        .sort((a, b) => String(b.data).localeCompare(String(a.data)));
      const gastos = saidas.filter((l) => !l.pagamentoFatura);
      tbody.innerHTML = '';
      vazia.style.display = saidas.length === 0 ? 'block' : 'none';
      saidas.forEach((saida) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td class="table-cell text-sm">${saida.data}</td>
          <td class="table-cell text-sm">${escapeHtmlAttr(saida.descricao || '')}</td>
          <td class="table-cell text-sm">${saida.pagamentoFatura ? 'Fatura (não é gasto)' : nomeCategoria(saida.categoria)}</td>
          <td class="table-cell text-sm">${saida.pagamentoFatura ? 'Pagamento da fatura' : nomeForma(saida.formaPagamento)}</td>
          <td class="table-cell text-sm">${
            saida.pagamentoFatura
              ? formatarReaisDeCentavos(saida.valorCentavos)
              : `${formatarReaisDeCentavos(valorGastoNiltonCentavos(saida, lancamentos))}${
                  valorAReceberCentavos(saida, lancamentos)
                    ? ` <span class="text-xs text-gray-500">(de ${formatarReaisDeCentavos(saida.valorCentavos)})</span>`
                    : ''
                }`
          }</td>
          <td class="table-cell text-center">
            <button type="button" class="saida-excluir text-red-500 text-sm" data-id="${saida.id}">Excluir</button>
          </td>`;
        tr.className = 'saida-linha cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/60';
        tr.dataset.id = saida.id;
        tbody.appendChild(tr);
      });
      const porCat = gastosPorCategoria(gastos, lancamentos);
      totaisEl.innerHTML = CATEGORIAS.map((c) =>
        porCat[c.id]
          ? `<span class="px-2 py-1 rounded bg-gray-100 dark:bg-gray-700">${c.nome}: ${formatarReaisDeCentavos(porCat[c.id])}</span>`
          : '',
      ).join('');
      renderizarTransferencias();
      renderizarReembolsosPendentes();
    };

    const renderizarReembolsosPendentes = () => {
      const lista = document.getElementById('listaReembolsosPendentes');
      const vazia = document.getElementById('reembolsosVazia');
      if (!lista) return;
      const pendentes = reembolsosPendentes(lancamentos).sort((a, b) =>
        String(b.data).localeCompare(String(a.data)),
      );
      lista.innerHTML = '';
      vazia.style.display = pendentes.length === 0 ? 'block' : 'none';
      const opcoesConta = CONTAS_PADRAO.map(
        (c) => `<option value="${c.id}" ${c.id === 'bb' ? 'selected' : ''}>${c.nome}</option>`,
      ).join('');
      pendentes.forEach((entrada) => {
        const li = document.createElement('li');
        li.className = 'py-3 flex flex-wrap items-center justify-between gap-2 text-sm';
        li.innerHTML = `<span>${entrada.data} · ${escapeHtmlAttr(entrada.descricao || 'Reembolso')} · ${formatarReaisDeCentavos(entrada.valorCentavos)}</span>
          <span class="flex items-center gap-2">
            <select class="reemb-conta rounded-md h-9 px-2" data-id="${entrada.id}" aria-label="Conta em que caiu">${opcoesConta}</select>
            <button type="button" class="reemb-receber text-indigo-600 font-semibold" data-id="${entrada.id}">Marcar como recebido</button>
          </span>`;
        const select = li.querySelector('select');
        if (select) select.value = entrada.contaId || 'bb';
        lista.appendChild(li);
      });
    };

    const renderizarTransferencias = () => {
      const lista = document.getElementById('listaTransferencias');
      const vazia = document.getElementById('transfVazia');
      if (!lista) return;
      const transfs = lancamentos
        .filter((l) => l.tipo === 'transferencia')
        .sort((a, b) => String(b.data).localeCompare(String(a.data)));
      lista.innerHTML = '';
      vazia.style.display = transfs.length === 0 ? 'block' : 'none';
      transfs.forEach((t) => {
        const li = document.createElement('li');
        li.className = 'py-2 flex justify-between gap-2 text-sm';
        li.innerHTML = `<span>${t.data} · ${nomeConta(t.contaId)} → ${nomeConta(t.contaDestinoId)} · ${formatarReaisDeCentavos(t.valorCentavos)}</span>
          <button type="button" class="transf-excluir text-red-500" data-id="${t.id}">Excluir</button>`;
        lista.appendChild(li);
      });
      renderizarAjustes();
    };

    const renderizarAjustes = () => {
      const lista = document.getElementById('listaAjustes');
      const vazia = document.getElementById('ajustesVazia');
      if (!lista) return;
      const ajustes = lancamentos
        .filter((l) => l.tipo === 'ajuste')
        .sort((a, b) => String(b.data).localeCompare(String(a.data)));
      lista.innerHTML = '';
      vazia.style.display = ajustes.length === 0 ? 'block' : 'none';
      ajustes.forEach((a) => {
        const li = document.createElement('li');
        li.className = 'py-2 flex justify-between gap-2 text-sm';
        li.innerHTML = `<span>${a.data} · ${nomeConta(a.contaId)} · ${formatarReaisDeCentavos(a.valorCentavos)} · ${escapeHtmlAttr(a.descricao || 'Ajuste')}</span>
          <button type="button" class="ajuste-excluir text-red-500" data-id="${a.id}">Excluir</button>`;
        lista.appendChild(li);
      });
    };

    const mostrarErroEntrada = (msg) => {
      const el = document.getElementById('entradaErro');
      el.textContent = msg || '';
      el.classList.toggle('hidden', !msg);
    };

    const aplicarAvancoSeSalarioRecebido = async (anterior, lancamento) => {
      const virouRecebido =
        lancamento.tipo === 'entrada' &&
        lancamento.origemEntrada === 'salario' &&
        lancamento.situacao === 'recebida' &&
        anterior?.situacao !== 'recebida';
      if (!virouRecebido) return;
      const cicloId = cicloIdDoSalario(lancamento.data);
      const { dados, alterou } = avancarParcelasNoDocumento(allData, cicloId);
      allData = dados;
      if (alterou) {
        displayMonthData();
        hasUnsavedChanges = true;
        saveChangesBtn.classList.remove('hidden');
        saveStatusText.textContent = 'Parcelas avançadas com o salário. Salvando gastos fixos...';
        if (userId) await handleSaveChanges();
        else showSaveButton();
      }
    };

    const persistirLancamento = async (lancamento) => {
      const anterior = lancamentos.find((l) => l.id === lancamento.id);
      if (!userId) {
        const idx = lancamentos.findIndex((l) => l.id === lancamento.id);
        if (idx >= 0) lancamentos[idx] = lancamento;
        else lancamentos = [...lancamentos, lancamento];
        await aplicarAvancoSeSalarioRecebido(anterior, lancamento);
        renderizarEntradas();
        return;
      }
      await setDoc(doc(db, COLECAO_USUARIOS, userId, SUBCOLECAO_LANCAMENTOS, lancamento.id), lancamento);
      await aplicarAvancoSeSalarioRecebido(anterior, lancamento);
    };

    document.getElementById('conferenciaConfirmarBtn')?.addEventListener('click', async () => {
      const erroEl = document.getElementById('conferenciaErro');
      const mostrar = (msg) => {
        erroEl.textContent = msg || '';
        erroEl.classList.toggle('hidden', !msg);
      };
      mostrar('');
      const data = document.getElementById('conferenciaData').value;
      const extratosCentavos = {};
      document.querySelectorAll('.conferencia-extrato').forEach((input) => {
        const bruto = input.value.trim();
        if (bruto === '') return;
        const n = parseFloat(bruto.replace(',', '.'));
        if (!Number.isFinite(n)) return;
        extratosCentavos[input.dataset.conta] = reaisParaCentavos(n);
      });
      const resultado = confirmarConferencia({
        lancamentos,
        data,
        extratosCentavos,
        historico: allData.conferencias || [],
      });
      if (resultado.erro) {
        mostrar(resultado.erro);
        return;
      }
      try {
        for (const ajuste of resultado.ajustes) {
          await persistirLancamento(ajuste);
        }
        allData.conferencias = resultado.historico;
        renderizarConferencia();
        renderizarCiclo();
        renderizarEntradas();
        showSaveButton();
        if (userId) await handleSaveChanges();
      } catch (erro) {
        console.error(erro);
        mostrar(erro.message || 'Não foi possível gravar a conferência.');
      }
    });

    document.getElementById('listaAjustes')?.addEventListener('click', async (event) => {
      const botao = event.target.closest('.ajuste-excluir');
      if (!botao) return;
      if (!confirm('Excluir este ajuste?')) return;
      const id = botao.dataset.id;
      try {
        if (userId) await deleteDoc(doc(db, COLECAO_USUARIOS, userId, SUBCOLECAO_LANCAMENTOS, id));
        else {
          lancamentos = lancamentos.filter((l) => l.id !== id);
          renderizarEntradas();
        }
      } catch (erro) {
        console.error(erro);
        alert('Não foi possível excluir o ajuste.');
      }
    });

    const adicionarEntrada = async () => {
      mostrarErroEntrada('');
      const data = document.getElementById('entradaData').value;
      const valor = parseFloat(document.getElementById('entradaValor').value);
      const contaId = document.getElementById('entradaConta').value;
      const origemEntrada = document.getElementById('entradaOrigem').value;
      const situacao = document.getElementById('entradaSituacao').value;
      const descricao = document.getElementById('entradaDescricao').value.trim();
      if (!data) {
        mostrarErroEntrada('Informe a data.');
        return;
      }
      if (isNaN(valor) || valor <= 0) {
        mostrarErroEntrada('Informe um valor válido.');
        return;
      }
      try {
        const lancamento = criarLancamento({
          tipo: 'entrada',
          data,
          valorCentavos: reaisParaCentavos(valor),
          contaId,
          origemEntrada,
          situacao,
          descricao: descricao || ORIGENS_ENTRADA.find((o) => o.id === origemEntrada)?.nome || 'Entrada',
        });
        await persistirLancamento(lancamento);
        document.getElementById('entradaValor').value = '';
        document.getElementById('entradaDescricao').value = '';
        if (!userId) renderizarEntradas();
      } catch (erro) {
        mostrarErroEntrada(erro.message || 'Não foi possível salvar a entrada.');
      }
    };

    document.getElementById('listaReembolsosPendentes')?.addEventListener('click', async (event) => {
      const botao = event.target.closest('.reemb-receber');
      if (!botao) return;
      const id = botao.dataset.id;
      const atual = lancamentos.find((l) => l.id === id);
      if (!atual) return;
      const contaId = botao.parentElement?.querySelector('.reemb-conta')?.value || atual.contaId || 'bb';
      try {
        await persistirLancamento({ ...atual, situacao: 'recebida', contaId });
        if (!userId) renderizarEntradas();
      } catch (erro) {
        console.error(erro);
        alert('Não foi possível marcar o reembolso como recebido.');
      }
    });

    tabelaEntradas.addEventListener('click', async (event) => {
      const botaoSit = event.target.closest('.entrada-situacao');
      const botaoExc = event.target.closest('.entrada-excluir');
      const id = botaoSit?.dataset.id || botaoExc?.dataset.id;
      if (!id) return;
      const atual = lancamentos.find((l) => l.id === id);
      if (!atual) return;
      try {
        if (botaoSit) {
          const proxima = atual.situacao === 'recebida' ? 'prevista' : 'recebida';
          await persistirLancamento({ ...atual, situacao: proxima });
          if (!userId) {
            atual.situacao = proxima;
            renderizarEntradas();
          }
        } else if (botaoExc) {
          if (!confirm('Excluir esta entrada?')) return;
          if (userId) {
            await deleteDoc(doc(db, COLECAO_USUARIOS, userId, SUBCOLECAO_LANCAMENTOS, id));
          } else {
            lancamentos = lancamentos.filter((l) => l.id !== id);
            renderizarEntradas();
          }
        }
      } catch (erro) {
        console.error(erro);
        alert('Não foi possível atualizar a entrada.');
      }
    });

    document.getElementById('visaoItensBotoes')?.addEventListener('click', (event) => {
      const btn = event.target.closest('.visao-item-btn');
      if (!btn) return;
      visaoItensTipo = btn.dataset.visao;
      renderizarTotaisItens();
    });
    document.getElementById('listaTotaisItens')?.addEventListener('click', (event) => {
      const btn = event.target.closest('.item-total-btn');
      if (!btn) return;
      mostrarDetalheItem(btn.dataset.chave);
    });
    document.getElementById('juntarItemBtn')?.addEventListener('click', () => {
      const select = document.getElementById('juntarItemSelect');
      if (!itemAbertoChave || !select?.value) return;
      allData.itemAliases = aliasesAposJuncao(allData.itemAliases || {}, itemAbertoChave, select.value);
      itemAbertoChave = chaveCanonico(itemAbertoChave, allData.itemAliases);
      renderizarTotaisItens();
      showSaveButton();
      if (userId) handleSaveChanges();
    });
    document.getElementById('detalheSaidaItens')?.addEventListener('click', (event) => {
      const btn = event.target.closest('.item-do-gasto');
      if (!btn) return;
      mostrarAba('ciclo');
      mostrarDetalheItem(btn.dataset.chave);
    });
    let previewAtual = null;
    const mostrarErroImportar = (msg) => {
      const el = document.getElementById('importarErro');
      el.textContent = msg || '';
      el.classList.toggle('hidden', !msg);
    };
    const renderizarPreviewImportacao = (preview) => {
      previewAtual = preview;
      const painel = document.getElementById('importarPreviewPainel');
      const tbody = document.getElementById('importarPreviewTabela');
      const resumo = document.getElementById('importarResumo');
      const confirmar = document.getElementById('importarConfirmarBtn');
      painel.classList.remove('hidden');
      resumo.textContent = `${preview.qtdOk} novo(s) · ${preview.qtdIgnorado} já existente(s) ou repetido(s) · ${preview.qtdErro} com erro. Só os novos serão gravados.`;
      tbody.innerHTML = '';
      preview.linhas.forEach((linha) => {
        const tr = document.createElement('tr');
        const lanc = linha.lancamento;
        const descricao = lanc
          ? `${lanc.data} · ${lanc.tipo} · ${formatarReaisDeCentavos(lanc.valorCentavos)} · ${lanc.descricao || lanc.id}`
          : '—';
        const detalhe = linha.erros.length ? linha.erros.join(' ') : (lanc?.itens || []).map((i) => i.nome).join(', ') || 'sem itens';
        tr.innerHTML = `<td class="table-cell">${linha.numero}</td>
          <td class="table-cell">${linha.status}</td>
          <td class="table-cell">${escapeHtmlAttr(descricao)}</td>
          <td class="table-cell">${escapeHtmlAttr(detalhe)}</td>`;
        tbody.appendChild(tr);
      });
      confirmar.disabled = preview.qtdOk === 0;
    };
    const gerarPreviewImportacao = () => {
      mostrarErroImportar('');
      document.getElementById('importarStatus').textContent = '';
      const texto = document.getElementById('importarTexto').value;
      if (!texto.trim()) {
        mostrarErroImportar('Cole o texto ou escolha um arquivo.');
        return;
      }
      const ids = lancamentos.map((l) => l.id);
      renderizarPreviewImportacao(previewImportacao(texto, ids));
    };
    document.getElementById('importarPreviewBtn')?.addEventListener('click', gerarPreviewImportacao);
    document.getElementById('importarArquivo')?.addEventListener('change', async (event) => {
      const arquivo = event.target.files?.[0];
      if (!arquivo) return;
      const texto = await arquivo.text();
      document.getElementById('importarTexto').value = texto;
      gerarPreviewImportacao();
    });
    document.getElementById('importarConfirmarBtn')?.addEventListener('click', async () => {
      const novos = lancamentosParaGravar(previewAtual);
      if (!novos.length) {
        mostrarErroImportar('Nenhum lançamento novo para gravar.');
        return;
      }
      const confirmar = document.getElementById('importarConfirmarBtn');
      confirmar.disabled = true;
      document.getElementById('importarStatus').textContent = 'Gravando…';
      let gravados = 0;
      try {
        for (const lancamento of novos) {
          await persistirLancamento(lancamento);
          gravados += 1;
        }
        renderizarCiclo();
        renderizarEntradas();
        const ids = lancamentos.map((l) => l.id);
        renderizarPreviewImportacao(previewImportacao(document.getElementById('importarTexto').value, ids));
        document.getElementById('importarStatus').textContent =
          `${novos.length} lançamento(s) gravado(s). Indicadores recalculados. Reenvio com o mesmo id será ignorado.`;
      } catch (erro) {
        console.error(erro);
        const semPermissao = erro?.code === 'permission-denied' || /insufficient permissions/i.test(erro?.message || '');
        const dica = semPermissao
          ? ' O Firestore recusou este lançamento: as regras publicadas no Firebase provavelmente estão desatualizadas em relação ao firestore.rules do repositório. Publique as regras e importe de novo; o que já foi gravado será ignorado.'
          : '';
        mostrarErroImportar(
          `Gravados ${gravados} de ${novos.length}. ${erro.message || 'Não foi possível gravar a importação.'}${dica}`,
        );
        // Atualiza a prévia com os ids já gravados, para um novo clique não reenviar o que já está salvo.
        renderizarPreviewImportacao(
          previewImportacao(document.getElementById('importarTexto').value, lancamentos.map((l) => l.id)),
        );
        confirmar.disabled = false;
      }
    });
    tabCiclo.addEventListener('click', () => mostrarAba('ciclo'));
    document.getElementById('visaoPrincipalCicloBtn')?.addEventListener('click', () => {
      visaoPrincipalTipo = 'ciclo';
      renderizarCiclo();
    });
    document.getElementById('visaoPrincipalMesBtn')?.addEventListener('click', () => {
      visaoPrincipalTipo = 'mes';
      renderizarCiclo();
    });
    document.getElementById('visaoMesAnteriorBtn')?.addEventListener('click', () => {
      visaoCalendario = somarMeses(visaoCalendario.year, visaoCalendario.month, -1);
      renderizarVisaoMes();
    });
    document.getElementById('visaoMesProximoBtn')?.addEventListener('click', () => {
      visaoCalendario = somarMeses(visaoCalendario.year, visaoCalendario.month, 1);
      renderizarVisaoMes();
    });
    document.getElementById('cicloAnteriorBtn')?.addEventListener('click', () => {
      const hojeIso = dataIsoSaoPaulo();
      const atual = cicloSelecionado(hojeIso);
      const limite = cicloLimiteParaTras(lancamentos, hojeIso);
      if (!podeVoltarCiclo(atual, limite)) return;
      cicloRefIso = cicloAnterior(atual).inicio;
      renderizarCiclo();
    });
    document.getElementById('cicloProximoBtn')?.addEventListener('click', () => {
      const hojeIso = dataIsoSaoPaulo();
      const atual = cicloSelecionado(hojeIso);
      const cicloHoje = cicloDoSalario(hojeIso);
      if (!podeAvancarCiclo(atual, cicloHoje)) return;
      const seguinte = cicloSeguinte(atual);
      cicloRefIso = cicloEhAtual(seguinte, hojeIso) ? null : seguinte.inicio;
      renderizarCiclo();
    });
    document.getElementById('cicloAtualBtn')?.addEventListener('click', () => {
      cicloRefIso = null;
      renderizarCiclo();
    });
    const copiarTextoResumo = async (registrar) => {
      if (!resumoExibido) return;
      const texto = textoResumoChat(resumoExibido);
      try {
        if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(texto);
        else {
          const area = document.createElement('textarea');
          area.value = texto;
          document.body.appendChild(area);
          area.select();
          document.execCommand('copy');
          area.remove();
        }
      } catch (erro) {
        console.error(erro);
        alert(texto);
      }
      if (registrar) {
        const chave = chaveResumoSemana(resumoExibido.semana);
        allData.resumosSemanaisEnviados = registrarEnvioResumo(
          allData.resumosSemanaisEnviados,
          chave,
          new Date().toISOString(),
        );
        atualizarBarraChatResumo(resumoExibido);
        showSaveButton();
        if (userId) await handleSaveChanges();
      }
    };
    document.getElementById('resumoCopiarBtn')?.addEventListener('click', () => copiarTextoResumo(true));
    document.getElementById('resumoCopiarDeNovoBtn')?.addEventListener('click', () => copiarTextoResumo(false));
    tabResumo.addEventListener('click', () => mostrarAba('resumo'));
    document.getElementById('resumoSemanaAnteriorBtn')?.addEventListener('click', () => {
      const hojeIso = dataIsoSaoPaulo();
      const { semana, limite } = semanaDetalheSelecionada(hojeIso);
      if (!podeVoltarSemana(semana, limite)) return;
      semanaDetalheInicio = deslocarSemanaSextaAQuinta(semana, -1).inicio;
      renderizarResumoSemanal();
    });
    document.getElementById('resumoSemanaProximaBtn')?.addEventListener('click', () => {
      const hojeIso = dataIsoSaoPaulo();
      const { semana, maxima } = semanaDetalheSelecionada(hojeIso);
      if (!podeAvancarSemana(semana, maxima)) return;
      semanaDetalheInicio = deslocarSemanaSextaAQuinta(semana, 1).inicio;
      renderizarResumoSemanal();
    });
    document.getElementById('resumoSemanaAtualBtn')?.addEventListener('click', () => {
      semanaDetalheInicio = null;
      renderizarResumoSemanal();
    });
    const painelResumoEl = document.getElementById('painelResumo');
    painelResumoEl?.addEventListener('click', (event) => {
      const catBtn = event.target.closest('.grade-cat');
      if (catBtn?.dataset.cat) {
        abrirDrilldown({
          categoriaId: catBtn.dataset.cat,
          titulo: nomeCategoriaNativa(catBtn.dataset.cat),
        });
        return;
      }
      const chip = event.target.closest('.chip-item');
      if (chip?.dataset.item) {
        abrirDrilldown({
          itemChave: chip.dataset.item,
          titulo: chip.dataset.nome || chip.dataset.item,
        });
        return;
      }
      const item = event.target.closest('.diario-item');
      if (item) {
        abrirDrilldown({
          categoriaId: item.dataset.cat || null,
          titulo: item.dataset.desc || nomeCategoriaNativa(item.dataset.cat),
        });
        return;
      }
      const diaChip = event.target.closest('.dia-chip');
      if (diaChip?.dataset.dia) {
        diaMobileIso = diaChip.dataset.dia;
        renderizarResumoSemanal();
      }
    });
    document.getElementById('drillFecharBtn')?.addEventListener('click', fecharDrilldown);
    document.getElementById('drillBackdrop')?.addEventListener('click', (event) => {
      if (event.target.id === 'drillBackdrop') fecharDrilldown();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') fecharDrilldown();
    });
    document.querySelectorAll('.drill-recorte').forEach((btn) => {
      btn.addEventListener('click', () => {
        drillFiltro.recorte = btn.dataset.recorte;
        renderizarDrilldown();
      });
    });
    document.getElementById('resumoHistorico')?.addEventListener('click', (event) => {
      const item = event.target.closest('.resumo-historico-item');
      if (!item?.dataset.domingo) return;
      const resumo = resumoSemanalDoApp({
        lancamentos,
        gastosPorMes: allData,
        hojeIso: dataIsoSaoPaulo(),
      });
      const escolhido =
        resumo.historico.find((h) => h.semana.fim === item.dataset.domingo) || resumo.atual;
      preencherCardResumo(escolhido);
    });
    tabLancamentos.addEventListener('click', () => mostrarAba('lancamentos'));
    tabFixos.addEventListener('click', () => mostrarAba('fixos'));
    tabImportar.addEventListener('click', () => mostrarAba('importar'));
    tabConfig?.addEventListener('click', () => mostrarAba('config'));
    document.getElementById('configSalvarBtn')?.addEventListener('click', async () => {
      const erroEl = document.getElementById('configErro');
      const mostrar = (msg) => {
        erroEl.textContent = msg || '';
        erroEl.classList.toggle('hidden', !msg);
      };
      mostrar('');
      const bruto = document.getElementById('configLimiteCheque')?.value.trim() || '0';
      const n = parseFloat(bruto.replace(',', '.'));
      if (!Number.isFinite(n) || n < 0) {
        mostrar('Informe um limite maior ou igual a zero.');
        return;
      }
      allData.contas = definirLimiteChequeEspecialBb(allData.contas, reaisParaCentavos(n));
      showSaveButton();
      renderizarCiclo();
      renderizarEntradas();
      if (userId) await handleSaveChanges();
    });
    voltarInicioBtn.addEventListener('click', () => {
      appContent.classList.add('hidden');
      homePage.classList.remove('hidden');
      homePage.classList.add('flex');
    });
    const mostrarErroSaida = (msg) => {
      const el = document.getElementById('saidaErro');
      el.textContent = msg || '';
      el.classList.toggle('hidden', !msg);
    };

    const adicionarLinhaItemSaida = (nome = '', valor = '') => {
      const lista = document.getElementById('saidaItensLista');
      if (!lista) return;
      const row = document.createElement('div');
      row.className = 'item-saida flex flex-wrap gap-2 items-center';
      row.innerHTML = `
        <input type="text" class="item-nome form-input flex-1 min-w-[10rem]" placeholder="Nome do item" value="${escapeHtmlAttr(nome)}">
        <input type="number" step="0.01" min="0" class="item-valor form-input w-28" placeholder="Valor" value="${escapeHtmlAttr(valor)}">
        <button type="button" class="item-remover text-sm text-red-500">Remover</button>`;
      lista.appendChild(row);
    };

    const lerItensDoFormulario = () => {
      const rows = document.querySelectorAll('#saidaItensLista .item-saida');
      const itens = [];
      for (const row of rows) {
        const nome = row.querySelector('.item-nome')?.value.trim() || '';
        const valorBruto = row.querySelector('.item-valor')?.value;
        if (!nome && (valorBruto === '' || valorBruto == null)) continue;
        const valorNum = parseFloat(valorBruto);
        itens.push({
          nome,
          valor: Number.isFinite(valorNum) ? reaisParaCentavos(valorNum) : NaN,
        });
      }
      return itens;
    };

    const limparItensDoFormulario = () => {
      const lista = document.getElementById('saidaItensLista');
      if (lista) lista.innerHTML = '';
    };

    const mostrarDetalheSaida = (saida) => {
      const painel = document.getElementById('detalheSaida');
      const titulo = document.getElementById('detalheSaidaTitulo');
      const resumo = document.getElementById('detalheSaidaResumo');
      const lista = document.getElementById('detalheSaidaItens');
      if (!painel || !saida) return;
      painel.classList.remove('hidden');
      titulo.textContent = saida.descricao || 'Gasto';
      const aReceber = valorAReceberCentavos(saida, lancamentos);
      const parte = valorGastoNiltonCentavos(saida, lancamentos);
      resumo.textContent = saida.pagamentoFatura
        ? `${saida.data} · ${formatarReaisDeCentavos(saida.valorCentavos)}`
        : `${saida.data} · total ${formatarReaisDeCentavos(saida.valorCentavos)} · sua parte ${formatarReaisDeCentavos(parte)}${aReceber ? ` · a receber ${formatarReaisDeCentavos(aReceber)}` : ''}`;
      lista.innerHTML = '';
      const itens = Array.isArray(saida.itens) ? saida.itens : [];
      if (itens.length === 0) {
        const li = document.createElement('li');
        li.textContent = 'Este gasto não tem itens.';
        lista.appendChild(li);
      } else {
        itens.forEach((item) => {
          const li = document.createElement('li');
          const chave = chaveCanonico(item.nome, allData.itemAliases || {});
          li.innerHTML = `<button type="button" class="item-do-gasto text-indigo-600 font-semibold" data-chave="${escapeHtmlAttr(chave)}">${escapeHtmlAttr(item.nome)}: ${formatarReaisDeCentavos(item.valor)}</button>`;
          lista.appendChild(li);
        });
      }
      const blocoReemb = document.getElementById('detalheSaidaReembolso');
      if (!blocoReemb || saida.pagamentoFatura) {
        if (blocoReemb) blocoReemb.innerHTML = '';
        return;
      }
      const entrada = entradaReembolsoDoGasto(saida, lancamentos);
      const recebida = entrada?.situacao === 'recebida';
      blocoReemb.innerHTML = `
        <p class="font-medium">Reembolso a receber</p>
        <p class="text-xs text-gray-500">${recebida ? 'Já marcado como recebido — não cadastre outra entrada.' : 'Opcional. Valor até o total. Gera ou atualiza a entrada prevista vinculada.'}</p>
        <div class="flex flex-wrap gap-2 items-end">
          <input type="number" id="detalheReembolsoValor" step="0.01" min="0" class="rounded-md h-10 px-3 w-36" ${recebida ? 'disabled' : ''} value="${entrada ? (entrada.valorCentavos / 100).toFixed(2) : ''}">
          ${recebida ? '' : `<button type="button" id="detalheReembolsoSalvar" class="text-indigo-600 font-semibold" data-id="${saida.id}">Salvar reembolso</button>`}
        </div>`;
    };

    const adicionarSaida = async () => {
      mostrarErroSaida('');
      const data = document.getElementById('saidaData').value;
      const valor = parseFloat(document.getElementById('saidaValor').value);
      const pagamentoFatura = document.getElementById('saidaPagamentoFatura').checked;
      const categoria = pagamentoFatura ? 'outros' : document.getElementById('saidaCategoria').value;
      const formaPagamento = pagamentoFatura
        ? document.getElementById('saidaForma').value || 'debito_pix_bb'
        : document.getElementById('saidaForma').value;
      const contaId = document.getElementById('saidaConta').value;
      const descricao = document.getElementById('saidaDescricao').value.trim();
      if (!data) {
        mostrarErroSaida('Informe a data.');
        return;
      }
      if (isNaN(valor) || valor <= 0) {
        mostrarErroSaida('Informe um valor válido.');
        return;
      }
      if (!pagamentoFatura && !categoria) {
        mostrarErroSaida('Informe a categoria.');
        return;
      }
      if (!pagamentoFatura && !formaPagamento) {
        mostrarErroSaida('Informe a forma de pagamento.');
        return;
      }
      const itens = lerItensDoFormulario();
      const reembBruto = document.getElementById('saidaReembolso')?.value.trim();
      let reembolsoCentavos = 0;
      if (reembBruto) {
        const n = parseFloat(reembBruto.replace(',', '.'));
        if (!Number.isFinite(n) || n < 0) {
          mostrarErroSaida('Informe um valor de reembolso válido.');
          return;
        }
        reembolsoCentavos = reaisParaCentavos(n);
        if (reembolsoCentavos > 0 && pagamentoFatura) {
          mostrarErroSaida('pagamento da fatura não tem reembolso a receber.');
          return;
        }
        if (reembolsoCentavos > 0) {
          const erroReemb = validarValorReembolso(reaisParaCentavos(valor), reembolsoCentavos);
          if (erroReemb) {
            mostrarErroSaida(erroReemb);
            return;
          }
        }
      }
      try {
        const lancamento = criarLancamento({
          tipo: 'saida',
          data,
          valorCentavos: reaisParaCentavos(valor),
          contaId,
          categoria,
          formaPagamento,
          descricao: descricao || (pagamentoFatura ? 'Pagamento da fatura' : nomeCategoria(categoria)),
          pagamentoFatura,
          reembolsoAReceber: reembolsoCentavos > 0,
          ...(itens.length > 0 ? { itens } : {}),
        });
        await persistirLancamento(lancamento);
        if (reembolsoCentavos > 0) {
          await persistirLancamento(
            criarEntradaReembolsoPrevista({
              saida: lancamento,
              valorAReceberCentavos: reembolsoCentavos,
              contaId: 'bb',
            }),
          );
        }
        document.getElementById('saidaValor').value = '';
        document.getElementById('saidaDescricao').value = '';
        document.getElementById('saidaCategoria').value = '';
        document.getElementById('saidaForma').value = '';
        document.getElementById('saidaPagamentoFatura').checked = false;
        if (document.getElementById('saidaReembolso')) document.getElementById('saidaReembolso').value = '';
        limparItensDoFormulario();
      } catch (erro) {
        mostrarErroSaida(erro.message || 'Não foi possível salvar o gasto.');
      }
    };

    document.getElementById('saidaForma').addEventListener('change', (event) => {
      if (event.target.value === 'debito_pix_bb') document.getElementById('saidaConta').value = 'bb';
      if (event.target.value === 'credito_mercado_pago') document.getElementById('saidaConta').value = 'mercado-pago';
    });

    document.getElementById('addSaidaBtn').addEventListener('click', adicionarSaida);
    document.getElementById('addItemSaidaBtn')?.addEventListener('click', () => adicionarLinhaItemSaida());
    document.getElementById('saidaItensLista')?.addEventListener('click', (event) => {
      const botao = event.target.closest('.item-remover');
      if (!botao) return;
      botao.closest('.item-saida')?.remove();
    });
    document.getElementById('detalheSaida')?.addEventListener('click', async (event) => {
      const botao = event.target.closest('#detalheReembolsoSalvar');
      if (!botao) return;
      const saida = lancamentos.find((l) => l.id === botao.dataset.id);
      if (!saida) return;
      const bruto = document.getElementById('detalheReembolsoValor')?.value.trim();
      const n = bruto ? parseFloat(bruto.replace(',', '.')) : 0;
      if (!Number.isFinite(n) || n < 0) {
        alert('Informe um valor de reembolso válido.');
        return;
      }
      const centavos = reaisParaCentavos(n);
      try {
        if (centavos === 0) {
          const existente = entradaReembolsoDoGasto(saida, lancamentos);
          if (existente?.situacao === 'recebida') {
            alert('Esse reembolso já foi recebido; não remova a entrada.');
            return;
          }
          const idReemb = idEntradaReembolso(saida.id);
          if (userId) {
            if (existente) await deleteDoc(doc(db, COLECAO_USUARIOS, userId, SUBCOLECAO_LANCAMENTOS, idReemb));
            await persistirLancamento({ ...saida, reembolsoAReceber: false });
          } else {
            lancamentos = lancamentos.filter((l) => l.id !== idReemb);
            await persistirLancamento({ ...saida, reembolsoAReceber: false });
          }
        } else {
          const erroReemb = validarValorReembolso(saida.valorCentavos, centavos);
          if (erroReemb) {
            alert(erroReemb);
            return;
          }
          const existente = entradaReembolsoDoGasto(saida, lancamentos);
          if (existente?.situacao === 'recebida') {
            alert('Esse reembolso já foi recebido; não altere o valor por aqui.');
            return;
          }
          await persistirLancamento({ ...saida, reembolsoAReceber: true });
          await persistirLancamento(
            criarEntradaReembolsoPrevista({
              saida,
              valorAReceberCentavos: centavos,
              contaId: existente?.contaId || 'bb',
            }),
          );
        }
        if (!userId) renderizarEntradas();
        mostrarDetalheSaida(lancamentos.find((l) => l.id === saida.id));
      } catch (erro) {
        console.error(erro);
        alert('Não foi possível salvar o reembolso.');
      }
    });

    document.getElementById('tabelaSaidas').addEventListener('click', async (event) => {
      const botao = event.target.closest('.saida-excluir');
      if (botao) {
        const id = botao.dataset.id;
        if (!confirm('Excluir este gasto?')) return;
        const idReemb = idEntradaReembolso(id);
        try {
          if (userId) {
            await deleteDoc(doc(db, COLECAO_USUARIOS, userId, SUBCOLECAO_LANCAMENTOS, id));
            const reemb = lancamentos.find((l) => l.id === idReemb);
            if (reemb) await deleteDoc(doc(db, COLECAO_USUARIOS, userId, SUBCOLECAO_LANCAMENTOS, idReemb));
          } else {
            lancamentos = lancamentos.filter((l) => l.id !== id && l.id !== idReemb);
            renderizarEntradas();
          }
          document.getElementById('detalheSaida')?.classList.add('hidden');
        } catch (erro) {
          console.error(erro);
          alert('Não foi possível excluir o gasto.');
        }
        return;
      }
      const linha = event.target.closest('.saida-linha');
      if (!linha) return;
      const saida = lancamentos.find((l) => l.id === linha.dataset.id);
      if (saida) mostrarDetalheSaida(saida);
    });

    const mostrarErroTransf = (msg) => {
      const el = document.getElementById('transfErro');
      el.textContent = msg || '';
      el.classList.toggle('hidden', !msg);
    };

    document.getElementById('addTransfBtn').addEventListener('click', async () => {
      mostrarErroTransf('');
      const data = document.getElementById('transfData').value;
      const valor = parseFloat(document.getElementById('transfValor').value);
      const contaId = document.getElementById('transfOrigem').value;
      const contaDestinoId = document.getElementById('transfDestino').value;
      const descricao = document.getElementById('transfDescricao').value.trim();
      if (!data) {
        mostrarErroTransf('Informe a data.');
        return;
      }
      if (isNaN(valor) || valor <= 0) {
        mostrarErroTransf('Informe um valor válido.');
        return;
      }
      try {
        const lancamento = criarLancamento({
          tipo: 'transferencia',
          data,
          valorCentavos: reaisParaCentavos(valor),
          contaId,
          contaDestinoId,
          descricao: descricao || `${nomeConta(contaId)} → ${nomeConta(contaDestinoId)}`,
        });
        await persistirLancamento(lancamento);
        document.getElementById('transfValor').value = '';
        document.getElementById('transfDescricao').value = '';
      } catch (erro) {
        mostrarErroTransf(erro.message || 'Não foi possível salvar a transferência.');
      }
    });

    document.getElementById('listaTransferencias').addEventListener('click', async (event) => {
      const botao = event.target.closest('.transf-excluir');
      if (!botao) return;
      if (!confirm('Excluir esta transferência?')) return;
      const id = botao.dataset.id;
      try {
        if (userId) await deleteDoc(doc(db, COLECAO_USUARIOS, userId, SUBCOLECAO_LANCAMENTOS, id));
        else {
          lancamentos = lancamentos.filter((l) => l.id !== id);
          renderizarEntradas();
        }
      } catch (erro) {
        console.error(erro);
        alert('Não foi possível excluir.');
      }
    });

    document.getElementById('confirmarMigracaoBtn')?.addEventListener('click', () => {
      const monthKey = getMonthKey();
      const gastos = allData[monthKey] || [];
      document.querySelectorAll('.migrar-item:checked').forEach((cb) => {
        const index = Number(cb.dataset.index);
        const sugestao = sugerirMigracaoParcelas(gastos)[index];
        if (sugestao?.analise.convertivel) {
          allData[monthKey][index] = aplicarMigracaoConfirmada(
            gastos[index],
            sugestao.analise,
            cicloDoSalario(dataIsoSaoPaulo()).inicio,
          );
        }
      });
      displayMonthData();
      showSaveButton();
    });

    addEntradaBtn.addEventListener('click', adicionarEntrada);
    preencherSelectsEntrada();
    mostrarAba('ciclo');

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker
          .register('/service-worker.js')
          .then((reg) => console.log('Service Worker registrado.', reg))
          .catch((err) => console.log('Service Worker: Erro', err));
      });
    }
  } catch (error) {
    console.error('Erro na inicialização do Firebase:', error);
    loadingState.innerHTML = `<p class="text-red-500">Erro ao conectar. Verifique a configuração do Firebase.</p>`;
  }
}

initialize();
