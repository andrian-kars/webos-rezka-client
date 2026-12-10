// Makes the local test video with Chrome, which the e2e tests need anyway, so nothing else has to be installed.
import { writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const width = 640, height = 360, rate = 12, seconds = 120

async function encode({ width, height, rate, seconds }) {
  const canvas = new OffscreenCanvas(width, height), ctx = canvas.getContext('2d')
  const samples = []
  let config, failure
  const encoder = new VideoEncoder({
    output(chunk, metadata) {
      const data = new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      samples.push({ data, key: chunk.type === 'key' })
      config ||= metadata?.decoderConfig?.description
    },
    error(error) { failure = error },
  })
  encoder.configure({ codec: 'avc1.42001e', width, height, framerate: rate, bitrate: 300000, avc: { format: 'avc' }, latencyMode: 'realtime' })
  const colors = ['#c0392b', '#d68910', '#1e8449', '#2471a3', '#6c3483', '#515a5a']
  for (let index = 0; index < seconds * rate && !failure; index++) {
    colors.forEach((color, bar) => { ctx.fillStyle = color; ctx.fillRect(bar * width / colors.length, 0, width / colors.length + 1, height) })
    ctx.fillStyle = '#fff'
    ctx.fillRect(index * 4 % width, height - 40, 40, 40)
    ctx.font = '64px monospace'
    ctx.fillText(`${Math.floor(index / rate)}.${index % rate}`, 40, 120)
    const frame = new VideoFrame(canvas, { timestamp: index * 1e6 / rate, duration: 1e6 / rate })
    encoder.encode(frame, { keyFrame: index % rate === 0 })
    frame.close()
    while (encoder.encodeQueueSize > 20) await new Promise(resolve => setTimeout(resolve))
  }
  if (!failure) await encoder.flush()
  if (failure) throw failure

  const u16 = value => [value >> 8 & 255, value & 255]
  const u32 = value => [...u16(value >>> 16), ...u16(value)]
  const zeros = count => new Array(count).fill(0)
  const text = value => [...value].map(letter => letter.charCodeAt(0))
  const box = (type, ...parts) => { const body = parts.flat(); return [...u32(body.length + 8), ...text(type), ...body] }
  const full = (type, flags, ...parts) => box(type, u32(flags), ...parts)
  const matrix = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32)
  const keys = samples.flatMap((sample, index) => sample.key ? [index + 1] : [])
  const ftyp = box('ftyp', text('isom'), u32(512), text('isomavc1mp41'))
  const moov = offset => box('moov',
    full('mvhd', 0, u32(0), u32(0), u32(1000), u32(seconds * 1000), u32(0x10000), u16(0x100), zeros(10), matrix, zeros(24), u32(2)),
    box('trak',
      full('tkhd', 3, u32(0), u32(0), u32(1), u32(0), u32(seconds * 1000), zeros(16), matrix, u32(width << 16), u32(height << 16)),
      box('mdia',
        full('mdhd', 0, u32(0), u32(0), u32(rate), u32(samples.length), u16(0x55c4), u16(0)),
        full('hdlr', 0, u32(0), text('vide'), zeros(12), text('video'), [0]),
        box('minf',
          full('vmhd', 1, zeros(8)),
          box('dinf', full('dref', 0, u32(1), full('url ', 1))),
          box('stbl',
            full('stsd', 0, u32(1), box('avc1', zeros(6), u16(1), zeros(16), u16(width), u16(height), u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(24), u16(0xffff), box('avcC', [...new Uint8Array(config)]))),
            full('stts', 0, u32(1), u32(samples.length), u32(1)),
            full('stss', 0, u32(keys.length), keys.flatMap(u32)),
            full('stsc', 0, u32(1), u32(1), u32(samples.length), u32(1)),
            full('stsz', 0, u32(0), u32(samples.length), samples.flatMap(sample => u32(sample.data.length))),
            full('stco', 0, u32(1), u32(offset)))))))
  const header = ftyp.length + moov(0).length + 8
  const size = samples.reduce((sum, sample) => sum + sample.data.length, 0)
  const file = new Uint8Array(header + size)
  file.set([...ftyp, ...moov(header), ...u32(size + 8), ...text('mdat')])
  let position = header
  for (const { data } of samples) { file.set(data, position); position += data.length }
  let binary = ''
  for (let start = 0; start < file.length; start += 32768) binary += String.fromCharCode(...file.subarray(start, start + 32768))
  return btoa(binary)
}

export async function createTestVideo(path) {
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const page = await browser.newPage()
    // Chrome offers video encoding only to secure pages, and localhost counts as one.
    await page.route('http://localhost/', route => route.fulfill({ contentType: 'text/html', body: '' }))
    await page.goto('http://localhost/')
    writeFileSync(path, Buffer.from(await page.evaluate(encode, { width, height, rate, seconds }), 'base64'))
  } finally { await browser.close() }
}
