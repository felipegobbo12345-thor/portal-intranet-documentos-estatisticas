/* Exportação das Estatísticas (PDF e Excel), gerada no próprio navegador.
 *  - Nada é enviado a servidor: os dados vêm do JSON da página (#estat-dados) e o arquivo é montado aqui.
 *  - Excel (.xlsx): montado por este script (XML + ZIP sem compressão), sem biblioteca externa.
 *  - PDF: jsPDF servido pelo próprio site (/vendor/jspdf.umd.min.js), carregado só quando a pessoa pede o PDF.
 *  - Sem script inline e sem eval: compatível com a CSP do site.
 * As funções construirXLSX e construirPDF também rodam no Node (usadas para conferir os arquivos gerados). */
(function (global) {
  'use strict';
  var BASE = document.documentElement.getAttribute('data-base') || ''; // endereço do site no servidor (ex.: /unidades/cprv); vazio = raiz

  // ---------------------------------------------------------------- utilidades
  var BPRV = ['1º BPRv', '2º BPRv', '3º BPRv', '4º BPRv', '5º BPRv', '6º BPRv'];
  var inteiro = function (n) { return Math.round(n).toLocaleString('pt-BR'); };
  var kg = function (n) { return n.toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 }); };
  var ton = function (n) { return (n / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); };
  var pct = function (f) { return (f * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%'; };
  var valorTexto = function (ind, n) { return ind.id === 'drogas' ? kg(n) : inteiro(n); };
  var valorCurto = function (ind, n) { return ind.id === 'drogas' ? ton(n) + ' t' : inteiro(n); };
  var unidadeTexto = function (ind) { return ind.id === 'drogas' ? 'kg' : ind.unidade; };
  var dataHora = function (d) {
    var z = function (x) { return (x < 10 ? '0' : '') + x; };
    return z(d.getDate()) + '/' + z(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + z(d.getHours()) + ':' + z(d.getMinutes());
  };
  // seleção na ordem da planilha (indicadores), cronológica (anos) e numérica (batalhões)
  var ordenar = function (dados, sel) {
    var bprv = [1, 2, 3, 4, 5, 6].filter(function (n) { return !sel.bprv || sel.bprv.indexOf(n) >= 0; });
    return {
      indicadores: dados.indicadores.filter(function (i) { return sel.indicadores.indexOf(i.id) >= 0; }),
      anos: dados.anos.filter(function (a) { return sel.anos.indexOf(a) >= 0; }),
      bprv: bprv, // números dos batalhões marcados (1 a 6)
      todos: bprv.length === 6,
      unico: bprv.length === 1,
    };
  };
  // total do que foi filtrado: o do CPRv (todos os batalhões), o de um batalhão, ou a soma dos batalhões marcados.
  // Os arquivos mostram SÓ a seleção: o total do CPRv só aparece quando todos os batalhões estão marcados.
  var totalSel = function (ind, ano, sel) {
    var v = ind.valores[ano];
    if (sel.todos) return v.cprv;
    var s = sel.bprv.reduce(function (acc, n) { return acc + v.bprv[n - 1]; }, 0);
    return Math.round(s * 1000) / 1000; // evita resíduo de ponto flutuante nos kg
  };
  var nomeTotal = function (sel) { return sel.todos ? 'Total CPRv' : sel.unico ? BPRV[sel.bprv[0] - 1] : 'Total dos selecionados'; };
  var listaBprv = function (sel) {
    if (sel.todos) return 'todos (1º a 6º BPRv)';
    var n = sel.bprv.map(function (x) { return BPRV[x - 1]; });
    return n.length === 1 ? n[0] : n.slice(0, -1).join(', ') + ' e ' + n[n.length - 1];
  };
  // de quem são os valores (texto para títulos e notas)
  var origemValores = function (sel) {
    return sel.todos ? 'total do CPRv (soma dos seis batalhões)' : sel.unico ? 'somente o ' + listaBprv(sel) : 'total dos batalhões ' + listaBprv(sel);
  };
  // variação entre o penúltimo e o último ano selecionados (sobre o total da seleção)
  var variacao = function (ind, anos, sel) {
    if (anos.length < 2) return null;
    var a = totalSel(ind, anos[anos.length - 2], sel);
    var b = totalSel(ind, anos[anos.length - 1], sel);
    if (a === 0) return null;
    var f = (b - a) / a;
    var desejavel = b === a ? null : (b > a) === (ind.tipo === 'apreensao');
    return { fracao: f, desejavel: desejavel };
  };
  var nomeArquivo = function (sel, ext) {
    var b = !sel.bprv || sel.bprv.length === 6 ? '' : '-bprv-' + sel.bprv.slice().sort().join('-');
    return 'estatisticas-cprv-' + sel.anos.join('-') + b + '.' + ext;
  };

  // ---------------------------------------------------------------- Excel (.xlsx)
  var esc = function (s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  };
  var coluna = function (i) { // 0 -> A, 26 -> AA
    var s = '';
    i++;
    while (i > 0) { var r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); }
    return s;
  };
  // estilos (índices de cellXfs em estilosXML)
  var S = { normal: 0, cab: 1, int: 2, dec: 3, pct: 4, titulo: 5, txt: 6, txtN: 7, intN: 8, decN: 9, pctN: 10, info: 11 };
  var estilosXML =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.000"/><numFmt numFmtId="165" formatCode="0.0%"/></numFmts>' +
    '<fonts count="4"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font>' +
    '<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font>' +
    '<font><b/><sz val="14"/><name val="Calibri"/><family val="2"/></font>' +
    '<font><i/><sz val="10"/><color rgb="FF595959"/><name val="Calibri"/><family val="2"/></font></fonts>' +
    '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFF2B705"/><bgColor indexed="64"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFFFF4CC"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border><left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right>' +
    '<top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="12">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' +
    '<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' +
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>' +
    '<xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="3" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="164" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="165" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  // linhas: [[{v, s}], ...]; larguras: [n, ...]; congelar: nº de linhas fixas no topo
  var planilhaXML = function (linhas, larguras, congelar) {
    var x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
    x += '<sheetViews><sheetView workbookViewId="0">';
    if (congelar) x += '<pane ySplit="' + congelar + '" topLeftCell="A' + (congelar + 1) + '" activePane="bottomLeft" state="frozen"/>';
    x += '</sheetView></sheetViews><cols>';
    larguras.forEach(function (w, i) { x += '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; });
    x += '</cols><sheetData>';
    linhas.forEach(function (linha, r) {
      x += '<row r="' + (r + 1) + '">';
      linha.forEach(function (c, k) {
        if (!c || c.v === null || c.v === undefined || c.v === '') return;
        var ref = coluna(k) + (r + 1);
        var s = c.s ? ' s="' + c.s + '"' : '';
        if (typeof c.v === 'number') x += '<c r="' + ref + '"' + s + '><v>' + c.v + '</v></c>';
        else x += '<c r="' + ref + '"' + s + ' t="inlineStr"><is><t xml:space="preserve">' + esc(c.v) + '</t></is></c>';
      });
      x += '</row>';
    });
    return x + '</sheetData></worksheet>';
  };

  var crcTabela = (function () {
    var t = [];
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  var crc32 = function (bytes) {
    var c = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) c = crcTabela[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  // ZIP sem compressão (método "store"): suficiente para o .xlsx e sem dependências
  var zip = function (arquivos) {
    var enc = new TextEncoder();
    var partes = [], central = [], offset = 0;
    var u16 = function (v) { return [v & 0xff, (v >>> 8) & 0xff]; };
    var u32 = function (v) { return [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff]; };
    var hora = 0, data = ((2026 - 1980) << 9) | (1 << 5) | 1; // data fixa (01/01/2026)
    arquivos.forEach(function (a) {
      var nome = enc.encode(a.nome), dados = enc.encode(a.conteudo), crc = crc32(dados);
      var local = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(hora), u16(data), u32(crc),
        u32(dados.length), u32(dados.length), u16(nome.length), u16(0));
      partes.push(new Uint8Array(local), nome, dados);
      central.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(hora), u16(data),
        u32(crc), u32(dados.length), u32(dados.length), u16(nome.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset))), nome);
      offset += local.length + nome.length + dados.length;
    });
    var tamCentral = central.reduce(function (s, p) { return s + p.length; }, 0);
    var fim = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(arquivos.length), u16(arquivos.length),
      u32(tamCentral), u32(offset), u16(0)));
    var todas = partes.concat(central, [fim]);
    var total = todas.reduce(function (s, p) { return s + p.length; }, 0);
    var saida = new Uint8Array(total), pos = 0;
    todas.forEach(function (p) { saida.set(p, pos); pos += p.length; });
    return saida;
  };

  var construirXLSX = function (dados, selecao, agora) {
    var sel = ordenar(dados, selecao);
    var gerado = dataHora(agora || new Date());
    var fonte = 'Fonte: Comando de Policiamento Rodoviário – Acompanhamento de Ocorrências Criminais (anos completos).';
    var info = 'Dados consolidados até ' + dados.atualizadoEm + ' · Gerado em ' + gerado + ' · Drogas em kg; cigarros em maços.';
    var infoBprv = 'Batalhões: ' + listaBprv(sel) + '. Valores: ' + origemValores(sel) + '.';
    var numEstilo = function (ind, negrito) { return ind.id === 'drogas' ? (negrito ? S.decN : S.dec) : (negrito ? S.intN : S.int); };
    var temVar = sel.anos.length >= 2;

    // 1) Resumo: cada indicador por ano, só da seleção (um batalhão, a soma dos marcados ou o CPRv)
    var resumo = [
      [{ v: 'Estatísticas do Policiamento Rodoviário – ' + (sel.todos ? 'CPRv' : listaBprv(sel)), s: S.titulo }],
      [{ v: fonte, s: S.info }],
      [{ v: info, s: S.info }],
      [{ v: infoBprv, s: S.info }],
      [],
    ];
    var rotuloAno = function (a) { return sel.unico ? a : nomeTotal(sel) + ' ' + a; };
    var cab = [{ v: 'Indicador', s: S.cab }, { v: 'Unidade', s: S.cab }];
    sel.anos.forEach(function (a) { cab.push({ v: rotuloAno(a), s: S.cab }); });
    if (temVar) cab.push({ v: 'Variação ' + sel.anos[sel.anos.length - 2] + ' → ' + sel.anos[sel.anos.length - 1], s: S.cab });
    resumo.push(cab);
    sel.indicadores.forEach(function (ind) {
      var l = [{ v: ind.titulo, s: S.txt }, { v: unidadeTexto(ind), s: S.txt }];
      sel.anos.forEach(function (a) { l.push({ v: totalSel(ind, a, sel), s: numEstilo(ind) }); });
      if (temVar) { var vr = variacao(ind, sel.anos, sel); l.push(vr ? { v: vr.fracao, s: S.pct } : { v: '—', s: S.txt }); }
      resumo.push(l);
    });
    var largResumo = [40, 14].concat(sel.anos.map(function () { return sel.unico ? 16 : 26; }));
    if (temVar) largResumo.push(22);
    var abas = [{ nome: 'Resumo', xml: planilhaXML(resumo, largResumo, 6) }];

    // 2) e 3) Só quando há mais de um batalhão: valores por batalhão e participação no total da seleção
    if (!sel.unico) {
      var cabB = [{ v: 'Indicador', s: S.cab }, { v: 'Unidade', s: S.cab }, { v: 'Ano', s: S.cab }]
        .concat(sel.bprv.map(function (n) { return { v: BPRV[n - 1], s: S.cab }; }), [{ v: nomeTotal(sel), s: S.cab }]);
      var batalhao = [[{ v: 'Valores por batalhão', s: S.titulo }], [{ v: info, s: S.info }], [{ v: infoBprv, s: S.info }], [], cabB];
      var particip = [[{ v: 'Participação de cada batalhão no ' + (sel.todos ? 'total do CPRv' : 'total dos batalhões selecionados'), s: S.titulo }],
        [{ v: info, s: S.info }], [{ v: infoBprv, s: S.info }], [], cabB];
      sel.indicadores.forEach(function (ind) {
        sel.anos.forEach(function (a) {
          var v = ind.valores[a], tot = totalSel(ind, a, sel);
          var base = [{ v: ind.titulo, s: S.txt }, { v: unidadeTexto(ind), s: S.txt }, { v: Number(a), s: S.txt }];
          batalhao.push(base.concat(sel.bprv.map(function (n) { return { v: v.bprv[n - 1], s: numEstilo(ind) }; }), [{ v: tot, s: numEstilo(ind, true) }]));
          particip.push(base.concat(sel.bprv.map(function (n) { return tot ? { v: v.bprv[n - 1] / tot, s: S.pct } : { v: '—', s: S.txt }; }),
            [tot ? { v: 1, s: S.pctN } : { v: '—', s: S.txt }]));
        });
      });
      var largB = [40, 14, 8].concat(sel.bprv.map(function () { return 15; }), [sel.todos ? 17 : 22]);
      abas.push({ nome: 'Por batalhão', xml: planilhaXML(batalhao, largB, 5) });
      abas.push({ nome: 'Participação %', xml: planilhaXML(particip, largB, 5) });
    }
    var arquivos = [
      { nome: '[Content_Types].xml', conteudo: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        abas.map(function (_, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') +
        '</Types>' },
      { nome: '_rels/.rels', conteudo: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>' },
      { nome: 'xl/workbook.xml', conteudo: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        abas.map(function (a, i) { return '<sheet name="' + esc(a.nome) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') +
        '</sheets></workbook>' },
      { nome: 'xl/_rels/workbook.xml.rels', conteudo: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        abas.map(function (_, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
        '<Relationship Id="rId' + (abas.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '</Relationships>' },
      { nome: 'xl/styles.xml', conteudo: estilosXML },
    ].concat(abas.map(function (a, i) { return { nome: 'xl/worksheets/sheet' + (i + 1) + '.xml', conteudo: a.xml }; }));
    return zip(arquivos);
  };

  // ---------------------------------------------------------------- PDF (apresentação)
  var COR = {
    escuro: [14, 16, 20], cartao: [23, 26, 32], ouro: [242, 183, 5], ouroClaro: [247, 215, 116],
    texto: [33, 37, 41], cinza: [110, 117, 125], linha: [222, 226, 230], fundoClaro: [248, 249, 250],
    verde: [25, 135, 84], vermelho: [200, 35, 51], branco: [255, 255, 255],
  };
  var COR_ANO = [[59, 130, 246], [168, 85, 247], [242, 183, 5]]; // mesma ordem das cores do site
  var COR_BPRV = [[217, 184, 74], [63, 174, 124], [61, 143, 209], [224, 103, 58], [123, 90, 208], [214, 69, 127]];

  var construirPDF = function (jsPDF, dados, selecao, opcoes) {
    opcoes = opcoes || {};
    var sel = ordenar(dados, selecao);
    var gerado = dataHora(opcoes.agora || new Date());
    var doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
    // as fontes padrão do PDF (Helvetica) só têm o alfabeto latino básico: travessões viram hífen
    var limpa = function (s) { return String(s).replace(/[–—]/g, '-').replace(/…/g, '...'); };
    var textoOriginal = doc.text;
    doc.text = function (s, x, y, o) { return textoOriginal.call(doc, Array.isArray(s) ? s.map(limpa) : limpa(s), x, y, o); };
    doc.setProperties({ title: 'Estatísticas do Policiamento Rodoviário - CPRv', author: 'CPRv - PMESP', creator: 'Site do CPRv' });
    var W = 297, H = 210, M = 14;
    var n = sel.anos.length, temVar = n >= 2;
    var quem = sel.todos ? 'CPRv' : listaBprv(sel);
    var corAno = function (a) { var i = dados.anos.indexOf(a); return COR_ANO[Math.max(0, i - (dados.anos.length - COR_ANO.length))] || COR_ANO[0]; };
    var cor = function (c, tipo) { if (tipo === 'f') doc.setFillColor(c[0], c[1], c[2]); else if (tipo === 'd') doc.setDrawColor(c[0], c[1], c[2]); else doc.setTextColor(c[0], c[1], c[2]); };
    var fonte = function (estilo, tam) { doc.setFont('helvetica', estilo); doc.setFontSize(tam); };
    var logos = function (x, y, h) {
      var im = opcoes.imagens || {};
      [im.pm, im.rv].forEach(function (img) {
        if (!img) return;
        var w = h * (img.largura / img.altura);
        doc.addImage(img.dados, 'PNG', x, y, w, h);
        x += w + 3;
      });
    };
    var cabecalho = function (titulo, sub) {
      cor(COR.escuro, 'f'); doc.rect(0, 0, W, 20, 'F');
      cor(COR.ouro, 'f'); doc.rect(0, 20, W, 1.2, 'F');
      logos(M, 3, 14);
      fonte('bold', 15); cor(COR.branco); doc.text(titulo, 52, 11);
      if (sub) { fonte('normal', 9); cor(COR.ouroClaro); doc.text(sub, 52, 16.5); }
      fonte('bold', 9); cor(COR.ouro); doc.text('CPRv · Estatísticas', W - M, 12, { align: 'right' });
    };
    var corVar = function (vr) { return vr.desejavel === null ? [180, 140, 0] : vr.desejavel ? COR.verde : COR.vermelho; };
    var textoVar = function (vr) { return (vr.fracao > 0 ? '+' : '') + pct(vr.fracao); };
    var subVariacao = temVar ? ' · variação entre ' + sel.anos[n - 2] + ' e ' + sel.anos[n - 1] : '';

    // gráfico de colunas (um valor por ano), com o valor em cima e o ano embaixo
    var colunas = function (x, y, w, h, ind) {
      var serie = sel.anos.map(function (a) { return { ano: a, v: totalSel(ind, a, sel) }; });
      var maxT = Math.max.apply(null, serie.map(function (s) { return s.v; })) || 1;
      var base = y + h - 8, topo = y + 6, slot = (w - 6) / n, bw = Math.min(22, slot * 0.6);
      cor(COR.linha, 'd'); doc.setLineWidth(0.3); doc.line(x + 3, base, x + w - 3, base);
      serie.forEach(function (s, i) {
        var hh = (base - topo) * (s.v / maxT), cx = x + 3 + slot * i + slot / 2;
        cor(corAno(s.ano), 'f'); if (hh > 0) doc.rect(cx - bw / 2, base - hh, bw, hh, 'F');
        fonte('bold', 8.5); cor(COR.texto); doc.text(valorCurto(ind, s.v), cx, base - hh - 1.8, { align: 'center' });
        fonte('bold', 10); cor(i === n - 1 ? [160, 120, 0] : COR.cinza); doc.text(s.ano, cx, base + 6, { align: 'center' });
      });
    };

    // tabela indicadores × anos (exato: kg com 3 casas; senão toneladas)
    var tabelaIndicadores = function (y, exato) {
      var colInd = 92, colUn = 28, xIni = M;
      var largAno = (W - 2 * M - colInd - colUn - (temVar ? 34 : 0)) / n;
      var alt = sel.indicadores.length > 7 ? 13 : 15;
      cor(COR.escuro, 'f'); doc.rect(xIni, y, W - 2 * M, 10, 'F');
      fonte('bold', 9.5); cor(COR.branco);
      doc.text('Indicador', xIni + 3, y + 6.5); doc.text('Unidade', xIni + colInd + 2, y + 6.5);
      sel.anos.forEach(function (a, i) {
        var xc = xIni + colInd + colUn + largAno * i;
        cor(corAno(a), 'f'); doc.rect(xc + largAno - 22, y + 3.2, 3, 3, 'F');
        cor(COR.branco); doc.text(a, xc + largAno - 3, y + 6.5, { align: 'right' });
      });
      if (temVar) doc.text('Variação', W - M - 3, y + 6.5, { align: 'right' });
      y += 10;
      sel.indicadores.forEach(function (ind, k) {
        if (k % 2) { cor(COR.fundoClaro, 'f'); doc.rect(xIni, y, W - 2 * M, alt, 'F'); }
        cor(COR.linha, 'd'); doc.setLineWidth(0.2); doc.line(xIni, y + alt, W - M, y + alt);
        fonte('bold', 10); cor(COR.texto); doc.text(ind.titulo, xIni + 3, y + alt / 2 + 1.5);
        fonte('normal', 9); cor(COR.cinza);
        doc.text(ind.id === 'drogas' ? (exato ? 'kg' : 'toneladas') : ind.unidade, xIni + colInd + 2, y + alt / 2 + 1.5);
        sel.anos.forEach(function (a, i) {
          var v = totalSel(ind, a, sel);
          fonte(i === n - 1 ? 'bold' : 'normal', 11); cor(COR.texto);
          doc.text(ind.id === 'drogas' ? (exato ? kg(v) : ton(v)) : inteiro(v), xIni + colInd + colUn + largAno * (i + 1) - 3, y + alt / 2 + 1.5, { align: 'right' });
        });
        if (temVar) {
          var vr = variacao(ind, sel.anos, sel);
          fonte('bold', 10.5);
          if (vr) { cor(corVar(vr)); doc.text(textoVar(vr), W - M - 3, y + alt / 2 + 1.5, { align: 'right' }); }
          else { cor(COR.cinza); doc.text('—', W - M - 3, y + alt / 2 + 1.5, { align: 'right' }); }
        }
        y += alt;
      });
      fonte('normal', 8); cor(COR.cinza);
      if (temVar) { doc.text('Variação em verde: desejável (mais apreensões e prisões, menos crimes). Em vermelho: indesejável.', M, y + 7); y += 5; }
      doc.text('Valores: ' + origemValores(sel) + '.', M, y + 7);
    };

    // --- capa
    cor(COR.escuro, 'f'); doc.rect(0, 0, W, H, 'F');
    cor(COR.ouro, 'f'); doc.rect(0, H - 6, W, 6, 'F');
    logos(M + 4, 18, 26);
    fonte('bold', 11); cor(COR.ouro); doc.text('POLÍCIA MILITAR DO ESTADO DE SÃO PAULO', M + 4, 62);
    fonte('bold', 30); cor(COR.branco); doc.text('Estatísticas do', M + 4, 80); doc.text('Policiamento Rodoviário', M + 4, 93);
    cor(COR.ouro, 'f'); doc.rect(M + 4, 99, 60, 1.4, 'F');
    fonte('normal', 13); cor(COR.ouroClaro);
    doc.text(sel.todos ? 'Comando de Policiamento Rodoviário – CPRv' : listaBprv(sel) + ' – Comando de Policiamento Rodoviário', M + 4, 109);
    cor(COR.cartao, 'f'); cor(COR.ouro, 'd'); doc.setLineWidth(0.4);
    doc.roundedRect(M + 4, 120, W - 2 * (M + 4), 58, 3, 3, 'FD');
    fonte('bold', 10); cor(COR.ouro); doc.text('SELEÇÃO DESTE RELATÓRIO', M + 10, 129);
    fonte('normal', 10); cor(COR.branco);
    doc.text('Batalhões: ' + listaBprv(sel), M + 10, 137);
    doc.text('Anos: ' + sel.anos.join(', '), M + 10, 144);
    var nomes = doc.splitTextToSize('Indicadores: ' + sel.indicadores.map(function (i) { return i.titulo; }).join('; ') + '.', W - 2 * (M + 10));
    doc.text(nomes, M + 10, 151);
    fonte('normal', 8.5); cor([190, 195, 200]);
    doc.text('Dados oficiais consolidados até ' + dados.atualizadoEm + ' (anos completos, de 1º de janeiro a 31 de dezembro). Gerado em ' + gerado + '.', M + 10, 168);
    doc.text('Fonte: CPRv – Acompanhamento de Ocorrências Criminais. Drogas em quilogramas (kg) ou toneladas (t); cigarros em maços.', M + 10, 173);

    if (sel.unico) {
      // --- um batalhão só: painel com um cartão por indicador (valor do último ano, variação e evolução)
      doc.addPage();
      cabecalho('Painel - ' + quem, 'Ano' + (n > 1 ? 's' : '') + ': ' + sel.anos.join(', ') + subVariacao);
      var k = sel.indicadores.length;
      var cols = k === 1 ? 1 : k <= 4 ? 2 : 3, rows = Math.ceil(k / cols), gap = 6;
      var areaY = 28, areaH = H - 14 - areaY;
      var cw = (W - 2 * M - gap * (cols - 1)) / cols, ch = (areaH - gap * (rows - 1)) / rows;
      if (n === 1) ch = Math.min(ch, 44); // um ano só: cartão compacto (sem gráfico de evolução)
      var grande = n === 1 ? 30 : Math.max(18, Math.min(34, ch * 0.34));
      sel.indicadores.forEach(function (ind, i) {
        var cx = M + (i % cols) * (cw + gap), cy = areaY + Math.floor(i / cols) * (ch + gap);
        var ult = sel.anos[n - 1], v = totalSel(ind, ult, sel);
        cor(COR.fundoClaro, 'f'); cor(COR.linha, 'd'); doc.setLineWidth(0.3); doc.roundedRect(cx, cy, cw, ch, 2, 2, 'FD');
        cor(COR.ouro, 'f'); doc.rect(cx, cy, cw, 1.4, 'F');
        fonte('bold', 11); cor(COR.texto); doc.text(ind.titulo, cx + 5, cy + 9);
        if (ind.subtitulo) { fonte('normal', 7.5); cor(COR.cinza); doc.text(ind.subtitulo, cx + 5, cy + 13.5); }
        // 3 colunas de cartões e mais de um ano: o gráfico fica à direita do número (não cabe embaixo)
        var lado = cols === 3 && n > 1;
        var yv = cy + 15 + grande * 0.3528 + (ind.subtitulo && lado ? 3 : 0);
        fonte('bold', grande); cor(COR.texto);
        var txt = ind.id === 'drogas' ? ton(v) : inteiro(v);
        doc.text(txt, cx + 5, yv);
        var wv = doc.getTextWidth(txt);
        var un = (ind.id === 'drogas' ? 'toneladas' : ind.unidade) + ' em ' + ult;
        var yl = yv + 6;
        if (lado) { fonte('normal', 8.5); cor(COR.cinza); doc.text(un, cx + 5, yl); yl += 5; }
        else { fonte('normal', 10); cor(COR.cinza); doc.text(un, cx + 7 + wv, yv); }
        if (ind.id === 'drogas') { fonte('normal', 8.5); cor(COR.cinza); doc.text(kg(v) + ' kg', cx + 5, yl); yl += 5; }
        var vr = variacao(ind, sel.anos, sel);
        if (vr) {
          fonte('bold', 10); cor(corVar(vr)); doc.text(textoVar(vr), cx + 5, yl);
          var wr = doc.getTextWidth(textoVar(vr));
          fonte('normal', lado ? 8 : 9); cor(COR.cinza); doc.text((lado ? 'vs. ' : 'em relação a ') + sel.anos[n - 2], cx + 7 + wr, yl);
          yl += 4;
        }
        if (lado) colunas(cx + cw * 0.5, cy + 15, cw * 0.5 - 4, ch - 17, ind);
        else if (n > 1 && cy + ch - 3 - yl >= 22) colunas(cx + 4, yl, cw - 8, cy + ch - 3 - yl, ind);
      });
      // tabela com os valores exatos: logo abaixo dos cartões, se couber; senão, numa página própria
      var fimCartoes = areaY + rows * ch + (rows - 1) * gap;
      var altTabela = 10 + k * (k > 7 ? 13 : 15) + 16;
      if (fimCartoes + 10 + altTabela <= H - 14) tabelaIndicadores(fimCartoes + 10, true);
      else {
        doc.addPage();
        cabecalho('Tabela - ' + quem, 'Valores exatos por ano' + subVariacao);
        tabelaIndicadores(32, true);
      }
    } else {
      // --- vários batalhões (ou todos): resumo + uma página por indicador
      doc.addPage();
      cabecalho('Resumo - ' + (sel.todos ? 'total do CPRv' : 'total dos batalhões selecionados'), 'Batalhões: ' + listaBprv(sel) + subVariacao);
      tabelaIndicadores(32, false);

      sel.indicadores.forEach(function (ind) {
        doc.addPage();
        cabecalho(ind.titulo, (ind.subtitulo ? ind.subtitulo + ' · ' : '') + 'Unidade: ' + (ind.id === 'drogas' ? 'toneladas (tabela em kg)' : ind.unidade) + ' · ' + listaBprv(sel));

        // gráfico 1: total da seleção por ano
        var gx = M, gy = 28, gw = 92, gh = 88;
        cor(COR.fundoClaro, 'f'); cor(COR.linha, 'd'); doc.setLineWidth(0.3); doc.roundedRect(gx, gy, gw, gh, 2, 2, 'FD');
        fonte('bold', 10); cor(COR.texto); doc.text(sel.todos ? 'Total do CPRv por ano' : 'Total dos selecionados por ano', gx + 4, gy + 7);
        colunas(gx + 2, gy + 12, gw - 4, gh - 14, ind);

        // gráfico 2: batalhões marcados (barras agrupadas por ano)
        var bx = M + gw + 6, by = 28, bwid = W - M - bx, bh = 88;
        cor(COR.fundoClaro, 'f'); cor(COR.linha, 'd'); doc.roundedRect(bx, by, bwid, bh, 2, 2, 'FD');
        fonte('bold', 10); cor(COR.texto); doc.text('Por batalhão', bx + 4, by + 7);
        var larguraTitulo = doc.getTextWidth('Por batalhão');
        fonte('normal', 7.5); cor(COR.cinza); doc.text('(valores à direita: ' + sel.anos[n - 1] + ')', bx + 6 + larguraTitulo, by + 7);
        var lx = bx + bwid - 4;
        sel.anos.slice().reverse().forEach(function (a) {
          fonte('normal', 8.5); cor(COR.texto); doc.text(a, lx, by + 7, { align: 'right' });
          lx -= doc.getTextWidth(a) + 1.5; cor(corAno(a), 'f'); doc.rect(lx - 3, by + 4.6, 3, 3, 'F'); lx -= 8;
        });
        var maxB = 1;
        sel.anos.forEach(function (a) { sel.bprv.forEach(function (nb) { var v = ind.valores[a].bprv[nb - 1]; if (v > maxB) maxB = v; }); });
        var linhaH = (bh - 14) / Math.max(sel.bprv.length, 3), rx = bx + 24, rw = bwid - 24 - 26;
        var barH = Math.min(sel.bprv.length <= 3 ? 6 : 3.6, (linhaH - 2.5) / n);
        sel.bprv.forEach(function (nb, pos) {
          var k2 = nb - 1, ry = by + 12 + linhaH * pos;
          cor(COR_BPRV[k2], 'f'); doc.roundedRect(bx + 4, ry + linhaH / 2 - 3, 17, 6, 1, 1, 'F');
          fonte('bold', 8); cor([30, 30, 30]); doc.text(BPRV[k2], bx + 12.5, ry + linhaH / 2 + 1, { align: 'center' });
          var y0 = ry + (linhaH - barH * n) / 2;
          sel.anos.forEach(function (a, i) {
            var v = ind.valores[a].bprv[k2], w = rw * (v / maxB);
            cor(corAno(a), 'f'); if (w > 0) doc.rect(rx, y0 + barH * i, Math.max(w, 0.6), barH - 0.5, 'F');
            if (i === n - 1) { fonte('bold', 8); cor(COR.texto); doc.text(valorCurto(ind, v), bx + bwid - 4, y0 + barH * i + barH - 1, { align: 'right' }); }
          });
        });

        // tabela: batalhões marcados e o total da seleção (valor e % do total da seleção)
        var ty = 124, tx = M, tw = W - 2 * M;
        var cIni = 46, col = (tw - cIni) / (n * 2);
        cor(COR.escuro, 'f'); doc.rect(tx, ty, tw, 8, 'F');
        fonte('bold', 8.5); cor(COR.branco); doc.text('Unidade', tx + 3, ty + 5.4);
        sel.anos.forEach(function (a, i) {
          var x0 = tx + cIni + col * 2 * i;
          doc.text(a + ' (' + unidadeTexto(ind) + ')', x0 + col - 2, ty + 5.4, { align: 'right' });
          doc.text(a + ' (% do total)', x0 + col * 2 - 3, ty + 5.4, { align: 'right' });
        });
        var ly = ty + 8, lh = 7.4;
        var linhasTab = sel.bprv.map(function (nb) { return { rot: BPRV[nb - 1], k: nb - 1 }; });
        linhasTab.push({ rot: nomeTotal(sel), total: true });
        linhasTab.forEach(function (lt, pos) {
          if (lt.total) { cor([255, 244, 204], 'f'); doc.rect(tx, ly, tw, lh, 'F'); }
          else if (pos % 2) { cor(COR.fundoClaro, 'f'); doc.rect(tx, ly, tw, lh, 'F'); }
          cor(COR.linha, 'd'); doc.setLineWidth(0.2); doc.line(tx, ly + lh, tx + tw, ly + lh);
          fonte('bold', 9); cor(COR.texto); doc.text(lt.rot, tx + 3, ly + 5);
          sel.anos.forEach(function (a, i) {
            var tot = totalSel(ind, a, sel), v = lt.total ? tot : ind.valores[a].bprv[lt.k];
            var x0 = tx + cIni + col * 2 * i;
            fonte(lt.total ? 'bold' : 'normal', 9); cor(COR.texto);
            doc.text(valorTexto(ind, v), x0 + col - 2, ly + 5, { align: 'right' });
            cor(COR.cinza); doc.text(tot ? pct(v / tot) : '—', x0 + col * 2 - 3, ly + 5, { align: 'right' });
          });
          ly += lh;
        });
      });
    }

    // rodapé com numeração (exceto capa)
    var total = doc.getNumberOfPages();
    for (var p = 2; p <= total; p++) {
      doc.setPage(p);
      cor(COR.linha, 'd'); doc.setLineWidth(0.3); doc.line(M, H - 11, W - M, H - 11);
      fonte('normal', 7.5); cor(COR.cinza);
      doc.text('Fonte: CPRv – Acompanhamento de Ocorrências Criminais · Dados até ' + dados.atualizadoEm + ' · Gerado em ' + gerado, M, H - 6.5);
      doc.text('Página ' + p + ' de ' + total, W - M, H - 6.5, { align: 'right' });
    }
    return doc;
  };

  var api = { construirXLSX: construirXLSX, construirPDF: construirPDF, nomeArquivo: nomeArquivo };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  global.EstatExport = api;

  // ---------------------------------------------------------------- ligação com a página
  if (typeof document === 'undefined') return;
  var iniciar = function () {
    var fonteDados = document.getElementById('estat-dados');
    var botoes = Array.prototype.slice.call(document.querySelectorAll('[data-estat-exportar]'));
    var aviso = document.querySelector('[data-estat-aviso]');
    if (!fonteDados || !botoes.length) return;
    var dados = JSON.parse(fonteDados.textContent);
    var avisar = function (t) { if (aviso) aviso.textContent = t; };

    var baixar = function (conteudo, tipo, nome) {
      var url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
      var a = document.createElement('a');
      a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    };
    var carregarJsPDF = function () {
      if (global.jspdf && global.jspdf.jsPDF) return Promise.resolve(global.jspdf.jsPDF);
      return new Promise(function (ok, erro) {
        var s = document.createElement('script');
        s.src = BASE + '/vendor/jspdf.umd.min.js';
        s.onload = function () { global.jspdf && global.jspdf.jsPDF ? ok(global.jspdf.jsPDF) : erro(new Error('jsPDF')); };
        s.onerror = erro;
        document.head.appendChild(s);
      });
    };
    // brasões em PNG para o PDF (o jsPDF não lê WebP)
    var imagemPNG = function (src) {
      return new Promise(function (ok) {
        var img = new Image();
        img.onload = function () {
          try {
            var c = document.createElement('canvas');
            c.width = img.naturalWidth; c.height = img.naturalHeight;
            c.getContext('2d').drawImage(img, 0, 0);
            ok({ dados: c.toDataURL('image/png'), largura: img.naturalWidth, altura: img.naturalHeight });
          } catch (e) { ok(null); }
        };
        img.onerror = function () { ok(null); };
        img.src = src;
      });
    };

    botoes.forEach(function (b) {
      b.addEventListener('click', function () {
        var sel = global.estatSelecao ? global.estatSelecao() : null;
        if (!sel || !sel.indicadores.length || !sel.anos.length || (sel.bprv && !sel.bprv.length)) { avisar('Marque pelo menos um indicador, um ano e um batalhão.'); return; }
        var tipo = b.getAttribute('data-estat-exportar');
        botoes.forEach(function (x) { x.disabled = true; });
        avisar(tipo === 'pdf' ? 'Gerando o PDF…' : 'Gerando a planilha…');
        var fim = function (msg) { botoes.forEach(function (x) { x.disabled = false; }); avisar(msg); };
        try {
          if (tipo === 'xlsx') {
            baixar(construirXLSX(dados, sel), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', nomeArquivo(sel, 'xlsx'));
            fim('Planilha baixada.');
            return;
          }
          Promise.all([carregarJsPDF(), imagemPNG(BASE + '/img/logo-pmesp.webp'), imagemPNG(BASE + '/img/brasao-rodoviario-240.webp')])
            .then(function (r) {
              var doc = construirPDF(r[0], dados, sel, { imagens: { pm: r[1], rv: r[2] } });
              doc.save(nomeArquivo(sel, 'pdf'));
              fim('PDF baixado.');
            })
            .catch(function () { fim('Não foi possível gerar o PDF. Tente novamente.'); });
        } catch (e) {
          fim('Não foi possível gerar o arquivo. Tente novamente.');
        }
      });
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})(typeof window !== 'undefined' ? window : this);
