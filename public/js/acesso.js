// Funções comuns da área restrita (login, senha nova, administração e barra "Conectado como").
// Sem script inline; o DOM é montado só com textContent.
(function () {
  'use strict';
  var BASE = document.documentElement.getAttribute('data-base') || ''; // endereço do site no servidor (ex.: /unidades/cprv); vazio = raiz
  // Rota da API: na intranet (data-api="php") vira api/index.php?r=...; em desenvolvimento continua /api/...
  var PHP = document.documentElement.getAttribute('data-api') === 'php';
  var api = function (rota) {
    var p = rota.replace(/^\/api\//, '').split('?');
    return PHP ? BASE + '/api/index.php?r=' + p[0] + (p[1] ? '&' + p[1] : '') : '/api/' + rota.replace(/^\/api\//, '');
  };
  // Autenticação ISOLADA por área: cada área (Estatísticas, BI Reservados) tem o próprio login.
  // A página diz a área: pelo endereço, por ?a=reservados ou, na tela de entrar/senha nova, pelo "volta".
  var RES = /^\/documentos\/secretaria\/reservados(\/|$)/;
  var area = (function () {
    var caminho = location.pathname.slice(BASE.length) || '/';
    var q = new URLSearchParams(location.search);
    if (RES.test(caminho) || q.get('a') === 'reservados') return 'reservados';
    var v = q.get('volta') || '';
    if (RES.test(v) || /[?&]a=reservados$/.test(v)) return 'reservados';
    return 'estatisticas';
  })();
  var pedir = function (metodo, url, corpo) {
    url = api(url);
    url += (url.indexOf('?') >= 0 ? '&' : '?') + 'a=' + area;
    var op = { method: metodo, credentials: 'same-origin', headers: { Accept: 'application/json' } };
    if (corpo instanceof FormData) op.body = corpo; // envio de arquivo (o navegador põe o tipo multipart)
    else if (corpo !== undefined) { op.headers['Content-Type'] = 'application/json'; op.body = JSON.stringify(corpo); }
    return fetch(url, op).then(function (r) {
      return r.text().then(function (t) {
        var j = {}; try { j = t ? JSON.parse(t) : {}; } catch (e) { j = {}; }
        if (!r.ok) {
          var padrao = r.status >= 500 && !j.erro ? 'O servidor de login está fora do ar. Avise o administrador do site.' : 'Não foi possível concluir. Tente de novo.';
          var err = new Error(j.erro || padrao); err.status = r.status; throw err;
        }
        return j;
      });
    }, function () { throw new Error('Sem comunicação com o servidor. Verifique a rede.'); });
  };
  // só volta para páginas da área restrita (evita redirecionar para outro site)
  var voltaSegura = function () {
    var v = new URLSearchParams(location.search).get('volta') || '';
    if (/^\/(estatisticas|admin|documentos\/secretaria\/reservados)(\/[a-z0-9\-\/]*)?(\?a=reservados)?$/.test(v)) return v;
    return area === 'reservados' ? '/documentos/secretaria/reservados/' : '/estatisticas/';
  };
  // abre uma página do site (caminho sem o endereço base, ex.: /entrar/)
  var ir = function (caminho) { location.href = BASE + caminho; };
  window.cprvAcesso = {
    get: function (url) { return pedir('GET', url); },
    post: function (url, corpo) { return pedir('POST', url, corpo || {}); },
    url: function (rota) { return api(rota); },
    volta: voltaSegura,
    area: area,
    ir: ir,
    msg: function (el, texto, tipo) { if (!el) return; el.textContent = texto || ''; el.setAttribute('data-tipo', tipo || ''); el.hidden = !texto; },
  };

  // Barra "Conectado como ..." (páginas com [data-conta])
  var barra = document.querySelector('[data-conta]');
  if (barra) {
    pedir('GET', '/api/eu').then(function (eu) {
      var nome = barra.querySelector('[data-conta-nome]');
      var N = { mestre: 'Mestre', administrador: 'Administrador', consulta: 'Consulta' };
      // mostra só o papel na área em que a pessoa entrou
      var papel = (area === 'reservados' ? 'Secretaria' : 'P3') + ' · ' + (N[eu.nivel] || '');
      var selo = barra.querySelector('[data-conta-papel]');
      nome.textContent = (eu.posto ? eu.posto + ' ' : '') + eu.nome + (selo ? '' : ' · ' + papel);
      if (selo) { selo.textContent = papel; selo.setAttribute('data-nivel', eu.nivel || ''); selo.hidden = false; }
      var adm = barra.querySelector('[data-conta-admin]');
      if (adm) {
        adm.hidden = !(eu.adminEstatisticas || eu.adminReservados);
        adm.setAttribute('href', BASE + '/admin/usuarios/' + (area === 'reservados' ? '?a=reservados' : ''));
      }
      // "Gerenciar arquivos": Secretaria → boletins; P3 → estatísticas por planilha e PDFs da P3
      var arq = barra.querySelector('[data-conta-arquivos]');
      if (arq) {
        arq.hidden = !((area === 'reservados' && eu.adminReservados) || (area === 'estatisticas' && eu.adminEstatisticas));
        arq.setAttribute('href', BASE + (area === 'reservados' ? '/admin/arquivos/?a=reservados' : '/admin/p3/'));
      }
      var senha = barra.querySelector('[data-conta-senha]');
      if (senha) {
        var aqui = (location.pathname.slice(BASE.length) || '/') + (area === 'reservados' && !RES.test(location.pathname.slice(BASE.length)) ? '?a=reservados' : '');
        senha.setAttribute('href', BASE + '/nova-senha/?volta=' + encodeURIComponent(aqui));
      }
      barra.hidden = false;
    }).catch(function () { /* sem sessão: o servidor já cuida do acesso */ });
    var sair = barra.querySelector('[data-conta-sair]');
    if (sair) sair.addEventListener('click', function () {
      pedir('POST', '/api/sair', {}).catch(function () {}).then(function () { ir('/entrar/' + (area === 'reservados' ? '?volta=' + encodeURIComponent('/documentos/secretaria/reservados/') : '')); });
    });
  }
})();
