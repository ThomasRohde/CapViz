import test from 'node:test'
import assert from 'node:assert/strict'
import { withoutSignature } from '../tools/program.mjs'

/** The parts of a program for Windows that hold the place of the signature. */
function exe({ magic, signature }) {
  const data = new Uint8Array(1024 + signature)
  const view = new DataView(data.buffer)
  view.setUint32(0x3c, 128, true)
  view.setUint16(128 + 24, magic, true)
  const entry = 128 + 24 + (magic === 0x20b ? 112 : 96) + 32
  if (signature) {
    view.setUint32(entry, 1024, true)
    view.setUint32(entry + 4, signature, true)
  }
  data.fill(7, 1024)
  return { data, entry }
}

test('the program for Windows does not keep the signature of node.exe', () => {
  for (const magic of [0x20b, 0x10b]) {
    const { data, entry } = exe({ magic, signature: 64 })
    const plain = withoutSignature(data)
    assert.equal(plain.length, 1024)
    assert.deepEqual([...plain.slice(entry, entry + 8)], Array(8).fill(0))
    assert.equal(data.length, 1088, 'the file that comes in does not change')
    // A second time, nothing changes.
    assert.deepEqual(withoutSignature(plain), plain)
  }
  const { data } = exe({ magic: 0x20b, signature: 64 })
  assert.throws(() => withoutSignature(data.slice(0, 1080)), /not the last part/)
})
