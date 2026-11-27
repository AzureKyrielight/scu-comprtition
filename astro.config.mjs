import { defineConfig } from 'astro/config';
import { SITE, BASE } from './src/config.mjs';

// 部署在 GitHub Pages 的项目页：https://<owner>.github.io/<repo>/
// 如果以后绑定了自定义域名，把 src/config.mjs 里的 SITE / BASE 改掉即可。
export default defineConfig({
  site: SITE,
  base: BASE,
  trailingSlash: 'ignore',
  build: {
    format: 'directory',
  },
  devToolbar: {
    enabled: false,
  },
});
