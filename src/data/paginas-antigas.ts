// Páginas trazidas do site antigo (WordPress): só as duas medalhas. Geradas por: npm run paginas-antigas
// O HTML de cada página já vem limpo pelo script (só elementos simples, sem estilos nem scripts).
import dados from './paginas-antigas.json';

export interface Midia { url: string; w: number; h: number }
export interface PaginaAntiga {
  secao: 'institucional';
  grupo: string;
  slug: string;
  titulo: string;
  resumo: string;
  capa: Midia | null;
  atualizadoEm: string;
  html: string;
}

export const paginasAntigas = dados.paginas as PaginaAntiga[];

export const secoes = {
  // (a chave continua "institucional" por causa dos dados; as páginas agora ficam em Redes Sociais)
  institucional: {
    titulo: 'Honrarias',
    href: '/redes-sociais/',
    descricao: 'Medalhas do Policiamento Rodoviário.',
    grupos: ['Honrarias'],
  },
} as const;

export const paginasDa = (secao: PaginaAntiga['secao']) => paginasAntigas.filter((p) => p.secao === secao);

/** "PEDESTRES" → "Pedestres" (alguns títulos antigos vieram em caixa alta); siglas ficam como são */
const SIGLAS: Record<string, string> = { pm: 'PM', cprv: 'CPRv', bprv: 'BPRv', tor: 'TOR', der: 'DER' };
export const tituloBonito = (t: string) =>
  t === t.toUpperCase()
    ? t
        .toLowerCase()
        .split(' ')
        .map((p, i) => SIGLAS[p] ?? (i > 0 && ['da', 'de', 'do', 'das', 'dos', 'e'].includes(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
        .join(' ')
    : t;
