// Endereços e telefones das unidades do Policiamento Rodoviário (página Contato).
// Fonte (a pedido do CPRv): o mesmo cadastro de unidades usado no Mapa do site
// (fontes-mapa/dados/unidades_cprv.json) — endereço, telefone e localização de cada sede.
// ESPRv: não consta do cadastro; endereço e telefone do Gabinete de Treinamento do CPRv
// encontrados em fontes públicas (a confirmar pelo CPRv). Instagram: @escoladopoliciamentorodoviario.
//
// Instagram: perfis oficiais informados pelo CPRv (campo `instagram` de cada unidade).

import unidades from '../../fontes-mapa/dados/unidades_cprv.json';

export interface Contato {
  nome: string;
  sigla: string;
  endereco: string;
  cidade: string;
  telefones: string[];
  lat?: number;
  lon?: number;
  instagram?: string;
  nota?: string;
  /** foto 16:9 (960x540) em public/img/unidades */
  foto?: string;
  fotoAlt?: string;
  /** crédito exigido pela licença da foto (quando houver) */
  credito?: string;
}

const tels = (t?: string) => String(t || '').split('/').map((x) => x.trim()).filter(Boolean);
const doMapa = (bprv: number | null) => {
  const u = unidades.batalhoes.find((b) => (bprv == null ? b.bprv == null : b.bprv === bprv));
  if (!u) throw new Error('unidade não encontrada no cadastro do mapa: ' + bprv);
  return { endereco: u.endereco, cidade: `${u.municipio}/SP`, telefones: tels(u.telefone), lat: u.lat, lon: u.lon };
};

// CPRv e Escola de Policiamento Rodoviário
export const cprv: Contato[] = [
  {
    nome: 'Comando de Policiamento Rodoviário',
    sigla: 'CPRv',
    ...doMapa(null),
    instagram: 'https://www.instagram.com/policiamentorodoviariopmesp/',
    foto: '/img/unidades/cprv.webp',
    fotoAlt: 'Fachada do prédio da Polícia Rodoviária ao entardecer, com o letreiro Polícia Rodoviária 190',
  },
  {
    nome: 'Escola de Policiamento Rodoviário',
    sigla: 'ESPRv',
    endereco: 'Avenida Embaixador Macedo Soares, 12.899',
    cidade: 'São Paulo/SP',
    telefones: ['(11) 3833-5000'],
    instagram: 'https://www.instagram.com/escoladopoliciamentorodoviario/',
    foto: '/img/unidades/esprv.webp',
    fotoAlt: 'Foto de turma com dezenas de policiais rodoviários fardados enfileirados diante de pinheiros',
  },
];

// Instagram oficial de cada batalhão (informado pelo CPRv)
const INSTA: Record<number, string> = { 1: 'primeiro', 2: 'segundo', 3: 'terceiro', 4: 'quarto', 5: 'quinto', 6: 'sexto' };

const bprv = (numero: number, extra: Partial<Contato>) => ({
  numero,
  nome: `${numero}º Batalhão de Polícia Rodoviária`,
  sigla: `${numero}º BPRv`,
  ...doMapa(numero),
  instagram: `https://www.instagram.com/${INSTA[numero]}bprvpmesp/`,
  ...extra,
});

export const batalhoes: (Contato & { numero: number })[] = [
  bprv(1, { foto: '/img/unidades/bprv-1.webp', fotoAlt: 'Viadutos da Rodovia dos Imigrantes na Serra do Mar, no Sistema Anchieta–Imigrantes' }),
  bprv(2, { foto: '/img/unidades/bprv-2.webp', fotoAlt: 'Novas viaturas da Polícia Rodoviária enfileiradas em Marília', credito: 'Foto: Daniel Guimarães (CC BY 2.0)' }),
  bprv(3, { foto: '/img/unidades/bprv-3.webp', fotoAlt: 'Rodovia Washington Luís em Mirassol, no Noroeste paulista' }),
  bprv(4, { foto: '/img/unidades/bprv-4.webp', fotoAlt: 'Viaturas Hilux do TOR estacionadas na sede em Jundiaí, com o símbolo da águia na parede', credito: 'Foto: Lmportella (CC BY-SA 4.0)' }),
  bprv(5, { foto: '/img/unidades/bprv-5.webp', fotoAlt: 'Policial rodoviário em operação na Rodovia Raposo Tavares, ao lado da viatura', credito: 'Foto: Governo do Estado de São Paulo (CC BY 2.0)' }),
  bprv(6, { foto: '/img/unidades/bprv-6.webp', fotoAlt: 'Rodovia Ayrton Senna em trecho de serra, área do 6º BPRv', nota: 'Telefone da Base Operacional 021/3, no mesmo local.' }),
];

const numeroCia = (c: string) => Number((/\d+/.exec(c) || ['0'])[0]);
export const companhiasDe = (n: number) =>
  unidades.companhias
    .filter((c) => c.bprv === n)
    .sort((a, b) => numeroCia(a.cia) - numeroCia(b.cia))
    .map((c) => ({
      nome: `${numeroCia(c.cia)}ª Cia`,
      cidade: c.municipio,
      endereco: c.endereco,
      telefones: tels(c.telefone),
      lat: c.lat,
      lon: c.lon,
    }));

export const soNumeros = (t: string) => t.replace(/\D/g, '');
export const rota = (lat?: number, lon?: number) =>
  lat != null && lon != null ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}` : '';
export const rotaEndereco = (endereco: string, cidade: string) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(endereco + ', ' + cidade)}`;

/** @usuario a partir do endereço do Instagram */
export const usuarioInsta = (url?: string) => (url ? '@' + url.replace(/\/+$/, '').split('/').pop() : '');
