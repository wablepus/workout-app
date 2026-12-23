// Every text of the interface has to go through tr() (src/core/i18n.ts), or it stays Slovak in the English interface.
// tools/check-i18n.mjs reads the source and lists such texts; this test runs it, so a forgotten text fails the suite.
import { spawnSync } from 'node:child_process'
import { expect, it } from 'vitest'

it('no text of the interface is left outside tr()', () => {
  const run = spawnSync(process.execPath, ['tools/check-i18n.mjs', 'src'], { encoding: 'utf8' })
  // on a failure the list of the texts is the message of the test
  expect(run.stdout.trim().split('\n').filter((l) => !l.startsWith('No Slovak text outside tr()')).join('\n')).toBe('')
  expect(run.status).toBe(0)
}, 30_000)
