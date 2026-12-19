import { defineConfig } from 'vite'

// SITE_URL is the public address of the site, e.g. https://example.com/npc-guessr/.
// Link previews and search engines need absolute addresses, so the tags and files
// that depend on it are only written when it is set.
const siteUrl = process.env.SITE_URL ? process.env.SITE_URL.replace(/\/*$/, '/') : ''

const tag = (name, attrs) => ({ tag: name, attrs, injectTo: 'head' })

export default defineConfig({
  plugins: [
    {
      name: 'site-url',
      transformIndexHtml() {
        if (!siteUrl) return []
        return [
          tag('link', { rel: 'canonical', href: siteUrl }),
          tag('meta', { property: 'og:url', content: siteUrl }),
          tag('meta', { property: 'og:image', content: `${siteUrl}og.png` }),
          tag('meta', { property: 'og:image:width', content: '1200' }),
          tag('meta', { property: 'og:image:height', content: '630' }),
          tag('meta', { name: 'twitter:image', content: `${siteUrl}og.png` }),
        ]
      },
      generateBundle() {
        if (!siteUrl) return
        this.emitFile({
          type: 'asset',
          fileName: 'sitemap.xml',
          source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${siteUrl}</loc><changefreq>daily</changefreq></url>\n</urlset>\n`,
        })
        this.emitFile({
          type: 'asset',
          fileName: 'robots.txt',
          source: `User-agent: *\nAllow: /\nSitemap: ${siteUrl}sitemap.xml\n`,
        })
      },
    },
  ],
})
