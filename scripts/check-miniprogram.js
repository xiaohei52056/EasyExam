const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const root = path.resolve(__dirname, '..', 'easyexam-miniprogram')
const errors = []
const checked = { js: 0, json: 0, wxml: 0, wxss: 0 }

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'miniprogram_npm') continue
      walk(full)
      continue
    }
    const ext = path.extname(entry.name)
    if (!['.js', '.json', '.wxml', '.wxss'].includes(ext)) continue
    if (ext === '.js') {
      try {
        execFileSync(process.execPath, ['--check', full], { stdio: 'pipe' })
        checked.js++
      } catch (error) {
        errors.push('JS 语法错误: ' + full + '\n' + (error.stderr ? error.stderr.toString() : error.message))
      }
    }
    if (ext === '.json') {
      try {
        JSON.parse(fs.readFileSync(full, 'utf8'))
        checked.json++
      } catch (error) {
        errors.push('JSON 解析错误: ' + full + '\n' + error.message)
      }
    }
    if (ext === '.wxml') {
      const text = fs.readFileSync(full, 'utf8')
      const stack = []
      const tagPattern = /<\/?([a-zA-Z][\w-]*)(\s[^<>]*?)?\/?>/g
      let match
      while ((match = tagPattern.exec(text)) !== null) {
        const raw = match[0]
        const tag = match[1]
        if (raw.startsWith('</')) {
          const last = stack.pop()
          if (last !== tag) {
            errors.push('WXML 标签不匹配: ' + full + ' 期望 </' + last + '>，实际 </' + tag + '>')
            break
          }
        } else if (!raw.endsWith('/>') && !['input', 'image', 'icon', 'progress', 'slider', 'switch', 'textarea'].includes(tag)) {
          stack.push(tag)
        }
      }
      if (stack.length > 0) {
        errors.push('WXML 存在未闭合标签: ' + full + ' -> ' + stack.join(','))
      }
      checked.wxml++
    }
    if (ext === '.wxss') checked.wxss++
  }
}

walk(root)
const appJson = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'))
for (const page of appJson.pages) {
  for (const ext of ['.js', '.json', '.wxml', '.wxss']) {
    const file = path.join(root, page + ext)
    if (!fs.existsSync(file)) errors.push('页面文件缺失: ' + file)
  }
}
if (appJson.pages[0] !== 'pages/login/login') {
  errors.push('入口页不是登录页: ' + appJson.pages[0])
}

if (errors.length) {
  console.error(errors.join('\n'))
  process.exit(1)
}
console.log(JSON.stringify({ status: 'PASS', root, checked, pages: appJson.pages }, null, 2))
