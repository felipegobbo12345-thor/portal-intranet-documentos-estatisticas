// Boletins Internos Reservados: pede a lista à API (só para quem tem autorização) e monta a tela com textContent.
// Os PDFs abrem por api/index.php?r=reservado&id=<código>, que confere o login de novo e registra cada abertura.
(function () {
  'use strict';
  var A = window.cprvAcesso;
  var msg = document.querySelector('[data-res-msg]');
  if (!A || !msg) return;
  var BASE = document.documentElement.getAttribute('data-base') || '';
  var PHP = document.documentElement.getAttribute('data-api') === 'php';
  var conteudo = document.querySelector('[data-res-conteudo]');
  var caixaAnos = document.querySelector('[data-res-anos]');
  var painel = document.querySelector('[data-res-painel]');
  var lista = document.querySelector('[data-res-lista]');
  var titulo = document.querySelector('[data-res-titulo]');
  var busca = document.querySelector('[data-res-busca]');
  var total = document.querySelector('[data-res-total]');
  var geral = document.querySelector('[data-res-geral]');
  var limpar = document.querySelector('[data-res-limpar]');
  var resultados = document.querySelector('[data-res-resultados]');
  var resTotal = document.querySelector('[data-res-resultados-total]');
  var resLista = document.querySelector('[data-res-resultados-lista]');
  var dados = null, anoAtual = null;
  // mesmas palavras ignoradas no índice (scripts/pacote-intranet.mjs)
  var PARADAS = ('que para com por uma dos das nos nas aos pelo pela pelos pelas sua seu suas seus ser sao foi este esta esse essa ' +
    'isso como mais nao sem sob sobre entre ate apos quando onde qual quais tem ter ele ela eles elas lhe the and dia mes ano').split(' ');
  var termos = function (q) {
    return (q || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/)
      .filter(function (t) { return t.length >= 3 && t.length <= 25 && PARADAS.indexOf(t) < 0; }).slice(0, 8);
  };
  var cacheBusca = {};
  /** Pergunta ao servidor quais boletins têm as palavras no texto (só responde para quem tem acesso). */
  var buscarTexto = function (ts) {
    var chave = ts.join(' ');
    if (!cacheBusca[chave]) cacheBusca[chave] = A.get('/api/reservados-busca?q=' + encodeURIComponent(chave)).then(function (j) {
      var set = {}; (j.ids || []).forEach(function (id) { set[id] = true; }); return set;
    });
    return cacheBusca[chave];
  };
  var el = function (tag, txt, cls) { var e = document.createElement(tag); if (txt !== undefined) e.textContent = txt; if (cls) e.className = cls; return e; };
  var enderecoPdf = function (id) {
    return PHP ? BASE + '/api/index.php?r=reservado&id=' + encodeURIComponent(id) : '/api/reservado?id=' + encodeURIComponent(id);
  };

  var item = function (l, ano, comAno) {
    var li = document.createElement('li');
    var a = el('a', undefined, 'bol-item');
    a.href = enderecoPdf(l[2]); a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.appendChild(el('span', 'Nº ' + String(l[0]).replace(/^0+(?=\d)/, '') + (comAno ? '/' + ano : ''), 'bol-item__num'));
    a.appendChild(el('span', l[1] || (comAno ? 'reservado' : 'data não informada'), 'bol-item__data'));
    if (l[4]) a.appendChild(el('span', l[4], 'bol-item__extra'));
    a.setAttribute('aria-label', 'Boletim Interno Reservado nº ' + l[0] + '/' + ano + (l[1] ? ' de ' + l[1] : '') + ' (PDF)');
    li.appendChild(a); return li;
  };
  var pedido = 0;
  // número (só dígitos) filtra pelo número; texto com letras procura dentro do texto dos boletins do ano
  var mostrar = function () {
    var linhas = (dados.anos[anoAtual] || []).filter(function (l) { return /^[a-f0-9]{32}$/.test(l[2]); });
    var bruto = (busca.value || '').trim();
    var desenhar = function (f, rotulo) {
      lista.textContent = '';
      f.forEach(function (l) { lista.appendChild(item(l, anoAtual, false)); });
      total.textContent = rotulo;
    };
    var meu = ++pedido;
    if (/[a-zà-ú]/i.test(bruto)) {
      var ts = termos(bruto);
      if (!ts.length) { desenhar([], 'Digite uma palavra com pelo menos 3 letras.'); return; }
      total.textContent = 'Procurando…';
      buscarTexto(ts).then(function (set) {
        if (meu !== pedido) return;
        var f = linhas.filter(function (l) { return set[l[2]]; });
        desenhar(f, f.length + ' de ' + linhas.length + ' boletins citam "' + ts.join(' ') + '"');
      }).catch(function (err) { if (meu === pedido) desenhar([], err.message || 'Não foi possível buscar.'); });
      return;
    }
    var q = bruto.replace(/\D/g, '');
    var f = q ? linhas.filter(function (l) { return String(parseInt(l[0], 10)) === String(parseInt(q, 10)) || l[0].indexOf(q) === 0; }) : linhas;
    desenhar(f, f.length + ' de ' + linhas.length + ' boletins');
  };

  // busca geral (barra ao lado do título): procura em todos os anos
  var buscaGeral = function (q) {
    var ts = termos(q);
    resultados.hidden = false; limpar.hidden = false; resLista.textContent = '';
    if (!ts.length) { resTotal.textContent = 'Digite uma palavra com pelo menos 3 letras.'; return; }
    resTotal.textContent = 'Procurando…';
    buscarTexto(ts).then(function (set) {
      var n = 0;
      Object.keys(dados.anos).sort().reverse().forEach(function (ano) {
        var f = dados.anos[ano].filter(function (l) { return set[l[2]]; });
        if (!f.length) return;
        n += f.length;
        resLista.appendChild(el('h3', ano + ' · ' + f.length, 'res-resultados__ano'));
        var ul = el('ul', undefined, 'bol-lista');
        f.forEach(function (l) { ul.appendChild(item(l, ano, true)); });
        resLista.appendChild(ul);
      });
      resTotal.textContent = n ? n + ' boletins reservados citam "' + ts.join(' ') + '" (de todos os anos)' : 'Nenhum boletim reservado cita "' + ts.join(' ') + '".';
    }).catch(function (err) { resTotal.textContent = err.message || 'Não foi possível buscar.'; });
  };

  var escolher = function (ano, botoes) {
    anoAtual = ano;
    botoes.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-ano') === ano)); });
    titulo.textContent = ano; busca.value = ''; painel.hidden = false;
    mostrar();
  };

  A.get('/api/reservados').then(function (j) {
    dados = j;
    var anos = Object.keys(j.anos || {}).filter(function (a) { return /^\d{4}$/.test(a); }).sort().reverse();
    if (!anos.length) { A.msg(msg, 'Nenhum Boletim Interno Reservado publicado ainda.', ''); return; }
    var botoes = [];
    var grupo = el('div', undefined, 'bol-decada__anos');
    anos.forEach(function (a) {
      var b = el('button', a + ' ', 'bol-ano'); b.type = 'button'; b.setAttribute('data-ano', a); b.setAttribute('aria-pressed', 'false');
      b.appendChild(el('small', String(j.anos[a].length)));
      b.addEventListener('click', function () { escolher(a, botoes); painel.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      botoes.push(b); grupo.appendChild(b);
    });
    caixaAnos.appendChild(grupo);
    var t; busca.addEventListener('input', function () { clearTimeout(t); t = setTimeout(mostrar, 250); });
    geral.hidden = false;
    geral.addEventListener('submit', function (e) { e.preventDefault(); buscaGeral(geral.q.value); });
    limpar.addEventListener('click', function () { geral.q.value = ''; resultados.hidden = true; limpar.hidden = true; resLista.textContent = ''; geral.q.focus(); });
    A.msg(msg, '');
    conteudo.hidden = false;
    escolher(anos[0], botoes);
  }).catch(function (err) {
    if (err.status === 401) { A.ir('/entrar/?volta=/documentos/secretaria/reservados/'); return; }
    A.msg(msg, err.status === 404 && !PHP ? 'Os Boletins Reservados só funcionam no site da intranet.' : err.message, 'erro');
  });
})();
