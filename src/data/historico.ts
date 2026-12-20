// Histórico da Polícia Militar Rodoviária, do CPRv e dos batalhões.
// Fontes (lista completa em `fontes`, mostrada no fim da página):
//  - Press Release nº CPRv-002/05/14, de 10/01/2014 (fontes-historico/AniversarioPolRodov.pdf) — só a parte histórica;
//  - texto "História do batalhão" enviado pelo CPRv em 12/11/2026;
//  - notícia oficial da PMESP "Aniversário de criação do Policiamento Rodoviário" (2017);
//  - decretos estaduais na Assembleia Legislativa (7.289/1975, 8.684/1976, 13.167/1979, 49.248/2004,
//    53.733/2008, 65.096/2020) e Lei nº 16.075/2015;
//  - Agência Brasil (2025), sobre Carlos Miranda e "O Vigilante Rodoviário";
//  - sedes atuais: cadastro de unidades do mapa (fontes-mapa/dados/unidades_cprv.json).
// Fotos (a página não mostra créditos, a pedido do CPRv):
//  - Via Anchieta: Werner Haberkorn / Fotolabor — Acervo do Museu Paulista da USP, domínio público (Wikimedia Commons);
//  - Rodovia dos Imigrantes: "Rodovia dos Imigrantes 1.jpg", domínio público (Wikimedia Commons);
//  - demais: acervo do Policiamento Rodoviário, enviadas pelo CPRv (fontes-historico/fotos-enviadas) e do
//    Press Release CPRv-002/05/14 (fontes-historico/press-release-2014);
//  - rodovias (Wikimedia Commons): FEB em Nápoles e Rodovia Ayrton Senna (domínio público); Marechal Rondon
//    (CC BY 4.0, Lugares Assim com Julia), Bandeirantes/Jundiaí (CC BY-SA 3.0, Paulo Humberto) e Castello Branco
//    (CC BY 2.0, Ilton Alberto Junior) — estas três exigem crédito, que está na legenda.

export interface Foto {
  src: string;
  largura: number;
  altura: number;
  alt: string;
  legenda: string;
}

export interface Marco {
  ano: string;
  data?: string;
  titulo: string;
  texto: string;
  foto?: Foto;
}

export interface Era {
  id: string;
  periodo: string;
  titulo: string;
  marcos: Marco[];
}

export const fotoAnchietaSerra: Foto = {
  src: '/img/historico/via-anchieta-serra.webp',
  largura: 1200,
  altura: 741,
  alt: 'Fotografia antiga em preto e branco da Via Anchieta descendo a Serra do Mar em curvas e viadutos',
  legenda: 'Via Anchieta, a rodovia onde o policiamento rodoviário paulista começou.',
};

