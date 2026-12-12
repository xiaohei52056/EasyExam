# Day 3-0 技术栈与依赖审计

- 审计基线：Git `ac6fb88`
- 审计对象：`easyexam-web`（Vue 管理端）、`easyexam-server`（Spring Boot）、本机构建/运行工具链
- 审计性质：只读。本阶段未安装任何依赖、未修改 `package.json` / `pom.xml`、未启动 Day 3-A。

---

## 1. 版本清单（实测）

### 1.1 前端

| 组件 | 版本 | 证据 |
| --- | --- | --- |
| Vue | 3.5.47 | `easyexam-web/package.json` dependencies |
| Vite | 8.4.2 | devDependencies |
| `@vitejs/plugin-vue` | 6.1.1 | devDependencies |
| Element Plus | 2.14.9 | dependencies |
| Pinia | 3.0.4 | dependencies |
| Vue Router | 4.6.3 | dependencies |
| Axios | 1.22.0 | dependencies |
| **ECharts** | **6.1.0（已安装、未使用）** | dependencies；`node_modules/echarts/package.json` 实测 6.1.0 |
| Node | 22.23.2 | `scripts/env.ps1` 固定；`node -v` 实测 |
| npm | 10.9.8 | 实测 |
| npm registry | `https://registry.npmmirror.com` | `npm config get registry` |

`package.json` scripts：`dev`（vite）、`build`（vite build）、`preview`（vite preview）。

### 1.2 后端

| 组件 | 版本 | 证据 |
| --- | --- | --- |
| Spring Boot | 3.5.16 | `easyexam-server/pom.xml:10` |
| Java 编译目标 | 17 | `pom.xml:21-22` |
| 本机 JDK | OpenJDK 21.0.13.1 LTS | `java -version` 实测（向下兼容 Java 17 目标） |
| Maven | 3.9.16 | `D:\maven\apache-maven-3.9.16\bin\mvn.cmd` |
| MyBatis-Plus | 3.5.19 | `pom.xml:23`、`:46-54` |
| JJWT | 0.12.6 | `pom.xml:25`、`:55-71` |
| Springdoc | 2.8.17 | `pom.xml:24`、`:77-81` |
| MySQL Connector/J | 由 Spring Boot BOM 管理 | `pom.xml:72-76` |
| JUnit 5 / Mockito | `spring-boot-starter-test` | `pom.xml:83-92` |

已声明的 starter：`web`、`validation`、`security`、`jdbc`、`mybatis-plus-spring-boot3-starter`、`mybatis-plus-jsqlparser`、`springdoc-openapi-starter-webmvc-ui`。

**没有 `poi`、`poi-ooxml`、`easyexcel`、`commons-csv`、`opencsv` 等任何表格导出依赖。**

### 1.3 数据库与工具

| 组件 | 版本 |
| --- | --- |
| MySQL Server | 8.0.39（服务 `MySQL80`，端口 3306） |
| MySQL 客户端 | `D:\mysql-8.0.39\bin\mysql.exe` |
| Git | 2.50.1.windows.1 |

---

## 2. 前端依赖与能力分析

### 2.1 ECharts：已安装、零引用

- `package.json` 中有 `"echarts": "6.1.0"`。
- `src` 目录内搜索 `echarts` 命中 **0** 次；`main.js` 未注册；无任何图表组件。
- `node_modules/echarts/core.js`、`charts.js` 存在，支持按需注册（`echarts/core` + `BarChart/LineChart/PieChart` + `GridComponent/TooltipComponent` 等）。
- **结论：D3-B 不需要安装依赖，只需新增图表组件并按需引入，避免全量引入导致包体过大。**

### 2.2 Excel/文件导出能力：完全缺失

全库搜索 `xlsx|exceljs|file-saver|createObjectURL|responseType` 在 `src` 内命中 **0** 次。

- 无前端表格生成库。
- 无 Blob 下载工具函数。
- 无 `a.download` 点击保存代码。
- 无后端导出接口。

### 2.3 请求封装对二进制下载的影响（关键）

`src/api/http.js` 现状：

```js
const http = axios.create({ baseURL: '/api', timeout: 10000 })
// 响应拦截器
(response) => {
  const body = response.data
  if (body && typeof body.code === 'number' && body.code !== 0) {
    return Promise.reject(new Error(body.message || '请求失败'))
  }
  return body
}
```

分析：

| 场景 | 当前行为 | 风险 |
| --- | --- | --- |
| 后端返回 JSON（现有全部接口） | 返回 `{code,message,data}` 信封 | 正常 |
| 后端返回 `application/octet-stream`，未设 `responseType` | Axios 按文本/JSON 尝试解析，可能得到字符串或乱码 | 文件损坏 |
| 设置 `responseType: 'blob'` 后成功 | 拦截器返回 Blob，`typeof body.code` 为 `undefined`，直接返回 Blob | 可用，但需调用方自行处理 |
| 设置 `responseType: 'blob'` 但后端返回 401/500 JSON | `error.response.data` 是 Blob，`body?.message` 为 undefined | 错误提示丢失 |

