// Gerenciar P3 (/admin/p3/): estatísticas por planilha (somam) e PDFs de Normas, Legislação e Trabalhos.
// DOM montado só com textContent/createElement. A API confere de novo tudo (login, área, números, PDF) e registra cada ação.
(function () {
  'use strict';
  var A = window.cprvAcesso, X = window.cprvXlsx;
  if (!A || !X) return;
  var BASE = document.documentElement.getAttribute('data-base') || '';
  var $ = function (s) { return document.querySelector(s); };
  var el = function (tag, txt, cls) { var e = document.createElement(tag); if (txt !== undefined && txt !== null) e.textContent = txt; if (cls) e.className = cls; return e; };
  var dataHora = function (v) { return v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—'; };
  var dataBr = function (iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : (iso || '—'); };
  var fmt = function (n) { return Number(n || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 }); };
  var semAcento = function (t) { return (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
  var mestre = false;
  var msgGeral = $('[data-p3-msg-geral]');
  var sessaoCaiu = function (err) {
    if (err.status === 401) { A.ir('/entrar/?volta=' + encodeURIComponent('/admin/p3/')); return true; }
    return false;
  };
  var falha = function (caixa) { return function (err) { if (!sessaoCaiu(err)) A.msg(caixa, err.message, 'erro'); }; };
  var caixaMarcar = function (rotulo, marcado, aoMudar) {
    var cb = el('input'); cb.type = 'checkbox'; cb.checked = marcado; cb.setAttribute('aria-label', rotulo);
    cb.addEventListener('change', function () { aoMudar(cb.checked); });
    return cb;
  };
  var botao = function (txt, cls, fn) { var b = el('button', txt, cls || 'adm-acao'); b.type = 'button'; b.addEventListener('click', fn); return b; };

  // =====================================================================
  // ESTATÍSTICAS (planilha do dia)
  // =====================================================================
  var est = { indicadores: [], unidades: [], lancamentos: [], anos: [], marcados: new Set(), lixMarcados: new Set(), previa: null, arquivo: null, enviando: false };
  var estData = $('[data-est-data]'), estArq = $('[data-est-arquivo]'), estMsg = $('[data-est-msg]');
  var estPrevia = $('[data-est-previa]'), estEnviar = $('[data-est-enviar]');

  var ontem = function () { var d = new Date(Date.now() - 86400000); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
  var hoje = function () { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
  estData.value = ontem();
  estData.max = hoje();

  var tituloInd = function (id) { var i = est.indicadores.filter(function (x) { return x.id === id; })[0]; return i ? i.titulo : id; };

  // cabeçalho e corpo da tabela indicador x batalhões
  var desenharTabela = function (cab, corpo, tabela, extra) {
    cab.textContent = ''; corpo.textContent = '';
    var tr = el('tr'); tr.appendChild(el('th', 'Indicador'));
    est.unidades.forEach(function (u) { tr.appendChild(el('th', u)); });
    tr.appendChild(el('th', 'Total do dia'));
    if (extra) extra.cab.forEach(function (t) { tr.appendChild(el('th', t)); });
    cab.appendChild(tr);
    est.indicadores.forEach(function (ind) {
      var v = tabela[ind.id];
      if (!v) return;
      var t = v.reduce(function (s, x) { return s + x; }, 0);
      var linha = el('tr');
      linha.appendChild(el('td', ind.titulo + (ind.unidade ? ' (' + ind.unidade + ')' : '')));
      v.forEach(function (x) { linha.appendChild(el('td', x ? fmt(x) : '—', x ? 'est-num' : 'est-num est-zero')); });
      linha.appendChild(el('td', fmt(t), 'est-num est-forte'));
      if (extra) extra.linha(ind, t).forEach(function (c) { linha.appendChild(c); });
      corpo.appendChild(linha);
    });
  };

  // totais atuais do ano (para mostrar "antes → depois")
  var totaisAno = {};
  var carregarTotais = function () {
    return A.get('/api/estatisticas').then(function (j) {
      totaisAno = {};
      (j.indicadores || []).forEach(function (ind) {
        Object.keys(ind.valores || {}).forEach(function (ano) { (totaisAno[ano] = totaisAno[ano] || {})[ind.id] = ind.valores[ano].cprv; });
      });
    }).catch(function () { totaisAno = {}; });
  };

  var mostrarPrevia = function () {
    var r = est.previa;
    estPrevia.hidden = false;
    var ano = (estData.value || '').slice(0, 4);
    $('[data-est-previa-titulo]').textContent = 'Prévia: ' + est.arquivo.name + (r.aba ? ' (aba "' + r.aba + '")' : '') + ' · dia ' + dataBr(estData.value);
    var lista = function (sel, itens) {
      var ul = $(sel); ul.textContent = '';
      itens.forEach(function (t) { ul.appendChild(el('li', t)); });
      ul.hidden = !itens.length;
    };
    var erros = r.erros.slice();
    if (!estData.value) erros.push('Escolha a data do movimento.');
    else if (estData.value > hoje()) erros.push('A data do movimento não pode ser no futuro.');
    var mesmoDia = est.lancamentos.filter(function (l) { return !l.excluido_em && l.data === estData.value; })[0];
    var avisos = r.avisos.slice();
    if (mesmoDia) avisos.unshift('O dia ' + dataBr(estData.value) + ' já foi lançado. Para substituir, marque "trocar" abaixo.');
    lista('[data-est-erros]', erros);
    lista('[data-est-avisos]', avisos);
    var atual = totaisAno[ano] || {};
    var menos = {}; // trocar: os números do dia anterior saem
    if (mesmoDia && $('[data-est-trocar]').checked) Object.keys(mesmoDia.totais || {}).forEach(function (k) { menos[k] = mesmoDia.totais[k]; });
    desenharTabela($('[data-est-previa-cab]'), $('[data-est-previa-corpo]'), r.tabela, {
      cab: ['No site em ' + ano, 'Vai ficar'],
      linha: function (ind, t) {
        var antes = atual[ind.id] || 0, depois = antes - (menos[ind.id] || 0) + t;
        return [el('td', fmt(antes), 'est-num'), el('td', fmt(depois), 'est-num est-forte')];
      },
    });
    estEnviar.disabled = est.enviando || erros.length > 0 || !r.valores.length;
  };

  var lerArquivo = function (arq) {
    A.msg(estMsg, '');
    est.previa = null; est.arquivo = null; estPrevia.hidden = true;
    if (!arq) return;
    if (!/\.xlsx$/i.test(arq.name)) { A.msg(estMsg, 'Só é aceita planilha do Excel (.xlsx). Se a sua é .xls ou .csv, abra no Excel e use "Salvar como" → Pasta de Trabalho do Excel (.xlsx).', 'erro'); return; }
    if (arq.size > 10 * 1024 * 1024) { A.msg(estMsg, 'Planilha grande demais (máximo 10 MB).', 'erro'); return; }
    A.msg(estMsg, 'Lendo a planilha…');
    Promise.all([arq.arrayBuffer().then(X.ler), carregarTotais()]).then(function (res) {
      var r = X.interpretar(res[0], est.indicadores);
      est.arquivo = arq; est.previa = r;
      if (r.data) estData.value = r.data; // a data escrita na planilha vale mais
      A.msg(estMsg, '');
      mostrarPrevia();
    }).catch(function (e) { A.msg(estMsg, e.message || 'Não foi possível ler a planilha.', 'erro'); });
  };
  estArq.addEventListener('change', function () { lerArquivo(estArq.files[0]); estArq.value = ''; });
  var soltaEst = $('[data-est-solta]');
  ['dragenter', 'dragover'].forEach(function (ev) { soltaEst.addEventListener(ev, function (e) { e.preventDefault(); soltaEst.classList.add('arq-escolher--ativo'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { soltaEst.addEventListener(ev, function (e) { e.preventDefault(); soltaEst.classList.remove('arq-escolher--ativo'); }); });
  soltaEst.addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files) lerArquivo(e.dataTransfer.files[0]); });
  estData.addEventListener('change', function () { if (est.previa) mostrarPrevia(); });
  $('[data-est-trocar]').addEventListener('change', function () { if (est.previa) mostrarPrevia(); });
  $('[data-est-cancelar]').addEventListener('click', function () { est.previa = null; est.arquivo = null; estPrevia.hidden = true; A.msg(estMsg, ''); });

  estEnviar.addEventListener('click', function () {
    if (!est.previa || est.enviando) return;
    var trocar = $('[data-est-trocar]').checked;
    if (!confirm('Somar a planilha do dia ' + dataBr(estData.value) + ' às estatísticas?' + (trocar ? '\n\nSe o dia já tiver planilha, a anterior sai da soma (vai para a Lixeira).' : ''))) return;
    var fd = new FormData();
    fd.append('data', estData.value);
    fd.append('valores', JSON.stringify(est.previa.valores));
    fd.append('substituir', trocar ? '1' : '');
    fd.append('arquivo', est.arquivo, est.arquivo.name);
    est.enviando = true; estEnviar.disabled = true; estEnviar.textContent = 'Enviando…';
    A.post('/api/planilhas-enviar', fd).then(function (r) {
      A.msg(estMsg, 'Planilha do dia ' + dataBr(estData.value) + ' somada às estatísticas' + (r.trocou ? ' (a anterior saiu da soma e foi para a Lixeira).' : '.'), 'ok');
      est.previa = null; est.arquivo = null; estPrevia.hidden = true; $('[data-est-trocar]').checked = false;
      carregarEst();
    }).catch(function (err) { if (!sessaoCaiu(err)) A.msg(estMsg, err.message, 'erro'); })
      .then(function () { est.enviando = false; estEnviar.textContent = 'Somar às estatísticas'; if (est.previa) mostrarPrevia(); });
  });

  $('[data-est-modelo]').addEventListener('click', function () {
    if (!est.indicadores.length) return;
    var blob = X.modelo(est.indicadores, est.unidades, estData.value);
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'modelo-estatistica-cprv' + (estData.value ? '-' + estData.value.replace(/-/g, '') : '') + '.xlsx';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  });

  // ----- lista dos lançamentos -----
  var estAno = $('[data-est-ano]'), estLista = $('[data-est-lista]'), estTodos = $('[data-est-todos]'), estExcluir = $('[data-est-excluir]');
  var estMsgLista = $('[data-est-msg-lista]');
  var estVisiveis = [];
  var resumoTotais = function (t) {
    var p = [];
    est.indicadores.forEach(function (i) { if (t && t[i.id]) p.push(i.titulo.replace(/^Apreensões de /, '') + ': ' + fmt(t[i.id])); });
    return p.length ? p.join(' · ') : 'tudo zero';
  };
  var atualizarExcluirEst = function () {
    estExcluir.disabled = est.marcados.size === 0;
    estExcluir.textContent = 'Excluir selecionadas' + (est.marcados.size ? ' (' + est.marcados.size + ')' : '');
    estTodos.checked = estVisiveis.length > 0 && estVisiveis.every(function (l) { return est.marcados.has(l.id); });
  };
  var verDetalhe = function (l) {
    A.get('/api/planilhas-detalhe?id=' + l.id).then(function (r) {
      var tab = {};
      (r.valores || []).forEach(function (v) { (tab[v[0]] = tab[v[0]] || [0, 0, 0, 0, 0, 0])[v[1] - 1] = v[2]; });
      $('[data-est-detalhe-titulo]').textContent = 'Números da planilha do dia ' + dataBr(l.data) + (l.excluido_em ? ' (na Lixeira: não soma)' : '');
      desenharTabela($('[data-est-detalhe-cab]'), $('[data-est-detalhe-corpo]'), tab);
      var caixa = $('[data-est-detalhe]'); caixa.hidden = false; caixa.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }).catch(falha(estMsgLista));
  };
  var linkPlanilha = function (l) {
    var a = el('a', 'Baixar planilha', 'adm-link'); a.href = A.url('/api/planilhas-arquivo?id=' + l.id); a.rel = 'noopener';
    return a;
  };
  var mostrarLancamentos = function () {
    var ano = estAno.value;
    estVisiveis = est.lancamentos.filter(function (l) { return !l.excluido_em && (!ano || l.data.slice(0, 4) === ano); });
    estLista.textContent = '';
    if (!estVisiveis.length) { var tr0 = el('tr'); var td0 = el('td', 'Nenhuma planilha lançada' + (ano ? ' em ' + ano : '') + '.'); td0.colSpan = 6; tr0.appendChild(td0); estLista.appendChild(tr0); }
    estVisiveis.forEach(function (l) {
      var tr = el('tr'), td = el('td');
      td.appendChild(caixaMarcar('Selecionar a planilha do dia ' + dataBr(l.data), est.marcados.has(l.id), function (v) {
        if (v) est.marcados.add(l.id); else est.marcados.delete(l.id); tr.classList.toggle('arq-marcado', v); atualizarExcluirEst();
      }));
      if (est.marcados.has(l.id)) tr.classList.add('arq-marcado');
      tr.appendChild(td);
      tr.appendChild(el('td', dataBr(l.data), 'est-dia'));
      tr.appendChild(el('td', resumoTotais(l.totais), 'est-resumo'));
      tr.appendChild(el('td', l.enviado_por ? 'RE ' + l.enviado_por : '—'));
      tr.appendChild(el('td', dataHora(l.enviado_em)));
      var tdA = el('td', null, 'est-acoes');
      tdA.appendChild(botao('Ver números', 'adm-acao', function () { verDetalhe(l); }));
      tdA.appendChild(linkPlanilha(l));
      tr.appendChild(tdA);
      estLista.appendChild(tr);
    });
    $('[data-est-total]').textContent = estVisiveis.length + ' planilha(s)' + (est.marcados.size ? ' · ' + est.marcados.size + ' selecionada(s)' : '');
    atualizarExcluirEst();
  };
  estAno.addEventListener('change', mostrarLancamentos);
  estTodos.addEventListener('change', function () {
    estVisiveis.forEach(function (l) { if (estTodos.checked) est.marcados.add(l.id); else est.marcados.delete(l.id); });
    mostrarLancamentos();
  });
  estExcluir.addEventListener('click', function () {
    if (!est.marcados.size) return;
    var ids = Array.from(est.marcados);
    var dias = est.lancamentos.filter(function (l) { return est.marcados.has(l.id); }).map(function (l) { return dataBr(l.data); });
    if (!confirm('Excluir ' + ids.length + ' planilha(s)?\n\n' + dias.slice(0, 15).join(', ') + (dias.length > 15 ? '…' : '') +
      '\n\nOs números delas SAEM da soma das estatísticas agora. Elas vão para a Lixeira e fica registrado quem excluiu.')) return;
    estExcluir.disabled = true;
    A.post('/api/planilhas-excluir', { ids: ids }).then(function (r) {
      est.marcados.clear();
      A.msg(estMsgLista, r.excluidos + ' planilha(s) excluída(s): os números saíram da soma.', 'ok');
      $('[data-est-detalhe]').hidden = true;
      carregarEst();
    }).catch(function (err) { atualizarExcluirEst(); falha(estMsgLista)(err); });
  });

  // ----- Lixeira das planilhas (só o Mestre) -----
  var estLix = $('[data-est-lix]'), estLixTodos = $('[data-est-lix-todos]'), estLixRest = $('[data-est-lix-restaurar]'), estLixMsg = $('[data-est-lix-msg]');
  var lixeiraEst = function () { return est.lancamentos.filter(function (l) { return l.excluido_em; }); };
  var atualizarRestEst = function () {
    estLixRest.disabled = est.lixMarcados.size === 0;
    estLixRest.textContent = 'Restaurar selecionadas' + (est.lixMarcados.size ? ' (' + est.lixMarcados.size + ')' : '');
    var itens = lixeiraEst();
    estLixTodos.checked = itens.length > 0 && est.lixMarcados.size === itens.length;
  };
  var mostrarLixeiraEst = function () {
    if (!mestre) return;
    var itens = lixeiraEst();
    estLix.textContent = '';
    est.lixMarcados.forEach(function (id) { if (!itens.some(function (l) { return l.id === id; })) est.lixMarcados.delete(id); });
    if (!itens.length) { var tr0 = el('tr'); var td0 = el('td', 'A Lixeira está vazia.'); td0.colSpan = 7; tr0.appendChild(td0); estLix.appendChild(tr0); }
    itens.forEach(function (l) {
      var tr = el('tr'), td = el('td');
      td.appendChild(caixaMarcar('Selecionar a planilha do dia ' + dataBr(l.data), est.lixMarcados.has(l.id), function (v) { if (v) est.lixMarcados.add(l.id); else est.lixMarcados.delete(l.id); atualizarRestEst(); }));
      tr.appendChild(td);
      tr.appendChild(el('td', dataBr(l.data)));
      tr.appendChild(el('td', l.enviado_por ? 'RE ' + l.enviado_por : '—'));
      tr.appendChild(el('td', dataHora(l.excluido_em)));
      tr.appendChild(el('td', l.excluido_por ? 'RE ' + l.excluido_por : '—'));
      tr.appendChild(el('td', l.substituido_por ? 'Trocada por outra planilha' : 'Excluída'));
      var tdA = el('td', null, 'est-acoes');
      tdA.appendChild(botao('Ver números', 'adm-acao', function () { verDetalhe(l); }));
      tdA.appendChild(linkPlanilha(l));
      tr.appendChild(tdA);
      estLix.appendChild(tr);
    });
    atualizarRestEst();
  };
  estLixTodos.addEventListener('change', function () {
    est.lixMarcados.clear();
    if (estLixTodos.checked) lixeiraEst().forEach(function (l) { est.lixMarcados.add(l.id); });
    mostrarLixeiraEst();
  });
  estLixRest.addEventListener('click', function () {
    if (!est.lixMarcados.size) return;
    if (!confirm('Restaurar ' + est.lixMarcados.size + ' planilha(s)? Os números delas VOLTAM a somar nas estatísticas.')) return;
    estLixRest.disabled = true;
    A.post('/api/planilhas-restaurar', { ids: Array.from(est.lixMarcados) }).then(function (r) {
      est.lixMarcados.clear();
      var t = r.restaurados + ' planilha(s) restaurada(s).';
      if (r.conflitos && r.conflitos.length) t += ' Não restauradas (o dia já tem outra planilha ativa; exclua a ativa antes): ' + r.conflitos.join(', ') + '.';
      A.msg(estLixMsg, t, r.conflitos && r.conflitos.length ? 'erro' : 'ok');
      carregarEst();
    }).catch(function (err) { atualizarRestEst(); falha(estLixMsg)(err); });
  });

  var carregarEst = function () {
    return A.get('/api/planilhas').then(function (r) {
      est.indicadores = r.indicadores || []; est.unidades = r.unidades || []; est.lancamentos = r.lancamentos || [];
      var anos = {};
      est.lancamentos.forEach(function (l) { anos[l.data.slice(0, 4)] = true; });
      var atual = estAno.value;
      estAno.textContent = '';
      var o0 = el('option', 'Todos os anos'); o0.value = ''; estAno.appendChild(o0);
      Object.keys(anos).sort().reverse().forEach(function (a) { var o = el('option', a); o.value = a; estAno.appendChild(o); });
      if (atual && anos[atual]) estAno.value = atual;
      mostrarLancamentos();
      mostrarLixeiraEst();
    }).catch(falha(estMsgLista));
  };

  // =====================================================================
  // PDFs: Normas, Legislação, Trabalhos
  // =====================================================================
  var SECOES = {
    normas: { grupo: 'normas', nome: 'Normas internas do CPRv', tipos: [['notas-de-instrucao', 'Nota de Instrução'], ['normas-de-servico', 'Norma de Serviço'], ['notas-de-servico', 'Nota de Serviço'], ['ordens-de-servico', 'Ordem de Serviço'], ['processos-operacionais', 'Processo Operacional']], campos: ['tipo', 'numero', 'ano', 'titulo'] },
    legislacao: { grupo: 'legislacao', nome: 'Legislação de trânsito', tipos: [['resolucoes', 'Resolução do CONTRAN'], ['deliberacoes', 'Deliberação do CONTRAN'], ['portarias', 'Portaria'], ['leis', 'Lei ou Decreto']], campos: ['tipo', 'numero', 'ano', 'titulo', 'orgao'] },
    trabalhos: { grupo: 'academicos', nome: 'Trabalhos acadêmicos', tipos: [['', 'Trabalho acadêmico']], campos: ['ano', 'titulo', 'autor', 'curso'] },
  };
  var ROT_CAMPO = { tipo: 'Tipo', numero: 'Nº', ano: 'Ano', titulo: 'Título / assunto', orgao: 'Órgão', autor: 'Autor', curso: 'Curso' };
  var SIGLA = { 'notas-de-instrucao': 'NI', 'normas-de-servico': 'NS', 'notas-de-servico': 'Nota de Serviço', 'ordens-de-servico': 'OSv', 'processos-operacionais': 'PO', resolucoes: 'Resolução', deliberacoes: 'Deliberação', portarias: 'Portaria', leis: 'Lei' };
  var URL_ENVIADO = '/api/index.php?r=arquivo&id=';
  var doc = { secao: 'normas', fila: [], enviando: false, lista: [], marcados: new Set(), lixMarcados: new Set(), lixItens: [], acervo: null };
  var corpoFila = $('[data-doc-fila]'), msgEnvioDoc = $('[data-doc-msg-envio]');

  // ----- fila de envio -----
  var PREFIXOS = [[/^nota\s+de\s+instru[cç][aã]o\b|^NI\b/i, 'notas-de-instrucao'], [/^norma\s+de\s+servi[cç]o\b|^NS\b/i, 'normas-de-servico'],
    [/^nota\s+de\s+servi[cç]o\b/i, 'notas-de-servico'], [/^ordem\s+de\s+servi[cç]o\b|^OSv?\b/i, 'ordens-de-servico'], [/^processo(\s+operacional)?\b|^PO\b/i, 'processos-operacionais'],
    [/^resolu[cç][aã]o\b/i, 'resolucoes'], [/^delibera[cç][aã]o\b/i, 'deliberacoes'], [/^portaria\b/i, 'portarias'], [/^(lei|decreto)\b/i, 'leis']];
  var lerNomeDoc = function (nome) {
    var base = nome.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').trim();
    var r = { numero: '', ano: '', titulo: '' };
    var m = base.match(/(?:^|\D)(\d{1,5})\s*[-/. ]\s*((?:19|20)\d{2})(?!\d)/);
    if (m) { r.numero = String(parseInt(m[1], 10)); r.ano = m[2]; base = base.replace(m[0], ' '); }
    else { m = base.match(/(?:^|\D)((?:19|20)\d{2})(?!\d)/); if (m) { r.ano = m[1]; base = base.replace(m[1], ' '); } }
    // sigla do tipo no começo do nome ("NI 12-2026 - Escolta.pdf"): escolhe o tipo e tira do título
    var t = base.trim();
    PREFIXOS.some(function (pr) { var m2 = pr[0].exec(t); if (m2) { r.tipo = pr[1]; t = t.slice(m2[0].length); return true; } return false; });
    r.titulo = t.replace(/^\s*(n[ºo°.]*\s*)?[\s–-]*/i, '').replace(/\s*[-–]\s*/g, ' – ').replace(/\s+/g, ' ').replace(/^[\s–-]+|[\s–-]+$/g, '');
    if (!r.ano) r.ano = String(new Date().getFullYear());
    return r;
  };
  var conferirPdf = function (arq) {
    if (!/\.pdf$/i.test(arq.name)) return Promise.resolve('Não é PDF: só arquivos PDF são aceitos.');
    if (arq.size > 50 * 1024 * 1024) return Promise.resolve('Maior que 50 MB.');
    if (arq.size < 100) return Promise.resolve('Arquivo vazio.');
    return arq.slice(0, 1024).text().then(function (t) { return t.indexOf('%PDF-') >= 0 ? null : 'O conteúdo não é PDF (arquivo renomeado?).'; },
      function () { return 'Não foi possível ler o arquivo.'; });
  };
  var cabFila = function () {
    var tr = el('tr'); tr.appendChild(el('th', 'Arquivo'));
    SECOES[doc.secao].campos.forEach(function (c) { tr.appendChild(el('th', ROT_CAMPO[c])); });
    tr.appendChild(el('th', 'Situação')); tr.appendChild(el('th', ''));
    var cab = $('[data-doc-fila-cab]'); cab.textContent = ''; cab.appendChild(tr);
  };
  var desenharItem = function (it) {
    var tr = it.tr || el('tr');
    tr.textContent = '';
    tr.appendChild(el('td', it.arquivo.name, 'arq-fila__nome'));
    var travado = doc.enviando || it.estado === 'ok' || it.estado === 'invalido';
    SECOES[doc.secao].campos.forEach(function (c) {
      var td = el('td'), inp;
      if (c === 'tipo') {
        inp = el('select');
        SECOES[doc.secao].tipos.forEach(function (t) { var o = el('option', t[1]); o.value = t[0]; inp.appendChild(o); });
        inp.value = it.tipo;
        inp.addEventListener('change', function () { it.tipo = inp.value; });
      } else {
        inp = el('input'); inp.type = 'text'; inp.value = it[c] || '';
        if (c === 'ano' || c === 'numero') inp.inputMode = 'numeric';
        inp.addEventListener('input', function () { it[c] = inp.value.trim(); if (it.estado === 'erro') { it.estado = 'pronto'; it.msg = ''; desenharItem(it); } });
      }
      inp.className = 'arq-campo arq-campo--' + c;
      inp.setAttribute('aria-label', ROT_CAMPO[c] + ' de ' + it.arquivo.name);
      inp.disabled = travado;
      td.appendChild(inp); tr.appendChild(td);
    });
    var SIT = { pronto: 'Pronto para enviar', enviando: 'Enviando…', ok: 'Enviado', erro: 'Erro', invalido: 'Recusado', conferindo: 'Conferindo…' };
    tr.appendChild(el('td', SIT[it.estado] + (it.msg ? ': ' + it.msg : ''), 'arq-sit arq-sit--' + it.estado));
    var tdX = el('td');
    if (!doc.enviando && it.estado !== 'ok') tdX.appendChild(botao('Tirar', 'adm-acao', function () { doc.fila = doc.fila.filter(function (f) { return f !== it; }); tr.remove(); atualizarFilaDoc(); }));
    tr.appendChild(tdX);
    it.tr = tr;
    return tr;
  };
  var atualizarFilaDoc = function () {
    var prontos = doc.fila.filter(function (f) { return f.estado === 'pronto' || f.estado === 'erro'; }).length;
    $('[data-doc-fila-caixa]').hidden = doc.fila.length === 0;
    $('[data-doc-enviar-caixa]').hidden = doc.fila.length === 0;
    var b = $('[data-doc-enviar]');
    b.disabled = doc.enviando || prontos === 0;
    b.textContent = doc.enviando ? 'Enviando…' : 'Enviar ' + prontos + (prontos === 1 ? ' arquivo' : ' arquivos');
  };
  var adicionarDocs = function (lista) {
    Array.prototype.forEach.call(lista, function (arq) {
      if (doc.fila.some(function (f) { return f.arquivo.name === arq.name && f.arquivo.size === arq.size && f.estado !== 'ok'; })) return;
      var n = lerNomeDoc(arq.name);
      var validos = SECOES[doc.secao].tipos.map(function (t) { return t[0]; });
      var it = { arquivo: arq, tipo: n.tipo && validos.indexOf(n.tipo) >= 0 ? n.tipo : validos[0], numero: doc.secao === 'trabalhos' ? '' : n.numero, ano: n.ano, titulo: n.titulo, orgao: '', autor: '', curso: '', estado: 'conferindo', msg: '' };
      doc.fila.push(it);
      corpoFila.appendChild(desenharItem(it));
      conferirPdf(arq).then(function (erro) { it.estado = erro ? 'invalido' : 'pronto'; it.msg = erro || ''; desenharItem(it); atualizarFilaDoc(); });
    });
    atualizarFilaDoc();
  };
  var inputDoc = $('[data-doc-arquivos]');
  inputDoc.addEventListener('change', function () { adicionarDocs(inputDoc.files); inputDoc.value = ''; });
  var soltaDoc = $('[data-doc-solta]');
  ['dragenter', 'dragover'].forEach(function (ev) { soltaDoc.addEventListener(ev, function (e) { e.preventDefault(); soltaDoc.classList.add('arq-escolher--ativo'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { soltaDoc.addEventListener(ev, function (e) { e.preventDefault(); soltaDoc.classList.remove('arq-escolher--ativo'); }); });
  soltaDoc.addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files) adicionarDocs(e.dataTransfer.files); });
  $('[data-doc-limpar]').addEventListener('click', function () { if (doc.enviando) return; doc.fila = []; corpoFila.textContent = ''; A.msg(msgEnvioDoc, ''); atualizarFilaDoc(); });

  // monta o pedido de envio (também usado pelo "Trocar")
  var formDoc = function (it, troca) {
    var fd = new FormData();
    fd.append('s', doc.secao);
    ['tipo', 'numero', 'ano', 'titulo', 'orgao', 'autor', 'curso'].forEach(function (c) { fd.append(c, it[c] || ''); });
    if (troca) { fd.append('troca_origem', troca.origem); fd.append('troca_chave', troca.chave); }
    fd.append('arquivo', it.arquivo, it.arquivo.name);
    return fd;
  };
  var conferirCampos = function (it) {
    if (!/^\d{4}$/.test(it.ano || '')) return 'confira o ano';
    if (it.numero && !/^\d{1,5}$/.test(it.numero)) return 'o número deve ter só algarismos';
    if ((it.titulo || '').length < 3) return 'escreva o título';
    return null;
  };
  var enviarDoc = function (it) {
    var e = conferirCampos(it);
    if (e) { it.estado = 'erro'; it.msg = e; desenharItem(it); return Promise.resolve(false); }
    it.estado = 'enviando'; it.msg = ''; desenharItem(it);
    return A.post('/api/arquivos-enviar', formDoc(it)).then(function () { it.estado = 'ok'; desenharItem(it); return true; },
      function (err) { if (sessaoCaiu(err)) throw err; it.estado = 'erro'; it.msg = err.message; desenharItem(it); return false; });
  };
  $('[data-doc-enviar]').addEventListener('click', function () {
    var lista = doc.fila.filter(function (f) { return f.estado === 'pronto' || f.estado === 'erro'; });
    if (!lista.length || doc.enviando) return;
    if (!confirm('Enviar ' + lista.length + (lista.length === 1 ? ' arquivo' : ' arquivos') + ' para ' + SECOES[doc.secao].nome + '?')) return;
    doc.enviando = true; atualizarFilaDoc(); A.msg(msgEnvioDoc, ''); doc.fila.forEach(desenharItem);
    var ok = 0, i = 0;
    var proximo = function () { if (i >= lista.length) return Promise.resolve(); return enviarDoc(lista[i++]).then(function (d) { if (d) ok++; return proximo(); }); };
    proximo().then(function () {
      doc.enviando = false; doc.fila.forEach(desenharItem); atualizarFilaDoc();
      var erros = lista.length - ok;
      A.msg(msgEnvioDoc, ok + ' enviado(s).' + (erros ? ' ' + erros + ' com erro: confira a coluna "Situação", corrija e clique em Enviar de novo.' : ''), erros ? 'erro' : 'ok');
      carregarDocs();
    }, function () { doc.enviando = false; atualizarFilaDoc(); });
  });

  // ----- publicados -----
  var filtroTxt = $('[data-doc-filtro-txt]'), filtroAno = $('[data-doc-filtro-ano]'), corpoDocs = $('[data-doc-lista]');
  var docTodos = $('[data-doc-todos]'), docExcluir = $('[data-doc-excluir]'), msgListaDoc = $('[data-doc-msg-lista]');
  var docVisiveis = [];
  var rotuloDoc = function (d) {
    var n = d.numero ? 'nº ' + d.numero + (d.ano ? '/' + d.ano : '') : '';
    return [SIGLA[d.tipo] || '', n].filter(Boolean).join(' ') + (n || SIGLA[d.tipo] ? ' – ' : '') + d.titulo;
  };
  var carregarAcervo = function () {
    if (!doc.acervo) doc.acervo = fetch(BASE + '/acervo/busca/docs.json', { credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw new Error('Não foi possível carregar a lista do acervo.'); return r.json(); })
      .then(function (j) { return j.docs || []; });
    return doc.acervo;
  };
  var carregarDocs = function () {
    var grupo = SECOES[doc.secao].grupo;
    return Promise.all([carregarAcervo(), A.get('/api/arquivos-docs')]).then(function (res) {
      var ocultos = new Set(res[1].ocultos || []);
      var lista = [];
      (res[1].itens || []).filter(function (d) { return d.s === doc.secao; }).forEach(function (d) {
        lista.push({ origem: 'enviado', chave: String(d.url).slice(URL_ENVIADO.length), abrir: BASE + d.url, tipo: d.tipo, numero: d.numero, ano: d.ano, titulo: d.titulo, orgao: d.orgao, autor: d.autor, curso: d.curso });
      });
      res[0].forEach(function (d) {
        // [grupo, tipo, órgão, ano, título, endereço, temTexto]
        if (d[0] !== grupo || ocultos.has(d[5])) return;
        lista.push({ origem: 'acervo', chave: d[5], abrir: BASE + d[5], tipo: d[1], numero: '', ano: d[3], titulo: d[4], orgao: d[2], autor: '', curso: '' });
      });
      lista.sort(function (a, b) { return (a.origem === b.origem ? 0 : a.origem === 'enviado' ? -1 : 1) || String(b.ano || '').localeCompare(String(a.ano || '')); });
      doc.lista = lista;
      var anos = {}; lista.forEach(function (d) { if (d.ano) anos[d.ano] = true; });
      var atual = filtroAno.value;
      filtroAno.textContent = '';
      var o0 = el('option', 'Todos os anos'); o0.value = ''; filtroAno.appendChild(o0);
      Object.keys(anos).sort().reverse().forEach(function (a) { var o = el('option', a); o.value = a; filtroAno.appendChild(o); });
      if (atual && anos[atual]) filtroAno.value = atual;
      mostrarDocs();
    }).catch(falha(msgListaDoc));
  };
  var atualizarExcluirDoc = function () {
    docExcluir.disabled = doc.marcados.size === 0;
    docExcluir.textContent = 'Excluir selecionados' + (doc.marcados.size ? ' (' + doc.marcados.size + ')' : '');
    docTodos.checked = docVisiveis.length > 0 && docVisiveis.every(function (d) { return doc.marcados.has(d.origem + '|' + d.chave); });
  };
  var mostrarDocs = function () {
    var termos = semAcento(filtroTxt.value).split(/\s+/).filter(Boolean), ano = filtroAno.value;
    docVisiveis = doc.lista.filter(function (d) {
      if (ano && d.ano !== ano) return false;
      var t = semAcento([rotuloDoc(d), d.autor, d.orgao, d.curso, d.ano].join(' '));
      return termos.every(function (x) { return t.indexOf(x) >= 0; });
    });
    corpoDocs.textContent = '';
    var frag = document.createDocumentFragment();
    docVisiveis.slice(0, 500).forEach(function (d) {
      var k = d.origem + '|' + d.chave;
      var tr = el('tr'), td = el('td');
      td.appendChild(caixaMarcar('Selecionar ' + d.titulo, doc.marcados.has(k), function (v) { if (v) doc.marcados.add(k); else doc.marcados.delete(k); tr.classList.toggle('arq-marcado', v); atualizarExcluirDoc(); }));
      if (doc.marcados.has(k)) tr.classList.add('arq-marcado');
      tr.appendChild(td);
      var tdT = el('td', rotuloDoc(d), 'doc-adm__titulo');
      if (d.autor) tdT.appendChild(el('span', d.autor + (d.curso ? ' · ' + d.curso : ''), 'doc-adm__meta'));
      tr.appendChild(tdT);
      tr.appendChild(el('td', d.ano || '—'));
      tr.appendChild(el('td', d.origem === 'enviado' ? 'Enviado pelo site' : 'Acervo'));
      var tdA = el('td', null, 'est-acoes');
      var a = el('a', 'Abrir PDF', 'adm-link'); a.href = d.abrir; a.target = '_blank'; a.rel = 'noopener'; tdA.appendChild(a);
      tdA.appendChild(botao('Trocar', 'adm-acao', function () { trocarDoc(d); }));
      tr.appendChild(tdA);
      frag.appendChild(tr);
    });
    corpoDocs.appendChild(frag);
    $('[data-doc-total]').textContent = (docVisiveis.length > 500 ? 'mostrando 500 de ' : '') + docVisiveis.length + ' na lista' + (doc.marcados.size ? ' · ' + doc.marcados.size + ' selecionado(s)' : '');
    atualizarExcluirDoc();
  };
  var tFiltro;
  filtroTxt.addEventListener('input', function () { clearTimeout(tFiltro); tFiltro = setTimeout(mostrarDocs, 150); });
  filtroAno.addEventListener('change', mostrarDocs);
  docTodos.addEventListener('change', function () {
    docVisiveis.slice(0, 500).forEach(function (d) { var k = d.origem + '|' + d.chave; if (docTodos.checked) doc.marcados.add(k); else doc.marcados.delete(k); });
    mostrarDocs();
  });
  docExcluir.addEventListener('click', function () {
    if (!doc.marcados.size) return;
    var itens = []; doc.marcados.forEach(function (k) { var i = k.indexOf('|'); itens.push({ origem: k.slice(0, i), chave: k.slice(i + 1) }); });
    if (!confirm('Excluir ' + itens.length + ' documento(s) de ' + SECOES[doc.secao].nome + '?\n\nEles saem do site e vão para a Lixeira. Fica registrado quem excluiu e quando.')) return;
    docExcluir.disabled = true;
    A.post('/api/arquivos-excluir', { s: doc.secao, itens: itens }).then(function (r) {
      doc.marcados.clear();
      A.msg(msgListaDoc, r.excluidos + ' documento(s) excluído(s) (foram para a Lixeira).', 'ok');
      carregarDocs(); carregarLixeiraDoc();
    }).catch(function (err) { atualizarExcluirDoc(); falha(msgListaDoc)(err); });
  });

  // Trocar: escolhe o PDF novo; ele entra com os mesmos dados e o antigo vai para a Lixeira
  var trocaArq = $('[data-doc-troca-arq]'), alvoTroca = null;
  var trocarDoc = function (d) { alvoTroca = d; trocaArq.value = ''; trocaArq.click(); };
  trocaArq.addEventListener('change', function () {
    var arq = trocaArq.files[0], d = alvoTroca;
    trocaArq.value = '';
    if (!arq || !d) return;
    conferirPdf(arq).then(function (erro) {
      if (erro) { A.msg(msgListaDoc, erro, 'erro'); return; }
      if (!confirm('Trocar "' + rotuloDoc(d) + '" pelo arquivo "' + arq.name + '"?\n\nO PDF antigo sai do site e vai para a Lixeira.')) return;
      var it = { arquivo: arq, tipo: d.tipo, numero: d.numero, ano: d.ano || String(new Date().getFullYear()), titulo: d.titulo, orgao: d.orgao, autor: d.autor, curso: d.curso };
      if (SECOES[doc.secao].tipos.map(function (t) { return t[0]; }).indexOf(it.tipo) < 0) it.tipo = SECOES[doc.secao].tipos[0][0];
      A.msg(msgListaDoc, 'Enviando…');
      A.post('/api/arquivos-enviar', formDoc(it, { origem: d.origem, chave: d.chave })).then(function () {
        A.msg(msgListaDoc, 'Documento trocado. O antigo foi para a Lixeira.', 'ok');
        carregarDocs(); carregarLixeiraDoc();
      }).catch(falha(msgListaDoc));
    });
  });

  // ----- Lixeira (só o Mestre) -----
  var corpoLixDoc = $('[data-doc-lix]'), lixTodosDoc = $('[data-doc-lix-todos]'), restDoc = $('[data-doc-lix-restaurar]'), msgLixDoc = $('[data-doc-lix-msg]');
  var atualizarRestDoc = function () {
    restDoc.disabled = doc.lixMarcados.size === 0;
    restDoc.textContent = 'Restaurar selecionados' + (doc.lixMarcados.size ? ' (' + doc.lixMarcados.size + ')' : '');
    lixTodosDoc.checked = doc.lixItens.length > 0 && doc.lixMarcados.size === doc.lixItens.length;
  };
  var carregarLixeiraDoc = function () {
    if (!mestre) return Promise.resolve();
    return A.get('/api/arquivos-lixeira?s=' + doc.secao).then(function (r) {
      doc.lixItens = r.itens || []; doc.lixMarcados.clear(); corpoLixDoc.textContent = '';
      if (!doc.lixItens.length) { var tr0 = el('tr'); var td0 = el('td', 'A Lixeira está vazia.'); td0.colSpan = 7; tr0.appendChild(td0); corpoLixDoc.appendChild(tr0); }
      doc.lixItens.forEach(function (l) {
        var tr = el('tr'), td = el('td');
        td.appendChild(caixaMarcar('Selecionar ' + (l.extra || 'documento'), false, function (v) { if (v) doc.lixMarcados.add(l.id); else doc.lixMarcados.delete(l.id); atualizarRestDoc(); }));
        tr.appendChild(td);
        tr.appendChild(el('td', (Number(l.numero) ? 'nº ' + l.numero + ' – ' : '') + (l.extra || '—') + (Number(l.ano) ? ' (' + l.ano + ')' : '')));
        tr.appendChild(el('td', l.origem === 'enviado' ? 'Enviado pelo site' + (l.criado_por ? ' (RE ' + l.criado_por + ')' : '') : 'Acervo'));
        tr.appendChild(el('td', dataHora(l.excluido_em)));
        tr.appendChild(el('td', l.excluido_por ? 'RE ' + l.excluido_por : '—'));
        tr.appendChild(el('td', l.substituido_por ? 'Trocado por um arquivo novo' : 'Excluído'));
        var tdA = el('td'); var a = el('a', 'Abrir PDF', 'adm-link');
        a.href = l.abrir.charAt(0) === '/' ? BASE + l.abrir : l.abrir; a.target = '_blank'; a.rel = 'noopener';
        tdA.appendChild(a); tr.appendChild(tdA);
        corpoLixDoc.appendChild(tr);
      });
      atualizarRestDoc();
    }).catch(falha(msgLixDoc));
  };
  lixTodosDoc.addEventListener('change', function () {
    doc.lixMarcados.clear();
    if (lixTodosDoc.checked) doc.lixItens.forEach(function (l) { doc.lixMarcados.add(l.id); });
    Array.prototype.forEach.call(corpoLixDoc.querySelectorAll('input[type=checkbox]'), function (c) { c.checked = lixTodosDoc.checked; });
    atualizarRestDoc();
  });
  restDoc.addEventListener('click', function () {
    if (!doc.lixMarcados.size) return;
    if (!confirm('Restaurar ' + doc.lixMarcados.size + ' documento(s)? Eles voltam a aparecer no site.')) return;
    restDoc.disabled = true;
    A.post('/api/arquivos-restaurar', { s: doc.secao, ids: Array.from(doc.lixMarcados) }).then(function (r) {
      A.msg(msgLixDoc, r.restaurados + ' documento(s) restaurado(s).', 'ok');
      carregarLixeiraDoc(); carregarDocs();
    }).catch(function (err) { atualizarRestDoc(); falha(msgLixDoc)(err); });
  });

  // =====================================================================
  // abas e início
  // =====================================================================
  var abas = document.querySelectorAll('[data-p3-aba]');
  var escolherAba = function (a) {
    if (doc.enviando || est.enviando) return;
    Array.prototype.forEach.call(abas, function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-p3-aba') === a)); });
    $('[data-p3-painel="est"]').hidden = a !== 'est';
    $('[data-p3-painel="doc"]').hidden = a === 'est';
    if (a === 'est') return;
    doc.secao = a; doc.fila = []; doc.marcados.clear(); corpoFila.textContent = ''; corpoDocs.textContent = '';
    filtroTxt.value = ''; filtroAno.textContent = '';
    A.msg(msgEnvioDoc, ''); A.msg(msgListaDoc, ''); A.msg(msgLixDoc, '');
    cabFila(); atualizarFilaDoc();
    carregarDocs(); carregarLixeiraDoc();
  };
  Array.prototype.forEach.call(abas, function (b) { b.addEventListener('click', function () { escolherAba(b.getAttribute('data-p3-aba')); }); });

  if (A.area !== 'estatisticas') { A.msg(msgGeral, 'Esta página é da P3.', 'erro'); return; }
  A.get('/api/eu').then(function (eu) {
    if (!eu.adminEstatisticas) { A.msg(msgGeral, 'Só administradores da P3 podem gerenciar esta seção.', 'erro'); return; }
    mestre = eu.nivel === 'mestre';
    $('[data-est-lixeira-caixa]').hidden = !mestre;
    $('[data-doc-lixeira-caixa]').hidden = !mestre;
    $('[data-p3-conteudo]').hidden = false;
    carregarEst();
    carregarTotais();
  }).catch(falha(msgGeral));
})();
