// Tela de login (/entrar/)
(function () {
  'use strict';
  var form = document.querySelector('[data-entrar]');
  if (!form || !window.cprvAcesso) return;
  var A = window.cprvAcesso, msg = form.querySelector('[data-msg]'), botao = form.querySelector('button');
  // cada área tem login próprio: mostra em qual a pessoa está entrando
  var rotulo = form.querySelector('[data-entrar-area]');
  if (rotulo) rotulo.textContent = A.area === 'reservados' ? 'Área: Boletins Internos Reservados (Secretaria)' : 'Área: Estatísticas (P3)';
  var pedir = document.querySelector('.acesso-links a');
  if (pedir && A.area === 'reservados') pedir.setAttribute('href', pedir.getAttribute('href') + '?a=reservados');
  var esqueceu = form.querySelector('[data-entrar-esqueceu]');
  if (esqueceu) esqueceu.textContent = 'Esqueceu a senha? Procure o administrador ' + (A.area === 'reservados' ? 'dos Boletins Reservados.' : 'das Estatísticas.');
  var seguir = function (trocar) {
    A.ir(trocar ? '/nova-senha/?volta=' + encodeURIComponent(A.volta()) : A.volta());
  };
  // já conectado? segue direto
  A.get('/api/eu').then(function (eu) { seguir(eu.trocarSenha); }).catch(function () {});

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var u = form.usuario.value.trim(), s = form.senha.value;
    if (!u || !s) { A.msg(msg, 'Preencha usuário e senha.', 'erro'); return; }
    botao.disabled = true; A.msg(msg, 'Conferindo…', '');
    A.post('/api/entrar', { usuario: u, senha: s }).then(function (r) {
      seguir(r.trocarSenha);
    }).catch(function (err) {
      A.msg(msg, err.message, 'erro'); form.senha.value = ''; form.senha.focus();
    }).then(function () { botao.disabled = false; });
  });
})();