**结论：D3-C 不能直接复用现有 `http` 实例的默认调用方式。** 需要在 `http.js` 增加一个独立的 `download()` 封装（`responseType: 'blob'` + 解析 Blob 内的 JSON 错误 + `Content-Disposition` 文件名），或在 `api/` 下新建 `export.js` 使用裸 Axios 实例。改动范围小，但属于新增基础设施，必须在 Day 3-C 的改动清单中单列。

### 2.4 路由与布局扩展成本

- 新增成绩页需要在 `src/router/index.js` 增加路由（并保持 `meta.requiresAuth`/TEACHER 守卫）。
- `App.vue` 顶部导航为硬编码 5 项，需要增加“成绩管理”入口。
- 现有页面无 `el-tabs`/`el-drawer` 使用先例；成绩详情若用抽屉，需要新引入组件标签（Element Plus 已全量注册，无装包成本）。
- `styles.css` 已有统一页面容器/表格样式，可复用。

### 2.5 前端构建兼容性

- Vite 8.4.2 要求 Node ≥ 20.19 / 22.12；本机 Node 22.23.2 满足。
- 现有 `vite.config.js` 仅配置 `server.host/port/strictPort/proxy`，无 `build.rollupOptions`，ECharts 按需引入后无需改构建配置。
- 无 TypeScript、无 ESLint/Prettier 配置；Day 3 保持纯 JS，不引入新工具链。

---

## 3. 后端依赖与能力分析

### 3.1 Excel 生成能力

| 方案 | 依赖 | 本机可行性 | 评价 |
| --- | --- | --- | --- |
| A. CSV（UTF-8 BOM） | **零依赖**（`PrintWriter`/`OutputStream`） | 立即可用 | Excel 可直接打开；不支持多 sheet、样式、列宽；实现 30 行内 |
| B. Apache POI（`poi-ooxml`） | 新增 2～4 个 jar（poi、poi-ooxml、xmlbeans、commons-compress 等） | 本机 Maven 本地仓库 `D:\maven-repo` **无缓存**，需联网从阿里云镜像下载 | 真 `.xlsx`，支持样式；首次构建需网络，存在失败风险 |
| C. EasyExcel | 新增阿里依赖（内部依赖 POI） | 同上，且体积更大 | 本项目数据量小，收益低 |
| D. 前端 SheetJS | npm 新增 `xlsx` | npm 镜像可用 | 需把全量成绩传到前端再生成，泄露面更大，不推荐 |

**推荐：D3-C 首版采用方案 A（CSV + UTF-8 BOM，`.csv` 扩展名）。** 理由：

1. 零新增依赖，符合“不引入不必要第三方服务/组件”的项目约束。
2. Excel 双击可直接打开，中文不乱码（BOM）。
3. 教师端导出需求是“拿到成绩表”，CSV 足够；真 xlsx 属于 P1 增强。
4. 若负责人坚持 `.xlsx`，再单列“新增 POI 依赖 + 联网下载 + 构建验证”作为独立子阶段，不与其他模块混做。

### 3.2 Maven 本地仓库现状

- 用户级 `~/.m2/settings.xml` 配置：`<localRepository>D:\maven-repo</localRepository>`，镜像 `https://maven.aliyun.com/repository/public`，`<offline>false</offline>`。
- `D:\maven-repo\org\apache\poi`、`D:\maven-repo\com\alibaba\easyexcel`、`D:\maven-repo\org\apache\commons\commons-compress` **均不存在**。
- 结论：新增 POI 必然触发联网下载；本机当前网络可用性未在本阶段验证（不安装依赖），实施时需预留失败回退（回退 CSV）。

### 3.3 后端文件下载能力

- `spring-boot-starter-web` 已包含 `ResponseEntity`、`ContentDisposition`、`MediaType`，可直接返回 `byte[]` 或 `StreamingResponseBody`。
- 现有代码中**没有任何** `ResponseEntity<byte[]>`、`OutputStream`、`Content-Disposition` 使用先例。
- `SecurityConfig` 对 `/api/exams/**` 要求 TEACHER，导出接口放在该前缀下可自动受保护；但需注意：浏览器直接 `window.open` 下载不会带 `Authorization` 头，**导出必须走 Axios blob + Header 注入**，不能简单 `window.location.href`。

### 3.4 统计计算能力

