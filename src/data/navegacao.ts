// Itens do menu principal. Para adicionar/remover páginas do menu, edite esta lista.
export interface ItemMenu {
  rotulo: string;
  href: string;
  /** Submenu que abre ao passar o mouse (ou ao focar com o teclado). */
  filhos?: ItemMenu[];
}

export const navegacao: ItemMenu[] = [
  { rotulo: 'Início', href: '/' },
  { rotulo: 'Histórico', href: '/historico/' },
  { rotulo: 'Comandantes', href: '/comandantes/' },
  { rotulo: 'TOR', href: '/tor/' },
  { rotulo: 'Galeria', href: '/galeria/' },
  { rotulo: 'Redes Sociais', href: '/redes-sociais/' },
  { rotulo: 'Mapa', href: '/#mapa' },
  { rotulo: 'Contato', href: '/contato/' },
  // por último, no canto do menu (pedido do CPRv)
  {
    rotulo: 'Documentos',
    href: '/documentos/',
    filhos: [
      { rotulo: 'Secretaria', href: '/documentos/secretaria/' },
      { rotulo: 'P3', href: '/documentos/p3/' },
    ],
  },
];
