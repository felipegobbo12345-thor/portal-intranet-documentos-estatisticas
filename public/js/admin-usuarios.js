// Administração das contas de UMA área (/admin/usuarios/ = Estatísticas; ?a=reservados = BI Reservados). DOM só com textContent.
// Cada área tem a própria tabela de cadastro: o painel só mostra e altera as contas da área em que o administrador entrou.
(function () {
  'use strict';
  var A = window.cprvAcesso;
  var lista = document.querySelector('[data-lista]');
  if (!lista || !A) return;
  var listaMsg = document.querySelector('[data-lista-msg]');
  var pedidos = document.querySelector('[data-pedidos]'), pedidosMsg = document.querySelector('[data-pedidos-msg]');
  var pedidosCaixa = document.querySelector('[data-pedidos-caixa]'), semPedidos = document.querySelector('[data-sem-pedidos]');
  var reg = document.querySelector('[data-registro]');
  var editor = document.querySelector('[data-perm]');
  var opcoes = null; // batalhões, indicadores e anos existentes (vêm da API)
  var editando = null; // { u, modo: 'aprovar' | 'permissoes' }
  var NOMES = { mestre: 'Mestre', administrador: 'Administrador', consulta: 'Consulta' };
  var est = A.area !== 'reservados'; // Estatísticas tem "o que pode ver"; BI Reservados é só o nível
  var NOME_AREA = est ? 'Estatísticas' : 'Boletins Internos Reservados';
  var eu = null; // id de quem está usando o painel
  var data = function (v) { return v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—'; };
  var el = function (tag, txt, cls) { var e = document.createElement(tag); if (txt !== undefined) e.textContent = txt; if (cls) e.className = cls; return e; };
  var nomeDe = function (u) { return (u.posto ? u.posto + ' ' : '') + u.nome; };
  var sessaoCaiu = function (err) {
    if (err.status === 401) { A.ir('/entrar/?volta=' + encodeURIComponent('/admin/usuarios/' + (A.area === 'reservados' ? '?a=reservados' : ''))); return true; }
    return false;
  };
  var acao = function (rotulo, fn, perigo) {
    var b = el('button', rotulo, 'adm-acao' + (perigo ? ' adm-acao--perigo' : '')); b.type = 'button'; b.addEventListener('click', fn); return b;
  };
  var seletorNivel = function (niveis, atual, rotulo) {
    var sel = document.createElement('select'); sel.className = 'adm-nivel'; sel.setAttribute('aria-label', rotulo);
    niveis.forEach(function (n) { var o = el('option', NOMES[n] || n); o.value = n; if (n === atual) o.selected = true; sel.appendChild(o); });
    return sel;
  };
  // executa uma ação na API e recarrega as listas
  var fazer = function (url, corpo, caixaMsg, textoOk) {
    A.post(url, corpo).then(function () { A.msg(caixaMsg, textoOk, 'ok'); carregar(); })
      .catch(function (err) { if (!sessaoCaiu(err)) { A.msg(caixaMsg, err.message, 'erro'); carregar(); } });
  };

  // mostra a senha provisória UMA vez (não fica salva em lugar nenhum da tela depois de fechar)
  var caixaProv = document.querySelector('[data-provisoria]');
  var mostrarProvisoria = function (u, senha) {
    if (!caixaProv || !senha) return;
    caixaProv.querySelector('[data-provisoria-quem]').textContent = nomeDe(u) + ' (RE ' + u.usuario + ')';
    var campo = caixaProv.querySelector('[data-provisoria-senha]');
    campo.textContent = senha;
    var copiar = caixaProv.querySelector('[data-provisoria-copiar]');
    copiar.textContent = 'Copiar';
    copiar.onclick = function () {
      if (navigator.clipboard) navigator.clipboard.writeText(senha).then(function () { copiar.textContent = 'Copiado'; }, function () {});
    };
    caixaProv.querySelector('[data-provisoria-fechar]').onclick = function () { campo.textContent = ''; caixaProv.hidden = true; };
    caixaProv.hidden = false;
    caixaProv.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  var linhaPedido = function (u, niveis) {
    var tr = el('tr', undefined, 'adm-pendente');
    tr.appendChild(el('td', u.usuario));
    tr.appendChild(el('td', nomeDe(u)));
    tr.appendChild(el('td', u.unidade || '—'));
    tr.appendChild(el('td', (u.ultimo_acesso ? 'Senha nova' : 'Primeiro acesso') + ' · ' + data(u.criado_em)));
    var tdA = el('td', undefined, 'adm-acoes');
    tdA.appendChild(acao('Aprovar…', function () { abrirEditor(u, 'aprovar'); }));
    tdA.appendChild(acao('Recusar', function () {
      if (!confirm('Recusar o pedido de ' + nomeDe(u) + ' (RE ' + u.usuario + ')?')) return;
      fazer('/api/usuarios/' + u.id + '/recusar', {}, pedidosMsg, 'Pedido de ' + u.usuario + ' recusado.');
    }, true));
    tr.appendChild(tdA);
    return tr;
  };

  var linhaPessoa = function (u, niveis) {
    var tr = document.createElement('tr');
    if (!u.ativo) tr.className = 'adm-inativo';
    tr.appendChild(el('td', u.usuario));
    tr.appendChild(el('td', nomeDe(u)));
    tr.appendChild(el('td', u.unidade || '—'));
    var tdN = el('td');
    // o Mestre e a própria conta não se alteram por aqui (a API recusa também): só o texto, sem botões
    var travado = u.nivel === 'mestre' || u.id === eu;
    if (travado) {
      tdN.appendChild(el('strong', NOMES[u.nivel] || u.nivel, u.nivel === 'mestre' ? 'adm-mestre' : undefined));
      tr.appendChild(tdN);
      if (est) tr.appendChild(el('td', resumoPerm(u), 'adm-resumo-perm'));
      tr.appendChild(el('td', !u.ativo ? 'Desativado' : u.bloqueado ? 'Bloqueado (senhas erradas)' : 'Ativo'));
      tr.appendChild(el('td', data(u.ultimo_acesso)));
      tr.appendChild(el('td', u.id === eu ? 'Você' : '—', 'adm-acoes'));
      return tr;
    }
    var sel = seletorNivel(niveis, u.nivel, 'Nível de ' + u.usuario);
    sel.addEventListener('change', function () {
      if (sel.value === 'administrador' && !confirm('Tornar ' + nomeDe(u) + ' ADMINISTRADOR de ' + NOME_AREA + '?\n\nA pessoa poderá aprovar, desativar e gerar senha para as contas desta área.')) { sel.value = u.nivel; return; }
      fazer('/api/usuarios/' + u.id, { nivel: sel.value }, listaMsg, 'Nível de ' + u.usuario + ' alterado.');
    });
    tdN.appendChild(sel);
    tr.appendChild(tdN);
    if (est) tr.appendChild(el('td', resumoPerm(u), 'adm-resumo-perm'));
    var sit = !u.ativo ? 'Desativado' : u.bloqueado ? 'Bloqueado (senhas erradas)' : u.trocar_senha ? 'Senha provisória (falta trocar)' : 'Ativo';
    tr.appendChild(el('td', sit));
    tr.appendChild(el('td', data(u.ultimo_acesso)));
    var tdA = el('td', undefined, 'adm-acoes');
    if (est && u.nivel === 'consulta') tdA.appendChild(acao('O que pode ver', function () { abrirEditor(u, 'permissoes'); }));
    tdA.appendChild(acao('Gerar senha provisória', function () {
      if (!confirm('Gerar uma senha provisória para ' + nomeDe(u) + ' (RE ' + u.usuario + ')?\n\n' +
        'A senha atual deixa de funcionar. A provisória aparece UMA vez, vale 24 horas e, no primeiro acesso, a pessoa cria a senha dela.')) return;
      A.post('/api/usuarios/' + u.id + '/senha', {}).then(function (r) { mostrarProvisoria(u, r.senha); carregar(); })
        .catch(function (err) { if (!sessaoCaiu(err)) A.msg(listaMsg, err.message, 'erro'); });
    }));
    tdA.appendChild(acao(u.ativo ? 'Desativar' : 'Reativar', function () {
      if (u.ativo && !confirm('Desativar o acesso de ' + u.usuario + '?')) return;
      fazer('/api/usuarios/' + u.id, { ativo: !u.ativo }, listaMsg, 'Acesso de ' + u.usuario + (u.ativo ? ' desativado.' : ' reativado.'));
    }));
    tdA.appendChild(acao('Excluir', function () {
      var conf = prompt('EXCLUIR de vez o cadastro de ' + nomeDe(u) + '?\n\n' +
        'A pessoa perde o acesso e o cadastro é apagado (o registro de acessos continua guardando o histórico). ' +
        'Para só suspender o acesso, use "Desativar".\n\nPara confirmar, digite o RE: ' + u.usuario);
      if (conf === null) return;
      fazer('/api/usuarios/' + u.id + '/excluir', { confirmar: conf.trim() }, listaMsg, 'Cadastro de ' + u.usuario + ' excluído.');
    }, true));
    tr.appendChild(tdA);
    return tr;
  };

  var carregar = function () {
    A.get('/api/usuarios').then(function (r) {
      opcoes = r.opcoes;
      eu = r.eu;
      document.querySelectorAll('[data-so-estat]').forEach(function (e) { e.hidden = !est; });
      var tit = document.querySelector('[data-adm-area]');
      if (tit) tit.textContent = NOME_AREA;
      lista.textContent = ''; pedidos.textContent = '';
      var n = 0;
      r.usuarios.forEach(function (u) {
        if (u.pendente) { pedidos.appendChild(linhaPedido(u, r.niveis)); n++; }
        else lista.appendChild(linhaPessoa(u, r.niveis));
      });
      pedidosCaixa.hidden = n === 0; semPedidos.hidden = n !== 0;
    }).catch(function (err) { if (!sessaoCaiu(err)) A.msg(listaMsg, err.message, 'erro'); });

    A.get('/api/registro?limite=200').then(function (r) {
      reg.textContent = '';
      r.registro.forEach(function (x) {
        var tr = document.createElement('tr');
        [data(x.quando), x.acao, x.usuario || '—', x.ip || '—', x.detalhe || ''].forEach(function (v) { tr.appendChild(el('td', v)); });
        reg.appendChild(tr);
      });
    }).catch(function () {});
  };

  // ---------- editor do que a pessoa pode ver ----------
  var GRUPOS = [
    { chave: 'bprv', campo: 'perm_bprv', titulo: 'Batalhões', itens: function () { return opcoes.bprv.map(function (b) { return { v: b.n, t: b.sigla }; }); } },
    { chave: 'indicadores', campo: 'perm_ind', titulo: 'Indicadores', itens: function () { return opcoes.indicadores.map(function (i) { return { v: i.id, t: i.titulo }; }); } },
    { chave: 'anos', campo: 'perm_anos', titulo: 'Anos', itens: function () { return opcoes.anos.map(function (a) { return { v: a, t: a }; }); } },
  ];
  // texto curto para a tabela: "2º BPRv · 3 indicadores · 2025"
  var resumoPerm = function (u) {
    if (u.nivel === 'administrador' || u.nivel === 'mestre') return 'Tudo';
    if (!opcoes) return '';
    return GRUPOS.map(function (g) {
      var v = u[g.campo];
      if (v === null) return g.chave === 'indicadores' ? 'todos os indicadores' : g.chave === 'anos' ? 'todos os anos' : 'todos os batalhões';
      if (!v.length) return 'nenhum ' + (g.chave === 'bprv' ? 'batalhão' : g.chave === 'anos' ? 'ano' : 'indicador');
      if (g.chave === 'indicadores') return v.length + (v.length === 1 ? ' indicador' : ' indicadores');
      if (g.chave === 'bprv') return v.map(function (n) { return n + 'º'; }).join(', ') + ' BPRv';
      return v.join(', ');
    }).join(' · ');
  };
  // batalhão sugerido pela unidade informada no pedido ("2º BPRv" -> 2)
  var bprvDaUnidade = function (unidade) { var m = /^([1-6])\s*[ºo°]?\s*BPRv/i.exec(unidade || ''); return m ? [Number(m[1])] : null; };

  var abrirEditor = function (u, modo) {
    if (est && !opcoes) return;
    editando = { u: u, modo: modo };
    var aprovar = modo === 'aprovar';
    editor.querySelector('[data-perm-titulo]').textContent = (aprovar ? 'Aprovar acesso de ' : 'O que pode ver: ') + nomeDe(u) + ' (RE ' + u.usuario + ')';
    editor.querySelector('[data-perm-dica]').textContent = aprovar
      ? 'Escolha o nível e, para "Consulta", o que a pessoa poderá ver. Pode mudar depois em "O que pode ver".'
      : 'Marque o que a pessoa pode ver. "Todos" inclui também batalhões, indicadores e anos acrescentados no futuro.';
    var novo = aprovar && !u.ultimo_acesso; // pedido de primeiro acesso (quem pediu senha nova mantém o que tinha)
    editor.querySelector('[data-perm-nivel-caixa]').hidden = !aprovar;
    editor.nivel.value = novo ? 'consulta' : u.nivel;
    editor.querySelector('[data-perm-salvar]').textContent = aprovar ? 'Aprovar acesso' : 'Salvar';
    A.msg(editor.querySelector('[data-perm-msg]'), '');
    // valores iniciais: pedido novo = batalhão da unidade (ou todos), todos os indicadores e anos
    var inicial = function (g) {
      if (novo) return g.chave === 'bprv' ? bprvDaUnidade(u.unidade) : null;
      return u[g.campo];
    };
    var caixa = editor.querySelector('[data-perm-grupos]');
    caixa.textContent = '';
    if (est) GRUPOS.forEach(function (g) {
      var valor = inicial(g);
      var fs = el('fieldset', undefined, 'adm-perm__grupo'); fs.setAttribute('data-grupo', g.chave);
      fs.appendChild(el('legend', g.titulo));
      var lt = el('label', undefined, 'adm-perm__todos');
      var cbT = document.createElement('input'); cbT.type = 'checkbox'; cbT.setAttribute('data-todos', ''); cbT.checked = valor === null;
      lt.appendChild(cbT); lt.appendChild(document.createTextNode('Todos (inclusive os que vierem depois)'));
      fs.appendChild(lt);
      var itens = el('div', undefined, 'adm-perm__itens');
      g.itens().forEach(function (it) {
        var l = document.createElement('label');
        var cb = document.createElement('input'); cb.type = 'checkbox'; cb.value = String(it.v);
        cb.checked = valor === null || valor.map(String).indexOf(String(it.v)) >= 0;
        l.appendChild(cb); l.appendChild(document.createTextNode(it.t));
        itens.appendChild(l);
      });
      var sinc = function () {
        itens.classList.toggle('adm-perm__itens--off', cbT.checked);
        Array.prototype.forEach.call(itens.querySelectorAll('input'), function (c) { c.disabled = cbT.checked; if (cbT.checked) c.checked = true; });
      };
      cbT.addEventListener('change', sinc); sinc();
      fs.appendChild(itens);
      caixa.appendChild(fs);
    });
    var sincNivel = function () { caixa.hidden = !est || editor.nivel.value !== 'consulta'; };
    editor.nivel.onchange = sincNivel; sincNivel();
    editor.hidden = false;
    editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  var lerPermissoes = function () {
    var p = {};
    GRUPOS.forEach(function (g) {
      var fs = editor.querySelector('[data-grupo="' + g.chave + '"]');
      if (fs.querySelector('[data-todos]').checked) { p[g.chave] = null; return; }
      p[g.chave] = Array.prototype.filter.call(fs.querySelectorAll('.adm-perm__itens input'), function (c) { return c.checked; })
        .map(function (c) { return g.chave === 'bprv' ? Number(c.value) : c.value; });
    });
    return p;
  };

  editor.querySelector('[data-perm-cancelar]').addEventListener('click', function () { editor.hidden = true; editando = null; });
  editor.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!editando) return;
    var u = editando.u, aprovar = editando.modo === 'aprovar';
    var msgEd = editor.querySelector('[data-perm-msg]');
    var nivel = aprovar ? editor.nivel.value : u.nivel;
    var p = est ? lerPermissoes() : null;
    if (est && nivel === 'consulta' && (['bprv', 'indicadores', 'anos'].some(function (k) { return p[k] !== null && !p[k].length; }))) {
      A.msg(msgEd, 'Marque pelo menos um batalhão, um indicador e um ano (ou "Todos").', 'erro'); return;
    }
    if (aprovar && !est && !confirm('Aprovar ' + nomeDe(u) + ' nos Boletins Internos Reservados (CONFIDENCIAL), nível "' + NOMES[nivel] + '"?')) return;
    var url = '/api/usuarios/' + u.id + (aprovar ? '/aprovar' : '/permissoes');
    var corpo = aprovar ? { nivel: nivel } : { permissoes: p };
    if (aprovar && est) corpo.permissoes = p;
    A.post(url, corpo).then(function () {
      editor.hidden = true; editando = null;
      A.msg(aprovar ? pedidosMsg : listaMsg, aprovar ? 'Acesso de ' + u.usuario + ' aprovado.' : 'O que ' + u.usuario + ' pode ver foi alterado.', 'ok');
      carregar();
    }).catch(function (err) { if (!sessaoCaiu(err)) A.msg(msgEd, err.message, 'erro'); });
  });

  carregar();
})();