- 无聚合 SQL、无 Mapper XML；MyBatis-Plus 仅用于 CRUD。
- 可选实现：
  - A. 服务层把记录列表查出来后用 Java Stream 计算（`count/avg/max/min/分布桶/状态计数`）。数据量小，简单可控，**推荐**。
  - B. 自定义 `@Select` 聚合 SQL（`AVG/MAX/MIN/GROUP BY`）。需要写 SQL 与测试，收益低。
- 结论：D3-B 推荐 A，避免引入 SQL 维护成本；后续数据量大再优化。

---

## 4. 构建与运行链

| 环节 | 命令/脚本 | 关键事实 |
| --- | --- | --- |
| 后端启动 | `scripts/run-server.ps1` | 读取 `scripts/.env.local` 注入 `DB_*`；Maven fallback `D:\maven\apache-maven-3.9.16\bin\mvn.cmd`；`spring-boot:run` |
| 前端启动 | `scripts/run-web.ps1` | 先执行 `scripts/env.ps1` 固定 Node 22.23.2；`npm run dev`；端口 5173 |
| 前端构建 | `npm run build` | 目前未在 Day 3-0 执行（审计阶段不构建） |
| 数据库 | MySQL80 服务 | `database/01_schema.sql` 等脚本 |
| 小程序 | 微信开发者工具 | 与 Day 3 的网页端改动无直接依赖 |

注意：

- 本机存在多套 JDK/Maven（`D:\apache-maven-3.6.3`、`D:\maven`），脚本已固定使用 3.9.16。
- `application.yml` 中 `app.version=0.3.0-day2`，Day 3 完成后应升级为 `0.4.0-day3`（属于代码改动，Day 3 执行，不在本阶段）。
- 后端 Jackson 全局时间格式 `yyyy-MM-dd HH:mm:ss`，新增 DTO 的 `LocalDateTime` 字段自动遵循；前端不得传 ISO `T` 格式。

---

## 5. 依赖变更评估（Day 3 需要新增什么）

| 模块 | 前端新增 | 后端新增 | 数据库变更 | 结论 |
| --- | --- | --- | --- | --- |
| D3-A 成绩管理 | 无 | 无 | 无 | 零依赖 |
| D3-B ECharts 统计 | 无（echarts 已装） | 无 | 无 | 零依赖 |
| D3-C Excel 导出 | 无（若走 CSV） | 无（若走 CSV） | 无 | 零依赖；若走 xlsx 则后端 +POI |
| D3-D 历史答题详情 | 无 | 无 | 无 | 零依赖 |

**Day 3 的唯一潜在新增依赖点是 D3-C 的真 `.xlsx` 方案。** 建议首版避开，确保 72 小时交付稳定。

---

## 6. 技术风险

| 编号 | 风险 | 触发条件 | 缓解 |
| --- | --- | --- | --- |
| T1 | 新增 POI 依赖下载失败 | 网络受限/镜像不可用 | 首版 CSV；POI 作为可选增强，失败即回退 |
| T2 | ECharts 全量引入导致包体过大 | `import * as echarts from 'echarts'` | 使用 `echarts/core` 按需注册 |
| T3 | 下载请求不带 JWT | 使用 `window.open`/`<a href>` | 统一走 Axios blob + 拦截器注入 token |
| T4 | Blob 错误响应无法解析 | 后端 401/500 返回 JSON | `download()` 内判断 `Blob.type`，读文本转 JSON 抛错 |
| T5 | 统计空集除零 | 0 条记录的考试 | 返回 `null` 或 0，并前端显示“暂无数据” |
| T6 | 时间格式不一致 | 新接口返回 ISO 格式 | 沿用 `LocalDateTime` + 全局 Jackson 配置 |
| T7 | 路由守卫遗漏 | 新页面未加 TEACHER 校验 | 复用现有 `beforeEach`，所有新路由默认受保护 |
| T8 | 全量 Element Plus 已存在，新增组件无装包风险 | — | 无 |

---

## 7. 未确认事项

1. 是否接受 CSV 作为“Excel 导出”的交付形态（可被 Excel 直接打开）。
2. 若必须 `.xlsx`，是否允许联网新增 POI 依赖（当前本地仓库无缓存）。
3. ECharts 图表类型偏好（柱状分布图 + 饼图通过率 + 折线趋势？）需在 Day 3-B 前确认。
4. 是否需要“首页数据看板”而非仅考试详情页统计。

---

## 8. 审计证据

- `easyexam-web/package.json`、`package-lock.json`、`node_modules/echarts/package.json`
- `easyexam-web/src/main.js`、`src/api/http.js`、`vite.config.js`
- `easyexam-server/pom.xml`
- `scripts/env.ps1`、`scripts/run-server.ps1`、`scripts/run-web.ps1`
- `~/.m2/settings.xml`（`localRepository=D:\maven-repo`，阿里云镜像，offline=false）
- `node -v`、`npm -v`、`java -version`、`mvn -v`、`mysql --version`、`git --version` 实测
