const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..')
const MP = path.join(ROOT, 'easyexam-miniprogram')
const EVIDENCE_DIR = path.join(ROOT, 'docs', 'evidence', 'v11-a2-3')
const OUT_FILE = path.join(EVIDENCE_DIR, 'official-compiler-check.json')
const WCC = 'D:\\微信web开发者工具\\resources\\app.asar.unpacked\\node_modules\\wcc-exec\\wcc.exe'
const WCSC = 'D:\\微信web开发者工具\\resources\\app.asar.unpacked\\node_modules\\wcc-exec\\wcsc.exe'

function walk(dir, ext, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'miniprogram_npm') return
      walk(full, ext, out)
      return
    }
    if (path.extname(entry.name) === ext) {
      out.push(full)
    }
  })
}

function runCompiler(exe, args, cwd) {
  const result = spawnSync(exe, args, { cwd, encoding: 'buffer', maxBuffer: 32 * 1024 * 1024 })
  return {
    exitCode: result.status === null ? -1 : result.status,
    stdoutBytes: result.stdout ? result.stdout.length : 0,
    stderrBytes: result.stderr ? result.stderr.length : 0,
    message: result.error ? String(result.error.message) : ''
  }
}

function compile(kind, exe, ext, argsBuilder) {
  const files = []
  walk(MP, ext, files)
  files.sort()
  const rows = files.map((full) => {
    const rel = path.relative(MP, full).replace(/\\/g, '/')
    const run = runCompiler(exe, argsBuilder(rel), MP)
    return { file: rel, exitCode: run.exitCode, stdoutBytes: run.stdoutBytes, stderrBytes: run.stderrBytes, message: run.message }
  })
  const failed = rows.filter((row) => row.exitCode !== 0)
  return {
    path: exe,
    total: rows.length,
    passed: rows.length - failed.length,
    failed: failed.length,
    files: rows
  }
}

const version = spawnSync(WCC, ['--help'], { encoding: 'buffer' }).stdout.toString('utf8').split(/\r?\n/)[0].trim()
const data = {
  capturedAt: new Date().toISOString(),
  note: 'Official WeChat DevTools standalone compilers executed on all WXML/WXSS files; validates syntax/compilation only, not simulator rendering or screenshot UI acceptance.',
  wcc: Object.assign({ version }, compile('wcc', WCC, '.wxml', (rel) => [rel])),
  wcsc: compile('wcsc', WCSC, '.wxss', (rel) => ['-lc', rel])
}
data.status = data.wcc.failed === 0 && data.wcsc.failed === 0 ? 'PASS' : 'FAIL'
fs.mkdirSync(EVIDENCE_DIR, { recursive: true })
fs.writeFileSync(OUT_FILE, JSON.stringify(data, null, 2), 'utf8')
console.log(JSON.stringify({
  status: data.status,
  wcc: data.wcc.passed + '/' + data.wcc.total,
  wcsc: data.wcsc.passed + '/' + data.wcsc.total,
  evidence: OUT_FILE
}, null, 2))
if (data.status !== 'PASS') {
  console.error(JSON.stringify(data.wcc.files.filter((f) => f.exitCode !== 0).concat(data.wcsc.files.filter((f) => f.exitCode !== 0)), null, 2))
  process.exit(1)
}