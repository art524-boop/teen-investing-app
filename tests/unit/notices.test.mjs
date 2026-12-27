import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
test('every open-source package the app ships has its notice in public/open-source.txt', () => { execFileSync('node', ['scripts/notices.mjs', '--check'], { stdio: 'pipe' }) })
