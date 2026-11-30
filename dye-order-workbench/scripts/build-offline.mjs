import { readFile, writeFile, rename } from 'node:fs/promises'

const dist = new URL('../dist/', import.meta.url)
const destination = new URL('../../订单管理.html', import.meta.url)
const temporary = new URL(destination.href + '.tmp')
const asset = (url, encoding) => readFile(new URL(url.replace(/^\//, ''), dist), encoding)

let html = await asset('index.html', 'utf8')
const script = html.match(/<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/)
const style = html.match(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/)
if (!script || !style) throw new Error('构建入口缺少脚本或样式')
const [javascript, css, logo] = await Promise.all([
  asset(script[1], 'utf8'), asset(style[1], 'utf8'), asset('dyeflow.svg'),
])
const icon = 'data:image/svg+xml;base64,' + logo.toString('base64')
const embeddedScript = javascript.replaceAll('/dyeflow.svg', icon).replaceAll('</script', '<\\/script')
html = html.replace(script[0], '').replace(style[0], () => '<style>' + css + '</style>')
  .replaceAll('/dyeflow.svg', icon)
  .replace('</body>', () => '<script type="module">' + embeddedScript + '</script></body>')
await writeFile(temporary, html)
await rename(temporary, destination)
console.log('已生成离线版 订单管理.html')
