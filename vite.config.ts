import { defineConfig, loadEnv, type Plugin } from 'vite';

/** Inlines the JS and CSS bundles into index.html so the build is one offline file. */
function singleFile(): Plugin {
  return {
    name: 'single-file',
    enforce: 'post',
    generateBundle(_opts, bundle) {
      const html = bundle['index.html'];
      if (!html || html.type !== 'asset') return;
      let src = String(html.source);
      for (const [name, item] of Object.entries(bundle)) {
        if (item.type === 'chunk') {
          // "</script" inside a string literal would end the tag early.
          const code = item.code.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
          src = src.replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/, '');
          src = src.replace('</body>', () => `<script type="module">${code}</script>\n</body>`);
          delete bundle[name];
        } else if (name.endsWith('.css')) {
          src = src.replace(/<link[^>]*rel="stylesheet"[^>]*>/, '');
          src = src.replace('</head>', () => `<style>${String(item.source)}</style>\n</head>`);
          delete bundle[name];
        }
      }
      html.source = src;
    },
  };
}

// The debug mode needs `VITE_DEBUG=1` in .env.local (ignored by git) and works in `npm run dev` and
// `npm run build:local`. The ordinary build goes to the public site, so it never has it.
export default defineConfig(({ command, mode }) => {
  const asked = loadEnv(mode, import.meta.dirname, 'VITE_').VITE_DEBUG === '1', local = mode === 'debug';
  if (command === 'build' && local && !asked) throw new Error('No debug mode: copy .env.example to .env.local and set VITE_DEBUG=1.');
  return {
    base: './',
    plugins: [singleFile()],
    define: { __DEBUG__: JSON.stringify(asked && mode !== 'test' && (command === 'serve' || local)) },
    build: { outDir: local ? 'dist-local' : 'dist', target: 'es2022', assetsInlineLimit: 1e8, modulePreload: false, chunkSizeWarningLimit: 5000 },
    worker: { format: 'iife' },
  };
});
