// Abre/fecha o menu no celular.
(function () {
  'use strict';
  var botao = document.getElementById('botao-menu');
  var lista = document.getElementById('lista-menu');
  if (!botao || !lista) return;

  botao.addEventListener('click', function () {
    var aberto = botao.getAttribute('aria-expanded') === 'true';
    botao.setAttribute('aria-expanded', String(!aberto));
    lista.classList.toggle('hidden', aberto);
    lista.classList.toggle('flex', !aberto);
  });
})();
