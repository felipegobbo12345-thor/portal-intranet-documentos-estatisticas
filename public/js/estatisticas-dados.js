/* Estatísticas: pede à API só os números que a pessoa conectada pode ver e monta a página.
 * DOM só com createElement/textContent (CSP sem inline). Depois de montar, carrega estatisticas.js
 * (animações, filtro de anos e comparativo) e estatisticas-exportar.js (PDF/Excel), que leem o que foi montado aqui. */
(function () {
  'use strict';
  var BASE = document.documentElement.getAttribute('data-base') || ''; // endereço do site no servidor (ex.: /unidades/cprv); vazio = raiz
  var carregando = document.querySelector('[data-estat-carregando]');
  if (!carregando) return;

  var el = function (tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt !== undefined && txt !== null) e.textContent = txt;
    return e;
  };
  var inteiro = function (n) { return Math.round(n).toLocaleString('pt-BR'); };
  var kg = function (n) { return n.toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 }); };
  var ton = function (n) { return (n / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); };
  var curto = function (id, n) { return id === 'drogas' ? ton(n) + ' t' : inteiro(n); };
  var exato = function (id, n) { return id === 'drogas' ? kg(n) + ' kg' : inteiro(n); };
  var escala = function (v, max) { return max > 0 ? Math.max(v > 0 ? 2 : 0, Math.round((v / max) * 100)) : 0; };
  var rotSit = { desejavel: 'desejável', estavel: 'estável', indesejavel: 'indesejável' };
  var variacao = function (tipo, antes, depois) {
    if (!antes) return null;
    var pct = ((depois - antes) / antes) * 100;
    var sinal = depois > antes ? 'sobe' : depois < antes ? 'desce' : 'igual';
    var sit = sinal === 'igual' ? 'estavel' : (sinal === 'sobe') === (tipo === 'apreensao') ? 'desejavel' : 'indesejavel';
    return { sinal: sinal, sit: sit, texto: (pct > 0 ? '+' : '') + pct.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%' };
  };
  // cores dos anos (a0, a1, a2): o último ano visível sempre usa a cor do ano mais recente
  var corAno = function (i, anos) { return Math.max(0, i + 3 - anos.length); };
  var todos = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };
  var erro = function (texto) { carregando.textContent = texto; carregando.setAttribute('data-tipo', 'erro'); };

  var carregarScript = function (src) {
    return new Promise(function (ok, falha) {
      var s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = falha;
      document.head.appendChild(s);
    });
  };

  // ---------- cartões (um por indicador) ----------
  var cartao = function (ind, d) {
    var anos = d.anos, atual = anos[anos.length - 1], anterior = anos.length > 1 ? anos[anos.length - 2] : null;
    var drogas = ind.id === 'drogas';
    var valor = function (a) { return ind.valores[a].cprv; };
    var max = Math.max.apply(null, anos.map(valor));
    var li = el('li', 'cartao estat-card');
    li.setAttribute('data-estat-anima', '');
    li.setAttribute('data-estat-card', ind.id);
    li.appendChild(el('p', 'estat-card__titulo', ind.titulo));
    var sub = [ind.subtitulo, drogas ? 'em toneladas' : ind.id === 'cigarros' ? 'em maços' : '', d.todosBatalhoes ? '' : 'seus batalhões']
      .filter(Boolean).join(' · ');
    li.appendChild(el('p', 'estat-card__sub', sub));

    // um ano só: número grande
    var unico = el('div', 'estat-card__unico'); unico.setAttribute('data-estat-unico', ''); unico.hidden = true;
    var grande = el('p', 'font-titulo text-5xl leading-none text-white');
    var cont = el('span', null, drogas ? ton(valor(atual)) : inteiro(valor(atual)));
    cont.setAttribute('data-estat-contador', valor(atual)); cont.setAttribute('data-estat-formato', drogas ? 't' : 'n');
    grande.appendChild(cont); unico.appendChild(grande);
    var linhaAno = el('p', 'mt-1 text-sm text-neutral-400', 'em ');
    var spAno = el('span', null, atual); spAno.setAttribute('data-estat-unico-ano', ''); linhaAno.appendChild(spAno);
    if (drogas) { var det = el('span', null, ' · ' + kg(valor(atual)) + ' kg'); det.setAttribute('data-estat-detalhe', ''); linhaAno.appendChild(det); }
    unico.appendChild(linhaAno); li.appendChild(unico);

    // vários anos: uma linha por ano
    var ul = el('ul', 'estat-linhas'); ul.setAttribute('data-estat-linhas', ''); ul.setAttribute('aria-label', ind.titulo + ' por ano');
    anos.forEach(function (a, i) {
      var l = el('li', 'estat-linha estat-coluna--a' + corAno(i, anos) + (a === atual ? ' estat-linha--atual' : ''));
      l.setAttribute('data-estat-col-ano', a);
      l.appendChild(el('span', 'estat-linha__ano', a));
      var tr = el('span', 'estat-linha__trilho'); tr.setAttribute('aria-hidden', 'true');
      tr.appendChild(el('span', 'estat-linha__barra estat-w-' + escala(valor(a), max)));
      l.appendChild(tr);
      l.appendChild(el('span', 'estat-linha__valor', curto(ind.id, valor(a))));
      ul.appendChild(l);
    });
    if (anos.length < 2) { ul.hidden = true; unico.hidden = false; }
    li.appendChild(ul);

    // variação entre os dois últimos anos
    var v = anterior ? variacao(ind.tipo, valor(anterior), valor(atual)) : null;
    var pv = el('p', 'estat-card__var'); pv.setAttribute('data-estat-var', ''); pv.hidden = !v;
    var badge = el('span', 'estat-var estat-var--' + (v ? v.sit : 'estavel')); badge.setAttribute('data-estat-var-badge', '');
    var seta = el('span', null, v ? (v.sinal === 'sobe' ? '▲' : v.sinal === 'desce' ? '▼' : '=') : '');
    seta.setAttribute('aria-hidden', 'true'); seta.setAttribute('data-estat-var-seta', '');
    var txt = el('span', null, v ? v.texto : ''); txt.setAttribute('data-estat-var-texto', '');
    badge.appendChild(seta); badge.appendChild(txt); pv.appendChild(badge);
    var de = el('span', null, ' de ');
    var sa = el('span', null, anterior || ''); sa.setAttribute('data-estat-var-ano', '');
    var su = el('span', null, atual); su.setAttribute('data-estat-var-ult', '');
    de.appendChild(sa); de.appendChild(document.createTextNode(' para ')); de.appendChild(su); pv.appendChild(de);
    var sr = el('span', 'sr-only', v ? ' (' + rotSit[v.sit] + ')' : ''); sr.setAttribute('data-estat-var-sr', '');
    pv.appendChild(sr);
    li.appendChild(pv);
    return li;
  };

  // ---------- painel do comparativo (indicador × ano) ----------
  var painel = function (ind, ano, d, visivel) {
    var v = ind.valores[ano];
    var permit = d.bprvPermitidos;
    var max = Math.max.apply(null, permit.map(function (n) { return v.bprv[n - 1]; }));
    var div = el('div', 'estat-painel'); div.setAttribute('data-estat-painel', ind.id + '-' + ano); div.hidden = !visivel;
    var cab = el('div', 'flex flex-wrap items-baseline justify-between gap-2');
    cab.appendChild(el('h3', 'font-titulo text-xl text-pm-ouro-claro uppercase', ind.titulo + ' · ' + ano));
    var tot = el('p', 'text-sm text-neutral-400');
    var soma = el('span'); soma.setAttribute('data-estat-soma', ''); soma.hidden = true; tot.appendChild(soma);
    var tc = el('span', null, (d.todosBatalhoes ? 'Total CPRv: ' : 'Total dos seus batalhões: '));
    tc.setAttribute('data-estat-total-cprv', '');
    tc.appendChild(el('strong', 'text-white', curto(ind.id, v.cprv)));
    if (ind.id !== 'drogas') tc.appendChild(document.createTextNode(' ' + ind.unidade));
    tot.appendChild(tc); cab.appendChild(tot); div.appendChild(cab);
    var ul = el('ul', 'estat-bprv mt-4');
    permit.forEach(function (n) {
      var x = v.bprv[n - 1];
      var li = el('li', 'estat-bprv__linha' + (x === max && max > 0 ? ' estat-bprv__linha--maior' : ''));
      li.setAttribute('data-estat-linha', n);
      li.appendChild(el('span', 'estat-bprv__sigla bprv-' + n, d.unidades[n - 1]));
      var trilho = el('span', 'estat-bprv__trilho'); trilho.title = exato(ind.id, x);
      trilho.appendChild(el('span', 'estat-bprv__barra estat-bprv__barra--' + n + ' estat-w-' + escala(x, max)));
      li.appendChild(trilho);
      var val = el('span', 'estat-bprv__valor', curto(ind.id, x) + ' ');
      var pct = v.cprv > 0 ? ((x / v.cprv) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' : '—';
      var small = el('small', null, pct); small.setAttribute('data-estat-pct', pct);
      val.appendChild(small); li.appendChild(val);
      ul.appendChild(li);
    });
    div.appendChild(ul);
    return div;
  };

  var chip = function (cls, attr, valor, texto, marcado) {
    var b = el('button', cls); b.type = 'button';
    b.setAttribute(attr, valor); b.setAttribute('aria-pressed', marcado ? 'true' : 'false');
    var m = el('span', 'estat-chip__marca'); m.setAttribute('aria-hidden', 'true');
    b.appendChild(m); b.appendChild(document.createTextNode(texto));
    return b;
  };

  var montar = function (d) {
    var anos = d.anos, atual = anos[anos.length - 1], anterior = anos.length > 1 ? anos[anos.length - 2] : null;
    todos('[data-estat-atualizado]').forEach(function (e) { e.textContent = d.atualizadoEm; });
    document.querySelector('[data-estat-periodo]').textContent = anos.length > 1 ? anos[0] + ' a ' + atual : atual;
    document.querySelector('[data-estat-intro]').textContent = 'Resultados do Policiamento Rodoviário nas rodovias estaduais paulistas em ' +
      atual + (anterior ? ', comparados com ' + anterior + '.' : '.');
    if (!d.todosBatalhoes) {
      var perm = document.querySelector('[data-estat-permitido]');
      perm.textContent = 'Seu acesso mostra: ' + d.bprvPermitidos.map(function (n) { return d.unidades[n - 1]; }).join(', ') +
        '. Os totais são a soma desses batalhões.';
      perm.hidden = false;
    }

    // filtro de anos dos cartões
    var filtro = document.querySelector('[data-estat-filtro-anos]'), dica = document.querySelector('[data-estat-filtro-dica]');
    anos.forEach(function (a, i) {
      var b = el('button', 'estat-anos-filtro__btn estat-coluna--a' + corAno(i, anos));
      b.type = 'button'; b.setAttribute('data-estat-filtro-ano', a); b.setAttribute('aria-pressed', 'true'); b.disabled = true;
      var cor = el('span', 'estat-anos-legenda__cor'); cor.setAttribute('aria-hidden', 'true');
      b.appendChild(cor); b.appendChild(document.createTextNode(a));
      filtro.insertBefore(b, dica);
    });

    // cartões em dois grupos
    var grupos = document.querySelector('[data-estat-grupos]');
    [{ titulo: 'Apreensões e prisões', tipo: 'apreensao' }, { titulo: 'Crimes registrados', tipo: 'crime' }].forEach(function (g) {
      var lista = d.indicadores.filter(function (i) { return i.tipo === g.tipo; });
      if (!lista.length) return;
      var sec = el('section', 'mx-auto max-w-7xl px-4 pt-10 sm:px-6 lg:px-8');
      var h = el('h2', 'font-titulo text-2xl text-white uppercase', g.titulo + ' em ');
      var sa = el('span', null, atual); sa.setAttribute('data-estat-ano-atual', ''); h.appendChild(sa);
      sec.appendChild(h); sec.appendChild(el('div', 'divisor-ouro mt-2'));
      var ul = el('ul', 'mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3');
      lista.forEach(function (ind) { ul.appendChild(cartao(ind, d)); });
      sec.appendChild(ul); grupos.appendChild(sec);
    });

    // comparativo: chips e painéis
    var padrao = d.indicadores.some(function (i) { return i.id === 'drogas'; }) ? 'drogas' : d.indicadores[0].id;
    var ci = document.querySelector('[data-estat-chips-ind]');
    d.indicadores.forEach(function (i) { ci.appendChild(chip('estat-chip', 'data-estat-ind', i.id, i.titulo, i.id === padrao)); });
    var ca = document.querySelector('[data-estat-chips-ano]');
    anos.forEach(function (a) { ca.appendChild(chip('estat-ano-btn', 'data-estat-ano', a, a, a === atual)); });
    var cb = document.querySelector('[data-estat-chips-bprv]');
    d.bprvPermitidos.forEach(function (n) { cb.appendChild(chip('estat-bprv-btn estat-bprv-btn--' + n, 'data-estat-bprv', n, d.unidades[n - 1], true)); });
    var cp = document.querySelector('[data-estat-paineis]');
    d.indicadores.forEach(function (i) { anos.forEach(function (a) { cp.appendChild(painel(i, a, d, i.id === padrao && a === atual)); }); });

    // dados para o filtro de anos e para o PDF/Excel (JSON puro, não é executado)
    var json = document.createElement('script');
    json.type = 'application/json'; json.id = 'estat-dados';
    json.textContent = JSON.stringify(d);
    document.body.appendChild(json);

    carregando.hidden = true;
    document.querySelector('[data-estat-conteudo]').hidden = false;
    document.querySelector('[data-estat-comparativo]').hidden = false;
    return carregarScript(BASE + '/js/estatisticas.js').then(function () { return carregarScript(BASE + '/js/estatisticas-exportar.js'); });
  };

  window.cprvAcesso.get('/api/estatisticas').then(function (d) {
    if (!d.indicadores.length || !d.anos.length || !d.bprvPermitidos.length) {
      erro('Seu acesso ainda não tem estatísticas liberadas (batalhões, indicadores ou anos). Fale com o administrador das estatísticas.');
      return;
    }
    return montar(d);
  }).catch(function (e) {
    if (e && e.status === 401) { window.cprvAcesso.ir('/entrar/?volta=/estatisticas/'); return; }
    erro(e && e.message ? e.message : 'Não foi possível carregar as estatísticas.');
  });
})();
