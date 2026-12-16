# 考易通 EasyExam V1.1 A2-0 Git 分支与历史拓扑审计

> 阶段：V1.1 A2-0（只读审计）
> 审计时间：2026-12-16
> 审计仓库：`D:\vibe coding\EasyExam`
> 审计命令：`git status --short --branch`、`git branch -avv`、`git log --oneline --decorate --graph --all -30`、`git log --format='%H %s' main..HEAD`、`git cat-file -t`、`git merge-base --is-ancestor`、`git branch --contains`、`git branch --no-merged HEAD`、`git remote -v`、`git tag`

---

## 1. 当前工作区状态

执行结果：

```text
$ git status --short --branch
## feature/v1.1-a1-teacher-question-ui

$ git rev-parse HEAD
14ccf47f314d95e1f736094460dd9ea869bcf1a6

$ git remote -v
（无输出：未配置远程仓库）

$ git tag
（无输出：无标签）
```

- 当前分支：`feature/v1.1-a1-teacher-question-ui`
- 当前 HEAD：`14ccf47f314d95e1f736094460dd9ea869bcf1a6`
- 工作区：clean（`git status --short` 为空）
- 未配置 remote，因此不存在可判定的“已推送/未推送提交”；全部提交目前仅存在于本地仓库。
- A2-0 开发前未执行任何 merge / rebase / cherry-pick / reset / 分支删除。

---

## 2. 实际分支列表

```text
$ git branch -avv
  feature/v1.1-a1-domain              319de83 docs: add v1.1 student mini program page plan
  feature/v1.1-a1-file-storage        efb59b7 docs: record v1.1 a1-2 acceptance
* feature/v1.1-a1-teacher-question-ui 14ccf47 docs: record v1.1 a1-3 acceptance
  main                                583f3f4 docs: complete v1.1 phase a0 audit and redesign specification
```

| 分支 | 指向提交（短） | 指向提交（完整） | 性质 |
|---|---|---|---|
| `main` | `583f3f4` | `583f3f400d72a4a40a66259194b6f02ada4aa382` | V1.0 + V1.1 A0 设计基线 |
| `feature/v1.1-a1-domain` | `319de83` | `319de832f9d3685a5069fd7a9b48f6271448def6` | A1-1 题库领域/快照 + 学生端页面规划 |
| `feature/v1.1-a1-file-storage` | `efb59b7` | `efb59b72cb82d0cd907ab3dc4f5b6616051b1468` | A1-2 文件存储验收提交 |
| `feature/v1.1-a1-teacher-question-ui`（当前） | `14ccf47` | `14ccf47f314d95e1f736094460dd9ea869bcf1a6` | A1-3 教师端七题型题库页面验收提交 |

`git branch --no-merged HEAD`：空（无分支尚未整合进当前 HEAD）。

---

## 3. 实际提交拓扑图

```text
* 14ccf47 (HEAD -> feature/v1.1-a1-teacher-question-ui) docs: record v1.1 a1-3 acceptance
* 2dc40a7 test: add teacher question form coverage
* 3b29e61 feat: integrate seven question types with question api
* c6cb8a9 feat: add teacher media and code question forms
* dc69149 feat: add teacher fill and short question forms
* efb59b7 (feature/v1.1-a1-file-storage) docs: record v1.1 a1-2 acceptance
* 61626d6 test: add file security and storage coverage
* a4133ae feat: add file deletion and reference protection
* 545937d feat: implement authenticated file upload and download
* c3de004 feat: add file storage abstraction
* 319de83 (feature/v1.1-a1-domain) docs: add v1.1 student mini program page plan
* 3a617e8 docs: record v1.1 a1-1 acceptance
* f6367b1 test: add v1.1 question model compatibility coverage
* e7254c4 feat: extend paper snapshot for new question types
* 15cfc29 feat: add v1.1 question type domain models
* 583f3f4 (main) docs: complete v1.1 phase a0 audit and redesign specification
* d03be8f docs: record day 3-f final commits
* a232e34 docs: complete day 3 final acceptance
* ...（V1.0 历史）
```

- 提交图为严格单线历史（每个提交只有一个父提交），不存在未合并分支分叉。
- `feature/v1.1-a1-domain`、`feature/v1.1-a1-file-storage` 分别停在 A1-1+PAGE-PLAN、A1-2 验收提交，是历史检查点分支，不是并行未集成分支。
- A1-3 分支在 A1-2 验收提交之上新增 5 个提交（`dc69149`、`c6cb8a9`、`3b29e61`、`2dc40a7`、`14ccf47`）。

---

## 4. 验收提交存在性与祖先关系（逐项核实）

