import react from '@vitejs/plugin-react';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** ソース中のアイコン名を収集し、Material Symbols をそのアイコンだけのサブセットで読み込む */
function materialSymbolsSubset(): Plugin {
  const collect = () => {
    const names = new Set<string>();
    const walk = (d: string) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(f)) {
          const s = readFileSync(p, 'utf8');
          for (const m of s.matchAll(/(?:\bicon|<Icon name)(?:=|:\s*)\{?['"]([a-z0-9_]+)['"]/g)) names.add(m[1]);
          for (const m of s.matchAll(/\['([a-z_]+)', '([a-z_]+)', '([a-z_]+)'\]\[meal\]/g)) [m[1], m[2], m[3]].forEach((n) => names.add(n));
          for (const line of s.split('\n')) {
            if (!/icon|Icon name/.test(line)) continue;
            for (const m of line.matchAll(/\?\s*'([a-z_]+)'\s*:\s*'([a-z_]+)'/g)) [m[1], m[2]].forEach((n) => names.add(n));
          }
        }
      }
    };
    walk('src');
    return [...names].filter((n) => n.length > 1).sort();
  };
  return {
    name: 'material-symbols-subset',
    transformIndexHtml() {
      const names = collect();
      const href = `https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,100..700,0..1,0&icon_names=${names.join(',')}&display=block`;
      return [
        { tag: 'link', attrs: { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }, injectTo: 'head' },
        { tag: 'link', attrs: { rel: 'stylesheet', href }, injectTo: 'head' },
      ];
    },
  };
}

// GitHub Pages のサブパスでも動くよう相対 base + HashRouter を使う
export default defineConfig({
  base: './',
  plugins: [react(), materialSymbolsSubset()],
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  worker: { format: 'es' },
  build: { target: 'es2022' },
});
