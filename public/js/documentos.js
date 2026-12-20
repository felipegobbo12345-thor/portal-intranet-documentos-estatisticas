// Páginas de Documentos: filtro das listas e consulta dos Boletins Internos por ano.
// Sem innerHTML com dados: tudo é montado com textContent (seguro contra injeção).
(function () {
  'use strict';
  var BASE = document.documentElement.getAttribute('data-base') || ''; // endereço do site no servidor (ex.: /unidades/cprv); vazio = raiz
  var I = window.cprvIndice; // busca no texto dos PDFs (busca-indice.js)
  var semAcento = function (t) { return (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(); };

  // ---------- PDFs enviados pela P3 pelo site (Normas, Legislação, Trabalhos) ----------
  var PHP_DOCS = document.documentElement.getAttribute('data-api') === 'php';
  var GRUPO_DA_LISTA = { normas: 'normas', legislacao: 'legislacao', trabalhos: 'academicos' };
  var ROTULO = { 'notas-de-instrucao': 'Notas de Instrução', 'normas-de-servico': 'Normas de Serviço', 'notas-de-servico': 'Notas de Serviço',
    'ordens-de-servico': 'Ordens de Serviço', 'processos-operacionais': 'Processos Operacionais', resolucoes: 'Resoluções do CONTRAN',
    deliberacoes: 'Deliberações do CONTRAN', portarias: 'Portarias', leis: 'Leis e Decretos' };
  var SIGLA = { 'notas-de-instrucao': 'NI', 'normas-de-servico': 'NS', 'notas-de-servico': 'Nota de Serviço', 'ordens-de-servico': 'OSv',
    resolucoes: 'Resolução', deliberacoes: 'Deliberação', portarias: 'Portaria', leis: 'Lei' };
  var docsEnviados = null;
  var carregarDocsEnviados = function () {
    if (!docsEnviados) docsEnviados = !PHP_DOCS ? Promise.resolve({ itens: [], ocultos: [] }) :
      fetch(BASE + '/api/index.php?r=arquivos-docs', { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .catch(function () { return { itens: [], ocultos: [] }; }); // se a API falhar, fica só o acervo
    return docsEnviados;
  };
  var numeroDoc = function (d) {
    if (!d.numero && !d.ano) return '';
    var n = d.numero ? 'nº ' + d.numero : '';
    return [SIGLA[d.tipo] || '', n, d.ano ? (n ? '/' + d.ano : d.ano) : ''].filter(Boolean).join(' ').replace(' /', '/');
  };
  var itemDoc = function (d) {
    var li = document.createElement('li');
    li.className = 'doc-item';
    li.setAttribute('data-doc-item', '');
    li.setAttribute('data-ano', d.ano || '');
    li.setAttribute('data-busca', semAcento([numeroDoc(d), d.titulo, d.orgao, d.autor, d.curso, d.ano].join(' ')));
    var a = document.createElement('a');
    a.href = BASE + d.url; a.target = '_blank'; a.rel = 'noopener'; a.className = 'doc-item__link';
    var ic = document.createElement('span'); ic.className = 'doc-item__icone'; ic.setAttribute('aria-hidden', 'true'); ic.textContent = 'PDF';
    var tx = document.createElement('span'); tx.className = 'doc-item__texto';
    var num = numeroDoc(d);
    if (num) { var sn = document.createElement('span'); sn.className = 'doc-item__num'; sn.textContent = num; tx.appendChild(sn); }
    var st = document.createElement('span'); st.className = 'doc-item__titulo'; st.textContent = d.titulo; tx.appendChild(st);
    var kb = d.kb >= 1024 ? (d.kb / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' MB' : d.kb + ' KB';
    var meta = [d.autor, d.curso, d.orgao && d.orgao !== 'CPRv' && d.orgao !== 'CONTRAN' ? d.orgao : '', kb].filter(Boolean).join(' · ');
    var sm = document.createElement('span'); sm.className = 'doc-item__meta'; sm.textContent = meta; tx.appendChild(sm);
    a.appendChild(ic); a.appendChild(tx); li.appendChild(a);
    return li;
  };
  // tira da lista o que está na Lixeira e põe os enviados no grupo do tipo deles (no começo do grupo)
  var juntarDocs = function (id, lista, barra, e) {
    var grupo = GRUPO_DA_LISTA[id];
    var urlDe = function (li) { var h = li.querySelector('a').getAttribute('href') || ''; return h.indexOf(BASE + '/') === 0 ? h.slice(BASE.length) : h; };
    var ocultos = new Set(e.ocultos || []);
    Array.prototype.forEach.call(lista.querySelectorAll('[data-doc-item]'), function (li) { if (ocultos.has(urlDe(li))) li.remove(); });
    var meus = (e.itens || []).filter(function (d) { return d.grupo === grupo; });
    meus.slice().reverse().forEach(function (d) {
      var sec = lista.querySelector('[data-doc-tipo="' + (d.tipo || grupo) + '"]') || (d.tipo ? null : lista.querySelector('[data-doc-grupo]'));
      if (!sec) {
        sec = document.createElement('section'); sec.className = 'doc-grupo'; sec.setAttribute('data-doc-grupo', ''); sec.setAttribute('data-doc-tipo', d.tipo);
        var h = document.createElement('h3'); h.className = 'doc-grupo__titulo'; h.appendChild(document.createTextNode((ROTULO[d.tipo] || d.tipo) + ' '));
        var q = document.createElement('span'); q.className = 'doc-grupo__qtd'; h.appendChild(q);
        sec.appendChild(h);
        var ul0 = document.createElement('ul'); ul0.className = 'doc-lista'; sec.appendChild(ul0);
        lista.insertBefore(sec, lista.querySelector('[data-doc-vazio]'));
      }
      var ul = sec.querySelector('.doc-lista');
      ul.insertBefore(itemDoc(d), ul.firstChild);
    });
    // contagens e anos
    Array.prototype.forEach.call(lista.querySelectorAll('[data-doc-grupo]'), function (g) {
      var q = g.querySelector('.doc-grupo__qtd'); if (q) q.textContent = '(' + g.querySelectorAll('[data-doc-item]').length + ')';
    });
    var n = lista.querySelectorAll('[data-doc-item]').length;
    var qtd = barra.querySelector('[data-doc-qtd]'); if (qtd) qtd.textContent = n;
    var tot = barra.querySelector('[data-doc-total]'); if (tot) tot.textContent = n;
    var sel = barra.querySelector('[data-doc-ano]');
    var tem = {}; Array.prototype.forEach.call(sel.options, function (o) { tem[o.value] = true; });
    meus.forEach(function (d) {
      if (!d.ano || tem[d.ano]) return;
      tem[d.ano] = true;
      var o = document.createElement('option'); o.value = d.ano; o.textContent = d.ano;
      var antes = null; Array.prototype.forEach.call(sel.options, function (x) { if (!antes && x.value && x.value < d.ano) antes = x; });
      sel.insertBefore(o, antes);
    });
  };

  // ---------- filtro das listas (normas, legislação, trabalhos) ----------
  Array.prototype.forEach.call(document.querySelectorAll('[data-doc-filtro]'), function (barra) {
    var id = barra.getAttribute('data-doc-filtro');
    var lista = document.querySelector('[data-doc-lista="' + id + '"]');
    if (!lista) return;
    var busca = barra.querySelector('[data-doc-busca]');
    var ano = barra.querySelector('[data-doc-ano]');
    var total = barra.querySelector('[data-doc-total]');
    var vazio = lista.querySelector('[data-doc-vazio]');
    var itens = lista.querySelectorAll('[data-doc-item]');
    var grupos = lista.querySelectorAll('[data-doc-grupo]');
    if (GRUPO_DA_LISTA[id]) carregarDocsEnviados().then(function (e) {
      juntarDocs(id, lista, barra, e);
      itens = lista.querySelectorAll('[data-doc-item]');
      grupos = lista.querySelectorAll('[data-doc-grupo]');
      if (busca.value || ano.value) aplicar();
    });
    var urlDe = function (li) { var h = li.querySelector('a').getAttribute('href') || ''; return h.indexOf(BASE + '/') === 0 ? h.slice(BASE.length) : h; };
    var pedido = 0;
    // mostra quem tem as palavras no número/assunto/autor OU dentro do texto do PDF (urls = null: só número/assunto)
    var mostrarLista = function (termos, urls) {
      var a = ano.value, n = 0;
      Array.prototype.forEach.call(itens, function (li) {
        var txt = li.getAttribute('data-busca');
        var noTitulo = termos.every(function (t) { return txt.indexOf(t) >= 0; });
        var ok = (!a || li.getAttribute('data-ano') === a) && (noTitulo || (urls !== null && urls.has(urlDe(li))));
        li.hidden = !ok; if (ok) n++;
      });
      Array.prototype.forEach.call(grupos, function (g) { g.hidden = !g.querySelector('[data-doc-item]:not([hidden])'); });
      total.textContent = n;
      if (vazio) vazio.hidden = n > 0;
    };
    var aplicar = function () {
      var termos = semAcento(busca.value).split(/\s+/).filter(Boolean);
      var p = ++pedido;
      mostrarLista(termos, null);
      var sep = I && /[a-z]/.test(termos.join('')) ? I.termos(busca.value) : null;
      if (!sep || !sep.termos.length) return;
      I.enderecos(sep.termos).then(function (urls) { if (p === pedido) mostrarLista(termos, urls); }).catch(function () {});
    };
    var t;
    busca.addEventListener('input', function () { clearTimeout(t); t = setTimeout(aplicar, 120); });
    ano.addEventListener('change', aplicar);
  });

  // ---------- boletins internos ----------
  var caixaAnos = document.querySelector('[data-bol-anos]');
  if (!caixaAnos) return;
  var painel = document.querySelector('[data-bol-painel]');
  var lista = document.querySelector('[data-bol-lista]');
  var titulo = document.querySelector('[data-bol-titulo]');
  var buscaBol = document.querySelector('[data-bol-busca]');
  var totalBol = document.querySelector('[data-bol-total]');
  var erro = document.querySelector('[data-bol-erro]');
  var botoes = caixaAnos.querySelectorAll('[data-bol-ano]');
  var PHP = document.documentElement.getAttribute('data-api') === 'php';

  // Junta a lista do acervo com os boletins enviados pelo próprio site (Secretaria) e tira os que estão na Lixeira.
  var juntarEnviados = function (j) {
    if (!PHP) return Promise.resolve(j);
    return fetch(BASE + '/api/index.php?r=arquivos-publicos', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (e) {
        var ocultos = new Set(e.ocultos || []);
        Object.keys(j.anos).forEach(function (ano) { j.anos[ano] = j.anos[ano].filter(function (l) { return !ocultos.has(l[2]); }); });
        Object.keys(e.enviados || {}).forEach(function (ano) {
          (j.anos[ano] = j.anos[ano] || []).push.apply(j.anos[ano], e.enviados[ano]);
          j.anos[ano].sort(function (x, y) { return String(x[0]).localeCompare(String(y[0])) || String(x[4] || '').localeCompare(String(y[4] || '')); });
        });
        return j;
      }).catch(function () { return j; }); // se a API falhar, mostra ao menos o acervo
  };
  // contagem de cada ano (e anos novos que só têm boletins enviados pelo site)
  var atualizarAnos = function () {
    var total = 0;
    Object.keys(dados.anos).forEach(function (ano) {
      var n = dados.anos[ano].length; total += n;
      var b = caixaAnos.querySelector('[data-bol-ano="' + ano + '"]');
      if (!b && n) {
        var dec = ano.slice(0, 3);
        var grupo = null;
        Array.prototype.forEach.call(caixaAnos.querySelectorAll('[data-bol-ano]'), function (x) { if (x.getAttribute('data-bol-ano').slice(0, 3) === dec) grupo = x.parentNode; });
        if (!grupo) {
          var d = document.createElement('div'); d.className = 'bol-decada';
          var rot = document.createElement('p'); rot.className = 'bol-decada__rotulo'; rot.textContent = 'Década de ' + dec + '0';
          grupo = document.createElement('div'); grupo.className = 'bol-decada__anos';
          d.appendChild(rot); d.appendChild(grupo); caixaAnos.insertBefore(d, caixaAnos.firstChild);
        }
        b = document.createElement('button'); b.type = 'button'; b.className = 'bol-ano'; b.setAttribute('data-bol-ano', ano); b.setAttribute('aria-pressed', 'false');
        b.appendChild(document.createTextNode(ano + ' ')); b.appendChild(document.createElement('small'));
        grupo.appendChild(b);
      }
      if (b) { var sm = b.querySelector('small'); if (sm) sm.textContent = n; b.hidden = n === 0; }
    });
    var tg = document.querySelector('[data-bol-total-geral]');
    if (tg) tg.textContent = total.toLocaleString('pt-BR');
    botoes = caixaAnos.querySelectorAll('[data-bol-ano]');
  };
  var dados = null, anoAtual = null;

  var pedidoBol = 0;
  // Campo do ano: só número = número do boletim; com letras = palavra-chave procurada DENTRO do texto dos boletins.
  var mostrar = function () {
    var linhas = (dados.anos[anoAtual] || []);
    var texto = (buscaBol.value || '').trim();
    var p = ++pedidoBol;
    if (I && /[a-zà-ú]/i.test(texto)) {
      var sep = I.termos(texto);
      if (!sep.termos.length) { desenhar(linhas, linhas.length + ' boletins (use palavras com 3 letras ou mais)'); return; }
      totalBol.textContent = 'Procurando…';
      I.enderecos(sep.termos).then(function (urls) {
        if (p !== pedidoBol) return;
        var f = linhas.filter(function (l) { return urls.has(l[2]); });
        desenhar(f, f.length + ' de ' + linhas.length + ' boletins citam "' + sep.termos.join(' ') + '"');
      }).catch(function () { if (p === pedidoBol) desenhar([], 'A busca por palavra não está disponível agora.'); });
      return;
    }
    var q = texto.replace(/\D/g, '');
    var filtradas = q ? linhas.filter(function (l) { return String(parseInt(l[0], 10)) === String(parseInt(q, 10)) || l[0].indexOf(q) === 0; }) : linhas;
    desenhar(filtradas, filtradas.length + ' de ' + linhas.length + ' boletins');
  };
  var desenhar = function (filtradas, resumo) {
    lista.textContent = '';
    var frag = document.createDocumentFragment();
    filtradas.forEach(function (l) {
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.href = l[2].charAt(0) === '/' ? BASE + l[2] : l[2]; a.target = '_blank'; a.rel = 'noopener'; a.className = 'bol-item';
      var num = document.createElement('span'); num.className = 'bol-item__num'; num.textContent = 'Nº ' + l[0].replace(/^0+(?=\d)/, '');
      var dt = document.createElement('span'); dt.className = 'bol-item__data'; dt.textContent = l[1] || 'data não informada';
      a.appendChild(num); a.appendChild(dt);
      if (l[4]) { var ex = document.createElement('span'); ex.className = 'bol-item__extra'; ex.textContent = l[4]; a.appendChild(ex); }
      a.setAttribute('aria-label', 'Boletim Interno nº ' + l[0] + '/' + anoAtual + (l[1] ? ' de ' + l[1] : '') + ' (PDF)');
      li.appendChild(a); frag.appendChild(li);
    });
    lista.appendChild(frag);
    totalBol.textContent = resumo;
  };

  var escolher = function (ano) {
    anoAtual = ano;
    Array.prototype.forEach.call(botoes, function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-bol-ano') === ano)); });
    titulo.textContent = ano; // a palavra/número digitado continua valendo ao trocar de ano
    painel.hidden = false;
    mostrar();
  };

  fetch(BASE + '/acervo/boletins.json', { credentials: 'same-origin' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(juntarEnviados)
    .then(function (j) {
      dados = j;
      atualizarAnos();
      Array.prototype.forEach.call(botoes, function (b) {
        b.disabled = false;
        b.addEventListener('click', function () { escolher(b.getAttribute('data-bol-ano')); painel.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      });
      var t;
      buscaBol.addEventListener('input', function () { clearTimeout(t); t = setTimeout(mostrar, 250); });
    })
    .catch(function () { erro.hidden = false; });
})();