export const eras: Era[] = [
  {
    id: 'era-origens',
    periodo: '1948 – 1974',
    titulo: 'As origens',
    marcos: [
      {
        ano: '1948',
        data: '10 de janeiro',
        titulo: 'Grupo Especial de Polícia Rodoviária',
        texto:
          'O Decreto Estadual nº 17.868, do Governador Ademar Pereira de Barros, criou o Grupo Especial de Polícia Rodoviária: sessenta homens, ex-combatentes da Força Expedicionária Brasileira, sob o comando do 1º Tenente José de Pina Figueiredo, da então Força Pública. A missão era patrulhar a recém-inaugurada Rodovia Anchieta (SP-150).',
        foto: {
          src: '/img/historico/feb-napoles.webp',
          largura: 842,
          altura: 586,
          alt: 'Fotografia em preto e branco de militares da Força Expedicionária Brasileira fardados, reunidos numa sala',
          legenda: 'Militares da Força Expedicionária Brasileira (FEB). Os 60 homens do primeiro grupo da Polícia Rodoviária eram ex-combatentes da FEB, que lutou na Itália na Segunda Guerra Mundial.',
        },
      },
      {
        ano: '1961',
        titulo: 'O Vigilante Rodoviário',
        texto:
          'A TV Tupi exibiu a série “O Vigilante Rodoviário”, em que o Inspetor Carlos, vivido por Carlos Miranda, patrulhava as estradas com o cão pastor-alemão Lobo, de motocicleta ou de Simca Chambord. A série marcou gerações; depois dela, Carlos Miranda seguiu carreira na Polícia Militar e chegou a Tenente-Coronel.',
        foto: {
          src: '/img/historico/patrulheiro-com-cao.webp',
          largura: 240,
          altura: 254,
          alt: 'Fotografia antiga em preto e branco de um patrulheiro rodoviário de jaqueta de couro e quepe ao lado de um cão pastor-alemão',
          legenda: 'O patrulheiro rodoviário e seu cão pastor-alemão: a dupla que ficou famosa com a série “O Vigilante Rodoviário”.',
        },
      },
      {
        ano: '1962',
        titulo: 'Corpo de Policiamento Rodoviário',
        texto:
          'Os integrantes do Grupo passaram a fazer parte da Polícia Militar do Estado de São Paulo — então Milícia Paulista —, sob a denominação de Corpo de Policiamento Rodoviário.',
        foto: {
          src: '/img/historico/via-anchieta-estrada.webp',
          largura: 1200,
          altura: 835,
          alt: 'Fotografia antiga em preto e branco da Via Anchieta cortando as montanhas da Serra do Mar',
          legenda: 'A Via Anchieta, primeira rodovia patrulhada, continuou sendo a área central do Corpo de Policiamento Rodoviário.',
        },
      },
      {
        ano: '1971',
        titulo: '39º Batalhão de Polícia Militar',
        texto: 'A unidade passou a chamar-se 39º Batalhão de Polícia Militar.',
        foto: {
          src: '/img/historico/via-anchieta-panorama.webp',
          largura: 1200,
          altura: 875,
          alt: 'Fotografia antiga em preto e branco da Via Anchieta com viaduto e túnel na Serra do Mar',
          legenda: 'Viaduto e túnel da Via Anchieta na Serra do Mar, o trecho mais desafiador do policiamento nas primeiras décadas.',
        },
      },
      {
        ano: '1973',
        titulo: 'Batalhão de Policiamento Rodoviário',
        texto: 'A denominação voltou a refletir a função especial da unidade: Batalhão de Policiamento Rodoviário.',
        foto: {
          src: '/img/historico/opala-policia-militar-rodoviaria.webp',
          largura: 800,
          altura: 576,
          alt: 'Quatro policiais rodoviários de farda cáqui ao lado de um Opala amarelo e preto com a inscrição Polícia Militar Rodoviária e B.P. Rodoviária',
          legenda: 'Viatura Opala com a inscrição “B.P. Rodoviária”, do tempo do Batalhão de Policiamento Rodoviário, e policiais com a farda cáqui da época.',
        },
      },
      {
        ano: '1974',
        titulo: 'Novas motocicletas',
        texto: 'A Polícia Rodoviária recebeu novas motocicletas para o patrulhamento das rodovias.',
        foto: {
          src: '/img/historico/novas-motos-1974.webp',
          largura: 1000,
          altura: 752,
          alt: 'Fotografia de jornal em preto e branco de um policial rodoviário de capacete e óculos montado em uma motocicleta',
          legenda: 'Policial rodoviário com uma das novas motocicletas entregues em 1974 (recorte de jornal da época).',
        },
      },
    ],
  },
  {
    id: 'era-batalhoes',
    periodo: '1975 – 1979',
    titulo: 'Os batalhões e o Comando',
    marcos: [
      {
        ano: '1975',
        data: '15 de dezembro',
        titulo: '1º Batalhão de Polícia Rodoviária',
        texto:
          'Pelo Decreto nº 7.289, a unidade passou a ser o 1º Batalhão de Polícia Rodoviária (1º BPRv), sediado na Capital, com jurisdição sobre todo o território estadual.',
        foto: {
          src: '/img/historico/rodovia-imigrantes.webp',
          largura: 1200,
          altura: 900,
          alt: 'Viadutos da Rodovia dos Imigrantes atravessando a mata da Serra do Mar',
          legenda: 'Rodovia dos Imigrantes, inaugurada em 1976 e policiada desde então pelo 1º BPRv junto com a Via Anchieta.',
        },
      },
      {
        ano: '1977',
        data: '7 de agosto',
        titulo: 'Nasce o 2º BPRv',
        texto:
          'Previsto pelo Decreto nº 8.684, de 30 de setembro de 1976, com sede em Bauru, o 2º BPRv foi desmembrado do 1º BPRv. O Estado passou a ter duas áreas: o 1º BPRv com a Grande São Paulo, o Litoral, o Vale do Paraíba, Sorocaba e Campinas; o 2º BPRv com as regiões de Ribeirão Preto, Bauru, São José do Rio Preto, Araçatuba, Presidente Prudente e Marília.',
        foto: {
          src: '/img/historico/rodovia-rondon-aracatuba.webp',
          largura: 1200,
          altura: 828,
          alt: 'Rodovia Marechal Rondon em pista dupla no interior paulista',
          legenda: 'Rodovia Marechal Rondon (SP-300), que liga Bauru, sede do 2º BPRv, ao Oeste paulista. Foto: Lugares Assim com Julia (CC BY 4.0).',
        },
      },
      {
        ano: '1979',
        data: '25 de janeiro',
        titulo: 'O 3º BPRv e o Comando de Policiamento Rodoviário',
        texto:
          'Foi desmembrado o 3º BPRv — inicialmente sediado em Limeira — e criado o Comando de Policiamento Rodoviário (CPRv), sediado na Capital, para coordenar os três batalhões (Decreto nº 13.167, de 23 de janeiro de 1979).',
        foto: {
          src: '/img/historico/foto-de-turma.webp',
          largura: 1200,
          altura: 881,
          alt: 'Foto de turma com dezenas de policiais rodoviários fardados enfileirados diante de pinheiros',
          legenda: 'Policiais rodoviários reunidos em foto de turma: com o CPRv, os batalhões passaram a ter um comando único.',
        },
      },
    ],
  },
  {
    id: 'era-especializacao',
    periodo: '1982 – 2004',
    titulo: 'Especialização',
    marcos: [
      {
        ano: '1982',
        titulo: 'Calendário Institucional',
        texto:
          'Começou a ser editado o tradicional Calendário Institucional de mesa da Polícia Militar Rodoviária, publicado todos os anos com mensagens educativas sobre segurança no trânsito.',
        foto: {
          src: '/img/historico/calendario-2014.webp',
          largura: 548,
          altura: 393,
          alt: 'Página do calendário institucional de 2014 com a bandeira do Brasil e a frase Vamos juntos fazer um gol de placa',
          legenda: 'Edição de 2014 do Calendário Institucional, publicado todos os anos desde 1982 com mensagens de segurança no trânsito.',
        },
      },
      {
        ano: '1987',
        data: '30 de setembro',
        titulo: 'Tático Ostensivo Rodoviário (TOR)',
        texto:
          'Criado o TOR, com a missão de atuar como Força Tática nas rodovias, empregando equipamentos, armamentos, técnicas e táticas específicas de polícia ostensiva e de preservação da ordem pública.',
        foto: {
          src: '/img/historico/tor-viatura.webp',
          largura: 529,
          altura: 393,
          alt: 'Viatura do TOR Rodoviária com uma grande quantidade de tabletes de droga apreendidos no chão',
          legenda: 'Viatura do TOR com carga de drogas apreendida: combate ao tráfico e ao crime nas rodovias é uma das missões do Tático Ostensivo Rodoviário.',
        },
      },
      {
        ano: '1991',
        titulo: 'Na Raposo Tavares',
        texto: 'Registro de operação do Policiamento Rodoviário na Rodovia Raposo Tavares.',
        foto: {
          src: '/img/historico/operacao-raposo-tavares-1991.webp',
          largura: 768,
          altura: 755,
          alt: 'Fotografia de jornal em preto e branco de policiais rodoviários, um deles em motocicleta, abordando veículos no acostamento',
          legenda: 'Policiais rodoviários em operação na Rodovia Raposo Tavares, em 1991 (recorte de jornal da época).',
        },
      },
      {
        ano: '1998',
        titulo: 'Cinquentenário e a chegada das mulheres',
        texto:
          'No ano do seu cinquentenário, o Policiamento Rodoviário abriu as portas para a mulher: inicialmente 40 Policiais Femininos atuavam exclusivamente no sistema Anchieta/Imigrantes. Mais tarde, a atuação feminina foi ampliada para as diversas Unidades do Estado.',
        foto: {
          src: '/img/historico/policial-feminina.webp',
          largura: 584,
          altura: 393,
          alt: 'Policial militar rodoviária sorrindo, de quepe, falando ao rádio',
          legenda: 'Policial militar rodoviária em serviço. As primeiras 40 policiais começaram no sistema Anchieta/Imigrantes.',
        },
      },
      {
        ano: '2004',
        data: '15 de dezembro',
        titulo: 'Criação do 4º BPRv',
        texto:
          'O Decreto nº 49.248 reestruturou a Polícia Militar e criou o 4º BPRv, sediado em Jundiaí, para fortalecer a segurança no cinturão rodoviário ao redor da Capital, nas saídas para as regiões Norte, Oeste e Sudoeste. O mesmo decreto já indica o 1º BPRv em São Bernardo do Campo, o 2º em Bauru e o 3º em Araraquara.',
        foto: {
          src: '/img/historico/rodovia-bandeirantes-jundiai.webp',
          largura: 1200,
          altura: 900,
          alt: 'Rodovia dos Bandeirantes em Jundiaí',
          legenda: 'Rodovia dos Bandeirantes em Jundiaí, cidade-sede do 4º BPRv. Foto: Paulo Humberto (CC BY-SA 3.0).',
        },
      },
    ],
  },
  {
    id: 'era-hoje',
    periodo: '2008 – hoje',
    titulo: 'Expansão',
    marcos: [
      {
        ano: '2008',
        data: '27 de novembro',
        titulo: 'Criação do 5º BPRv',
        texto:
          'O Decreto nº 53.733 criou o 5º BPRv, sediado em Sorocaba, responsável pelas rodovias da Grande São Paulo à região Oeste, até as divisas com o Paraná.',
        foto: {
          src: '/img/historico/rodovia-castelo-branco.webp',
          largura: 1200,
          altura: 900,
          alt: 'Rodovia Castello Branco em pista dupla entre morros',
          legenda: 'Rodovia Castello Branco, um dos principais eixos da área do 5º BPRv, com sede em Sorocaba. Foto: Ilton Alberto Junior (CC BY 2.0).',
        },
      },
      {
        ano: '2011',
        titulo: 'Programa de Redução de Acidentes',
        texto:
          'Em sintonia com a Resolução nº 64/255 da ONU, foi criado o Programa de Redução de Acidentes e vítimas fatais para a década 2011/2020, com seis prioridades: cinto de segurança, velocidade, álcool, ultrapassagem em local permitido, motocicletas e pedestres.',
        foto: {
          src: '/img/historico/operacao-direcao-segura.webp',
          largura: 547,
          altura: 393,
          alt: 'Policiais rodoviários aplicando o teste do etilômetro em um motorista na Operação Direção Segura',
          legenda: 'Operação Direção Segura: o teste do etilômetro foi uma das ações do programa contra o álcool ao volante.',
        },
      },
      {
        ano: '2015',
        data: '22 de dezembro',
        titulo: 'Dia do Policial Militar Rodoviário',
        texto:
          'A Lei Estadual nº 16.075, de autoria do Deputado Gil Lancaster, instituiu o “Dia do Policial Militar Rodoviário”, comemorado todo 10 de janeiro, data da criação do policiamento rodoviário.',
        foto: {
          src: '/img/historico/equipe-tor-blitz.webp',
          largura: 585,
          altura: 393,
          alt: 'Equipe de policiais rodoviários armados ao lado de uma viatura em fiscalização na rodovia',
          legenda: 'Policiais militares rodoviários em serviço: o dia 10 de janeiro homenageia quem cuida das rodovias paulistas.',
        },
      },
      {
        ano: '2020',
        data: '28 de julho',
        titulo: 'Criação do 6º BPRv',
        texto:
          'Na reestruturação da Polícia Militar feita pelo Decreto nº 65.096, foi criado o 6º BPRv, sediado em Guarulhos, responsável pelo Rodoanel, pelo Sistema Ayrton Senna/Carvalho Pinto, pela Rodovia dos Tamoios e por rodovias do Alto Tietê, do Vale do Paraíba, da Serra da Mantiqueira e do Litoral Norte.',
        foto: {
          src: '/img/historico/rodovia-ayrton-senna.webp',
          largura: 1200,
          altura: 900,
          alt: 'Rodovia Ayrton Senna com várias pistas e trânsito',
          legenda: 'Rodovia Ayrton Senna, parte do Sistema Ayrton Senna/Carvalho Pinto atendido pelo 6º BPRv.',
        },
      },
    ],
  },
];