| 验收项 | 任务书给出的提交 | `git cat-file -t` | 实际提交主题 | 是当前 HEAD 祖先 | 所在分支 |
|---|---|---|---|---|---|
| A1-3 最终验收 HEAD | `14ccf47f314d95e1f736094460dd9ea869bcf1a6` | commit | `docs: record v1.1 a1-3 acceptance` | 是（HEAD 本身） | `feature/v1.1-a1-teacher-question-ui` |
| A1-2 最终验收 HEAD | `efb59b72cb82d0cd907ab3dc4f5b6616051b1468` | commit | `docs: record v1.1 a1-2 acceptance` | 是 | `feature/v1.1-a1-file-storage`、`feature/v1.1-a1-teacher-question-ui` |
| A1-1 最终验收 HEAD | `3a617e8a97438c05ed55fa982a623188c2ac57f5` | commit | `docs: record v1.1 a1-1 acceptance` | 是 | 全部分支链（含 `main` 之后历史） |
| 学生端页面规划提交 | `319de832f9d3685a5069fd7a9b48f6271448def6` | commit | `docs: add v1.1 student mini program page plan` | 是 | `feature/v1.1-a1-domain` 及以上 |
| V1.1 A0 / V1.0 Day 3-F 基线 | `583f3f400d72a4a40a66259194b6f02ada4aa382` | commit | `docs: complete v1.1 phase a0 audit and redesign specification` | 是 | `main` 及以上 |

核实结论：

| 检查项 | 结果 |
|---|---|
| 当前分支名称 | `feature/v1.1-a1-teacher-question-ui` |
| 当前 HEAD | `14ccf47f314d95e1f736094460dd9ea869bcf1a6` |
| A1-3 是否包含 A1-2 | **是**（`git merge-base --is-ancestor efb59b7... HEAD` 退出码 0；线性父子链：A1-2 → A1-3 的 5 个提交） |
| A1-2 是否包含 A1-1 | **是**（`git merge-base --is-ancestor 3a617e8... efb59b7...` 退出码 0；A1-1 → PAGE-PLAN → A1-2 的 5 个提交 → A1-2） |
| PAGE-PLAN 是否处于正确历史线上 | **是**，`319de83` 位于 A1-1 验收提交之后、A1-2 文件存储实现之前，并是当前 HEAD 的祖先 |
| 是否存在多个功能分支尚未整合 | **否**：`git branch --no-merged HEAD` 为空；其它分支都是当前 HEAD 的祖先检查点 |
| `main` 是否落后于已验收成果 | **是**：`git rev-list --count main..HEAD` = **15** 个提交；`main` 仅到 A0 提交 `583f3f4`，尚未包含 A1-1、PAGE-PLAN、A1-2、A1-3 |
| 是否存在未提交文件或未提交修改 | **否**：开始审计时 `git status --short` 为空 |
| 是否存在未推送提交 | 未配置 `git remote`，无法定义推送状态；当前全部提交都在本地仓库，评审/交付依赖本地 Git 历史 |

---

## 5. 对 A2-0 任务书问题的直接回答

1. **A1-3 的历史是否包含全部已验收成果？**
   包含。A1-1、PAGE-PLAN、A1-2、A1-3 均在一条线性历史上，无缺失提交，无须额外 merge/cherry-pick 才能得到统一基线。

2. **推荐的 A2 集成基线**
   - 推荐基线：`14ccf47f314d95e1f736094460dd9ea869bcf1a6`（当前 `feature/v1.1-a1-teacher-question-ui` HEAD，A1-3 最终验收提交）。
   - 理由：它是当前唯一同时包含 V1.0、A0、A1-1、PAGE-PLAN、A1-2、A1-3 的线性顶点，工作区 clean，130 项后端测试与 A1-3 验收证据均基于它。

3. **推荐的 A2 开发分支命名**
   - 建议：`feature/v1.1-a2-student-exam`（从上述基线创建）。
   - 本阶段（A2-0）不创建该分支，仅提出建议。

4. **是否需要先进行单独的集成阶段？**
   - **不需要**额外的合并型集成阶段：所有已验收成果已经在同一线性历史上且无未整合分支。
   - **可选的仓库整理动作**：若负责人希望 `main` 也追上已验收成果，可在 A2-1 开始前经负责人确认后执行一次非破坏性 fast-forward（`main` 从 `583f3f4` 前进到 `14ccf47`）；该动作不是 A2 开发前置阻塞项，A2-0 未执行。

5. **A2-0 对分支策略的约束提醒**
   - 不得将 A2 开发直接堆在旧检查点分支 `feature/v1.1-a1-domain` / `feature/v1.1-a1-file-storage` 上（会丢失后续 A1 成果）。
   - A2-0 新增文档提交到当前分支后，新的 HEAD 将成为 A2-0 审计交付提交；A2-1 应从负责人验收后的 A2-0 提交创建开发分支，或在负责人明确指示下继续使用当前分支。

---

## 6. 关键结论

- **统一基线已存在**：`14ccf47` 线性包含 A1-1、PAGE-PLAN、A1-2、A1-3。
- **无未集成功能分支**。
- **`main` 落后 15 个提交**（未包含 V1.1 A1 全部成果），需在验收记录中明确，不应误以 `main` 作为 A2 起点。
- **无远程仓库与标签**，不存在远程同步或未推送判断。
- A2-0 未执行任何分支整合操作。