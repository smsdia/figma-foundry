// 디자이너 전달용 zip을 만든다: release/figma-foundry.zip (figma-foundry/manifest.json + dist/code.js + dist/ui.html).
// 외부 도구와 의존성 없이 Node 내장 zlib으로 zip을 직접 쓴다(Node 22.2 이상: zlib.crc32).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { crc32, deflateRawSync } from 'node:zlib'

const files = ['manifest.json', 'dist/code.js', 'dist/ui.html']
for (const f of files) if (!existsSync(f)) throw new Error(`${f} 이 없습니다. 먼저 npm run build 를 실행하세요.`)

const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b }
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b }
const DOS_TIME = 0
const DOS_DATE = (2024 - 1980) << 9 | 1 << 5 | 1 // 고정 날짜: 같은 입력이면 같은 zip이 나온다.

const locals = []
const centrals = []
let offset = 0
for (const f of files) {
  const name = Buffer.from(`figma-foundry/${f}`)
  const raw = readFileSync(f)
  const data = deflateRawSync(raw)
  const crc = crc32(raw)
  const flags = u16(0x0800) // 파일 이름은 UTF-8
  const local = Buffer.concat([
    u32(0x04034b50), u16(20), flags, u16(8), u16(DOS_TIME), u16(DOS_DATE), u32(crc), u32(data.length), u32(raw.length), u16(name.length), u16(0), name, data,
  ])
  centrals.push(Buffer.concat([
    u32(0x02014b50), u16(20), u16(20), flags, u16(8), u16(DOS_TIME), u16(DOS_DATE), u32(crc), u32(data.length), u32(raw.length),
    u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), name,
  ]))
  locals.push(local)
  offset += local.length
}
const central = Buffer.concat(centrals)
const end = Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(central.length), u32(offset), u16(0)])

mkdirSync('release', { recursive: true })
writeFileSync('release/figma-foundry.zip', Buffer.concat([...locals, central, end]))
console.log('release/figma-foundry.zip 생성')
