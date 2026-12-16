/**
 * 本地微信开发者工具模拟器设备切换辅助（仅用于 A2-4 四档真实 UI 验收，需先完全退出开发者工具）
 * 用法：node scripts/switch-wechat-devtools-device.js <device-list-index>
 * 说明：修改的是微信开发者工具本机用户数据（WeappLocalData/localstorage_*.json）的 device.current 与 deviceInfo，
 *       不修改项目业务文件。编辑前会在 logs/devtools-localstorage-backup/ 保存备份。
 * 设备索引示例：1 = iPhone 12/13 (Pro) 390x844；3 = iPhone 14/15 Pro Max 430x932；9 = Mac 13-inch and below 375x667；28 = A2-1 768x1024。
 */
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const ROOT = 'D:\\vibe coding\\EasyExam'
const STORE_DIR = 'C:\\Users\\Administrator\\AppData\\Local\\微信开发者工具\\User Data\\270d7310f77e162f7f0cb30ab692180c\\WeappLocalData'
const FILES = [
  path.join(STORE_DIR, 'localstorage_daab74d3da812635dc889722c84bf8d2.json'),
  path.join(STORE_DIR, 'localstorage_2176782898a3f9a1a468ececce49ab9c.json'),
  path.join(STORE_DIR, 'localstorage_d3c90c19bfc7e4f20696aba7e9ca998f.json')
]

const index = Number(process.argv[2])
if (!Number.isInteger(index) || index < 0) {
  console.error('usage: node switch-wechat-devtools-device.js <index>')
  process.exit(2)
}

try {
  const out = execFileSync('powershell.exe', ['-NoProfile', '-Command', "Get-Process -Name '微信开发者工具' -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Id"], { encoding: 'utf8' }).trim()
  if (out) {
    console.error('微信开发者工具仍在运行（PID ' + out + '），请先执行 cli.bat quit 并确认完全退出后再切换设备。')
    process.exit(3)
  }
} catch (_) { /* no process */ }

const backupDir = path.join(ROOT, 'logs', 'devtools-localstorage-backup')
fs.mkdirSync(backupDir, { recursive: true })
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const summary = []
const rawFiles = FILES.filter((file) => fs.existsSync(file))
if (rawFiles.length !== FILES.length) {
  console.error('缺少本地存储文件')
  process.exit(4)
}
const parsed = rawFiles.map((file) => ({ file, raw: fs.readFileSync(file, 'utf8') }))
parsed.forEach((item) => { item.json = JSON.parse(item.raw) })
const templateEntry = (parsed[0].json.device && parsed[0].json.device.list && parsed[0].json.device.list[index]) || null
if (!templateEntry) {
  console.error('设备索引不存在: ' + index)
  process.exit(5)
}
for (const item of parsed) {
  const json = item.json
  if (!json.device || !Array.isArray(json.device.list)) {
    console.error('本地存储缺少 device.list: ' + item.file)
    process.exit(5)
  }
  // 个别本地存储副本可能缺少自定义设备（如 768×1024），按基准列表补齐后同步索引。
  if (!json.device.list[index]) json.device.list[index] = JSON.parse(JSON.stringify(templateEntry))
  const backup = path.join(backupDir, path.basename(item.file).replace('.json', '') + '-' + stamp + '.json')
  fs.writeFileSync(backup, item.raw, 'utf8')
  json.device.current = index
  json.deviceInfo = JSON.parse(JSON.stringify(json.device.list[index].info))
  fs.writeFileSync(item.file, JSON.stringify(json), 'utf8')
  summary.push({
    file: path.basename(item.file),
    backup: path.relative(ROOT, backup).replace(/\\/g, '/'),
    current: index,
    name: json.device.list[index].name,
    desc: json.device.list[index].desc,
    model: json.deviceInfo.model
  })
}
console.log(JSON.stringify({ switchedTo: index, summary }, null, 2))