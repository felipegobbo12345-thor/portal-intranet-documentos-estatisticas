// Tela de senha nova (/nova-senha/)
(function () {
  'use strict';
  var form = document.querySelector('[data-nova-senha]');
  if (!form || !window.cprvAcesso) return;
  var A = window.cprvAcesso, msg = form.querySelector('[data-msg]'), botao = form.querySelector('button');
  var aviso = form.querySelector('[data-aviso-provisoria]');

  A.get('/api/eu').then(function (eu) {
    form.usuario.value = eu.usuario;           // ajuda o gerenciador de senhas do navegador
    aviso.hidden = !eu.trocarSenha;
  }).catch(function () { A.ir('/entrar/?volta=' + encodeURIComponent(A.volta())); });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var atual = form.atual.value, nova = form.nova.value;
    if (!atual || !nova) { A.msg(msg, 'Preencha a senha atual e a senha nova.', 'erro'); return; }
    if (nova !== form.confirmar.value) { A.msg(msg, 'A repetição não confere com a senha nova.', 'erro'); return; }
    if (nova.length < 10 || !/[A-Za-zÀ-ÿ]/.test(nova) || !/\d/.test(nova)) { A.msg(msg, 'A senha precisa ter pelo menos 10 caracteres, com letras e números.', 'erro'); return; }
    botao.disabled = true; A.msg(msg, 'Salvando…', '');
    A.post('/api/senha', { atual: atual, nova: nova }).then(function () {
      A.msg(msg, 'Senha criada. Abrindo as estatísticas…', 'ok');
      setTimeout(function () { A.ir(A.volta()); }, 800);
    }).catch(function (err) {
      if (err.status === 401) { A.ir('/entrar/'); return; }
      A.msg(msg, err.message, 'erro'); botao.disabled = false;
    });
  });
})();
