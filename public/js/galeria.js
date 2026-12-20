// Galeria: amplia a foto num visor (teclado: Esc fecha, setas passam). Sem script inline.
(function () {
  'use strict';
  var itens = document.querySelectorAll('[data-gal-item]');
  var visor = document.querySelector('[data-gal-visor]');
  if (!itens.length || !visor) return;
  var img = visor.querySelector('[data-gal-img]');
  var leg = visor.querySelector('[data-gal-legenda]');
  var atual = 0, origemFoco = null;

  var abrir = function (i) {
    atual = (i + itens.length) % itens.length;
    var a = itens[atual];
    img.src = a.getAttribute('href');
    img.alt = a.querySelector('img').alt;
    leg.textContent = (a.getAttribute('data-legenda') || '') + '  (' + (atual + 1) + ' de ' + itens.length + ')';
    if (visor.hidden) { origemFoco = document.activeElement; visor.hidden = false; document.body.classList.add('gal-aberta'); visor.querySelector('[data-gal-fechar]').focus(); }
  };
  var fechar = function () {
    visor.hidden = true; img.removeAttribute('src'); document.body.classList.remove('gal-aberta');
    if (origemFoco) origemFoco.focus();
  };

  Array.prototype.forEach.call(itens, function (a, i) {
    a.addEventListener('click', function (e) { e.preventDefault(); abrir(i); });
  });
  visor.querySelector('[data-gal-fechar]').addEventListener('click', fechar);
  visor.querySelector('[data-gal-ant]').addEventListener('click', function () { abrir(atual - 1); });
  visor.querySelector('[data-gal-prox]').addEventListener('click', function () { abrir(atual + 1); });
  visor.addEventListener('click', function (e) { if (e.target === visor) fechar(); });
  document.addEventListener('keydown', function (e) {
    if (visor.hidden) return;
    if (e.key === 'Escape') fechar();
    else if (e.key === 'ArrowLeft') abrir(atual - 1);
    else if (e.key === 'ArrowRight') abrir(atual + 1);
  });
})();
