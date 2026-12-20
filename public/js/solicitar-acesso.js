// Pedido de acesso (/solicitar-acesso/). DOM só com textContent.
(function () {
  'use strict';
  var form = document.querySelector('[data-solicitar]');
  if (!form || !window.cprvAcesso) return;
  var A = window.cprvAcesso, msg = form.querySelector('[data-msg]'), botao = form.querySelector('button[type=submit]');
  // já vem marcada a área de onde a pessoa veio (tela de entrar das Estatísticas ou dos Reservados)
  var marcar = form.querySelector('[name=quer][value="' + A.area + '"]');
  if (marcar) marcar.checked = true;
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var d = {
      usuario: form.usuario.value.trim(), nome: form.nome.value.trim(), posto: form.posto.value.trim(),
      unidade: form.unidade.value.trim(), senha: form.senha.value,
      quer: Array.prototype.filter.call(form.querySelectorAll('[name=quer]'), function (c) { return c.checked; }).map(function (c) { return c.value; }),
    };
    if (!d.usuario || !d.nome || !d.posto || !d.unidade || !d.senha) { A.msg(msg, 'Preencha todos os campos.', 'erro'); return; }
    if (!d.quer.length) { A.msg(msg, 'Marque o que você precisa acessar: Estatísticas e/ou Boletins Internos Reservados.', 'erro'); return; }
    if (d.senha !== form.confirmar.value) { A.msg(msg, 'As duas senhas não são iguais.', 'erro'); return; }
    botao.disabled = true; A.msg(msg, 'Enviando…', '');
    A.post('/api/solicitar', d).then(function (r) {
      form.senha.value = ''; form.confirmar.value = '';
      // um cadastro separado por área; cada um é aprovado pelo administrador daquela área
      A.msg(msg, 'Pedido enviado para ' + r.criados + '. Quando o administrador aprovar, entre com o seu RE e a senha que você criou.' +
        (r.ja ? ' (Em ' + r.ja + ' você já tinha cadastro ou pedido.)' : ''), 'ok');
      Array.prototype.forEach.call(form.elements, function (el) { el.disabled = true; });
    }).catch(function (err) {
      A.msg(msg, err.message, 'erro'); botao.disabled = false;
    });
  });
})();
