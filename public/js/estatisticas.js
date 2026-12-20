/* Página Estatísticas (sem script inline, compatível com a CSP):
 *  - colunas dos cartões crescem quando aparecem na tela e o número principal conta até o valor;
 *  - comparativo por batalhão: seleção múltipla de indicadores e anos (mostra um gráfico para cada combinação).
 * Sem JavaScript, a página mostra tudo pronto (gráficos estáticos e o painel padrão).
 * Os números exibidos ao final são sempre os do HTML gerado no build (o script não recalcula nada). */
(function () {
  'use strict';
  var raiz = document.documentElement;
  var semMovimento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  raiz.classList.add('estat-js');

  // ---------- contagem do número principal ----------
  var formatar = function (valor, formato) {
    if (formato === 't') {
      return (valor / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    }
    return Math.round(valor).toLocaleString('pt-BR');
  };
  var contar = function (el) {
    var final = el.textContent; // texto exato vindo do build
    var alvo = Number(el.getAttribute('data-estat-contador'));
    var formato = el.getAttribute('data-estat-formato');
    if (semMovimento || !isFinite(alvo) || alvo <= 0) return;
    var inicio = null;
    var duracao = 1100;
    var passo = function (t) {
      if (inicio === null) inicio = t;
      var p = Math.min(1, (t - inicio) / duracao);
      var suave = 1 - Math.pow(1 - p, 3);
      el.textContent = p < 1 ? formatar(alvo * suave, formato) : final;
      if (p < 1) window.requestAnimationFrame(passo);
    };
    window.requestAnimationFrame(passo);
  };

  // ---------- cartões: animam ao entrar na tela ----------
  var cartoes = Array.prototype.slice.call(document.querySelectorAll('[data-estat-anima]'));
  var mostrar = function (card) {
    if (card.classList.contains('estat-visivel')) return;
    card.classList.add('estat-visivel');
    var n = card.querySelector('[data-estat-contador]');
    if (n) contar(n);
  };
  if ('IntersectionObserver' in window && !semMovimento) {
    var obs = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (e) {
        if (e.isIntersecting) { mostrar(e.target); obs.unobserve(e.target); }
      });
    }, { threshold: 0.35 });
    cartoes.forEach(function (c) { obs.observe(c); });
  } else {
    cartoes.forEach(mostrar);
  }

  // ---------- filtro de anos dos cartões (legenda 2023 / 2024 / 2025 clicável) ----------
  // Mostra nos gráficos só os anos marcados; o número grande passa a ser o do último ano marcado
  // e a variação compara os dois últimos anos marcados. Pelo menos um ano fica sempre marcado.
  (function () {
    var fonte = document.getElementById('estat-dados');
    var botoes = Array.prototype.slice.call(document.querySelectorAll('[data-estat-filtro-ano]'));
    if (!fonte || !botoes.length) return;
    var dados = JSON.parse(fonte.textContent);
    var dica = document.querySelector('[data-estat-filtro-dica]');
    var intro = document.querySelector('[data-estat-intro]');
    var titulosAno = Array.prototype.slice.call(document.querySelectorAll('[data-estat-ano-atual]'));
    var cards = Array.prototype.slice.call(document.querySelectorAll('[data-estat-card]'));
    var nInt = function (n) { return Math.round(n).toLocaleString('pt-BR'); };
    var nTon = function (n) { return (n / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); };
    var nKg = function (n) { return n.toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 }); };
    var nPct = function (f) { return (f > 0 ? '+' : '') + (f * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%'; };
    var rotSit = { desejavel: 'desejável', estavel: 'estável', indesejavel: 'indesejável' };

    botoes.forEach(function (b) { b.disabled = false; });
    if (dica) dica.hidden = false;

    var aplicar = function () {
      var anos = botoes.filter(function (b) { return b.getAttribute('aria-pressed') === 'true'; })
        .map(function (b) { return b.getAttribute('data-estat-filtro-ano'); });
      anos = dados.anos.filter(function (a) { return anos.indexOf(a) >= 0; }); // ordem cronológica
      var ult = anos[anos.length - 1], pen = anos.length > 1 ? anos[anos.length - 2] : null;
      titulosAno.forEach(function (el) { el.textContent = ult; });
      if (intro) {
        intro.textContent = 'Resultados do Policiamento Rodoviário nas rodovias estaduais paulistas em ' + ult +
          (pen ? ', comparados com ' + pen + '.' : '.');
      }
      cards.forEach(function (card) {
        var ind = dados.indicadores.filter(function (i) { return i.id === card.getAttribute('data-estat-card'); })[0];
        if (!ind) return;
        var drogas = ind.id === 'drogas';
        var valor = function (a) { return ind.valores[a].cprv; };
        var curto = function (v) { return drogas ? nTon(v) + ' t' : nInt(v); };
        // um ano só: número grande; vários anos: uma linha por ano
        var unico = card.querySelector('[data-estat-unico]');
        var linhas = card.querySelector('[data-estat-linhas]');
        if (unico) unico.hidden = anos.length > 1;
        if (linhas) linhas.hidden = anos.length < 2;
        var cont = card.querySelector('[data-estat-contador]');
        if (cont) { cont.setAttribute('data-estat-contador', valor(ult)); cont.textContent = drogas ? nTon(valor(ult)) : nInt(valor(ult)); }
        var anoUnico = card.querySelector('[data-estat-unico-ano]');
        if (anoUnico) anoUnico.textContent = ult;
        var det = card.querySelector('[data-estat-detalhe]');
        if (det) det.textContent = ' · ' + nKg(valor(ult)) + ' kg';
        // linhas: só os anos marcados, barra em % do maior deles, ano em destaque = o último marcado
        var max = Math.max.apply(null, anos.map(valor)) || 1;
        Array.prototype.forEach.call(card.querySelectorAll('[data-estat-col-ano]'), function (li) {
          var ano = li.getAttribute('data-estat-col-ano'), ativo = anos.indexOf(ano) >= 0;
          li.hidden = !ativo;
          li.classList.toggle('estat-linha--atual', ano === ult);
          if (!ativo) return;
          var v = valor(ano), w = v > 0 ? Math.max(2, Math.round((v / max) * 100)) : 0;
          var barra = li.querySelector('.estat-linha__barra');
          barra.className = barra.className.replace(/\bestat-w-\d+\b/, 'estat-w-' + w);
          li.querySelector('.estat-linha__valor').textContent = curto(v);
        });
        // variação entre os dois últimos anos marcados
        var pv = card.querySelector('[data-estat-var]');
        if (pv) {
          var a = pen ? valor(pen) : 0, b = valor(ult);
          pv.hidden = !pen || a === 0;
          if (!pv.hidden) {
            var sit = b === a ? 'estavel' : (b > a) === (ind.tipo === 'apreensao') ? 'desejavel' : 'indesejavel';
            pv.querySelector('[data-estat-var-badge]').className = 'estat-var estat-var--' + sit;
            pv.querySelector('[data-estat-var-seta]').textContent = b > a ? '▲' : b < a ? '▼' : '=';
            pv.querySelector('[data-estat-var-texto]').textContent = nPct((b - a) / a);
            pv.querySelector('[data-estat-var-ano]').textContent = pen;
            pv.querySelector('[data-estat-var-ult]').textContent = ult;
            pv.querySelector('[data-estat-var-sr]').textContent = ' (' + rotSit[sit] + ')';
          }
        }
      });
    };

    botoes.forEach(function (b) {
      b.addEventListener('click', function () {
        var marcado = b.getAttribute('aria-pressed') === 'true';
        var total = botoes.filter(function (x) { return x.getAttribute('aria-pressed') === 'true'; }).length;
        if (marcado && total === 1) return; // não deixa ficar sem nenhum ano
        b.setAttribute('aria-pressed', marcado ? 'false' : 'true');
        aplicar();
      });
    });
  })();

  // ---------- comparativo por batalhão (seleção múltipla) ----------
  var comp = document.querySelector('[data-estat-comparativo]');
  if (!comp) return;
  var controles = comp.querySelector('[data-estat-controles]');
  var chips = Array.prototype.slice.call(comp.querySelectorAll('[data-estat-ind]'));
  var botoesAno = Array.prototype.slice.call(comp.querySelectorAll('[data-estat-ano]'));
  var botoesBprv = Array.prototype.slice.call(comp.querySelectorAll('[data-estat-bprv]'));
  var fonteDados = document.getElementById('estat-dados');
  var dados = fonteDados ? JSON.parse(fonteDados.textContent) : null;
  var grupos = { ind: chips, ano: botoesAno, bprv: botoesBprv };
  var paineis = Array.prototype.slice.call(comp.querySelectorAll('[data-estat-painel]'));
  var vazio = comp.querySelector('[data-estat-vazio]');
  var resumo = comp.querySelector('[data-estat-resumo]');
  var botoesExportar = Array.prototype.slice.call(comp.querySelectorAll('[data-estat-exportar]'));
  if (controles) controles.hidden = false;

  var marcados = function (lista, attr) {
    return lista.filter(function (b) { return b.getAttribute('aria-pressed') === 'true'; }).map(function (b) { return b.getAttribute(attr); });
  };
  // seleção atual, lida pelo script de exportação (estatisticas-exportar.js)
  window.estatSelecao = function () {
    return {
      indicadores: marcados(chips, 'data-estat-ind'),
      anos: marcados(botoesAno, 'data-estat-ano'),
      bprv: marcados(botoesBprv, 'data-estat-bprv').map(Number),
    };
  };

  var exibir = function (animar) {
    var sel = window.estatSelecao();
    var mostrados = 0;
    paineis.forEach(function (p) {
      var chave = p.getAttribute('data-estat-painel');
      var ativo = sel.indicadores.some(function (i) {
        return sel.anos.some(function (a) { return chave === i + '-' + a; });
      });
      // batalhões: esconde as linhas não marcadas e mostra a soma dos marcados (quando não são todos)
      Array.prototype.forEach.call(p.querySelectorAll('[data-estat-linha]'), function (li) {
        li.hidden = sel.bprv.indexOf(Number(li.getAttribute('data-estat-linha'))) < 0;
      });
      // seleção parcial: mostra só o total e a % dos batalhões marcados (sem o total do CPRv)
      var soma = p.querySelector('[data-estat-soma]');
      var totalCprv = p.querySelector('[data-estat-total-cprv]');
      if (soma && dados && ativo) {
        var partes = chave.split('-'), ano = partes.pop(), id = partes.join('-');
        var ind = dados.indicadores.filter(function (i) { return i.id === id; })[0];
        var parcial = sel.bprv.length > 0 && sel.bprv.length < 6;
        soma.hidden = !parcial;
        if (totalCprv) totalCprv.hidden = parcial;
        var s = 0;
        if (ind) {
          s = sel.bprv.reduce(function (acc, n) { return acc + ind.valores[ano].bprv[n - 1]; }, 0);
          s = Math.round(s * 1000) / 1000;
        }
        if (parcial && ind) {
          var fmt = id === 'drogas'
            ? (s / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' t'
            : Math.round(s).toLocaleString('pt-BR') + ' ' + ind.unidade;
          soma.textContent = (sel.bprv.length === 1 ? sel.bprv[0] + 'º BPRv: ' : 'Total dos selecionados: ') + fmt;
        }
        Array.prototype.forEach.call(p.querySelectorAll('[data-estat-linha]'), function (li) {
          var pc = li.querySelector('[data-estat-pct]');
          if (!pc || !ind) return;
          if (!parcial) { pc.textContent = pc.getAttribute('data-estat-pct'); return; }
          var v = ind.valores[ano].bprv[Number(li.getAttribute('data-estat-linha')) - 1];
          pc.textContent = s ? ((v / s) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' : '—';
        });
      }
      var estava = !p.hidden;
      p.hidden = !ativo;
      if (ativo) mostrados++;
      if (ativo && !estava && animar && !semMovimento) {
        p.classList.add('estat-painel--entrando');
        void p.offsetWidth; // reinicia a transição
        window.requestAnimationFrame(function () { p.classList.remove('estat-painel--entrando'); });
      }
    });
    var ok = sel.indicadores.length > 0 && sel.anos.length > 0 && sel.bprv.length > 0;
    if (vazio) vazio.hidden = ok;
    botoesExportar.forEach(function (b) { b.disabled = !ok; });
    if (resumo) {
      resumo.textContent = ok
        ? sel.indicadores.length + (sel.indicadores.length === 1 ? ' indicador' : ' indicadores') + ' × ' +
          sel.anos.length + (sel.anos.length === 1 ? ' ano' : ' anos') + ' (' + sel.anos.join(', ') + ') · ' +
          (sel.bprv.length === 6 ? 'todos os batalhões' : sel.bprv.length + (sel.bprv.length === 1 ? ' batalhão' : ' batalhões')) + ' · ' +
          mostrados + (mostrados === 1 ? ' gráfico' : ' gráficos')
        : 'Nada selecionado.';
    }
  };

  var alternar = function (b) {
    b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
    exibir(true);
  };
  chips.forEach(function (b) { b.addEventListener('click', function () { alternar(b); }); });
  botoesAno.forEach(function (b) { b.addEventListener('click', function () { alternar(b); }); });
  botoesBprv.forEach(function (b) { b.addEventListener('click', function () { alternar(b); }); });
  var marcarTodos = function (lista, valor) {
    lista.forEach(function (b) { b.setAttribute('aria-pressed', valor); });
    exibir(true);
  };
  Array.prototype.forEach.call(comp.querySelectorAll('[data-estat-todos]'), function (b) {
    b.addEventListener('click', function () { marcarTodos(grupos[b.getAttribute('data-estat-todos')] || [], 'true'); });
  });
  Array.prototype.forEach.call(comp.querySelectorAll('[data-estat-limpar]'), function (b) {
    b.addEventListener('click', function () { marcarTodos(grupos[b.getAttribute('data-estat-limpar')] || [], 'false'); });
  });
  exibir(false);
  // no celular os indicadores rolam para o lado: começa mostrando o primeiro marcado (sem rolar a página)
  var primeiro = chips.filter(function (b) { return b.getAttribute('aria-pressed') === 'true'; })[0];
  var faixa = primeiro && primeiro.parentNode;
  if (faixa && faixa.scrollWidth > faixa.clientWidth) faixa.scrollLeft = Math.max(0, primeiro.offsetLeft - faixa.offsetLeft - 16);

  // primeira animação quando o comparativo aparece na tela
  if ('IntersectionObserver' in window && !semMovimento) {
    var iniciais = paineis.filter(function (p) { return !p.hidden; });
    iniciais.forEach(function (p) { p.classList.add('estat-painel--entrando'); });
    var obs2 = new IntersectionObserver(function (entradas) {
      if (entradas[0].isIntersecting) {
        iniciais.forEach(function (p) { p.classList.remove('estat-painel--entrando'); });
        obs2.disconnect();
      }
    }, { threshold: 0.2 });
    obs2.observe(comp);
  }
})();
