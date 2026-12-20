// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import intranet from './scripts/integracao-intranet.mjs';

// Em desenvolvimento (npm run dev) faz o mesmo papel do "auth_request" do Nginx no servidor:
// antes de mostrar /estatisticas/ ou /admin/, pergunta à API (porta 3001) se a pessoa entrou.
// Não entra no build: no servidor quem protege é o Nginx (deploy/nginx/site-cprv.conf).
const API = 'http://127.0.0.1:3001';
/** @returns {import('vite').Plugin} */
const areaRestrita = () => ({
  name: 'cprv-area-restrita',
  configureServer(server) {
    server.middlewares.use(async (/** @type {any} */ req, res, next) => {
      let caminho = (req.url || '').split('?')[0];
      try { caminho = decodeURIComponent(caminho).toLowerCase(); } catch { res.statusCode = 400; return res.end(); }
      const admin = /^\/admin(\/|$)/.test(caminho);
      if (!admin && !/^\/estatisticas(\/|$)/.test(caminho)) return next();
      const volta = admin ? '/admin/usuarios/' : '/estatisticas/';
      try {
        const r = await fetch(`${API}/api/verificar${admin ? '?nivel=administrador' : ''}`, { headers: { cookie: req.headers.cookie || '' } });
        if (r.status === 204) { res.setHeader('Cache-Control', 'no-store'); return next(); }
        res.statusCode = 302;
        res.setHeader('Location', r.status === 403 ? '/estatisticas/' : `/entrar/?volta=${volta}`);
        return res.end();
      } catch {
        res.statusCode = 503;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        return res.end('Área restrita indisponível: a API de login está desligada (servidor-estatisticas: npm start).');
      }
    });
  },
});

// Site estático: o build gera apenas HTML/CSS/JS/imagens na pasta dist/.
// Única exceção: a área restrita de Estatísticas (login) usa a API de servidor-estatisticas/ (PostgreSQL),
// que o Nginx atende em /api/. Em desenvolvimento, /api/ é repassado para essa API (porta 3001).
// Para a intranet da PM (PHP + MySQL em /unidades/cprv/): npm run pacote:intranet (veja intranet/LEIA-ME.md).
export default defineConfig({
  output: 'static',
  trailingSlash: 'ignore',
  build: {
    format: 'directory',
    // Nunca embutir CSS dentro do HTML: assim a política CSP pode bloquear estilos inline.
    inlineStylesheets: 'never',
  },
  devToolbar: { enabled: false },
  integrations: [intranet()],
  vite: {
    plugins: [tailwindcss(), areaRestrita()],
    // changeOrigin: false mantém o endereço original (igual ao Nginx), para a API conferir a origem dos pedidos
    server: { proxy: { '/api': { target: 'http://127.0.0.1:3001', changeOrigin: false } } },
    build: {
      // Nunca transformar arquivos em data: URIs embutidos.
      assetsInlineLimit: 0,
    },
  },
});
