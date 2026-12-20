/* Mapa do CPRv — página inicial.
 * Adaptado de fontes-mapa (exemplo/index.html do pacote "Mapa CPRv"), com:
 *  - mapa de fundo próprio (public/mapa/fundo/sp.pmtiles via protomaps-leaflet; nada externo);
 *  - "Encontrar a base mais próxima" pela localização da pessoa;
 *  - nenhum estilo inline (cores por classe CSS), para respeitar a CSP do site.
 * Os dados (~5 MB) só são baixados quando a seção do mapa chega perto da tela.
 */
(function () {
  'use strict';
  var BASE = document.documentElement.getAttribute('data-base') || ''; // endereço do site no servidor (ex.: /unidades/cprv); vazio = raiz
  var tela = document.getElementById('mapa-tela');
  if (!tela || typeof L === 'undefined') return;

  var DADOS = BASE + '/mapa/dados/';
  // Mapa de fundo em duas camadas (arquivos do próprio site):
  //  - regiao.pmtiles: região em volta de SP (lon -62 a -35, lat -34 a -10), menos detalhe (até zoom 10), ~88 MB;
  //  - sp.pmtiles: Estado de SP com detalhe de rua (até zoom 14), ~480 MB, desenhado por cima.
  var FUNDO_REGIAO = BASE + '/mapa/fundo/regiao.pmtiles';
  var FUNDO = BASE + '/mapa/fundo/sp.pmtiles';

  var CORES = {
    1: { t1: '#F4E1A0', base: '#8F7214' },
    2: { t1: '#A8DEC4', base: '#278658' },
    3: { t1: '#A8D0EC', base: '#1E73AE' },
    4: { t1: '#F5B9A3', base: '#BD3E0F' },
    5: { t1: '#C7B9EC', base: '#4925A7' },
    6: { t1: '#F1AFC9', base: '#B41856' },
  };
  var AREA_SEM_BATALHAO = '#D6D6D2', CONTORNO_NEUTRO = '#8A8A85';
  var LIMITE_RODOVIA_M = 2000; // até 2 km da rodovia = "está na rodovia"

  // ===================== Utilidades =====================
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var sem = function (s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
  var digitos = function (s) { var m = /\d+/.exec(String(s || '')); return m ? Number(m[0]) : null; };
  function normRod(v) {
    if (!v) return null;
    var s = String(v).toUpperCase().replace(/\s+/g, '');
    var m = /^(SP[ADIM]?)-?(.+)$/.exec(s); if (!m) return s;
    var n = /^(\d+)([A-Z])?$/.exec(m[2]);
    return m[1] + '-' + (n ? n[1].padStart(3, '0') + (n[2] || '') : m[2]);
  }
  var RT = 6371008.8;
  function dist(p1, p2) {
    var r = Math.PI / 180, dLa = (p2[1] - p1[1]) * r, dLo = (p2[0] - p1[0]) * r;
    var a = Math.pow(Math.sin(dLa / 2), 2) + Math.cos(p1[1] * r) * Math.cos(p2[1] * r) * Math.pow(Math.sin(dLo / 2), 2);
    return 2 * RT * Math.asin(Math.sqrt(a));
  }
  var polys = function (g) { return g.type === 'Polygon' ? [g.coordinates] : g.coordinates; };
  var latlng = function (rings) { return rings.map(function (p) { return p.map(function (r) { return r.map(function (c) { return [c[1], c[0]]; }); }); }); };
  var fmtKm = function (km) { var k = Math.floor(km + 1e-9); return 'km ' + k + '+' + String(Math.round((km - k) * 1000)).padStart(3, '0'); };
  var fmtDist = function (m) { return m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1).replace('.', ',') + ' km'; };
  var soNumeros = function (t) { return String(t || '').replace(/\D/g, ''); };

  // ===================== Trechos de rodovia (km <-> coordenada) =====================
  function prepararTrecho(f) {
    var cs = f.geometry.coordinates, acum = [0];
    for (var i = 1; i < cs.length; i++) acum.push(acum[i - 1] + dist(cs[i - 1], cs[i]));
    var t = Object.assign({}, f.properties);
    t.rod = normRod(f.properties.rodovia); t.cs = cs; t.acum = acum; t.comp = acum[acum.length - 1];
    return t;
  }
  function metrosDoKm(t, km) {
    var mk = t.marcos;
    if (mk && mk.length >= 2) {
      var i = mk.findIndex(function (m) { return m[0] >= km; }); if (i <= 0) i = i === 0 ? 1 : mk.length - 1;
      var a = mk[i - 1], b = mk[i];
      return Math.max(0, Math.min(t.comp, a[1] + ((km - a[0]) / (b[0] - a[0] || 1)) * (b[1] - a[1])));
    }
    return ((km - t.km_ini) / (t.km_fim - t.km_ini || 1)) * t.comp;
  }
  function kmDosMetros(t, m) {
    var mk = t.marcos;
    if (mk && mk.length >= 2) {
      var i = mk.findIndex(function (x) { return x[1] >= m; }); if (i <= 0) i = i === 0 ? 1 : mk.length - 1;
      var a = mk[i - 1], b = mk[i];
      return a[0] + ((m - a[1]) / (b[1] - a[1] || 1)) * (b[0] - a[0]);
    }
    return t.km_ini + (m / (t.comp || 1)) * (t.km_fim - t.km_ini);
  }
  function pontoNoTrecho(t, m) {
    for (var i = 1; i < t.cs.length; i++) if (t.acum[i] >= m) {
      var f = (m - t.acum[i - 1]) / (t.acum[i] - t.acum[i - 1] || 1), a = t.cs[i - 1], b = t.cs[i];
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }
    return t.cs[t.cs.length - 1];
  }
  function maisProximo(trechos, p) {
    var lo = p[0], la = p[1], cosL = Math.cos((la * Math.PI) / 180), best = null;
    for (var k = 0; k < trechos.length; k++) {
      var t = trechos[k];
      for (var i = 1; i < t.cs.length; i++) {
        var ax = t.cs[i - 1][0], ay = t.cs[i - 1][1], bx = t.cs[i][0], by = t.cs[i][1];
        var dx = (bx - ax) * cosL, dy = by - ay, px = (lo - ax) * cosL, py = la - ay;
        var L2 = dx * dx + dy * dy, f = L2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / L2)) : 0;
        var d2 = Math.pow(px - f * dx, 2) + Math.pow(py - f * dy, 2);
        if (!best || d2 < best.d2) best = { d2: d2, t: t, i: i, f: f };
      }
    }
    if (!best) return null;
    var tt = best.t, a = tt.cs[best.i - 1], b = tt.cs[best.i];
    var pt = [a[0] + (b[0] - a[0]) * best.f, a[1] + (b[1] - a[1]) * best.f];
    var m = tt.acum[best.i - 1] + best.f * (tt.acum[best.i] - tt.acum[best.i - 1]);
    return { t: tt, pt: pt, km: kmDosMetros(tt, m), dist: dist(pt, p) };
  }

  // ===================== Malha (responsável por cada trecho) =====================
  function indexarMalha(malha) {
    var idx = new Map();
    Object.keys(malha).forEach(function (b) {
      Object.keys(malha[b]).forEach(function (c) {
        Object.keys(malha[b][c]).forEach(function (p) {
          malha[b][c][p].forEach(function (s) {
            var rod = normRod(s.prefixo + '-' + s.codigo);
            if (!idx.has(rod)) idx.set(rod, []);
            idx.get(rod).push(Object.assign({ bprv: digitos(b), batalhao: b, cia: c, pel: p }, s));
          });
        });
      });
    });
    return idx;
  }
  var responsavel = function (idx, rod, km) {
    return (idx.get(rod) || []).find(function (s) { return km >= s.kmInicial - 0.001 && km <= s.kmFinal + 0.001; }) || null;
  };
  // Concessionária do trecho (lista enviada pelo CPRv; enquanto vazia, não aparece nada)
  var concessionaria = function (rod, km) {
    return (D.concessionarias || []).find(function (c) {
      return normRod(c.rodovia) === rod && km >= Number(c.kmInicial) - 0.001 && km <= Number(c.kmFinal) + 0.001;
    }) || null;
  };

  // ===================== Mapa =====================
  var mapa = null, camadas = null, ICONES = null;
  var estado = { filtro: null, mostrar: { batalhao: false, companhia: false, base: true } };
  var D = {};

  function pontoRotulo(rings) {
    var maior = rings.map(function (p) { return p[0]; }).sort(function (a, b) { return b.length - a.length; })[0];
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    maior.forEach(function (c) { x0 = Math.min(x0, c[0]); x1 = Math.max(x1, c[0]); y0 = Math.min(y0, c[1]); y1 = Math.max(y1, c[1]); });
    var dentro = function (x, y) {
      var d = false;
      for (var i = 0, j = maior.length - 1; i < maior.length; j = i++) {
        var xi = maior[i][0], yi = maior[i][1], xj = maior[j][0], yj = maior[j][1];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) d = !d;
      }
      return d;
    };
    var best = null, n = 30;
    for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) {
      var x = x0 + ((i + 0.5) * (x1 - x0)) / n, y = y0 + ((j + 0.5) * (y1 - y0)) / n;
      if (!dentro(x, y)) continue;
      var dd = Infinity;
      for (var k = 0; k < maior.length; k += 3) dd = Math.min(dd, Math.pow(maior[k][0] - x, 2) + Math.pow(maior[k][1] - y, 2));
      if (!best || dd > best.d) best = { d: dd, x: x, y: y };
    }
    return best ? [best.y, best.x] : [maior[0][1], maior[0][0]];
  }

  function desenhar() {
    Object.keys(camadas).forEach(function (k) { if (k !== 'alvo' && k !== 'voce') camadas[k].clearLayers(); });
    var ver = function (b) { return estado.filtro == null || b === estado.filtro; };
    D.territorios.features.forEach(function (f) {
      var b = f.properties.bprv == null ? null : f.properties.bprv;
      if (b == null ? estado.filtro != null : !ver(b)) return;
      var rings = polys(f.geometry);
      L.polygon(latlng(rings), { color: '#dcdee2', weight: 0.5, opacity: 0.6, fillColor: b ? CORES[b].t1 : AREA_SEM_BATALHAO, fillOpacity: 0.5, interactive: false, pane: 'area' }).addTo(camadas.area);
      rings.forEach(function (p) { p.forEach(function (anel) {
        L.polyline(anel.map(function (c) { return [c[1], c[0]]; }), { color: b ? CORES[b].base : CONTORNO_NEUTRO, weight: 2.5, opacity: 0.85, interactive: false, pane: 'limites' }).addTo(camadas.limites);
      }); });
      if (b) L.marker(pontoRotulo(rings), { pane: 'rotulos', interactive: false, icon: L.divIcon({ className: '', html: '<span class="rotulo-bprv">' + b + 'º BPRv</span>', iconSize: [80, 18], iconAnchor: [40, 9] }) }).addTo(camadas.rotulos);
    });
    if (ver(6)) D.rodoanel.features.forEach(function (f) {
      var rings = polys(f.geometry);
      L.polygon(latlng(rings), { stroke: false, fillColor: CORES[6].t1, fillOpacity: 0.75, interactive: false, pane: 'rodoanel' }).addTo(camadas.rodoanel);
      rings.forEach(function (p) { p.forEach(function (anel) {
        L.polyline(anel.map(function (c) { return [c[1], c[0]]; }), { color: CORES[6].base, weight: 2.5, interactive: false, pane: 'limites' }).addTo(camadas.limites);
      }); });
    });
    var linhas = [];
    D.trechos.forEach(function (t) {
      if (estado.filtro != null) { var r = responsavel(D.idx, t.rod, (t.km_ini + t.km_fim) / 2); if (!r || r.bprv !== estado.filtro) return; }
      linhas.push(t.cs.map(function (c) { return [c[1], c[0]]; }));
    });
    L.polyline(linhas, { color: '#666', weight: 1.4, opacity: 1, interactive: false, pane: 'rodovias' }).addTo(camadas.rodovias);
    D.listaUnidades.forEach(function (u) {
      if (!estado.mostrar[u.tipo] || !ver(u.bprv != null ? u.bprv : (estado.filtro == null ? null : -1))) return;
      L.marker([u.lat, u.lon], { icon: ICONES[u.tipo], title: u.titulo }).bindPopup(cardUnidade(u)).addTo(camadas.unidades);
    });
  }

  var linkTel = function (tel) { return '<a href="tel:' + esc(soNumeros(tel)) + '">' + esc(tel) + '</a>'; };
  var linkRota = function (lat, lon) {
    return '<a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/dir/?api=1&amp;destination=' + Number(lat) + ',' + Number(lon) + '">Como chegar</a>';
  };

  function cardUnidade(u) {
    return '<div class="card-mapa"><h4>' + esc(u.titulo) + '</h4>' +
      (u.endereco ? '<div>' + esc(u.endereco) + '</div>' : '') +
      '<div>' + esc(u.municipio || '') + '</div>' +
      (u.telefone ? '<div>Tel.: ' + linkTel(u.telefone) + '</div>' : '') +
      '<div>' + linkRota(u.lat, u.lon) + '</div></div>';
  }

  function baseMaisProximaDe(pt) {
    var best = null;
    D.unidades.bases.forEach(function (b) { var d = dist(pt, [b.lon, b.lat]); if (!best || d < best.d) best = Object.assign({ d: d }, b); });
    return best;
  }

  function cardLocal(rod, km, pt, extra) {
    var r = responsavel(D.idx, rod, km);
    var t = D.trechos.find(function (x) { return x.rod === rod && km >= x.km_ini - 0.001 && km <= x.km_fim + 0.001; });
    var base = baseMaisProximaDe(pt);
    var conc = concessionaria(rod, km);
    return '<div class="card-mapa"><h4>' + esc(rod) + ' · ' + fmtKm(km) + '</h4>' +
      (t && t.nome ? '<div>' + esc(t.nome) + '</div>' : '') +
      '<div>Município: ' + esc((r && r.municipio) || (t && t.municipio) || '—') + '</div>' +
      '<div><b>' + (r ? esc(r.batalhao) + ' · ' + esc(r.cia) + ' · ' + esc(r.pel) : 'Trecho fora da malha do CPRv') + '</b></div>' +
      (base ? '<div>Base mais próxima: BOp ' + esc(base.bop) + ' (' + esc(base.municipio) + ', ' + fmtDist(base.d) + ')' + (base.telefone ? ' · ' + linkTel(base.telefone) : '') + '</div>' : '') +
      '<div>' + (conc ? 'Concessionária: ' + esc(conc.concessionaria) + (conc.lote ? ' (' + esc(conc.lote) + ')' : '') + (conc.telefone ? ' · ' + linkTel(conc.telefone) : '') : 'Administração: DER (trecho não concedido)') + '</div>' +
      (extra || '') + '</div>';
  }

  function marcarAlvo(lat, lon, html) {
    pesquisaAtiva(true);
    camadas.alvo.clearLayers();
    L.circleMarker([lat, lon], { radius: 18, color: '#f5b700', weight: 4, fillColor: '#f5b700', fillOpacity: 0.15, interactive: false }).addTo(camadas.alvo);
    L.marker([lat, lon], { zIndexOffset: 1000, icon: L.divIcon({ className: '', html: '<span class="alvo-mapa"></span>', iconSize: [14, 14], iconAnchor: [7, 7], popupAnchor: [0, -10] }) })
      .bindPopup(html).addTo(camadas.alvo).openPopup();
  }

  // ===================== Base mais próxima da pessoa =====================
  var resultado = document.getElementById('mapa-resultado');
  var btnLocalizar = document.getElementById('mapa-localizar');

  function mostrarResultado(html, tipo) {
    resultado.className = 'mapa-resultado' + (tipo ? ' mapa-resultado--' + tipo : '');
    resultado.innerHTML = html;
  }

  // Escolha da base:
  //  1) a pessoa está a até 2 km de uma rodovia da malha -> trecho -> batalhão/Cia/pelotão responsável
  //     -> base daquele pelotão mais perto dela (se o pelotão não tiver base, a da Cia; depois do batalhão);
  //  2) caso contrário (ou sem responsável) -> base mais perto em linha reta.
  function escolherBase(pos) {
    var p = maisProximo(D.trechos, pos);
    var naRodovia = p && p.dist <= LIMITE_RODOVIA_M ? p : null;
    var r = naRodovia ? responsavel(D.idx, naRodovia.t.rod, naRodovia.km) : null;
    var perto = function (lista) {
      var best = null;
      lista.forEach(function (b) { var d = dist(pos, [b.lon, b.lat]); if (!best || d < best.d) best = Object.assign({ d: d }, b); });
      return best;
    };
    var base = null, criterio = 'linha';
    if (r) {
      var doBatalhao = D.unidades.bases.filter(function (b) { return b.bprv === r.bprv; });
      var daCia = doBatalhao.filter(function (b) { return digitos(b.cia) === digitos(r.cia); });
      var doPel = daCia.filter(function (b) { return digitos(b.pel) === digitos(r.pel); });
      base = perto(doPel) || perto(daCia) || perto(doBatalhao);
      if (base) criterio = 'responsavel';
    }
    if (!base) base = perto(D.unidades.bases);
    return { local: naRodovia, resp: r, base: base, criterio: criterio };
  }

  function mostrarBaseProxima(lat, lon, precisao) {
    var pos = [lon, lat];
    var e = escolherBase(pos);
    var b = e.base;
    pesquisaAtiva(true);
    camadas.voce.clearLayers();
    if (precisao && precisao < 5000) L.circle([lat, lon], { radius: precisao, color: '#3aa0ff', weight: 1, fillColor: '#3aa0ff', fillOpacity: 0.12, interactive: false }).addTo(camadas.voce);
    L.marker([lat, lon], { zIndexOffset: 1200, title: 'Você está aqui', icon: L.divIcon({ className: '', html: '<span class="voce-mapa"></span>', iconSize: [18, 18], iconAnchor: [9, 9] }) }).addTo(camadas.voce);

    var ondeEsta = e.local
      ? '<p>Você está próximo da <b>' + esc(e.local.t.rod) + ' · ' + fmtKm(e.local.km) + '</b>' + (e.local.t.nome ? ' (' + esc(e.local.t.nome) + ')' : '') +
        ', em ' + esc((e.resp && e.resp.municipio) || e.local.t.municipio || '') + '.' +
        (e.resp ? ' Trecho do <b>' + esc(e.resp.batalhao) + ' · ' + esc(e.resp.cia) + ' · ' + esc(e.resp.pel) + '</b>.' : '') + '</p>'
      : '<p>Você não está em uma rodovia da malha do CPRv (mais de 2 km). Mostrando a base mais perto em linha reta.</p>';
    var conc = e.local ? concessionaria(e.local.t.rod, e.local.km) : null;

    var html = ondeEsta;
    if (b) {
      html += '<div class="mapa-base">' +
        '<p class="mapa-base__titulo">Base Operacional ' + esc(b.bop) + '</p>' +
        '<p>' + esc(b.rodovia) + ' km ' + esc(b.km) + (b.denominacao ? ' · ' + esc(b.denominacao) : '') + ' · ' + esc(b.municipio) + '</p>' +
        '<p>' + esc(b.bprv + 'º BPRv') + ' · ' + esc(b.cia) + ' · ' + esc(b.pel) + ' · a ' + fmtDist(b.d) + ' de você (em linha reta)</p>' +
        '<div class="mapa-base__acoes">' +
        (b.telefone ? '<a class="mapa-botao-principal" href="tel:' + esc(soNumeros(b.telefone)) + '">Ligar ' + esc(b.telefone) + '</a>' : '<span>Telefone não informado</span>') +
        linkRota(b.lat, b.lon).replace('<a ', '<a class="mapa-botao" ') +
        '</div></div>';
      L.marker([b.lat, b.lon], { icon: ICONES.base, zIndexOffset: 1100, title: 'BOp ' + b.bop })
        .bindPopup(cardUnidade(Object.assign({ titulo: 'BOp ' + b.bop + ' — ' + b.rodovia + ' km ' + b.km }, b))).addTo(camadas.voce);
      mapa.fitBounds(L.latLngBounds([[lat, lon], [b.lat, b.lon]]).pad(0.35), { maxZoom: 14 });
    }
    if (conc) {
      html += '<div class="mapa-base"><p class="mapa-base__titulo">Concessionária: ' + esc(conc.concessionaria) + '</p>' +
        '<p>' + esc(e.local.t.rod) + ' do km ' + esc(String(conc.kmInicial).replace('.', ',')) + ' ao km ' + esc(String(conc.kmFinal).replace('.', ',')) + (conc.lote ? ' · Lote ' + esc(conc.lote.replace(/^L/, '')) : '') + '</p>' +
        (conc.telefone ? '<div class="mapa-base__acoes"><a class="mapa-botao-principal" href="tel:' + esc(soNumeros(conc.telefone)) + '">Ligar ' + esc(conc.telefone) + '</a></div>' : '') + '</div>';
    } else if (e.local) {
      html += '<div class="mapa-base"><p class="mapa-base__titulo">Administração da rodovia: DER</p><p>Este trecho não é concedido.</p></div>';
    }
    html += '<p class="mapa-aviso">Em emergência ligue <a href="tel:190">190</a>.</p>';
    html += '<div><button type="button" class="mapa-botao mapa-botao--limpar" data-limpar>✕ Limpar pesquisa</button></div>';
    mostrarResultado(html, 'ok');
  }

  function localizar() {
    if (!window.isSecureContext || !navigator.geolocation) {
      mostrarResultado('<p>Este navegador não permite usar a localização aqui (o site precisa estar em HTTPS). Use a pesquisa por rodovia e km abaixo.</p>', 'erro');
      return;
    }
    btnLocalizar.disabled = true;
    mostrarResultado('<p>Obtendo sua localização…</p>');
    var executar = function () {
      navigator.geolocation.getCurrentPosition(function (p) {
        btnLocalizar.disabled = false;
        mostrarBaseProxima(p.coords.latitude, p.coords.longitude, p.coords.accuracy);
      }, function (err) {
        btnLocalizar.disabled = false;
        var msg = err.code === 1 ? 'Você não permitiu o acesso à localização. Para usar, libere a localização para este site nas configurações do navegador.'
          : err.code === 3 ? 'A localização demorou demais para responder. Tente de novo, de preferência ao ar livre.'
          : 'Não foi possível obter sua localização. Tente de novo ou use a pesquisa por rodovia e km.';
        mostrarResultado('<p>' + msg + '</p>', 'erro');
      }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
    };
    carregar().then(executar, function () { btnLocalizar.disabled = false; });
  }
  btnLocalizar.addEventListener('click', localizar);
  resultado.addEventListener('click', function (e) { if (e.target.closest('[data-limpar]') && mapa) limparPesquisa(); });

  // ===================== Voltar ao Estado de SP / limpar pesquisa =====================
  var VISAO_INICIAL = [-22.3, -48.6];
  var AREA_FUNDO = L.latLngBounds([[-34, -62], [-10, -35]]); // mesma área do regiao.pmtiles
  var zoomInicial = function () { return Math.max(tela.clientWidth < 640 ? 5.75 : 6.75, mapa ? mapa.getMinZoom() : 0); };
  function verEstado() {
    mapa.closePopup();
    if (estado.filtro) {
      var f = D.territorios.features.find(function (x) { return x.properties.bprv === estado.filtro; });
      mapa.fitBounds(L.geoJSON(f).getBounds(), { padding: [20, 20] });
    } else mapa.setView(VISAO_INICIAL, zoomInicial());
  }
  // Limpar pesquisa: apaga marcadores, campos, mensagem e o resultado da localização, e volta ao mapa do Estado
  function limparPesquisa() {
    camadas.alvo.clearLayers();
    camadas.voce.clearLayers();
    ['mapa-txt-unidade', 'mapa-txt-km', 'mapa-txt-m'].forEach(function (id) { document.getElementById(id).value = ''; });
    document.getElementById('mapa-sel-rodovia').value = '';
    document.getElementById('mapa-msg').textContent = '';
    mostrarResultado('');
    resultado.onclick = null;
    mapa.closePopup();
    mapa.setView(VISAO_INICIAL, zoomInicial());
    pesquisaAtiva(false);
    // volta filtro e camadas ao padrão (todos os batalhões, só as bases)
    estado.filtro = null;
    estado.mostrar = { batalhao: false, companhia: false, base: true };
    marcarChips();
    desenhar();
  }
  // Botão grande "Limpar pesquisa" no canto do mapa: aparece sempre que há pesquisa, localização ou filtro ativo
  var btnLimparMapa = null;
  function pesquisaAtiva(ativa) {
    if (btnLimparMapa) btnLimparMapa.classList.toggle('mapa-ctrl-limpar--visivel', !!ativa);
  }
  var ControleLimpar = L.Control.extend({
    options: { position: 'topright' },
    onAdd: function () {
      var b = L.DomUtil.create('button', 'mapa-ctrl-limpar');
      b.type = 'button';
      b.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M6 6l12 12M18 6L6 18"></path></svg> Limpar pesquisa';
      L.DomEvent.disableClickPropagation(b);
      L.DomEvent.on(b, 'click', function (e) { L.DomEvent.preventDefault(e); limparPesquisa(); });
      btnLimparMapa = b;
      return b;
    },
  });

  // Botão no próprio mapa (abaixo do + e −): volta a mostrar o Estado inteiro
  var ControleEstado = L.Control.extend({
    options: { position: 'topleft' },
    onAdd: function () {
      var div = L.DomUtil.create('div', 'leaflet-bar mapa-ctrl-estado');
      var b = L.DomUtil.create('a', '', div);
      b.href = '#'; b.title = 'Ver o Estado de SP inteiro'; b.setAttribute('role', 'button'); b.setAttribute('aria-label', 'Ver o Estado de SP inteiro');
      b.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"></path></svg>';
      L.DomEvent.disableClickPropagation(div);
      L.DomEvent.on(b, 'click', function (e) { L.DomEvent.preventDefault(e); verEstado(); });
      return div;
    },
  });

  // ===================== Mostrar um batalhão e suas Companhias =====================
  // Usado pelos cartões de batalhão (ex.: página Histórico): <a href="#mapa" data-mapa-bprv="5">
  function marcarChips() {
    document.querySelectorAll('#mapa-chips-batalhao .mapa-chip').forEach(function (c) {
      c.setAttribute('aria-pressed', String(c.dataset.b ? Number(c.dataset.b) === estado.filtro : estado.filtro == null));
    });
    document.querySelectorAll('#mapa-chips-unidades .mapa-chip').forEach(function (c) {
      c.setAttribute('aria-pressed', String(!!estado.mostrar[c.dataset.k]));
    });
  }
  function focarBatalhao(n) {
    estado.filtro = n;
    estado.mostrar.batalhao = true;
    estado.mostrar.companhia = true;
    marcarChips();
    camadas.alvo.clearLayers();
    camadas.voce.clearLayers();
    desenhar();
    pesquisaAtiva(true);
    var f = D.territorios.features.find(function (x) { return x.properties.bprv === n; });
    if (f) mapa.fitBounds(L.geoJSON(f).getBounds(), { padding: [20, 20] });
    var sede = D.unidades.batalhoes.find(function (b) { return b.bprv === n; });
    var cias = D.unidades.companhias.filter(function (c) { return c.bprv === n; })
      .sort(function (a, b) { return (digitos(a.cia) || 0) - (digitos(b.cia) || 0); });
    var nBases = D.unidades.bases.filter(function (b) { return b.bprv === n; }).length;
    var html = '<div class="mapa-base"><p class="mapa-base__titulo">' + n + 'º BPRv' + (sede ? ' — sede em ' + esc(sede.municipio) : '') + '</p>' +
      (sede && sede.endereco ? '<p>' + esc(sede.endereco) + '</p>' : '') +
      (sede && sede.telefone ? '<div class="mapa-base__acoes"><a class="mapa-botao" href="tel:' + esc(soNumeros(sede.telefone)) + '">Ligar ' + esc(sede.telefone) + '</a>' + linkRota(sede.lat, sede.lon).replace('<a ', '<a class="mapa-botao" ') + '</div>' : '') +
      '<p class="mapa-aviso">' + cias.length + ' Companhias e ' + nBases + ' Bases Operacionais.</p></div>';
    html += '<ul class="mapa-cias">' + cias.map(function (c, i) {
      var k = digitos(c.cia);
      var basesCia = D.unidades.bases.filter(function (b) { return b.bprv === n && digitos(b.cia) === k; }).length;
      return '<li class="mapa-cia" data-cia-num="' + k + '">' +
        '<p class="mapa-cia__nome">' + k + 'ª Cia</p>' +
        '<p>' + esc(c.municipio || '') + ' · ' + basesCia + ' bases</p>' +
        (c.endereco ? '<p class="mapa-cia__end">' + esc(c.endereco) + '</p>' : '') +
        (c.telefone ? '<p class="mapa-cia__tel"><a href="tel:' + esc(soNumeros(c.telefone)) + '">' + esc(c.telefone) + '</a></p>' : '') +
        '<div class="mapa-cia__acoes">' +
        '<button type="button" class="mapa-cia__ver" data-cia="' + i + '">Ver no mapa</button>' +
        linkRota(c.lat, c.lon).replace('<a ', '<a class="mapa-cia__rota" ') +
        '</div></li>';
    }).join('') + '</ul>';
    html += '<div class="mapa-base__acoes"><button type="button" class="mapa-botao" data-todas-cias>Ver todas as Companhias</button>' +
      '<button type="button" class="mapa-botao mapa-botao--limpar" data-limpar>✕ Limpar pesquisa</button></div>';
    mostrarResultado(html, 'ok');
    resultado.onclick = function (e) {
      if (e.target.closest('[data-todas-cias]')) {
        resultado.querySelectorAll('.mapa-cia').forEach(function (li) { li.classList.remove('mapa-cia--ativa'); });
        camadas.alvo.clearLayers();
        if (f) mapa.fitBounds(L.geoJSON(f).getBounds(), { padding: [20, 20] });
        document.getElementById('mapa-tela').scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      var b = e.target.closest('[data-cia]');
      if (!b) return;
      var c = cias[Number(b.dataset.cia)], k = digitos(c.cia);
      resultado.querySelectorAll('.mapa-cia').forEach(function (li) { li.classList.toggle('mapa-cia--ativa', Number(li.dataset.ciaNum) === k); });
      mapa.setView([c.lat, c.lon], 12);
      marcarAlvo(c.lat, c.lon, cardUnidade(Object.assign({ titulo: k + 'ª Cia do ' + n + 'º BPRv' }, c)));
      document.getElementById('mapa-tela').scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-mapa-bprv]');
    if (!a) return;
    e.preventDefault();
    var n = Number(a.dataset.mapaBprv);
    document.getElementById('mapa').scrollIntoView({ behavior: 'smooth', block: 'start' });
    carregar().then(function () { focarBatalhao(n); });
  });

  // ===================== Cidades (busca por nome de cidade) =====================
  // O centro de cada cidade é a média dos trechos de rodovia e das unidades daquele município.
  function indexarCidades() {
    var acc = {};
    var somar = function (nome, lat, lon) {
      if (!nome) return;
      var k = sem(nome);
      var c = acc[k] || (acc[k] = { nome: nome, lat: 0, lon: 0, n: 0 });
      c.lat += lat; c.lon += lon; c.n++;
    };
    D.trechos.forEach(function (t) { var m = t.cs[Math.floor(t.cs.length / 2)]; somar(t.municipio, m[1], m[0]); });
    D.listaUnidades.forEach(function (u) { somar(u.municipio, u.lat, u.lon); });
    var out = {};
    Object.keys(acc).forEach(function (k) { var c = acc[k]; out[k] = { nome: c.nome, lat: c.lat / c.n, lon: c.lon / c.n }; });
    return out;
  }
  function basesDaCidade(cid) {
    var centro = [cid.lon, cid.lat];
    var lista = D.unidades.bases.map(function (b) { return Object.assign({ d: dist(centro, [b.lon, b.lat]) }, b); })
      .sort(function (a, b) { return a.d - b.d; }).slice(0, 4);
    // a busca por cidade olha o Estado todo: tira o filtro de batalhão
    estado.filtro = null;
    estado.mostrar = { batalhao: false, companhia: false, base: true };
    marcarChips();
    desenhar();
    camadas.alvo.clearLayers(); camadas.voce.clearLayers();
    L.circle([cid.lat, cid.lon], { radius: 4000, color: '#f5b700', weight: 2, fillColor: '#f5b700', fillOpacity: 0.12, interactive: false }).addTo(camadas.alvo);
    L.marker([cid.lat, cid.lon], { icon: L.divIcon({ className: '', html: '<span class="alvo-mapa"></span>', iconSize: [14, 14], iconAnchor: [7, 7] }), title: cid.nome }).addTo(camadas.alvo);
    var pts = [[cid.lat, cid.lon]];
    lista.forEach(function (b) {
      pts.push([b.lat, b.lon]);
      L.marker([b.lat, b.lon], { icon: ICONES.base, zIndexOffset: 1100, title: 'BOp ' + b.bop })
        .bindPopup(cardUnidade(Object.assign({ titulo: 'BOp ' + b.bop + ' — ' + b.rodovia + ' km ' + b.km }, b))).addTo(camadas.voce);
    });
    mapa.fitBounds(L.latLngBounds(pts).pad(0.25), { maxZoom: 12 });
    pesquisaAtiva(true);
    // Resultado logo abaixo da pesquisa: base mais próxima em destaque (como na localização),
    // com telefone, como chegar e a concessionária do trecho; depois as outras bases próximas.
    var b0 = lista[0];
    var kmNum = function (b) { return Number(String(b.km || '').replace(',', '.')); }; // "73,500" -> 73.5
    var conc = b0 ? concessionaria(normRod(b0.rodovia), kmNum(b0)) : null;
    var html = '<p class="mapa-resultado__titulo">Base mais próxima de <b>' + esc(cid.nome) + '</b></p>';
    if (b0) {
      html += '<div class="mapa-base">' +
        '<p class="mapa-base__titulo">Base Operacional ' + esc(b0.bop) + '</p>' +
        '<p>' + esc(b0.rodovia) + ' km ' + esc(b0.km) + (b0.denominacao ? ' · ' + esc(b0.denominacao) : '') + ' · ' + esc(b0.municipio) + '</p>' +
        '<p>' + esc(b0.bprv + 'º BPRv · ' + b0.cia + ' · ' + b0.pel) + ' · a ' + fmtDist(b0.d) + ' do centro da cidade (em linha reta)</p>' +
        '<div class="mapa-base__acoes">' +
        (b0.telefone ? '<a class="mapa-botao-principal" href="tel:' + esc(soNumeros(b0.telefone)) + '">Ligar ' + esc(b0.telefone) + '</a>' : '<span>Telefone não informado</span>') +
        linkRota(b0.lat, b0.lon).replace('<a ', '<a class="mapa-botao" ') +
        '<button type="button" class="mapa-botao" data-base="0">Ver no mapa</button>' +
        '</div></div>';
      html += conc
        ? '<div class="mapa-base"><p class="mapa-base__titulo">Concessionária: ' + esc(conc.concessionaria) + '</p>' +
          '<p>' + esc(normRod(b0.rodovia)) + ' do km ' + esc(String(conc.kmInicial).replace('.', ',')) + ' ao km ' + esc(String(conc.kmFinal).replace('.', ',')) + (conc.lote ? ' · Lote ' + esc(conc.lote.replace(/^L/, '')) : '') + '</p>' +
          (conc.telefone ? '<div class="mapa-base__acoes"><a class="mapa-botao-principal" href="tel:' + esc(soNumeros(conc.telefone)) + '">Ligar ' + esc(conc.telefone) + '</a></div>' : '') + '</div>'
        : '<div class="mapa-base"><p class="mapa-base__titulo">Administração da rodovia: DER</p><p>O trecho desta base não é concedido.</p></div>';
    }
    if (lista.length > 1) {
      html += '<p class="mapa-resultado__titulo">Outras bases próximas</p><ul class="mapa-cias">' + lista.slice(1).map(function (b, j) {
        var i = j + 1;
        return '<li class="mapa-cia">' +
          '<p class="mapa-cia__nome">BOp ' + esc(b.bop) + '</p>' +
          '<p>' + esc(b.rodovia) + ' km ' + esc(b.km) + ' · ' + esc(b.municipio) + '</p>' +
          '<p class="mapa-cia__end">' + esc(b.bprv + 'º BPRv · ' + b.cia + ' · ' + b.pel) + ' · a ' + fmtDist(b.d) + '</p>' +
          (b.telefone ? '<p class="mapa-cia__tel"><a href="tel:' + esc(soNumeros(b.telefone)) + '">' + esc(b.telefone) + '</a></p>' : '') +
          '<div class="mapa-cia__acoes"><button type="button" class="mapa-cia__ver" data-base="' + i + '">Ver no mapa</button>' +
          linkRota(b.lat, b.lon).replace('<a ', '<a class="mapa-cia__rota" ') + '</div></li>';
      }).join('') + '</ul>';
    }
    html += '<p class="mapa-aviso">Em emergência ligue <a href="tel:190">190</a>.</p>' +
      '<div><button type="button" class="mapa-botao mapa-botao--limpar" data-limpar>✕ Limpar pesquisa</button></div>';
    mostrarResultado(html, 'ok');
    var rb = resultado;
    rb.onclick = function (e) {
      var bt = e.target.closest('[data-base]');
      if (!bt) return;
      var b = lista[Number(bt.dataset.base)];
      mapa.setView([b.lat, b.lon], 13);
      marcarAlvo(b.lat, b.lon, cardUnidade(Object.assign({ titulo: 'BOp ' + b.bop + ' — ' + b.rodovia + ' km ' + b.km }, b)));
      document.getElementById('mapa-tela').scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
    rb.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ===================== Controles =====================
  function montarControles() {
    var msg = document.getElementById('mapa-msg');
    var cb = document.getElementById('mapa-chips-batalhao');
    cb.addEventListener('click', function (e) {
      var el = e.target.closest('.mapa-chip'); if (!el) return;
      estado.filtro = el.dataset.b ? Number(el.dataset.b) : null;
      if (estado.filtro) pesquisaAtiva(true);
      cb.querySelectorAll('.mapa-chip').forEach(function (c) { c.setAttribute('aria-pressed', String(c === el)); });
      desenhar();
      if (estado.filtro) {
        var f = D.territorios.features.find(function (x) { return x.properties.bprv === estado.filtro; });
        mapa.fitBounds(L.geoJSON(f).getBounds(), { padding: [20, 20] });
      } else mapa.setView(VISAO_INICIAL, zoomInicial());
    });
    var cu = document.getElementById('mapa-chips-unidades');
    cu.addEventListener('click', function (e) {
      var el = e.target.closest('.mapa-chip'); if (!el) return;
      estado.mostrar[el.dataset.k] = !estado.mostrar[el.dataset.k];
      el.setAttribute('aria-pressed', String(estado.mostrar[el.dataset.k]));
      desenhar();
    });
    // sugestões: cidades + unidades
    var nomesCidades = Object.keys(D.cidades).map(function (k) { return D.cidades[k].nome; }).sort(function (a, b) { return a.localeCompare(b, 'pt-BR'); });
    document.getElementById('mapa-lista-unidades').innerHTML =
      nomesCidades.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') +
      D.listaUnidades.map(function (u) { return '<option value="' + esc(u.titulo) + '">'; }).join('');
    var buscar = function () {
      var q = sem(document.getElementById('mapa-txt-unidade').value.trim()); msg.textContent = '';
      if (!q) return;
      // 1) unidade com o nome exato
      var u = D.listaUnidades.find(function (x) { return sem(x.titulo) === q; });
      if (u) { mapa.setView([u.lat, u.lon], 13); marcarAlvo(u.lat, u.lon, cardUnidade(u)); return; }
      // 2) cidade: mostra as bases mais próximas dela
      var cid = D.cidades[q] || D.cidades[Object.keys(D.cidades).find(function (k) { return k.indexOf(q) === 0; })];
      if (cid) { basesDaCidade(cid); return; }
      // 3) parte do nome de uma unidade
      u = D.listaUnidades.find(function (x) { return sem(x.titulo + ' ' + (x.municipio || '')).indexOf(q) >= 0; });
      if (!u) { msg.textContent = 'Cidade ou unidade não encontrada.'; return; }
      mapa.setView([u.lat, u.lon], 13); marcarAlvo(u.lat, u.lon, cardUnidade(u));
    };
    document.getElementById('mapa-btn-unidade').addEventListener('click', buscar);
    document.getElementById('mapa-txt-unidade').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); buscar(); } });
    var rods = Array.from(new Set(D.trechos.map(function (t) { return t.rod; }))).sort(function (a, b) { return a.localeCompare(b, 'pt-BR', { numeric: true }); });
    var sel = document.getElementById('mapa-sel-rodovia');
    rods.forEach(function (r) { var o = document.createElement('option'); o.textContent = r; sel.appendChild(o); });
    document.getElementById('mapa-btn-local').addEventListener('click', function () {
      msg.textContent = '';
      var rod = sel.value;
      var km = Number(document.getElementById('mapa-txt-km').value || NaN) + Number(document.getElementById('mapa-txt-m').value || 0) / 1000;
      if (!rod || Number.isNaN(km)) { msg.textContent = 'Escolha a rodovia e digite o km.'; return; }
      var ts = D.trechos.filter(function (t) { return t.rod === rod; });
      var t = ts.find(function (x) { return km >= x.km_ini - 0.001 && km <= x.km_fim + 0.001; });
      if (!t) {
        var ini = Math.min.apply(null, ts.map(function (x) { return x.km_ini; })), fim = Math.max.apply(null, ts.map(function (x) { return x.km_fim; }));
        msg.textContent = rod + ': km fora da malha (vai de ' + fmtKm(ini) + ' a ' + fmtKm(fim) + ', pode haver falhas no meio).'; return;
      }
      var pt = pontoNoTrecho(t, metrosDoKm(t, km));
      mapa.setView([pt[1], pt[0]], 14); marcarAlvo(pt[1], pt[0], cardLocal(rod, km, pt));
    });
    document.getElementById('mapa-btn-limpar').addEventListener('click', limparPesquisa);
    ['mapa-txt-km', 'mapa-txt-m'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', function (e) { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 3); });
    });
  }

  // ===================== Criação do mapa e carga dos dados =====================
  function criarMapa() {
    tela.textContent = '';
    mapa = L.map(tela, {
      zoomSnap: 0.25, zoomDelta: 0.5, wheelPxPerZoomLevel: 100, maxZoom: 18,
      scrollWheelZoom: false, // só dá zoom com a roda depois de clicar no mapa (não atrapalha rolar a página)
      maxBounds: AREA_FUNDO, maxBoundsViscosity: 1, // não deixa arrastar para fora do mapa de fundo
    });
    // Zoom mínimo calculado pelo tamanho da tela: não dá para afastar a ponto de aparecer
    // espaço vazio (cinza) fora da área do mapa de fundo
    var ajustarZoomMinimo = function () { mapa.setMinZoom(Math.max(4, mapa.getBoundsZoom(AREA_FUNDO, true))); };
    ajustarZoomMinimo();
    mapa.on('resize', ajustarZoomMinimo);
    mapa.setView(VISAO_INICIAL, zoomInicial());
    new ControleEstado().addTo(mapa);
    new ControleLimpar().addTo(mapa);
    mapa.on('click', function () { mapa.scrollWheelZoom.enable(); });
    mapa.on('mouseout', function () { mapa.scrollWheelZoom.disable(); });
    if (typeof protomapsL !== 'undefined') {
      protomapsL.leafletLayer({ url: FUNDO_REGIAO, flavor: 'light', lang: 'pt' }).addTo(mapa);
      var camadaSP = protomapsL.leafletLayer({ url: FUNDO, flavor: 'light', lang: 'pt', attribution:'&copy; colaboradores do <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> · Protomaps' });
      // sem fundo cinza onde o arquivo de SP não tem dados: ali aparece a camada da região, por baixo
      camadaSP.backgroundColor = null;
      camadaSP.addTo(mapa);
    }
    [['area', 400], ['rodoanel', 402], ['rodovias', 404], ['limites', 406], ['rotulos', 450]].forEach(function (p) { mapa.createPane(p[0]).style.zIndex = p[1]; });
    mapa.getPane('rotulos').style.pointerEvents = 'none';
    camadas = {};
    ['area', 'rodoanel', 'rodovias', 'limites', 'rotulos', 'unidades', 'alvo', 'voce'].forEach(function (k) { camadas[k] = L.layerGroup().addTo(mapa); });
    var icone = function (arq, t) { return L.icon({ iconUrl: DADOS + arq, iconSize: [t, t], iconAnchor: [t / 2, t / 2], popupAnchor: [0, -t / 2] }); };
    ICONES = { batalhao: icone('icone-sede-batalhao.png', 32), companhia: icone('icone-sede-companhia.png', 28), base: icone('icone-base-operacional.png', 24) };
    mapa.on('contextmenu', function (e) {
      var p = maisProximo(D.trechos, [e.latlng.lng, e.latlng.lat]);
      if (!p || p.dist > LIMITE_RODOVIA_M) { L.popup().setLatLng(e.latlng).setContent('Nenhuma rodovia da malha a menos de 2 km.').openOn(mapa); return; }
      marcarAlvo(p.pt[1], p.pt[0], cardLocal(p.t.rod, p.km, p.pt, '<div class="card-mapa__nota">A ' + Math.round(p.dist) + ' m do ponto clicado</div>'));
    });
  }

  var promessa = null;
  function carregar() {
    if (promessa) return promessa;
    var j = function (a) { return fetch(DADOS + a).then(function (r) { if (!r.ok) throw new Error(a + ': ' + r.status); return r.json(); }); };
    promessa = Promise.all([
      j('territorios_batalhao.geojson'), j('corredor_rodoanel.geojson'), j('eixos_calibrados.geojson'),
      j('unidades_cprv.json'), j('malha-viaria.json'), j('concessionarias.json'),
    ]).then(function (r) {
      var unidades = r[3];
      var ord = function (s) { return String(s || '').replace(/(\d)º/, '$1º ').replace(/(\d)ª/, '$1ª ').trim(); };
      var listaUnidades = []
        .concat(unidades.batalhoes.map(function (u) { return Object.assign({ tipo: 'batalhao', titulo: u.bprv ? 'Sede do ' + u.bprv + 'º BPRv' : 'Sede do CPRv' }, u); }))
        .concat(unidades.companhias.map(function (u) { return Object.assign({ tipo: 'companhia', titulo: ord(u.cia) + ' do ' + u.bprv + 'º BPRv' }, u); }))
        .concat(unidades.bases.map(function (u) { return Object.assign({ tipo: 'base', titulo: 'BOp ' + u.bop + ' — ' + u.rodovia + ' km ' + u.km + ' (' + u.bprv + 'º BPRv)' }, u); }));
      D = { territorios: r[0], rodoanel: r[1], unidades: unidades, listaUnidades: listaUnidades, trechos: r[2].features.map(prepararTrecho), idx: indexarMalha(r[4]), concessionarias: r[5] };
      D.cidades = indexarCidades();
      criarMapa(); montarControles(); desenhar();
    }).catch(function (e) {
      promessa = null;
      tela.innerHTML = '<p class="mapa-carregando">Não foi possível carregar o mapa (' + esc(e.message) + ').</p>';
      throw e;
    });
    return promessa;
  }

  // Só baixa os dados quando a seção do mapa chega perto da tela
  if ('IntersectionObserver' in window) {
    var obs = new IntersectionObserver(function (ent) {
      if (ent.some(function (x) { return x.isIntersecting; })) { obs.disconnect(); carregar().catch(function () {}); }
    }, { rootMargin: '600px 0px' });
    obs.observe(document.getElementById('mapa'));
  } else carregar().catch(function () {});
})();
