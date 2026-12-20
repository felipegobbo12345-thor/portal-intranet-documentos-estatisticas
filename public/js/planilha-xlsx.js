// Leitura e criação de planilhas do Excel (.xlsx) direto no navegador, sem biblioteca de fora.
// Um .xlsx é um ZIP com arquivos XML dentro: aqui se abre o ZIP (DecompressionStream do próprio navegador),
// lê as abas e as células, e reconhece a tabela de estatística (indicadores x 1º a 6º BPRv).
// Usado por admin-p3.js (Gerenciar P3). Nada daqui grava no site: o servidor confere tudo de novo.
(function (raiz) {
  'use strict';

  // ---------- ZIP ----------
  var u16 = function (dv, o) { return dv.getUint16(o, true); };
  var u32 = function (dv, o) { return dv.getUint32(o, true); };
  var inflar = function (u8) {
    var s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(s).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  };
  /** Abre o ZIP e devolve { nome: Uint8Array } dos arquivos que "quero(nome)" aceitar. */
  var abrirZip = function (buf, quero) {
    var dv = new DataView(buf), fim = -1;
    for (var i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 22 - 65535); i--) {
      if (u32(dv, i) === 0x06054b50) { fim = i; break; }
    }
    if (fim < 0) return Promise.reject(new Error('O arquivo não é uma planilha .xlsx válida.'));
    var n = u16(dv, fim + 10), p = u32(dv, fim + 16), dec = new TextDecoder();
    var tarefas = [], saida = {};
    for (var k = 0; k < n; k++) {
      if (p + 46 > buf.byteLength || u32(dv, p) !== 0x02014b50) return Promise.reject(new Error('Planilha danificada.'));
      var metodo = u16(dv, p + 10), comp = u32(dv, p + 20), nl = u16(dv, p + 28), xl = u16(dv, p + 30), cl = u16(dv, p + 32), loc = u32(dv, p + 42);
      var nome = dec.decode(new Uint8Array(buf, p + 46, nl));
      p += 46 + nl + xl + cl;
      if (!quero(nome)) continue;
      if (comp > 60 * 1024 * 1024) return Promise.reject(new Error('Planilha grande demais.'));
      var ini = loc + 30 + u16(dv, loc + 26) + u16(dv, loc + 28);
      if (ini + comp > buf.byteLength) return Promise.reject(new Error('Planilha danificada.'));
      var dados = new Uint8Array(buf, ini, comp);
      if (metodo === 0) saida[nome] = dados;
      else if (metodo === 8) tarefas.push((function (nm) { return inflar(dados).then(function (r) { saida[nm] = r; }); })(nome));
      else return Promise.reject(new Error('Planilha em formato não suportado.'));
    }
    return Promise.all(tarefas).then(function () { return saida; });
  };

  // ---------- XML (só o necessário, com expressões simples) ----------
  var ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
  var desfazer = function (s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, function (_, e) {
      if (e.charAt(0) === '#') return String.fromCodePoint(e.charAt(1).toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
      return ENT[e.toLowerCase()];
    });
  };
  var attr = function (tag, nome) { var m = tag.match(new RegExp('\\s' + nome + '="([^"]*)"')); return m ? desfazer(m[1]) : null; };
  var textos = function (xml) {
    var r = '', m, re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
    xml = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, ''); // texto fonético (japonês) não entra
    while ((m = re.exec(xml))) r += desfazer(m[1]);
    return r;
  };
  var coluna = function (ref) {
    var m = /^([A-Z]+)/.exec(ref || ''), n = 0;
    if (!m) return -1;
    for (var i = 0; i < m[1].length; i++) n = n * 26 + (m[1].charCodeAt(i) - 64);
    return n - 1;
  };
  var letra = function (c) { var s = ''; c++; while (c > 0) { var r = (c - 1) % 26; s = String.fromCharCode(65 + r) + s; c = Math.floor((c - 1) / 26); } return s; };

  /** Lê o .xlsx: [{ nome, linhas: [{ n, cel: { coluna: valor } }] }] (valor = número ou texto). */
  var ler = function (buf) {
    var dec = new TextDecoder();
    return abrirZip(buf, function (n) { return /^xl\/(workbook\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(n); }).then(function (z) {
      var txt = function (n) { return z[n] ? dec.decode(z[n]) : ''; };
      if (!z['xl/workbook.xml']) throw new Error('O arquivo não é uma planilha .xlsx válida.');
      var comp = [], m, re = /<si>([\s\S]*?)<\/si>/g, ss = txt('xl/sharedStrings.xml');
      while ((m = re.exec(ss))) comp.push(textos(m[1]));
      var rels = {}, rr = /<Relationship\b[^>]*>/g, rx = txt('xl/_rels/workbook.xml.rels');
      while ((m = rr.exec(rx))) {
        var alvo = attr(m[0], 'Target') || '';
        rels[attr(m[0], 'Id')] = alvo.charAt(0) === '/' ? alvo.slice(1) : 'xl/' + alvo.replace(/^\.\//, '');
      }
      var abas = [], rs = /<sheet\b[^>]*>/g, wb = txt('xl/workbook.xml');
      while ((m = rs.exec(wb))) {
        var caminho = rels[attr(m[0], 'r:id')];
        if (!caminho || !z[caminho]) continue;
        abas.push({ nome: attr(m[0], 'name') || 'Planilha', linhas: lerAba(txt(caminho), comp) });
      }
      if (!abas.length) throw new Error('A planilha não tem nenhuma aba com dados.');
      return abas;
    });
  };
  var lerAba = function (xml, comp) {
    var linhas = [], porN = {}, m, re = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    while ((m = re.exec(xml))) {
      var ref = attr(' ' + m[1], 'r'), t = attr(' ' + m[1], 't'), corpo = m[2] || '';
      var rm = /^[A-Z]+(\d+)$/.exec(ref || '');
      if (!rm) continue;
      var v = /<v>([\s\S]*?)<\/v>/.exec(corpo), valor = null;
      if (t === 's') valor = v ? comp[parseInt(v[1], 10)] : null;
      else if (t === 'inlineStr') valor = textos(corpo);
      else if (t === 'str' || t === 'e') valor = v ? desfazer(v[1]) : null;
      else if (t === 'b') valor = v ? (v[1] === '1' ? 1 : 0) : null;
      else valor = v ? Number(v[1]) : null;
      if (valor === null || valor === undefined || valor === '') continue;
      var n = parseInt(rm[1], 10);
      if (!porN[n]) { porN[n] = { n: n, cel: {} }; linhas.push(porN[n]); }
      porN[n].cel[coluna(ref)] = valor;
    }
    linhas.sort(function (a, b) { return a.n - b.n; });
    return linhas;
  };

  // ---------- reconhecer a tabela de estatística ----------
  var norm = function (s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); };
  // outros nomes que a planilha pode usar para cada indicador (além do id e do título da tela)
  var APELIDOS = {
    armas: ['armas', 'armas de fogo', 'apreensao de armas', 'apreensoes de armas', 'armas apreendidas'],
    cigarros: ['cigarros', 'apreensao de cigarros', 'apreensoes de cigarros', 'macos de cigarro', 'macos de cigarros', 'cigarros macos'],
    drogas: ['drogas', 'drogas kg', 'apreensao de drogas', 'apreensoes de drogas', 'entorpecentes', 'entorpecentes kg'],
    art306: ['art 306', 'artigo 306', 'embriaguez ao volante', 'flagrantes de embriaguez ao volante', 'flagrantes art 306'],
    presos: ['presos', 'presos e apreendidos', 'pessoas presas', 'pessoas presas ou apreendidas', 'pessoas presas e apreendidas'],
    procurados: ['procurados', 'procurados capturados', 'capturas de procurados', 'captura de procurados'],
    'roubo-cargas': ['roubo de cargas', 'roubo de carga', 'roubos de carga', 'roubos de cargas'],
    veiculos: ['furto e roubo de veiculo', 'furto e roubo de veiculos', 'furtos e roubos de veiculos', 'roubo e furto de veiculos', 'furto roubo de veiculos'],
    outros: ['furto e roubo outros', 'furtos e roubos outros', 'outros furtos e roubos', 'roubo e furto outros'],
  };
  var BPRV = /^([1-6])\s*o?\s*(?:bprv|b p rv|bpr|btl|batalhao|bpmrv)\b/;
  var bprvDe = function (v) { var m = typeof v === 'string' ? BPRV.exec(norm(v)) : null; return m ? parseInt(m[1], 10) : 0; };

  var numero = function (v) {
    if (typeof v === 'number') return isFinite(v) ? v : NaN;
    var s = String(v).trim();
    if (s === '' || s === '-' || s === '—') return 0;
    s = s.replace(/\s/g, '');
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) || /^-?\d+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); // 1.234,5
    else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, ''); // 1,234.5
    return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
  };
  var dataDe = function (v) {
    if (typeof v === 'number' && v > 20000 && v < 80000) { // número de série de data do Excel
      var d = new Date(Math.round((v - 25569) * 86400000));
      return d.toISOString().slice(0, 10);
    }
    var m = /(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/.exec(String(v));
    if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
    m = /(\d{4})-(\d{2})-(\d{2})/.exec(String(v));
    return m ? m[0] : null;
  };

  /**
   * Procura em todas as abas a tabela "indicador x 1º..6º BPRv".
   * indicadores = [{ id, titulo }] (vindos do servidor).
   * Devolve { aba, data, tabela: { id: [6 números] }, valores: [[id, bprv, valor]], avisos: [], erros: [] }.
   */
  var interpretar = function (abas, indicadores) {
    var mapa = {}; // apelido normalizado -> id
    indicadores.forEach(function (i) {
      [i.id, i.id.replace(/-/g, ' '), i.titulo].concat(APELIDOS[i.id] || []).forEach(function (a) { mapa[norm(a)] = i.id; });
    });
    var chaves = Object.keys(mapa).sort(function (a, b) { return b.length - a.length; });
    var achar = function (rot) {
      var r = norm(rot);
      if (!r) return null;
      if (mapa[r]) return mapa[r];
      for (var i = 0; i < chaves.length; i++) { // "Apreensões de armas (armas de fogo)" começa com um nome conhecido
        var c = chaves[i];
        if (c.length >= 10 && r.indexOf(c + ' ') === 0) return mapa[c];
      }
      return null;
    };
    var melhor = null;
    abas.forEach(function (aba) {
      var res = { aba: aba.nome, data: null, tabela: {}, valores: [], avisos: [], erros: [], achados: 0 };
      var cab = null, cols = {}; // coluna -> batalhão
      aba.linhas.forEach(function (l) {
        var cs = Object.keys(l.cel).map(Number).sort(function (a, b) { return a - b; });
        // data do movimento: célula "Data" e o valor ao lado
        cs.forEach(function (c) {
          var v = l.cel[c];
          if (!res.data && typeof v === 'string' && /^data\b/.test(norm(v)) && l.cel[c + 1] !== undefined) res.data = dataDe(l.cel[c + 1]);
        });
        if (!cab) {
          var achou = {}, n = 0;
          cs.forEach(function (c) { var b = bprvDe(l.cel[c]); if (b && !achou[b]) { achou[b] = c; n++; } });
          if (n >= 2) { cab = l.n; Object.keys(achou).forEach(function (b) { cols[achou[b]] = Number(b); }); }
          return;
        }
        var primeira = Math.min.apply(null, Object.keys(cols).map(Number));
        var rotulos = cs.filter(function (c) { return c < primeira && typeof l.cel[c] === 'string'; }).reverse();
        var id = null, rotulo = '';
        for (var i = 0; i < rotulos.length && !id; i++) { id = achar(l.cel[rotulos[i]]); if (id) rotulo = l.cel[rotulos[i]]; }
        var nums = [0, 0, 0, 0, 0, 0], temValor = false, ruim = [];
        Object.keys(cols).forEach(function (c) {
          var v = l.cel[c];
          if (v === undefined) return;
          var x = numero(v);
          if (isNaN(x)) { ruim.push(letra(Number(c)) + l.n); return; }
          nums[cols[c] - 1] = x;
          if (x !== 0) temValor = true;
        });
        if (!id) {
          if (temValor && rotulos.length) res.avisos.push('Linha ' + l.n + ' ("' + l.cel[rotulos[rotulos.length - 1]] + '") não é um indicador conhecido: foi ignorada.');
          return;
        }
        if (res.tabela[id]) { res.erros.push('"' + rotulo + '" aparece em mais de uma linha (linha ' + l.n + '). Deixe só uma.'); return; }
        if (ruim.length) res.erros.push('Valor que não é número em ' + ruim.join(', ') + '.');
        nums.forEach(function (x, k) { if (x < 0) res.erros.push('Número negativo em "' + rotulo + '" (' + (k + 1) + 'º BPRv). Para corrigir, troque ou exclua a planilha.'); });
        res.tabela[id] = nums;
        res.achados++;
      });
      if (!cab) return;
      if (!melhor || res.achados > melhor.achados) melhor = res;
    });
    if (!melhor || !melhor.achados) {
      return { aba: null, data: melhor ? melhor.data : null, tabela: {}, valores: [], avisos: [], erros: ['Não encontrei a tabela da estatística. A planilha precisa ter uma linha com os batalhões ("1º BPRv", "2º BPRv"…) e, abaixo, uma linha para cada indicador. Use a planilha modelo.'] };
    }
    if (abas.length > 1) melhor.avisos.unshift('A planilha tem ' + abas.length + ' abas; foi usada a aba "' + melhor.aba + '".');
    var falta = indicadores.filter(function (i) { return !melhor.tabela[i.id]; }).map(function (i) { return i.titulo; });
    if (falta.length) melhor.avisos.push('Não vieram na planilha (contam como zero): ' + falta.join(', ') + '.');
    Object.keys(melhor.tabela).forEach(function (id) {
      melhor.tabela[id].forEach(function (x, k) { melhor.valores.push([id, k + 1, Math.round(x * 1000) / 1000]); });
    });
    delete melhor.achados;
    return melhor;
  };

  // ---------- criar a planilha modelo ----------
  var CRC = (function () { var t = [], c; for (var n = 0; n < 256; n++) { c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  var crc32 = function (u8) { var c = 0xffffffff; for (var i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  /** ZIP sem compressão: [{ nome, texto }] → Uint8Array */
  var zipar = function (arqs) {
    var enc = new TextEncoder(), partes = [], central = [], pos = 0;
    var num = function (n, b) { var a = []; for (var i = 0; i < b; i++) a.push((n >>> (8 * i)) & 0xff); return a; };
    arqs.forEach(function (a) {
      var nome = enc.encode(a.nome), dados = enc.encode(a.texto), crc = crc32(dados);
      var loc = [].concat(num(0x04034b50, 4), num(20, 2), num(0x0800, 2), num(0, 2), num(0, 2), num(0x21, 2), num(crc, 4), num(dados.length, 4), num(dados.length, 4), num(nome.length, 2), num(0, 2));
      central.push([[].concat(num(0x02014b50, 4), num(20, 2), num(20, 2), num(0x0800, 2), num(0, 2), num(0, 2), num(0x21, 2), num(crc, 4), num(dados.length, 4), num(dados.length, 4),
        num(nome.length, 2), num(0, 2), num(0, 2), num(0, 2), num(0, 2), num(0, 4), num(pos, 4)), nome]);
      partes.push(new Uint8Array(loc), nome, dados);
      pos += loc.length + nome.length + dados.length;
    });
    var tamCentral = 0;
    central.forEach(function (c) { partes.push(new Uint8Array(c[0]), c[1]); tamCentral += c[0].length + c[1].length; });
    partes.push(new Uint8Array([].concat(num(0x06054b50, 4), num(0, 2), num(0, 2), num(arqs.length, 2), num(arqs.length, 2), num(tamCentral, 4), num(pos, 4), num(0, 2))));
    var total = partes.reduce(function (s, p) { return s + p.length; }, 0), out = new Uint8Array(total), o = 0;
    partes.forEach(function (p) { out.set(p, o); o += p.length; });
    return out;
  };
  var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };

  /** Planilha modelo: data do movimento em B1 e a tabela indicador x 1º..6º BPRv a partir da linha 4. */
  var modelo = function (indicadores, unidades, dataIso) {
    var cel = function (ref, valor, estilo) {
      var s = estilo ? ' s="' + estilo + '"' : '';
      if (valor === null || valor === undefined || valor === '') return '<c r="' + ref + '"' + s + '/>';
      if (typeof valor === 'number') return '<c r="' + ref + '"' + s + '><v>' + valor + '</v></c>';
      return '<c r="' + ref + '"' + s + ' t="inlineStr"><is><t xml:space="preserve">' + esc(valor) + '</t></is></c>';
    };
    var serial = null;
    if (dataIso && /^\d{4}-\d{2}-\d{2}$/.test(dataIso)) serial = Math.round(Date.UTC(+dataIso.slice(0, 4), +dataIso.slice(5, 7) - 1, +dataIso.slice(8, 10)) / 86400000) + 25569;
    var linhas = [];
    linhas.push('<row r="1">' + cel('A1', 'Data do movimento', 1) + cel('B1', serial, 2) + '</row>');
    linhas.push('<row r="2">' + cel('A2', 'Preencha a data acima e os números do dia abaixo (só números; em branco conta como zero). Não mude os nomes das linhas nem dos batalhões.', 3) + '</row>');
    var cab = cel('A3', 'Indicador', 1);
    unidades.forEach(function (u, i) { cab += cel(letra(i + 1) + '3', u, 1); });
    linhas.push('<row r="3">' + cab + '</row>');
    indicadores.forEach(function (ind, k) {
      var n = k + 4, r = cel('A' + n, ind.titulo + (ind.unidade ? ' (' + ind.unidade + ')' : ''));
      unidades.forEach(function (u, i) { r += cel(letra(i + 1) + n, null, 4); });
      linhas.push('<row r="' + n + '">' + r + '</row>');
    });
    var ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
    var cab0 = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    var arqs = [
      { nome: '[Content_Types].xml', texto: cab0 + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
      { nome: '_rels/.rels', texto: cab0 + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { nome: 'xl/workbook.xml', texto: cab0 + '<workbook ' + ns + ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Estatistica do dia" sheetId="1" r:id="rId1"/></sheets></workbook>' },
      { nome: 'xl/_rels/workbook.xml.rels', texto: cab0 + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
      { nome: 'xl/styles.xml', texto: cab0 + '<styleSheet ' + ns + '><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF666666"/><name val="Calibri"/></font></fonts>' +
        '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF2CC"/><bgColor indexed="64"/></patternFill></fill></fills>' +
        '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
        '<xf numFmtId="14" fontId="1" fillId="2" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
        '<xf numFmtId="0" fontId="0" fillId="2" borderId="1" xfId="0" applyFill="1" applyBorder="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' },
      { nome: 'xl/worksheets/sheet1.xml', texto: cab0 + '<worksheet ' + ns + '><cols><col min="1" max="1" width="52" customWidth="1"/><col min="2" max="' + (unidades.length + 1) + '" width="13" customWidth="1"/></cols><sheetData>' + linhas.join('') + '</sheetData></worksheet>' },
    ];
    return new Blob([zipar(arqs)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  };

  raiz.cprvXlsx = { ler: ler, interpretar: interpretar, modelo: modelo, numero: numero, dataDe: dataDe, _zipar: zipar };
})(typeof window !== 'undefined' ? window : globalThis);
