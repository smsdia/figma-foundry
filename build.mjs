import { build, context } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const watch = process.argv.includes('--watch')
mkdirSync('dist', { recursive: true })

// main: Figma 샌드박스 호환을 위해 ES2017로 낮춰서 번들한다.
const main = { entryPoints: ['src/main.ts'], outfile: 'dist/code.js', bundle: true, target: 'es2017', logLevel: 'info' }

// ui: JS·CSS를 HTML 하나에 인라인한다(Figma UI는 외부 파일을 참조할 수 없다).
const ui = {
  entryPoints: ['src/ui/index.tsx'], outdir: 'dist/.ui', bundle: true, minify: !watch,
  target: 'es2020', write: false, logLevel: 'info',
  plugins: [{
    name: 'inline-html',
    setup(b) {
      b.onEnd(({ outputFiles }) => {
        if (!outputFiles) return
        const text = (ext) => outputFiles.find((f) => f.path.endsWith(ext))?.text ?? ''
        const html = readFileSync('src/ui/index.html', 'utf8')
          .replace('/*CSS*/', () => text('.css'))
          .replace('/*JS*/', () => text('.js').replace(/<\/script/g, '<\/script'))
        writeFileSync('dist/ui.html', html)
      })
    },
  }],
}

if (watch) {
  await Promise.all([(await context(main)).watch(), (await context(ui)).watch()])
} else {
  await Promise.all([build(main), build(ui)])
}