export const cprv = {
  criacao: '25 de janeiro de 1979',
  cards: [
    {
      rotulo: 'Origem',
      texto:
        'Criado para coordenar os batalhões rodoviários, que até então eram três: o 1º na Capital, o 2º em Bauru e o 3º em Limeira (Decreto nº 13.167/1979).',
    },
    {
      rotulo: 'Missão',
      texto:
        'Comando responsável pelas missões de polícia de trânsito rodoviário nas rodovias estaduais. Seus batalhões fazem o policiamento ostensivo e a preservação da ordem pública, cada um na sua área.',
    },
    {
      rotulo: 'Hoje',
      texto:
        'Coordena seis batalhões rodoviários. O Estado-Maior fica na Rodovia Castello Branco, km 24, em Barueri.',
    },
  ],
};

export interface Batalhao {
  numero: number;
  nome?: string;
  sede: string;
  criacao: string;
  ato?: string;
  destaques: string[];
}

export const batalhoes: Batalhao[] = [
  {
    numero: 1,
    sede: 'São Bernardo do Campo',
    criacao: '15/12/1975',
    ato: 'Decreto nº 7.289/1975',
    destaques: [
      'Herdeiro direto do Grupo Especial de 1948 — o batalhão “berço” do policiamento rodoviário.',
      'Sede na altura do km 21 da Rodovia Anchieta.',
      'Sistema Anchieta–Imigrantes e demais rodovias estaduais do Litoral Sul: mais de 1.100 km.',
      'Missão: “prestar com excelência os serviços de segurança pública e viária, com o objetivo de reduzir o número de acidentes de trânsito e prevenir ocorrências de caráter criminal nas rodovias sob nossa circunscrição”.',
    ],
  },
  {
    numero: 2,
    nome: 'Tenente Coronel PM Levy Lenotti',
    sede: 'Bauru',
    criacao: '07/08/1977',
    ato: 'previsto no Decreto nº 8.684/1976',
    destaques: [
      'Primeiro batalhão rodoviário do Interior, desmembrado do 1º BPRv.',
      'Em 1976 sua área ia de Ribeirão Preto e São José do Rio Preto a Presidente Prudente, Araçatuba e Marília.',
      'Leva o nome de “Tenente Coronel PM Levy Lenotti” nos decretos de estruturação da PM.',
    ],
  },
  {
    numero: 3,
    sede: 'Araraquara',
    criacao: '25/01/1979',
    ato: 'Decreto nº 13.167/1979',
    destaques: [
      'Criado junto com o CPRv, inicialmente sediado em Limeira.',
      'Em 1979 cobria as regiões de Campinas, Ribeirão Preto e São José do Rio Preto.',
      'Já aparece sediado em Araraquara no Decreto nº 49.248/2004.',
    ],
  },
  {
    numero: 4,
    sede: 'Jundiaí',
    criacao: '15/12/2004',
    ato: 'Decreto nº 49.248/2004',
    destaques: [
      'Criado para o cinturão rodoviário em volta da Capital: saídas para as regiões Norte, Oeste e Sudoeste.',
      'Recebeu áreas que eram do 1º, do 2º e do 3º BPRv.',
    ],
  },
  {
    numero: 5,
    sede: 'Sorocaba',
    criacao: '27/11/2008',
    ato: 'Decreto nº 53.733/2008',
    destaques: [
      'Cerca de 3.742 km de rodovias.',
      'Da Grande São Paulo, passando pela região Oeste, até as divisas com o Paraná.',
    ],
  },
  {
    numero: 6,
    sede: 'Guarulhos',
    criacao: '28/07/2020',
    ato: 'Decreto nº 65.096/2020',
    destaques: [
      'O mais novo batalhão rodoviário.',
      'Rodoanel Mário Covas, Sistema Ayrton Senna/Carvalho Pinto e Rodovia dos Tamoios.',
      'Alto Tietê, Vale do Paraíba, Serra da Mantiqueira e Litoral Norte.',
    ],
  },
];

