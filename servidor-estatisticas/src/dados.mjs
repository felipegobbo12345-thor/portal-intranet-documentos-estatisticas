// Números das estatísticas e filtro pelo que cada pessoa pode ver.
// Fonte: dados/estatisticas.json (mesmo formato de src/data/estatisticas.json do site). Recarrega sozinho quando o arquivo muda.
// Os números NÃO ficam mais dentro da página: a página pede à API (/api/estatisticas), que entrega só o permitido.
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ARQUIVO = process.env.DADOS_ESTATISTICAS || fileURLToPath(new URL('../dados/estatisticas.json', import.meta.url));
let cache = null, versao = 0;

function validar(d) {
  if (!Array.isArray(d.anos) || !Array.isArray(d.unidades) || d.unidades.length !== 6 || !Array.isArray(d.indicadores)) {
    throw new Error('estatisticas.json: formato inválido');
  }
  for (const ind of d.indicadores) {
    for (const a of d.anos) {
      const v = ind.valores?.[a];
      if (!v || !Array.isArray(v.bprv) || v.bprv.length !== 6) throw new Error(`estatisticas.json: faltam valores de "${ind.id}" em ${a}`);
      const soma = v.bprv.reduce((x, y) => x + y, 0);
      if (Math.abs(soma - v.cprv) > 0.0005) throw new Error(`estatisticas.json: soma dos batalhões diferente do total CPRv em "${ind.titulo}" (${a})`);
    }
  }
  return d;
}

export function dados() {
  const m = statSync(ARQUIVO).mtimeMs;
  if (!cache || m !== versao) { cache = validar(JSON.parse(readFileSync(ARQUIVO, 'utf8'))); versao = m; }
  return cache;
}

// opções para a tela de permissões do administrador
export function opcoes() {
  const d = dados();
  return {
    bprv: d.unidades.map((sigla, i) => ({ n: i + 1, sigla })),
    indicadores: d.indicadores.map((i) => ({ id: i.id, titulo: i.titulo })),
    anos: d.anos.slice(),
  };
}

// confere uma lista vinda da tela: null = tudo; senão só valores conhecidos, sem repetição
export function limparPermissoes(p) {
  const o = opcoes();
  const lista = (v, validos, conv) => {
    if (v === null || v === undefined) return null;
    if (!Array.isArray(v)) throw new Error('lista');
    return [...new Set(v.map(conv))].filter((x) => validos.includes(x));
  };
  return {
    bprv: lista(p?.bprv, o.bprv.map((b) => b.n), Number),
    indicadores: lista(p?.indicadores, o.indicadores.map((i) => i.id), String),
    anos: lista(p?.anos, o.anos, String),
  };
}

// Entrega só o permitido. Batalhões fora da permissão viram 0 e o "total" passa a ser a soma dos permitidos
// (o total geral do CPRv só aparece para quem vê os 6 batalhões).
export function filtrar(perm) {
  const d = dados();
  const ok = (lista, v) => lista === null || lista === undefined || lista.includes(v);
  const bprv = [1, 2, 3, 4, 5, 6].filter((n) => ok(perm.bprv, n));
  const anos = d.anos.filter((a) => ok(perm.anos, a));
  const todos = bprv.length === 6;
  const indicadores = d.indicadores.filter((i) => ok(perm.indicadores, i.id)).map((ind) => ({
    ...ind,
    valores: Object.fromEntries(anos.map((a) => {
      const v = ind.valores[a];
      const lista = v.bprv.map((x, k) => (bprv.includes(k + 1) ? x : 0));
      const soma = Math.round(lista.reduce((x, y) => x + y, 0) * 1000) / 1000;
      return [a, { bprv: lista, cprv: todos ? v.cprv : soma }];
    })),
  }));
  return { atualizadoEm: d.atualizadoEm, anos, unidades: d.unidades, indicadores, bprvPermitidos: bprv, todosBatalhoes: todos };
}
