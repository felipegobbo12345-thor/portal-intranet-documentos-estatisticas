// Acervo herdado do site antigo do CPRv (gerado por: npm run acervo).
import documentosJson from './acervo/documentos.json';
import fotosJson from './acervo/fotos.json';
import boletinsResumoJson from './acervo/boletins-resumo.json';

export interface Documento {
  grupo: 'normas' | 'legislacao' | 'manuais' | 'academicos' | 'outros';
  tipo: string;
  orgao: string;
  numero: string;
  ano: string;
  titulo: string;
  url: string;
  kb: number;
  autor?: string;
  curso?: string;
}

export interface Foto { g: string; p: string; w: number; h: number; pw: number; ph: number; legenda: string }
export interface Album { id: string; titulo: string; categoria: 'calendarios' | 'fotos'; ano: string; fotos: Foto[] }

export const documentos = documentosJson as Documento[];
export const albuns = fotosJson as Album[];
export const boletinsPorAno = boletinsResumoJson as Record<string, number>;
export const totalBoletins = Object.values(boletinsPorAno).reduce((s, n) => s + n, 0);

export const rotuloTipo: Record<string, string> = {
  'notas-de-instrucao': 'Notas de Instrução',
  'normas-de-servico': 'Normas de Serviço',
  'notas-de-servico': 'Notas de Serviço',
  'ordens-de-servico': 'Ordens de Serviço',
  'processos-operacionais': 'Processos Operacionais',
  resolucoes: 'Resoluções do CONTRAN',
  deliberacoes: 'Deliberações do CONTRAN',
  portarias: 'Portarias',
  leis: 'Leis e Decretos',
  decretos: 'Leis e Decretos',
};

export const siglaTipo: Record<string, string> = {
  'notas-de-instrucao': 'NI',
  'normas-de-servico': 'NS',
  'notas-de-servico': 'Nota de Serviço',
  'ordens-de-servico': 'OSv',
  resolucoes: 'Resolução',
  deliberacoes: 'Deliberação',
  portarias: 'Portaria',
  leis: 'Lei',
};

/** Agrupa documentos por tipo, na ordem dada. */
export function porTipo(lista: Documento[], ordem: string[]) {
  return ordem
    .map((t) => ({ tipo: t, rotulo: rotuloTipo[t] ?? t, itens: lista.filter((d) => d.tipo === t || (t === 'leis' && d.tipo === 'decretos')) }))
    .filter((g) => g.itens.length);
}

export const tamanho = (kb: number) => (kb >= 1024 ? `${(kb / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB` : `${kb} KB`);

/** Texto de busca sem acentos (o mesmo tratamento é feito no navegador). */
export const textoBusca = (...partes: string[]) =>
  partes.join(' ').normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase();
