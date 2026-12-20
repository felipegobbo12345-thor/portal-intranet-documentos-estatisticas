# Site CPRv na intranet da PM (PHP + MySQL)

Endereço final: `https://intranet.exemplo.gov.br/unidades/cprv/`
Pasta no servidor: `\\arquivos.exemplo.gov.br\site$` (é a mesma pasta `/unidades/cprv/`)

## Como o servidor da PM funciona (conferido em 15/12/2026)

- Servidor **Nginx + PHP 8.3** e banco **MySQL 9.3** (o mesmo do phpMyAdmin, banco `cprv`).
- **`.htaccess` não funciona** e não temos acesso à configuração do Nginx. Por isso:
  - todo arquivo da pasta pode ser baixado por qualquer pessoa da rede, **menos os `.php`**, que são executados;
  - a senha do banco fica em `privado/config.php` (PHP: aberto no navegador não mostra nada);
  - os números das estatísticas ficam em `privado/estatisticas.json.php` (mesma proteção);
  - nunca coloque na pasta do site arquivos `.sql`, `.txt`, `.env`, `.md`, `.zip`, `.log` ou cópias de backup.
- O servidor não manda cabeçalhos de segurança; o site leva a política de segurança (CSP) dentro de cada página.

## O que mudou em relação à versão com Node/PostgreSQL

| Antes (servidor próprio) | Agora (intranet da PM) |
| --- | --- |
| API em Node (`servidor-estatisticas/`) | `api/index.php` + `privado/*.php` |
| PostgreSQL (`usuarios`, `sessoes`, `registro`) | MySQL, tabelas `cprv_usuarios`, `cprv_sessoes`, `cprv_registro` |
| Senha com scrypt | Senha com Argon2id (`password_hash` do PHP) |
| Nginx protegia /estatisticas/ e /admin/ | `estatisticas/index.php` e `admin/usuarios/index.php` conferem o login antes de abrir |
| Endereço na raiz `/` | Endereço `/unidades/cprv/` (o build acerta todos os links) |

As regras continuam as mesmas: pedido de acesso pelo próprio policial, aprovação do administrador, bloqueio de 15 min
após 5 senhas erradas, sessão de 8 h (sai sozinho após 30 min parado), permissões por batalhão/indicador/ano e
registro de tudo. Os cadastros do PostgreSQL **não** passam para o MySQL: cada pessoa pede o acesso de novo.

## Passo a passo (1ª vez)

1. **Teste antes, sem mexer no site antigo**: gere o pacote para a pasta de teste
   `npm run pacote:intranet -- --base /unidades/cprv/novo`
   e copie o conteúdo de `pacote-intranet/` para `site$\novo\`.
2. **Tabelas do banco**: no phpMyAdmin, banco `cprv` → aba **SQL** → cole o conteúdo de `intranet/sql/cprv-tabelas.sql` → Executar.
   (Não use a aba "Importar" com os backups do site antigo: eles começam apagando tabelas.)
   O ideal é pedir à TI um usuário de banco só para o site, com SELECT/INSERT/UPDATE/DELETE nas tabelas `cprv_*`.
3. **Configuração**: no servidor, copie `privado/config.exemplo.php` para `privado/config.php` e preencha
   você mesmo a senha do banco (e o `base`, ex.: `/unidades/cprv/novo/` no teste).
4. **Acervo** (PDFs, fotos e índice da busca): copie a pasta `public/acervo` do computador para `site$\novo\acervo\`
   (no teste) — só na 1ª vez e quando entrar documento novo.
5. **Primeiro administrador**: abra o site → Estatísticas → *Solicitar acesso* e faça o seu pedido.
   Depois, no phpMyAdmin (aba SQL), aprove a si mesmo como administrador (troque o RE, só números):

   ```sql
   SET time_zone = '+00:00';  -- o site grava os horários em UTC; o phpMyAdmin usa outro fuso
   UPDATE cprv_usuarios
      SET pendente = 0, ativo = 1, trocar_senha = 0, nivel = 'administrador', perm_bprv = NULL, perm_ind = NULL, perm_anos = NULL
    WHERE usuario = '0000000'
      AND NOT EXISTS (SELECT 1 FROM (SELECT id FROM cprv_usuarios WHERE nivel = 'administrador' AND ativo = 1) a);
   ```

   A partir daí os outros pedidos são aprovados pela tela *Administração*.
6. **Trocar o site**: com tudo funcionando em `/novo/`, guarde o WordPress antigo (já existe cópia no HD em
   `D:\SITE - CPRV`), gere o pacote com o endereço final (`npm run pacote:intranet`), copie para a raiz de `site$`,
   mova o `acervo` e ajuste `base` no `config.php` para `/unidades/cprv/`.
7. **Pedir à TI**: corrigir o link do organograma para `https://intranet.exemplo.gov.br/unidades/cprv/`
   (hoje aponta para `www9.policiamilitar...`, que não existe).

