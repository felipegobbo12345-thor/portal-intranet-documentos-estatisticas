# Portal intranet com área restrita, gestão de documentos e painel de estatísticas

Projeto pessoal que desenvolvi para modernizar o portal de uma unidade de policiamento rodoviário.
Ele troca um site antigo em WordPress por um site estático, rápido e seguro. As seções que precisam de
login ficam numa área restrita feita em PHP + MySQL.

> **Versão pública de demonstração.** Este repositório traz só o **código**. Os dados internos
> da produção foram trocados por **dados fictícios**: estatísticas, mapa operacional, documentos, fotos,
> brasões e endereços dos servidores. Esses dados são gerados por
> [`scripts/gerar-dados-demo.mjs`](scripts/gerar-dados-demo.mjs).
> Este não é um site oficial e não representa a instituição.

---

## O que o sistema faz

### Portal (estático)
- Páginas institucionais, histórico em linha do tempo, galeria de fotos e contatos das unidades.
- **Mapa interativo** (Leaflet):
  - áreas de cada batalhão;
  - rodovias com conversão **km ↔ coordenada**;
  - "onde estou": acha a base mais próxima pela localização do aparelho;
  - clique direito no mapa: mostra o km e quem responde por aquele trecho.
- **Acervo de documentos** (normas, legislação, trabalhos acadêmicos e boletins):
  - filtros por tipo e ano;
  - **busca no texto de dentro dos PDFs**, por um índice estático.

### Área restrita (PHP 8 + MySQL)
- **Login separado por área**: cada seção tem as próprias tabelas de usuários, sessões e registro de ações.
- **Acesso por pedido**: a pessoa pede acesso e cria a própria senha. Um administrador aprova ou recusa.
- **Níveis Mestre, Administrador e Consulta.** Nenhum administrador consegue alterar o Mestre.
- **Gestão de arquivos**:
  - envio de vários PDFs de uma vez e troca de versão;
  - exclusão vai para uma **Lixeira**, com restauração;
  - cópia de segurança automática a cada publicação.
- **Estatísticas por planilha diária**: a seção envia um Excel (.xlsx) por dia, e os números **somam** aos já publicados.
  - A planilha é lida **no próprio navegador**. O código abre o .xlsx e lê o XML de dentro dele, sem biblioteca externa.
  - Antes de enviar, o usuário confere uma prévia. Depois, o servidor valida tudo de novo.
  - Trocar ou excluir um lançamento desfaz a soma.
- **Painel de estatísticas**, com filtros por ano e por batalhão e exportação para **PDF** e **Excel**.

## Segurança

- **CSP rígida**: nenhum script ou estilo inline. A página é montada com `textContent` e `createElement`.
- Senhas guardadas com **Argon2id** (`password_hash`).
- Cookie de sessão `HttpOnly` e `SameSite=Strict`.
- Conferência de origem em todo `POST`.
- Bloqueio temporário depois de várias senhas erradas.
- Arquivos enviados não podem ser abertos por endereço direto:
  - o nome é um hash e cada arquivo começa com um cabeçalho PHP que responde 404;
  - só a API entrega o arquivo, depois de checar a permissão.
- Uploads validados duas vezes: assinatura do PDF ou XLSX, tamanho, campos e valores.
- Registro (auditoria) de cada ação, separado por área.

## Tecnologias

| Camada | Tecnologias |
|---|---|
| Front-end | [Astro](https://astro.build) 7, TypeScript, Tailwind CSS 4, JavaScript sem framework |
| Mapa | Leaflet, Protomaps (PMTiles), GeoJSON |
| Back-end | PHP 8.3 + MySQL (área restrita) · Node.js + PostgreSQL (versão anterior, em `servidor-estatisticas/`) |
| Servidor | Nginx + PHP-FPM |
| Automação | Node.js e PowerShell: imagens, OCR e índice dos PDFs, empacotamento e publicação |

## Estrutura

```
src/                    páginas e componentes Astro
public/js/              scripts do navegador (mapa, busca, login, painéis, leitor de .xlsx)
intranet/api/           API PHP da área restrita
intranet/privado/       núcleo: sessão, permissões, arquivos, planilhas
intranet/sql/           criação das tabelas MySQL
servidor-estatisticas/  versão anterior da API (Node.js + PostgreSQL)
scripts/                automações (acervo, busca, pacote, publicação, dados de demonstração)
deploy/                 configurações do Nginx e pacote para pendrive
```

## Como rodar

```bash
npm install
npm run dev        # abre em http://localhost:4321
npm run build      # confere os tipos e gera a pasta dist/
```

A área restrita precisa de PHP e MySQL. O passo a passo está em [`intranet/LEIA-ME.md`](intranet/LEIA-ME.md),
e o modelo de configuração em [`intranet/privado/config.exemplo.php`](intranet/privado/config.exemplo.php).
Sem o servidor PHP, as páginas com login mostram o aviso de servidor fora do ar.

Para gerar de novo os dados fictícios: `node scripts/gerar-dados-demo.mjs`.

## Próximos passos

- **Assistente com IA (RAG) sobre o acervo de documentos.** O texto dos PDFs vai para uma base vetorial, e o
  assistente responde perguntas em linguagem natural citando o documento e a página de onde tirou a resposta.
- Busca no texto dos PDFs enviados pelo próprio painel.
- Novos indicadores e filtro por mês e por companhia no painel de estatísticas.
