// Busca por palavra-chave dentro dos documentos do acervo (índice estático em /acervo/busca/).
// Sem script inline; o DOM é montado só com textContent (nada de innerHTML com dados).
(function () {
  'use strict';
  var BASE = document.documentElement.getAttribute('data-base') || ''; // endereço do site no servidor (ex.: /unidades/cprv); vazio = raiz
  var form = document.querySelector('[data-busca-form]');
  if (!form) return;
  var $ = function (s) { return form.querySelector(s); };
  var campo = { q: $('[data-busca-q]'), grupo: $('[data-busca-grupo]'), orgao: $('[data-busca-orgao]'), de: $('[data-busca-de]'), ate: $('[data-busca-ate]'), ordem: $('[data-busca-ordem]') };
  var status = document.querySelector('[data-busca-status]');
  var lista = document.querySelector('[data-busca-lista]');
  var mais = document.querySelector('[data-busca-mais]');
  var POR_PAGINA = 50;
  var NOMES = { boletins: 'Boletim', normas: 'Norma interna', legislacao: 'Legislação', academicos: 'Trabalho acadêmico', manuais: 'Manual', outros: 'Outro' };
  var I = window.cprvIndice;
  if (!I) return;


  var resultados = [], mostrados = 0;
  var item = function (d) {
    var li = document.createElement('li');
    li.className = 'doc-item';
    var a = document.createElement('a');
    a.className = 'doc-item__link'; a.href = d[5].charAt(0) === '/' ? BASE + d[5] : d[5]; a.target = '_blank'; a.rel = 'noopener';
    var ic = document.createElement('span'); ic.className = 'doc-item__icone'; ic.textContent = 'PDF';
    var tx = document.createElement('span'); tx.className = 'doc-item__texto';
    var num = document.createElement('span'); num.className = 'doc-item__num';
    num.textContent = (NOMES[d[0]] || '') + (d[3] ? ' · ' + d[3] : '') + (d[2] && d[0] !== 'boletins' ? ' · ' + d[2] : '');
    var tit = document.createElement('span'); tit.className = 'doc-item__titulo'; tit.textContent = d[4];
    tx.appendChild(num); tx.appendChild(tit);
    if (!d[6]) { var m = document.createElement('span'); m.className = 'doc-item__meta'; m.textContent = 'Digitalizado como imagem: busca só pelo número e assunto'; tx.appendChild(m); }
    a.appendChild(ic); a.appendChild(tx); li.appendChild(a);
    return li;
  };
  var mostrarMais = function () {
    var frag = document.createDocumentFragment();
    var fim = Math.min(resultados.length, mostrados + POR_PAGINA);
    for (var i = mostrados; i < fim; i++) frag.appendChild(item(resultados[i]));
    lista.appendChild(frag);
    mostrados = fim;
    mais.hidden = mostrados >= resultados.length;
    mais.textContent = 'Mostrar mais (' + (resultados.length - mostrados).toLocaleString('pt-BR') + ' restantes)';
  };
  mais.addEventListener('click', mostrarMais);

  var buscar = function () {
    var f = {}; Object.keys(campo).forEach(function (k) { f[k] = campo[k].value.trim(); });
    var sep = I.termos(f.q), termos = sep.termos, ignorados = sep.ignorados;
    if (!termos.length && !f.grupo && !f.orgao && !f.de && !f.ate) {
      status.textContent = f.q ? 'Use palavras com pelo menos 3 letras.' : 'Digite uma palavra-chave ou escolha um filtro e clique em Buscar.';
      lista.textContent = ''; mais.hidden = true; return;
    }
    status.textContent = 'Procurando…';
    lista.textContent = ''; mais.hidden = true;
    I.procurar(termos).then(function (res) {
      var docs = res.docs, ids = res.ids, variantes = res.variantes;
      (function () {
        var de = f.de ? Number(f.de) : 0, ate = f.ate ? Number(f.ate) : 9999;
        resultados = [];
        var testar = function (d) {
          if (f.grupo && d[0] !== f.grupo) return false;
          if (f.orgao && d[2] !== f.orgao) return false;
          var a = Number(d[3]) || 0;
          if ((f.de || f.ate) && (!a || a < de || a > ate)) return false;
          return true;
        };
        if (ids === null) docs.forEach(function (d) { if (d && testar(d)) resultados.push(d); }); // null = na Lixeira
        else ids.forEach(function (i) { var d = docs[i]; if (d && testar(d)) resultados.push(d); });
        var dir = f.ordem === 'antigos' ? 1 : -1;
        resultados.sort(function (x, y) { return ((Number(x[3]) || 0) - (Number(y[3]) || 0)) * dir || x[4].localeCompare(y[4], 'pt', { numeric: true }) * dir; });
        var n = resultados.length;
        var txt = n ? n.toLocaleString('pt-BR') + (n === 1 ? ' documento encontrado' : ' documentos encontrados') : 'Nenhum documento encontrado com esses filtros.';
        if (termos.length && variantes.length) txt += '. Palavras encontradas: ' + variantes.slice(0, 12).join(', ') + (variantes.length > 12 ? '…' : '');
        if (ignorados.length) txt += '. Ignorado (muito curto ou comum): ' + ignorados.join(', ');
        status.textContent = txt + '.';
        mostrados = 0; mostrarMais();
      })();
    }).catch(function () {
      status.textContent = 'O índice de busca ainda não foi gerado neste servidor (npm run acervo:busca).';
    });
  };

  // Período rápido (este ano, últimos 5 anos, década...) preenche os campos "de / até"; digitar um ano muda para "Digitar os anos".
  var periodo = $('[data-busca-periodo]');
  var marcarPeriodo = function () {
    if (!periodo) return;
    var v = (campo.de.value || campo.ate.value) ? campo.de.value + '-' + campo.ate.value : '';
    var ok = Array.prototype.some.call(periodo.options, function (o) { return o.value === v; });
    periodo.value = ok ? v : 'outro';
  };
  if (periodo) {
    periodo.addEventListener('change', function () {
      if (periodo.value === 'outro') { campo.de.focus(); return; }
      var p = periodo.value ? periodo.value.split('-') : ['', ''];
      campo.de.value = p[0]; campo.ate.value = p[1];
    });
    [campo.de, campo.ate].forEach(function (c) { c.addEventListener('input', marcarPeriodo); });
  }

  // Ordem: dois botões (mais recentes / mais antigos). Trocar a ordem refaz a busca na hora, se já houver uma.
  var botoesOrdem = document.querySelectorAll('[data-ordem]');
  var marcarOrdem = function () {
    Array.prototype.forEach.call(botoesOrdem, function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-ordem') === campo.ordem.value)); });
  };
  Array.prototype.forEach.call(botoesOrdem, function (b) {
    b.addEventListener('click', function () {
      if (campo.ordem.value === b.getAttribute('data-ordem')) return;
      campo.ordem.value = b.getAttribute('data-ordem'); marcarOrdem();
      if (location.search) form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true }));
    });
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    // ano digitado ao contrário (de 2026 até 2020): troca
    if (campo.de.value && campo.ate.value && Number(campo.de.value) > Number(campo.ate.value)) { var t = campo.de.value; campo.de.value = campo.ate.value; campo.ate.value = t; marcarPeriodo(); }
    var p = new URLSearchParams();
    Object.keys(campo).forEach(function (k) { if (campo[k].value.trim()) p.set(k, campo[k].value.trim()); });
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p.toString() : ''));
    buscar();
  });

  // preenche a partir do endereço (links de sugestão, voltar do PDF etc.)
  var url = new URLSearchParams(location.search);
  Object.keys(campo).forEach(function (k) { var v = url.get(k); if (v !== null) campo[k].value = v; });
  marcarPeriodo();
  if (campo.ordem.value !== 'antigos') campo.ordem.value = '';
  marcarOrdem();
  if (location.search) buscar();
})();
