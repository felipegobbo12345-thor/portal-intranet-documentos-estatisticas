// Redes sociais oficiais. Preencha `url` com o endereço oficial (https://...).
// Enquanto `url` estiver vazio, o card aparece como "em breve" e sem link.
export interface RedeSocial {
  nome: string;
  usuario: string;
  url: string;
}

export const redes: RedeSocial[] = [
  { nome: 'Instagram', usuario: '[A DEFINIR]', url: '' },
  { nome: 'Facebook', usuario: '[A DEFINIR]', url: '' },
  { nome: 'X (Twitter)', usuario: '[A DEFINIR]', url: '' },
  { nome: 'YouTube', usuario: '[A DEFINIR]', url: '' },
];
