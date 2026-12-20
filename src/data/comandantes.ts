// Galeria de Comandantes do Policiamento Rodoviário.
// Fotos e ordem vêm da galeria "Eternos Comandantes" do site antigo do CPRv (do mais antigo ao mais recente).
// Os períodos só estão preenchidos onde há fonte (site antigo / nome do arquivo); os demais serão completados.
// Fotos em public/img/comandantes/ (geradas por: npm run acervo).
export interface Comandante {
  posto: string;
  nome: string;
  periodo?: string;
  foto?: string;
  observacao?: string;
}

const f = (arquivo: string) => `/img/comandantes/${arquivo}.webp`;

export const comandantes: Comandante[] = [
  { posto: 'Cel PM', nome: 'José de Pina Figueiredo', foto: f('jose-de-pina-figueiredo'), observacao: 'Idealizador do Policiamento Rodoviário (1948)' },
  { posto: 'Cel PM', nome: 'Agenor Grohmamm', foto: f('agenor-grohmamm') },
  { posto: 'Cel PM', nome: 'Alfredo Costa Junior', foto: f('alfredo-costa-junior') },
  { posto: 'Cel PM', nome: 'Lafaiete Moreira Freire', periodo: '05/12/1950 a 13/12/1952', foto: f('lafaiete-moreira-freire') },
  { posto: 'Cel PM', nome: 'Plinio Rolim de Moura', foto: f('plinio-rolim-de-moura') },
  { posto: 'Cel PM', nome: 'Brasilino Antunes Proenca', foto: f('brasilino-antunes-proenca') },
  { posto: 'Cel PM', nome: 'Raul Lanzelloti', periodo: '17/05/1957 a 18/12/1959', foto: f('raul-lanzelloti') },
  { posto: 'Cel PM', nome: 'Carlos Domingues G. Ambrogi', foto: f('carlos-domingues-g-ambrogi') },
  { posto: 'Cel PM', nome: 'Lelis Ferraz Viana', foto: f('lelis-ferraz-viana') },
  { posto: 'Cel PM', nome: 'Frany Bernadino Ribeiro', foto: f('frany-bernadino-ribeiro') },
  { posto: 'Cel PM', nome: 'Juventino Borges', foto: f('juventino-borges') },
  { posto: 'Cel PM', nome: 'Adauto Fernandes de Andrade', foto: f('adauto-fernandes-de-andrade') },
  { posto: 'Cel PM', nome: 'Sebastião Rufino Freire', foto: f('sebastiao-rufino-freire') },
  { posto: 'Cel PM', nome: 'Orlando Secco', foto: f('orlando-secco') },
  { posto: 'Cel PM', nome: 'Antonio Silva', foto: f('antonio-silva') },
  { posto: 'Cel PM', nome: 'Jalmar de Carvalho Costa', foto: f('jalmar-de-carvalho-costa') },
  { posto: 'Cel PM', nome: 'Milton de Almeida Pupo', foto: f('milton-de-almeida-pupo') },
  { posto: 'Cel PM', nome: 'Abel Raposo de Farias', foto: f('abel-raposo-de-farias') },
  { posto: 'Cel PM', nome: 'Clodomiro José Paschoal', foto: f('clodomiro-jose-paschoal') },
  { posto: 'Cel PM', nome: 'João Pessoa do Nascimento', foto: f('joao-pessoa-do-nascimento') },
  { posto: 'Cel PM', nome: 'Antonio Ary Torres', foto: f('antonio-ary-torres') },
  { posto: 'Cel PM', nome: 'José Guersi', foto: f('jose-guersi') },
  { posto: 'Cel PM', nome: 'Miguel Setimo Giannoni', foto: f('miguel-setimo-giannoni') },
  { posto: 'Cel PM', nome: 'Walter Aparecido Benvenuti', foto: f('walter-aparecido-benvenuti') },
  { posto: 'Cel PM', nome: 'Emygdio Garibe', foto: f('emygdio-garibe') },
  { posto: 'Cel PM', nome: 'Ralph Rosário Solimeo', foto: f('ralph-rosario-solimeo'), observacao: 'Criou o TOR em 1987' },
  { posto: 'Cel PM', nome: 'Alberto Nogueira Schiavetti', foto: f('alberto-nogueira-schiavetti') },
  { posto: 'Cel PM', nome: 'André Boicenco Neto', foto: f('andre-boicenco-neto') },
  { posto: 'Cel PM', nome: 'Máximo M. dos Santos França Filho', foto: f('maximo-m-dos-santos-franca-filho') },
  { posto: 'Cel PM', nome: 'Avivaldi Nogueira Júnior', foto: f('avivaldi-nogueira-junior') },
  { posto: 'Cel PM', nome: 'Gerson dos Santos Rezende', foto: f('gerson-dos-santos-rezende') },
  { posto: 'Cel PM', nome: 'Romeu Takami Mizutani', foto: f('romeu-takami-mizutani') },
  { posto: 'Cel PM', nome: 'João Roberto do Nascimento', foto: f('joao-roberto-do-nascimento') },
  { posto: 'Cel PM', nome: 'Roberto Antônio Diniz', periodo: '31/01/2006 a 17/12/2006', foto: f('roberto-antonio-diniz') },
  { posto: 'Cel PM', nome: 'Daniel Barbosa Rodrigueiro', foto: f('daniel-barbosa-rodrigueiro') },
  { posto: 'Cel PM', nome: 'Eliziario Ferreira Barbosa', foto: f('eliziario-ferreira-barbosa') },
  { posto: 'Cel PM', nome: 'Jean Charles Oliveira Diniz Serbeto', periodo: '24/05/2010 a 12/02/2012', foto: f('jean-charles-oliveira') },
  { posto: 'Cel PM', nome: 'Hélio Zerza Filho', foto: f('helio-zerza-filho') },
  { posto: 'Cel PM', nome: 'Lourival da Silva Júnior', foto: f('lourival') },
  { posto: 'Cel PM', nome: 'Mauro Cézar dos Santos Ricciarelli', foto: f('mauro-cezar-dos-santos-ricciarelli') },
  { posto: 'Cel PM', nome: 'Luis Henrique Di Jacintho Santos', foto: f('luis-henrique-di-jacintho-santos') },
];
