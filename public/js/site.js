/* Recursos gerais do site (sem script inline, compatível com a CSP):
 *  - botão "voltar ao topo", que aparece ao rolar a página;
 *  - destaque da seção atual na barra "Nesta página" (Histórico). */
(function () {
  'use strict';
  var btn = document.getElementById('voltar-topo');
  if (btn) {
    var atualizar = function () { btn.classList.toggle('voltar-topo--visivel', window.scrollY > 500); };
    window.addEventListener('scroll', atualizar, { passive: true });
    atualizar();
    btn.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
  }

  var nav = document.querySelector('[data-nav-secoes]');
  // a barra de seções só aparece depois que a pessoa rola a página (passa do primeiro bloco)
  if (nav) {
    // ...e some de novo quando o mapa (que ocupa a largura toda) chega à altura do menu, para não cobri-lo
    var mapaTela = document.getElementById('mapa-tela');
    var largo = window.matchMedia('(min-width: 1500px)');
    var mostrarNav = function () {
      var sobreMapa = false;
      if (mapaTela) {
        var alt = nav.offsetHeight;
        var limite = largo.matches ? window.innerHeight / 2 + alt / 2 : alt; // base do menu lateral / da barra do topo
        sobreMapa = mapaTela.getBoundingClientRect().top < limite;
      }
      nav.classList.toggle('historico-nav--visivel', window.scrollY > 350 && !sobreMapa);
    };
    window.addEventListener('resize', mostrarNav, { passive: true });
    window.addEventListener('scroll', mostrarNav, { passive: true });
    mostrarNav();
  }
  if (nav && 'IntersectionObserver' in window) {
    var links = Array.prototype.slice.call(nav.querySelectorAll('[data-secao]'));
    var marcar = function (id) {
      links.forEach(function (a) {
        var ativo = a.dataset.secao === id;
        a.classList.toggle('ativo', ativo);
        if (ativo) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
        if (ativo && a.scrollIntoView) {
          var lista = a.parentElement && a.parentElement.parentElement;
          if (lista) lista.scrollLeft = a.offsetLeft - lista.clientWidth / 2 + a.clientWidth / 2;
        }
      });
    };
    var obs = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (e) { if (e.isIntersecting) marcar(e.target.id); });
    }, { rootMargin: '-35% 0px -60% 0px' });
    links.forEach(function (a) { var s = document.getElementById(a.dataset.secao); if (s) obs.observe(s); });
  }
})();

/* Linha do tempo horizontal (Histórico): clicar num ano mostra o marco; setas e teclado navegam */
(function () {
  'use strict';
  var raiz = document.querySelector('[data-linha-h]');
  if (!raiz) return;
  var trilho = raiz.querySelector('[data-linha-trilho]');
  var anos = Array.prototype.slice.call(raiz.querySelectorAll('[data-marco]'));
  var detalhes = Array.prototype.slice.call(document.querySelectorAll('[data-detalhe]'));
  var atual = 0;
  var mostrar = function (i, focar) {
    atual = Math.max(0, Math.min(anos.length - 1, i));
    anos.forEach(function (b, k) {
      b.setAttribute('aria-selected', String(k === atual));
      b.tabIndex = k === atual ? 0 : -1;
    });
    detalhes.forEach(function (d, k) { d.hidden = k !== atual; });
    var li = anos[atual].parentElement;
    trilho.scrollLeft = li.offsetLeft - trilho.clientWidth / 2 + li.clientWidth / 2;
    if (focar) anos[atual].focus();
    reiniciarTempo();
  };

  // Passagem automática: a cada 10 segundos vai para o próximo marco (volta ao primeiro no fim).
  // Pausa com o botão, enquanto o mouse está sobre a linha do tempo, ou quando a aba não está visível.
  var INTERVALO = 10000;
  var btnPlay = raiz.querySelector('[data-linha-play]');
  var barra = document.querySelector('[data-linha-barra]');
  var area = raiz.parentElement; // seção da linha do tempo (anos + marco)
  var pausadoPeloUsuario = false, mouseEmCima = false, timer = null;
  var rodando = function () { return !pausadoPeloUsuario && !mouseEmCima && !document.hidden; };
  function reiniciarTempo() {
    clearTimeout(timer);
    if (barra) { barra.classList.remove('correndo'); void barra.offsetWidth; }
    if (!rodando()) return;
    if (barra) barra.classList.add('correndo');
    timer = setTimeout(function () { mostrar(atual + 1 >= anos.length ? 0 : atual + 1); }, INTERVALO);
  }
  var atualizarBotao = function () {
    btnPlay.setAttribute('aria-pressed', String(pausadoPeloUsuario));
    btnPlay.setAttribute('aria-label', pausadoPeloUsuario ? 'Continuar a passagem automática' : 'Pausar a passagem automática');
    btnPlay.title = pausadoPeloUsuario ? 'Continuar' : 'Pausar';
  };
  btnPlay.addEventListener('click', function () { pausadoPeloUsuario = !pausadoPeloUsuario; atualizarBotao(); reiniciarTempo(); });
  area.addEventListener('mouseenter', function () { mouseEmCima = true; reiniciarTempo(); });
  area.addEventListener('mouseleave', function () { mouseEmCima = false; reiniciarTempo(); });
  document.addEventListener('visibilitychange', reiniciarTempo);
  // quem prefere menos movimento começa com a passagem pausada
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { pausadoPeloUsuario = true; atualizarBotao(); }

  anos.forEach(function (b, k) {
    b.addEventListener('click', function () { mostrar(k); });
    b.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); mostrar(atual + 1, true); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); mostrar(atual - 1, true); }
    });
  });
  raiz.querySelector('[data-linha-anterior]').addEventListener('click', function () { mostrar(atual - 1); });
  raiz.querySelector('[data-linha-proximo]').addEventListener('click', function () { mostrar(atual + 1); });
  mostrar(0);
})();
