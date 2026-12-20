// Índice de busca por palavra-chave DENTRO do texto dos PDFs (gerado por "npm run acervo:busca" em /acervo/busca/).
// Usado pela Busca (busca.js) e pelos filtros das páginas de Boletins, Normas, Legislação e Trabalhos (documentos.js).
(function () {
  'use strict';
  var BASE = document.documentElement.getAttribute('data-base') || '';
  // mesmas palavras ignoradas pelo indexador (scripts/indexar-textos.mjs)
  var PARADAS = ('que para com por uma dos das nos nas aos pelo pela pelos pelas sua seu suas seus ser sao foi este esta esse essa ' +
    'isso como mais nao sem sob sobre entre ate apos quando onde qual quais tem ter ele ela eles elas lhe the and dia mes ano').split(' ');
  var normalizar = function (s) { return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };

  var docsP = null, pedacos = {}, versao = '';
  var PHP = document.documentElement.getAttribute('data-api') === 'php';
  var URL_ARQ = '/api/index.php?r=arquivo&id=';
  var nEstaticos = 0; // docs[0..nEstaticos-1] = índice estático; depois vêm os boletins enviados pelo site
  // Boletins enviados pelo site (Secretaria) e documentos enviados pela P3 entram no fim da lista; os que estão na Lixeira viram null (somem da busca).
  var juntarEnviados = function (docs) {
    nEstaticos = docs.length;
    if (!PHP) return docs;
    var pegar = function (rota) {
      return fetch(BASE + '/api/index.php?r=' + rota, { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    };
    // documentos da P3 (Normas, Legislação, Trabalhos) enviados pelo site; se falhar, segue só com os boletins
    var docsP3 = pegar('arquivos-docs').catch(function () { return { itens: [], ocultos: [] }; });
    return Promise.all([pegar('arquivos-publicos'), docsP3])
      .then(function (res) {
        var e = res[0], p3 = res[1];
        var ocultos = new Set((e.ocultos || []).concat(p3.ocultos || []));
        var lista = docs.map(function (d) { return d && ocultos.has(d[5]) ? null : d; });
        Object.keys(e.enviados || {}).forEach(function (ano) {
          e.enviados[ano].forEach(function (l) {
            var n = String(l[0]).replace(/^0+(?=\d)/, '');
            lista.push(['boletins', '', 'CPRv', ano, 'Boletim Interno nº ' + n + '/' + ano + (l[1] ? ' de ' + l[1] : '') + (l[4] ? ' (' + l[4] + ')' : ''), l[2], l[5] ? 1 : 0]);
          });
        });
        (p3.itens || []).forEach(function (d) {
          lista.push([d.grupo, d.tipo, d.orgao, d.ano, d.titulo + (d.autor ? ' (' + d.autor + ')' : ''), d.url, d.texto ? 1 : 0]);
        });
        return lista;
      }).catch(function () { return docs; });
  };
  var carregarDocs = function () {
    if (!docsP) docsP = fetch(BASE + '/acervo/busca/docs.json', { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('índice'); return r.json();
    }).then(function (j) { versao = String(j.v || ''); return juntarEnviados(j.docs); });
    return docsP;
  };
  // ids (posição na lista) dos enviados que têm todas as palavras, pelo servidor
  var procurarEnviados = function (lista, docs) {
    if (!PHP || docs.length === nEstaticos) return Promise.resolve(new Set());
    return fetch(BASE + '/api/index.php?r=arquivos-busca&q=' + encodeURIComponent(lista.join(' ')), { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : { urls: [] }; })
      .then(function (j) {
        var urls = new Set(j.urls || []), ids = new Set();
        for (var i = nEstaticos; i < docs.length; i++) if (docs[i] && urls.has(docs[i][5])) ids.add(i);
        return ids;
      }).catch(function () { return new Set(); });
  };
  var carregarPedaco = function (chave) {
    if (!pedacos[chave]) pedacos[chave] = fetch(BASE + '/acervo/busca/i/p-' + encodeURIComponent(chave) + '.json?v=' + versao, { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; });
    return pedacos[chave];
  };
  var decodificar = function (cod, destino) {
    var ant = 0, partes = cod.split('.');
    for (var i = 0; i < partes.length; i++) { ant += parseInt(partes[i], 36); destino.add(ant); }
  };
  // ids dos documentos que têm alguma palavra começando com o termo
  var procurarTermo = function (termo) {
    return carregarPedaco(termo.slice(0, 2)).then(function (obj) {
      var ids = new Set(), achadas = [];
      Object.keys(obj).forEach(function (p) {
        if (p.lastIndexOf(termo, 0) === 0) { decodificar(obj[p], ids); achadas.push([p, obj[p].split('.').length]); }
      });
      // mostra só as formas mais comuns (o OCR de boletins antigos gera muita palavra "colada")
      achadas.sort(function (a, b) { return b[1] - a[1]; });
      return { ids: ids, achadas: achadas.filter(function (a, i) { return i < 4 && (a[1] > 1 || a[0] === termo); }).map(function (a) { return a[0]; }) };
    });
  };
  /** Separa o texto digitado em palavras pesquisáveis (3+ letras, sem as muito comuns) e ignoradas. */
  var termos = function (q) {
    var partes = normalizar(q).split(/[^a-z0-9]+/).filter(Boolean);
    return {
      termos: partes.filter(function (t) { return t.length >= 3 && PARADAS.indexOf(t) < 0; }),
      ignorados: partes.filter(function (t) { return t.length < 3 || PARADAS.indexOf(t) >= 0; }),
    };
  };
  /** Procura todas as palavras (E): { docs, ids (Set ou null se não há palavra), variantes }. */
  var procurar = function (lista) {
    return carregarDocs().then(function (docs) {
      if (!lista.length) return { docs: docs, ids: null, variantes: [] };
      return Promise.all([Promise.all(lista.map(procurarTermo)), procurarEnviados(lista, docs)]).then(function (tudo) {
        var res = tudo[0], ids = null, variantes = [];
        res.forEach(function (r) {
          variantes = variantes.concat(r.achadas.slice(0, 6));
          if (ids === null) ids = r.ids;
          else { var n = new Set(); ids.forEach(function (i) { if (r.ids.has(i)) n.add(i); }); ids = n; }
        });
        var final = new Set();
        ids.forEach(function (i) { if (docs[i]) final.add(i); }); // tira os que estão na Lixeira
        tudo[1].forEach(function (i) { final.add(i); });
        return { docs: docs, ids: final, variantes: variantes };
      });
    });
  };
  /** Endereços (/acervo/...) dos PDFs que contêm todas as palavras. */
  var enderecos = function (lista) {
    return procurar(lista).then(function (r) {
      var urls = new Set();
      if (r.ids) r.ids.forEach(function (i) { var d = r.docs[i]; if (d) urls.add(d[5]); });
      return urls;
    });
  };

  window.cprvIndice = { BASE: BASE, normalizar: normalizar, termos: termos, procurar: procurar, enderecos: enderecos };
})();