## Atualizações depois

`npm run pacote:intranet` e copie o conteúdo de `pacote-intranet/` por cima. O `privado/config.php` do servidor
não vem no pacote, então nunca é apagado nem trocado.

## Boletins Internos Reservados (confidencial)

- **Banco (uma vez):** rodar `sql/cprv-reservados.sql` no phpMyAdmin. Ele acrescenta a coluna `perm_reservado` e o nível "nenhum" das Estatísticas.
- **Cadastro separado por área:** Estatísticas usa `cprv_usuarios/cprv_sessoes/cprv_registro`; BI Reservados usa `cprv_res_usuarios/cprv_res_sessoes/cprv_res_registro`.
  - Uma conta de uma área não existe na outra. A mesma pessoa pode ter as duas (mesmo RE e senha, se quiser), mas são independentes.
  - Login, cookie (`cprv_sessao` / `cprv_reservados`), bloqueio, senha provisória e registro são de cada área.
  - Painel: `/admin/usuarios/` (Estatísticas) e `/admin/usuarios/?a=reservados` (BI Reservados).
  - Solicitar acesso: cada área marcada vira um pedido na tabela daquela área.
- **Como colocar os boletins:**
  1. A origem é a pasta da Secretaria (`E:\SECRETARIA\RESERVADO\AAAA\`). Rodar:
     - `node scripts/preparar-reservados.mjs "E:\SECRETARIA\RESERVADO"`: copia os PDFs para `boletins-reservados\AAAA\NNN-AAAA.pdf` e lista os .doc/.docx;
     - `powershell -File scripts\converter-word-pdf.ps1`: o Word converte esses .doc/.docx em PDF.
  2. Também dá para salvar um PDF direto em `boletins-reservados\AAAA\NNN-AAAA.pdf`.
  3. Clicar em **PUBLICAR SITE CPRv**. A pasta `boletins-reservados` fica fora do Git e fora do `public/`.
- **Busca no texto:** o pacote extrai o texto de cada PDF (cache em `.cache\textos-reservados`) para `privado/reservados/textos.txt.php`.
  - Quem pesquisa é o servidor (`api/index.php?r=reservados-busca`), só para quem tem acesso; o texto não vai inteiro ao navegador.
- **Proteção:**
  - No servidor cada PDF vira `privado/reservados/<código>.pdf.php`. Aberto direto pelo navegador, responde 404.
  - O PDF só sai por `api/index.php?r=reservado&id=…`, que confere login e autorização.
  - Cada abertura fica no registro como "reservado aberto", com quem, quando e IP.
- **Retirar um boletim:** apagar o PDF da pasta e publicar. O publicador apaga do servidor o que não existe mais no computador.


## P3 cuida da própria seção (Gerenciar P3: /admin/p3/)

O administrador da P3 (login da P3) entra em **Gerenciar arquivos** na barra "Conectado" e cuida de:

- **Estatísticas por planilha do dia (.xlsx).** A planilha é lida no navegador, aparece uma prévia ("no site" → "vai ficar") e os números **somam** ao que já existe.
  - Cada planilha vira um lançamento (tabelas `cprv_est_lancamentos` e `cprv_est_valores`). O total = números de base (`privado/estatisticas.json.php`) + lançamentos ativos.
  - Um lançamento por dia. Mandar o mesmo dia de novo exige "trocar": a anterior sai da soma.
  - Excluir tira os números da soma na hora. Só o Mestre vê a Lixeira e restaura.
  - A planilha original fica em `envios/planilhas/`, com cópia no PUBLICAR.
  - O botão "Baixar planilha modelo" gera a planilha no formato aceito: data em B1; linha com 1º a 6º BPRv; uma linha por indicador.
  - Os nomes aceitos de cada indicador ficam em `public/js/planilha-xlsx.js` (APELIDOS). Quando chegar a planilha real da P3, ajustar ali.
- **PDFs de Normas internas, Legislação de trânsito e Trabalhos acadêmicos.** Funcionam como na Secretaria: envio de vários de uma vez, trocar, excluir vários e Lixeira do Mestre.
  - Os enviados aparecem nas páginas públicas e na busca (api `arquivos-docs`).
  - Os dados do documento ficam na coluna `meta` de `cprv_arquivos`.

SQL necessário (já está no fim de `sql/cprv-tabelas.sql`): `ALTER TABLE cprv_arquivos ADD COLUMN meta ...` e os `CREATE TABLE` das duas tabelas de estatística.