// Como a área do Estado foi sendo dividida (pelos decretos)
export const divisoes = [
  { ano: '1975', qtd: 1, texto: 'O 1º BPRv atende todo o Estado.' },
  { ano: '1977', qtd: 2, texto: 'Nasce o 2º BPRv, em Bauru: o Interior ganha batalhão próprio.' },
  { ano: '1979', qtd: 3, texto: 'Nasce o 3º BPRv, em Limeira, e o CPRv passa a coordenar os três.' },
  { ano: '2004', qtd: 4, texto: 'Nasce o 4º BPRv, em Jundiaí, no cinturão da Capital.' },
  { ano: '2008', qtd: 5, texto: 'Nasce o 5º BPRv, em Sorocaba, até a divisa com o Paraná.' },
  { ano: '2020', qtd: 6, texto: 'Nasce o 6º BPRv, em Guarulhos: Rodoanel, Vale e Litoral Norte.' },
]

// Galeria "Memória": fotos enviadas pelo CPRv sem data conhecida (legendas genéricas até o CPRv informar)
export const galeria: Foto[] = [
  {
    src: '/img/historico/viatura-aparecida.webp',
    largura: 602,
    altura: 399,
    alt: 'Viatura do Policiamento Rodoviário estacionada com a Basílica de Aparecida ao fundo',
    legenda: 'Viatura do Policiamento Rodoviário com a Basílica de Aparecida ao fundo.',
  },
  {
    src: '/img/historico/viatura-190-rodovia.webp',
    largura: 525,
    altura: 394,
    alt: 'Viatura 190 do Policiamento Rodoviário no acostamento com policiais fiscalizando o trânsito',
    legenda: 'Fiscalização no acostamento de rodovia paulista.',
  },
  {
    src: '/img/historico/veraneio-equipe.webp',
    largura: 720,
    altura: 537,
    alt: 'Três policiais rodoviários de braços cruzados ao lado de uma viatura Veraneio branca com faixas laranja e preta',
    legenda: 'Equipe com viatura Veraneio no Sistema Anchieta–Imigrantes.',
  },
  {
    src: '/img/historico/carreta-educativa.webp',
    largura: 640,
    altura: 480,
    alt: 'Carreta educativa da Polícia Militar Rodoviária estacionada em um gramado',
    legenda: 'Carreta educativa do Policiamento Rodoviário, usada em campanhas de trânsito.',
  },
]

export const fotoAnchietaPonte: Foto = {
  src: '/img/historico/via-anchieta-ponte.webp',
  largura: 1600,
  altura: 924,
  alt: 'Fotografia antiga em preto e branco de um viaduto em arco da Via Anchieta na Serra do Mar',
  legenda: 'Trecho da Via Anchieta, na Serra do Mar.',
};
