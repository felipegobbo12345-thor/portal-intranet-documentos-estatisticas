# Área restrita de Estatísticas (login + PostgreSQL)

Única parte do site CPRv que usa banco de dados. O resto do site continua estático e aberto na intranet.

## Como funciona

```
Navegador ──> Nginx ──(pergunta: "essa pessoa entrou?")──> API (Node, 127.0.0.1:3001) ──> PostgreSQL
                 └── se sim: entrega /estatisticas/ ; se não: manda para /entrar/
```

- **Login** com usuário (RE) e senha. A senha é guardada com *scrypt* + sal: nem o administrador nem quem ler o banco consegue descobri-la.
- **Pedido de acesso:** o policial abre `/solicitar-acesso/` (link na tela de login), informa RE, nome, posto e unidade e
  **cria a própria senha**. O pedido fica pendente até um administrador **aprovar** (escolhendo o nível) ou **recusar**.
  Nenhuma senha é enviada por e-mail nem mostrada na tela; nem o administrador fica sabendo.
- **Esqueceu a senha / bloqueado:** o administrador clica em **"Liberar senha nova"**; a pessoa usa "Solicitar acesso" de novo
  com o mesmo RE, cria outra senha, e o acesso volta para os pedidos até ser aprovado.
- **Primeiro administrador:** criado no terminal do servidor (`npm run criar-admin`), que mostra uma senha provisória uma vez;
  ao entrar com ela, o sistema **obriga a criar a senha pessoal** antes de mostrar as estatísticas.
- **Níveis de acesso:**
  - **Administrador** — vê as estatísticas, aprova/recusa pedidos, desativa, **exclui**, muda o nível e libera senha nova (tela `/admin/usuarios/`).
    Para excluir é preciso digitar o RE da pessoa; ninguém exclui a si mesmo e sempre sobra pelo menos um administrador ativo.
  - **Consulta** — vê só o que o administrador liberar: **batalhões**, **indicadores** e **anos** (ex.: um policial do 2º BPRv
    vê só o 2º BPRv e alguns indicadores). Escolhido ao aprovar o pedido e alterável em "O que pode ver".
    "Todos" inclui também o que for acrescentado depois. Quem não vê os 6 batalhões não vê o total geral do CPRv: o total
    mostrado é a soma dos batalhões liberados.
- **Os números não ficam na página:** `/estatisticas/` pede a `/api/estatisticas`, que devolve só o permitido para a pessoa
  conectada. Fonte: `dados/estatisticas.json` (mesmo formato de `src/data/estatisticas.json` do site; a API recarrega
  sozinha quando o arquivo muda; outro caminho: variável `DADOS_ESTATISTICAS` no `.env`).
- **Proteções:** 5 senhas erradas seguidas = bloqueio de 15 min · no máximo 10 tentativas de login por minuto por computador ·
  sessão encerra após 30 min parado ou 8 h no total · cookie `HttpOnly` + `SameSite=Strict` (+ `Secure` com HTTPS) ·
  pedidos de outros sites recusados · o banco guarda só o *hash* das sessões · a aplicação usa um usuário do banco
  sem poder de criar/apagar tabelas · o **registro de acessos não pode ser alterado nem apagado** pela aplicação.
- Ninguém se cadastra sozinho; pessoa que sai é **desativada** (não apagada), para manter o histórico.

## Instalação no servidor Ubuntu (uma vez)

```bash
# 1. Programas
sudo apt install postgresql nodejs npm        # Node 22 ou mais novo (node -v)

# 2. Usuário do sistema e pasta da API
sudo useradd --system --no-create-home --shell /usr/sbin/nologin cprv-api
sudo mkdir -p /opt/cprv-estatisticas
#    copie para lá: src/, scripts/, sql/, package.json, package-lock.json
cd /opt/cprv-estatisticas && sudo npm ci --omit=dev

# 3. Configuração: copie .env.exemplo para .env e troque PGPASSWORD por uma senha longa e aleatória
sudo cp .env.exemplo .env && sudo nano .env
openssl rand -base64 30                       # gera uma senha boa para colar no PGPASSWORD
sudo chown root:cprv-api .env && sudo chmod 640 .env

# 4. Banco (usa a mesma senha do PGPASSWORD do .env)
sudo -u postgres psql -v senha_app='COLE-A-SENHA-DO-.env' -f sql/01-criar-banco.sql

# 5. Primeiro administrador (mostra a senha provisória uma vez)
sudo -u cprv-api npm run criar-admin -- --usuario 123456 --nome "Nome Completo" --posto "Cap PM" --unidade "CPRv"

# 6. Ligar a API como serviço
sudo cp deploy/cprv-estatisticas.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now cprv-estatisticas
systemctl status cprv-estatisticas            # deve mostrar "active (running)"

# 7. Nginx: use deploy/nginx/ do site (site-cprv.conf + snippets/cprv-api-proxy.conf)
sudo nginx -t && sudo systemctl reload nginx
```

**HTTPS:** enquanto a intranet não tiver certificado, use `COOKIE_SEGURO=0` no `.env` (a senha trafega sem
criptografia na rede interna). Assim que a TI fornecer o certificado, ative o HTTPS no Nginx e volte para `COOKIE_SEGURO=1`.

**Banco criado antes dos pedidos de acesso / da exclusão:** rode uma vez `sudo -u postgres psql -d cprv_estatisticas -f sql/04-pedidos.sql -f sql/05-excluir.sql -f sql/06-permissoes.sql`
(no Windows: `scripts\atualizar-banco.ps1`). Não apaga nada.

## Cópia de segurança do banco

```bash
sudo -u postgres pg_dump -Fc cprv_estatisticas > /srv/backup/cprv_estatisticas_$(date +%F).dump
```
Agende no `cron` (ex.: todo dia) e guarde fora do servidor também. O banco é pequeno (alguns MB).

## Testar no Windows (computador de desenvolvimento)

1. `.env` já criado com uma senha aleatória local (`COOKIE_SEGURO=0`).
2. `powershell -ExecutionPolicy Bypass -File scripts\criar-banco.ps1` (pede a senha do usuário `postgres`).
3. `npm run criar-admin -- --usuario teste --nome "Administrador de Teste"`.
4. Mais fácil: clique duas vezes em **`ABRIR SITE CPRv.bat`** (pasta do site) ou no atalho **"Site CPRv"** da Área de Trabalho —
   liga a API e o site em duas janelas e abre o navegador. Ou à mão: `npm start` (API) e, na pasta do site, `npm run dev`.
   Em desenvolvimento o próprio Astro faz o papel do Nginx: `/estatisticas/` e `/admin/` pedem login (astro.config.mjs).
5. Para criar uma pessoa de consulta pelo terminal: `npm run criar-admin -- --usuario x --nome "..." --nivel consulta`.
