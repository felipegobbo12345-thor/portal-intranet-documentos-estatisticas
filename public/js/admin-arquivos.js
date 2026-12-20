// Gerenciar arquivos (/admin/arquivos/?a=reservados): enviar vários PDFs, excluir vários de uma vez e Lixeira (só o Mestre).
// DOM montado só com textContent/createElement. A API confere de novo tudo (login, área, se é PDF) e registra cada ação.
(function () {
  'use strict';
  var A = window.cprvAcesso;
  if (!A) return;
  var BASE = document.documentElement.getAttribute('data-base') || '';
  var $ = function (s) { return document.querySelector(s); };
  var el = function (tag, txt, cls) { var e = document.createElement(tag); if (txt !== undefined) e.textContent = txt; if (cls) e.className = cls; return e; };
  var dataHora = function (v) { return v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—'; };
  var MAX_MB = 50;
  var NOME = { boletins: 'BI', reservados: 'BI Reservado' };
  var URL_ENVIADO = '/api/index.php?r=arquivo&id=';

  // seções que cada área administra (por enquanto só a Secretaria)
  var SECOES = A.area === 'reservados' ? ['boletins', 'reservados'] : [];
  var secao = 'boletins';
  var mestre = false;
  var msgGeral = $('[data-arq-msg-geral]');

  var sessaoCaiu = function (err) {
    if (err.status === 401) { A.ir('/entrar/?volta=' + encodeURIComponent('/admin/arquivos/?a=' + A.area)); return true; }
    return false;
  };
  var falha = function (caixa) { return function (err) { if (!sessaoCaiu(err)) A.msg(caixa, err.message, 'erro'); }; };

  // ================= 1. Envio de vários PDFs =================
  var fila = []; // { arquivo, ano, numero, data, extra, estado, msg, tr }
  var corpoFila = $('[data-arq-fila]');
  var msgEnvio = $('[data-arq-msg-envio]');
  var enviando = false;

  // lê ano, número e data do nome do arquivo: "045-2026.pdf", "BI 45 2026.pdf", "BI_045_2026 - 12-03-2026.pdf"...
  var lerNome = function (nome) {
    var base = nome.replace(/\.pdf$/i, '');
    var r = { ano: '', numero: '', data: '' };
    var d = base.match(/(\d{2})[.\-_](\d{2})[.\-_]((?:19|20)\d{2})/);
    if (d) { r.data = d[3] + '-' + d[2] + '-' + d[1]; base = base.replace(d[0], ' '); }
    var m = base.match(/(?:^|\D)(\d{1,4})\s*[-_/. ]\s*((?:19|20)\d{2})(?!\d)/);
    if (m) { r.numero = String(parseInt(m[1], 10)); r.ano = m[2]; return r; }
    m = base.match(/((?:19|20)\d{2})\s*[-_/. ]\s*(\d{1,4})(?!\d)/);
    if (m) { r.ano = m[1]; r.numero = String(parseInt(m[2], 10)); return r; }
    m = base.match(/(\d{1,4})/);
    if (m) r.numero = String(parseInt(m[1], 10));
    r.ano = r.data ? r.data.slice(0, 4) : String(new Date().getFullYear());
    return r;
  };

  // confere no navegador (o servidor confere de novo): nome .pdf, tamanho e assinatura %PDF- no começo
  var conferirPdf = function (arq) {
    if (!/\.pdf$/i.test(arq.name)) return Promise.resolve('Não é PDF: só arquivos PDF são aceitos.');
    if (arq.size > MAX_MB * 1024 * 1024) return Promise.resolve('Maior que ' + MAX_MB + ' MB.');
    if (arq.size < 100) return Promise.resolve('Arquivo vazio.');
    return arq.slice(0, 1024).text().then(function (t) { return t.indexOf('%PDF-') >= 0 ? null : 'O conteúdo não é PDF (arquivo renomeado?).'; },
      function () { return 'Não foi possível ler o arquivo.'; });
  };

  var desenharLinha = function (it) {
    var tr = it.tr || el('tr');
    tr.textContent = '';
    tr.appendChild(el('td', it.arquivo.name, 'arq-fila__nome'));
    var campo = function (chave, tipo, rotulo) {
      var td = el('td');
      var inp = el('input'); inp.type = tipo; inp.value = it[chave]; inp.className = 'arq-campo arq-campo--' + chave;
      inp.setAttribute('aria-label', rotulo + ' de ' + it.arquivo.name);
      inp.disabled = enviando || it.estado === 'ok' || it.estado === 'invalido';
      inp.addEventListener('input', function () { it[chave] = inp.value.trim(); if (it.estado === 'erro') { it.estado = 'pronto'; it.msg = ''; desenharLinha(it); } });
      td.appendChild(inp);
      return td;
    };
    tr.appendChild(campo('ano', 'text', 'Ano'));
    tr.appendChild(campo('numero', 'text', 'Número'));
    tr.appendChild(campo('data', 'date', 'Data'));
    tr.appendChild(campo('extra', 'text', 'Observação'));
    var SIT = { pronto: 'Pronto para enviar', enviando: 'Enviando…', ok: 'Enviado', erro: 'Erro', invalido: 'Recusado', conferindo: 'Conferindo…' };
    var sit = el('td', SIT[it.estado] + (it.msg ? ': ' + it.msg : ''), 'arq-sit arq-sit--' + it.estado);
    tr.appendChild(sit);
    var tdX = el('td');
    if (!enviando && it.estado !== 'ok') {
      var x = el('button', 'Tirar', 'adm-acao'); x.type = 'button';
      x.addEventListener('click', function () { fila = fila.filter(function (f) { return f !== it; }); tr.remove(); atualizarFila(); });
      tdX.appendChild(x);
    }
    tr.appendChild(tdX);
    it.tr = tr;
    return tr;
  };

  var atualizarFila = function () {
    var prontos = fila.filter(function (f) { return f.estado === 'pronto' || f.estado === 'erro'; }).length;
    $('[data-arq-fila-caixa]').hidden = fila.length === 0;
    $('[data-arq-enviar-caixa]').hidden = fila.length === 0;
    var b = $('[data-arq-enviar]');
    b.disabled = enviando || prontos === 0;
    b.textContent = enviando ? 'Enviando…' : 'Enviar ' + prontos + (prontos === 1 ? ' arquivo' : ' arquivos');
  };

  var adicionar = function (lista) {
    Array.prototype.forEach.call(lista, function (arq) {
      if (fila.some(function (f) { return f.arquivo.name === arq.name && f.arquivo.size === arq.size && f.estado !== 'ok'; })) return;
      var n = lerNome(arq.name);
      var it = { arquivo: arq, ano: n.ano, numero: n.numero, data: n.data, extra: '', estado: 'conferindo', msg: '' };
      fila.push(it);
      corpoFila.appendChild(desenharLinha(it));
      conferirPdf(arq).then(function (erro) {
        it.estado = erro ? 'invalido' : 'pronto'; it.msg = erro || '';
        desenharLinha(it); atualizarFila();
      });
    });
    atualizarFila();
  };

  var inputArq = $('[data-arq-arquivos]');
  inputArq.addEventListener('change', function () { adicionar(inputArq.files); inputArq.value = ''; });
  var solta = $('[data-arq-solta]');
  ['dragenter', 'dragover'].forEach(function (ev) { solta.addEventListener(ev, function (e) { e.preventDefault(); solta.classList.add('arq-escolher--ativo'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { solta.addEventListener(ev, function (e) { e.preventDefault(); solta.classList.remove('arq-escolher--ativo'); }); });
  solta.addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files) adicionar(e.dataTransfer.files); });

  $('[data-arq-limpar]').addEventListener('click', function () {
    if (enviando) return;
    fila = []; corpoFila.textContent = ''; A.msg(msgEnvio, ''); atualizarFila();
  });

  var enviarUm = function (it) {
    if (!/^\d{4}$/.test(it.ano) || !/^\d{1,4}$/.test(it.numero) || Number(it.numero) < 1) {
      it.estado = 'erro'; it.msg = 'confira o ano e o número'; desenharLinha(it); return Promise.resolve(false);
    }
    var fd = new FormData();
    fd.append('s', secao);
    fd.append('ano', it.ano);
    fd.append('numero', it.numero);
    fd.append('data', it.data || '');
    fd.append('extra', it.extra || '');
    fd.append('substituir', $('[data-arq-trocar]').checked ? '1' : '');
    fd.append('arquivo', it.arquivo, it.arquivo.name);
    it.estado = 'enviando'; it.msg = ''; desenharLinha(it);
    return A.post('/api/arquivos-enviar', fd).then(function (r) {
      it.estado = 'ok'; it.msg = r.trocou ? 'trocou o anterior (foi para a Lixeira)' : ''; desenharLinha(it); return true;
    }, function (err) {
      if (sessaoCaiu(err)) throw err;
      it.estado = 'erro'; it.msg = err.message; desenharLinha(it); return false;
    });
  };

  $('[data-arq-enviar]').addEventListener('click', function () {
    var lista = fila.filter(function (f) { return f.estado === 'pronto' || f.estado === 'erro'; });
    if (!lista.length || enviando) return;
    if (!confirm('Enviar ' + lista.length + (lista.length === 1 ? ' arquivo' : ' arquivos') + ' para ' + (secao === 'reservados' ? 'os Boletins Internos RESERVADOS' : 'os Boletins Internos') + '?')) return;
    enviando = true; atualizarFila(); A.msg(msgEnvio, '');
    fila.forEach(desenharLinha);
    var ok = 0, i = 0;
    var proximo = function () {
      if (i >= lista.length) return Promise.resolve();
      return enviarUm(lista[i++]).then(function (deu) { if (deu) ok++; return proximo(); });
    };
    proximo().then(function () {
      enviando = false; fila.forEach(desenharLinha); atualizarFila();
      var erros = lista.length - ok;
      A.msg(msgEnvio, ok + ' enviado(s).' + (erros ? ' ' + erros + ' com erro: confira a coluna "Situação", corrija e clique em Enviar de novo.' : ''), erros ? 'erro' : 'ok');
      carregarLista();
    }, function () { enviando = false; atualizarFila(); });
  });

  // ================= 2. Publicados (excluir vários) =================
  var dados = {}; // ano => [{num, data, extra, origem, chave, abrir}]
  var selAno = $('[data-arq-ano]'), buscaNum = $('[data-arq-num]'), corpoLista = $('[data-arq-lista]');
  var todos = $('[data-arq-todos]'), botaoExcluir = $('[data-arq-excluir]'), totalLista = $('[data-arq-total]');
  var msgLista = $('[data-arq-msg-lista]');
  var marcados = new Set(); // "origem|chave"
  var visiveis = [];

  var item = function (l, origem, chave, abrir) {
    return { num: String(l[0]), data: l[1] || '', extra: l[4] || '', origem: origem, chave: chave, abrir: abrir };
  };

  var carregarLista = function () {
    var p;
    if (secao === 'reservados') {
      p = A.get('/api/reservados').then(function (j) {
        var r = {};
        Object.keys(j.anos || {}).forEach(function (ano) {
          r[ano] = j.anos[ano].map(function (l) {
            var c = String(l[2]);
            var env = /^e\d+$/.test(c);
            return item(l, env ? 'enviado' : 'acervo', env ? c.slice(1) : c, A.url('/api/reservado?id=' + encodeURIComponent(c)));
          });
        });
        return r;
      });
    } else {
      p = Promise.all([
        fetch(BASE + '/acervo/boletins.json', { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('Não foi possível carregar a lista de boletins.'); return r.json(); }),
        A.get('/api/arquivos-publicos'),
      ]).then(function (res) {
        var ocultos = new Set(res[1].ocultos || []);
        var r = {};
        Object.keys(res[0].anos || {}).forEach(function (ano) {
          r[ano] = res[0].anos[ano].filter(function (l) { return !ocultos.has(l[2]); })
            .map(function (l) { return item(l, 'acervo', l[2], BASE + l[2]); });
        });
        Object.keys(res[1].enviados || {}).forEach(function (ano) {
          (r[ano] = r[ano] || []).push.apply(r[ano], res[1].enviados[ano].map(function (l) {
            return item(l, 'enviado', String(l[2]).slice(URL_ENVIADO.length), BASE + l[2]);
          }));
          r[ano].sort(function (a, b) { return a.num.localeCompare(b.num) || a.extra.localeCompare(b.extra); });
        });
        return r;
      });
    }
    return p.then(function (r) {
      dados = r;
      var atual = selAno.value;
      var anos = Object.keys(dados).sort().reverse();
      selAno.textContent = '';
      anos.forEach(function (a) { var o = el('option', a + ' (' + dados[a].length + ')'); o.value = a; selAno.appendChild(o); });
      if (atual && dados[atual]) selAno.value = atual;
      mostrarLista();
    }).catch(falha(msgLista));
  };

  var atualizarBotaoExcluir = function () {
    botaoExcluir.disabled = marcados.size === 0;
    botaoExcluir.textContent = 'Excluir selecionados' + (marcados.size ? ' (' + marcados.size + ')' : '');
    todos.checked = visiveis.length > 0 && visiveis.every(function (i) { return marcados.has(i.origem + '|' + i.chave); });
  };

  var mostrarLista = function () {
    var linhas = dados[selAno.value] || [];
    var q = buscaNum.value.replace(/\D/g, '');
    visiveis = q ? linhas.filter(function (l) { return String(parseInt(l.num, 10)) === String(parseInt(q, 10)) || l.num.indexOf(q) === 0; }) : linhas;
    corpoLista.textContent = '';
    var frag = document.createDocumentFragment();
    visiveis.forEach(function (l) {
      var k = l.origem + '|' + l.chave;
      var tr = el('tr');
      var td = el('td');
      var cb = el('input'); cb.type = 'checkbox'; cb.checked = marcados.has(k);
      cb.setAttribute('aria-label', 'Selecionar ' + NOME[secao] + ' nº ' + l.num + '/' + selAno.value);
      cb.addEventListener('change', function () { if (cb.checked) marcados.add(k); else marcados.delete(k); tr.classList.toggle('arq-marcado', cb.checked); atualizarBotaoExcluir(); });
      td.appendChild(cb); tr.appendChild(td);
      if (cb.checked) tr.classList.add('arq-marcado');
      tr.appendChild(el('td', l.num.replace(/^0+(?=\d)/, '')));
      tr.appendChild(el('td', l.data || '—'));
      tr.appendChild(el('td', l.extra || '—'));
      tr.appendChild(el('td', l.origem === 'enviado' ? 'Enviado pelo site' : 'Acervo'));
      var tdA = el('td'); var a = el('a', 'Abrir PDF', 'adm-link'); a.href = l.abrir; a.target = '_blank'; a.rel = 'noopener'; tdA.appendChild(a); tr.appendChild(tdA);
      frag.appendChild(tr);
    });
    corpoLista.appendChild(frag);
    totalLista.textContent = visiveis.length + ' na lista' + (marcados.size ? ' · ' + marcados.size + ' selecionado(s)' : '');
    atualizarBotaoExcluir();
  };

  selAno.addEventListener('change', mostrarLista);
  var tNum;
  buscaNum.addEventListener('input', function () { clearTimeout(tNum); tNum = setTimeout(mostrarLista, 150); });
  todos.addEventListener('change', function () {
    visiveis.forEach(function (l) { var k = l.origem + '|' + l.chave; if (todos.checked) marcados.add(k); else marcados.delete(k); });
    mostrarLista();
  });

  botaoExcluir.addEventListener('click', function () {
    if (!marcados.size) return;
    var lista = []; marcados.forEach(function (k) { var i = k.indexOf('|'); lista.push({ origem: k.slice(0, i), chave: k.slice(i + 1) }); });
    if (!confirm('Excluir ' + lista.length + (lista.length === 1 ? ' arquivo' : ' arquivos') + ' de ' + (secao === 'reservados' ? 'Boletins Internos Reservados' : 'Boletins Internos') + '?\n\n' +
      'Eles saem do site e vão para a Lixeira. Fica registrado no registro de acessos quem excluiu e quando.')) return;
    botaoExcluir.disabled = true;
    A.post('/api/arquivos-excluir', { s: secao, itens: lista }).then(function (r) {
      marcados.clear();
      A.msg(msgLista, r.excluidos + ' arquivo(s) excluído(s) (foram para a Lixeira).', 'ok');
      carregarLista(); carregarLixeira();
    }).catch(function (err) { atualizarBotaoExcluir(); falha(msgLista)(err); });
  });

  // ================= 3. Lixeira (só o Mestre) =================
  var corpoLix = $('[data-lix-lista]'), lixTodos = $('[data-lix-todos]'), botaoRest = $('[data-lix-restaurar]'), msgLix = $('[data-lix-msg]');
  var lixMarcados = new Set(), lixItens = [];
  var atualizarRest = function () {
    botaoRest.disabled = lixMarcados.size === 0;
    botaoRest.textContent = 'Restaurar selecionados' + (lixMarcados.size ? ' (' + lixMarcados.size + ')' : '');
    lixTodos.checked = lixItens.length > 0 && lixMarcados.size === lixItens.length;
  };
  var carregarLixeira = function () {
    if (!mestre) return Promise.resolve();
    return A.get('/api/arquivos-lixeira?s=' + secao).then(function (r) {
      lixItens = r.itens || []; lixMarcados.clear(); corpoLix.textContent = '';
      if (!lixItens.length) { var tr0 = el('tr'); var td0 = el('td', 'A Lixeira está vazia.'); td0.colSpan = 7; tr0.appendChild(td0); corpoLix.appendChild(tr0); }
      lixItens.forEach(function (l) {
        var tr = el('tr'), td = el('td');
        var cb = el('input'); cb.type = 'checkbox';
        cb.setAttribute('aria-label', 'Selecionar ' + NOME[secao] + ' nº ' + l.numero + '/' + l.ano);
        cb.addEventListener('change', function () { if (cb.checked) lixMarcados.add(l.id); else lixMarcados.delete(l.id); atualizarRest(); });
        td.appendChild(cb); tr.appendChild(td);
        tr.appendChild(el('td', NOME[secao] + ' nº ' + l.numero + '/' + l.ano + (l.extra ? ' (' + l.extra + ')' : '') + (l.data ? ' de ' + l.data : '')));
        tr.appendChild(el('td', l.origem === 'enviado' ? 'Enviado pelo site' + (l.criado_por ? ' (RE ' + l.criado_por + ')' : '') : 'Acervo'));
        tr.appendChild(el('td', dataHora(l.excluido_em)));
        tr.appendChild(el('td', l.excluido_por ? 'RE ' + l.excluido_por : '—'));
        tr.appendChild(el('td', l.substituido_por ? 'Trocado por um arquivo novo' : 'Excluído'));
        var tdA = el('td'); var a = el('a', 'Abrir PDF', 'adm-link');
        a.href = l.abrir.charAt(0) === '/' ? BASE + l.abrir : l.abrir; a.target = '_blank'; a.rel = 'noopener';
        tdA.appendChild(a); tr.appendChild(tdA);
        corpoLix.appendChild(tr);
      });
      atualizarRest();
    }).catch(falha(msgLix));
  };
  lixTodos.addEventListener('change', function () {
    lixMarcados.clear();
    if (lixTodos.checked) lixItens.forEach(function (l) { lixMarcados.add(l.id); });
    Array.prototype.forEach.call(corpoLix.querySelectorAll('input[type=checkbox]'), function (c) { c.checked = lixTodos.checked; });
    atualizarRest();
  });
  botaoRest.addEventListener('click', function () {
    if (!lixMarcados.size) return;
    if (!confirm('Restaurar ' + lixMarcados.size + ' arquivo(s)? Eles voltam a aparecer no site.')) return;
    botaoRest.disabled = true;
    A.post('/api/arquivos-restaurar', { s: secao, ids: Array.from(lixMarcados) }).then(function (r) {
      A.msg(msgLix, r.restaurados + ' arquivo(s) restaurado(s).', 'ok');
      carregarLixeira(); carregarLista();
    }).catch(function (err) { atualizarRest(); falha(msgLix)(err); });
  });

  // ================= troca de seção e início =================
  var botoesSecao = document.querySelectorAll('[data-arq-secao]');
  var escolherSecao = function (s) {
    if (enviando) return;
    secao = s;
    Array.prototype.forEach.call(botoesSecao, function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-arq-secao') === s)); });
    marcados.clear(); selAno.textContent = ''; corpoLista.textContent = '';
    A.msg(msgLista, ''); A.msg(msgLix, ''); A.msg(msgEnvio, '');
    carregarLista(); carregarLixeira();
  };
  Array.prototype.forEach.call(botoesSecao, function (b) { b.addEventListener('click', function () { escolherSecao(b.getAttribute('data-arq-secao')); }); });

  if (!SECOES.length) { A.msg(msgGeral, 'Sua área ainda não tem arquivos para gerenciar por aqui.', 'erro'); return; }
  A.get('/api/eu').then(function (eu) {
    if (!(eu.adminEstatisticas || eu.adminReservados)) { A.msg(msgGeral, 'Só administradores da área podem gerenciar arquivos.', 'erro'); return; }
    mestre = eu.nivel === 'mestre';
    $('[data-arq-lixeira-caixa]').hidden = !mestre;
    $('[data-arq-conteudo]').hidden = false;
    escolherSecao('boletins');
  }).catch(falha(msgGeral));
})();
