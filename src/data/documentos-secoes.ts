// Seções de Documentos, separadas por setor (menu Documentos → Secretaria / P3).
// Para criar outro setor depois: acrescente aqui, crie a página em src/pages/documentos/ e o item em navegacao.ts.
import { documentos, totalBoletins, boletinsPorAno } from './acervo';

export interface SecaoDocumento {
  href: string;
  titulo: string;
  texto: string;
  qtd?: number;
  /** precisa de login (mostra um cadeado no cartão) */
  restrito?: boolean;
}
export interface Setor {
  id: string;
  nome: string;
  href: string;
  descricao: string;
  secoes: SecaoDocumento[];
}

const n = (g: string) => documentos.filter((d) => d.grupo === g).length;
const anosBol = Object.keys(boletinsPorAno).sort();

export const setores: Setor[] = [
  {
    id: 'secretaria',
    nome: 'Secretaria',
    href: '/documentos/secretaria/',
    descricao: 'Boletins Internos do CPRv e Boletins Internos Reservados.',
    secoes: [
      {
        href: '/documentos/boletins/',
        titulo: 'Boletins Internos',
        texto: anosBol.length ? `Boletins Internos do CPRv de ${anosBol[0]} a ${anosBol[anosBol.length - 1]}, por ano e número.` : 'Boletins Internos do CPRv.',
        qtd: totalBoletins,
      },
      {
        href: '/documentos/secretaria/reservados/',
        titulo: 'Boletins Internos Reservados',
        texto: 'Conteúdo confidencial. Só abre para quem entrar com usuário e senha e tiver autorização do administrador.',
        restrito: true,
      },
    ],
  },
  {
    id: 'p3',
    nome: 'P3',
    href: '/documentos/p3/',
    descricao: 'Estatísticas, normas internas do CPRv, legislação de trânsito e trabalhos acadêmicos.',
    secoes: [
      {
        href: '/estatisticas/',
        titulo: 'Estatísticas',
        texto: 'Indicadores do policiamento rodoviário. Só abre para quem entrar com usuário e senha e tiver autorização do administrador.',
        restrito: true,
      },
      { href: '/documentos/normas/', titulo: 'Normas internas do CPRv', texto: 'Notas de Instrução, Normas de Serviço, Ordens de Serviço e Processos Operacionais.', qtd: n('normas') },
      { href: '/documentos/legislacao/', titulo: 'Legislação de trânsito', texto: 'Resoluções e deliberações do CONTRAN e portarias do DER, DETRAN e DENATRAN.', qtd: n('legislacao') },
      { href: '/documentos/trabalhos/', titulo: 'Trabalhos acadêmicos', texto: 'Monografias, dissertações e teses de oficiais sobre o policiamento rodoviário.', qtd: n('academicos') },
    ],
  },
];

export const setor = (id: string) => setores.find((s) => s.id === id)!;
