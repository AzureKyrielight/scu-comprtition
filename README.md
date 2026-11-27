# 川大竞赛信息站

四川大学计算机 / 电子信息类竞赛信息的**非官方**整理：时间轴、报名截止、往届记录，以及「按往届规律推算、明确标注为非官方」的预计档期。

- 线上地址（部署后）：`https://azurekyrielight.github.io/scu-comprtition/`
- 日历订阅：`/calendar.ics`
- 对外数据：`/data/competitions.json`

> 信息以官方通知为准；每条记录都带来源链接。

## 它解决什么问题

竞赛信息散落在教务处通知、学院群、官网公告里，而且每年时间不一样。这个站点做三件事：

1. **把已知的官方时间整理成时间轴**，按「现在可以关注 / 接下来 / 往期」组织。
2. **把“还不知道”也表达出来**：只知道月份就显示月份，只知道年份就显示年份；完全没有官方时间时，按往届规律推算一个「预计档期」，并用虚线卡片 + 「预计·非官方」明确标注，绝不冒充官方。
3. **让同学能一起补充**：站内「提交信息」页面填表 → 自动生成符合格式的 JSON → 一键在 GitHub 上开 PR；维护者合并后页面自动更新。

## 功能

- 首页时间轴：现在可以关注 / 接下来 / 预计档期 / 日期未定 / 往期（可折叠）
- **关键时间带类型**：报名截止、材料提交、初赛、决赛、结果公示；卡片自动显示「最近的一个」
- 按类别（计算机 / 电子信息 / 交叉学科）、级别（校 / 省 / 国家 / 国际）、关键词筛选；**筛选条件写进 URL**，可以直接分享「只要计算机类」
- 「今天」由浏览器按北京时间计算，页面不会因为长期不重新构建而状态过期
- 每条记录展示来源、核对日期；系列详情页有历届表格和关键时间
- 日历订阅：全站 `.ics`，以及**每个系列独立订阅** `/series/<id>/calendar.ics`
- 深色模式、移动端适配
- 提交生成器：浏览器内校验并生成 GitHub 预填新建文件链接（无需后端、无需 token）

## 技术栈

| 部分 | 选择 | 为什么 |
|---|---|---|
| 站点框架 | [Astro](https://astro.build/) 7（静态输出） | 零 JS 框架运行时，页面生成静态 HTML，够用且好交接 |
| 样式 | 一份原生 CSS（CSS 变量 + 深色模式） | 不引入 Tailwind 构建链，少一层依赖 |
| 数据 | JSON 文件 + JSON Schema（Ajv 校验） | Git 即数据库，每次修改可追溯 |
| 日期逻辑 | 纯函数 `src/lib/temporal.mjs` | 构建时和浏览器共用同一份逻辑 |
| CI/CD | GitHub Actions → GitHub Pages | 免费、与仓库同源、无需服务器 |
| 测试 | Node 内置 `node:test` | 零依赖 |

没有后端、没有数据库、没有服务器；仓库就是数据库。

## 目录结构

```
.
├── src/
│   ├── config.mjs              # 仓库名 / 站点地址（换仓库/域名只改这里）
│   ├── content/
│   │   ├── series/             # 一个竞赛系列一个文件（长期元信息）
│   │   └── editions/           # 一届一个文件（具体时间，命名 <seriesId>-<year>.json）
│   ├── lib/
│   │   ├── dates.mjs           # 日期工具
│   │   ├── temporal.mjs        # 精度 / 状态 / 推算（构建与浏览器共用）
│   │   ├── render.mjs          # 时间轴 HTML 渲染（构建与浏览器共用）
│   │   ├── data.mjs            # 构建时读取 JSON
│   │   └── ics.mjs             # 生成日历
│   ├── pages/                  # 首页 / 系列详情 / 往届 / 提交页 / 404 / ics / json
│   ├── scripts/                # 浏览器端逻辑
│   └── styles/global.css
├── schemas/                    # JSON Schema（编辑器、CI、提交页共用）
├── scripts/validate.mjs        # 结构 + 跨文件校验
├── tests/                      # 时间推算与渲染测试
├── templates/                  # 新增系列时的文件模板
├── docs/design-review.md       # 设计评审与架构说明
└── .github/workflows/          # CI + 部署
```

## 本地开发

需要 Node.js ≥ 22.23。

```bash
npm install
npm run dev        # http://localhost:4321/scu-comprtition/
npm run validate   # 只校验数据
npm test           # 单元测试
npm run build      # 构建到 dist/（会自动先跑 validate）
npm run preview    # 预览构建产物
```

## 怎么提交一条竞赛信息

1. 打开站点的 **提交信息** 页面（本地是 `/scu-comprtition/submit/`）。
2. 选择竞赛系列、填届次年份，选择时间精度：
   - 具体日期：填开始/结束日期；
   - 只知道月份：填 `2027-04` ~ `2027-06` 这样的月份；
   - 只知道年份：只填年份。
3. 填报名窗口（有就填，学生最关心这个）、来源链接（必填）。
4. 点「生成 JSON」→ 点「在 GitHub 上创建文件」。
5. 在 GitHub 页面里：
   - 勾选 **Create a new branch for this commit and start a pull request**；
   - 点 **Propose new file**；
   - 点 **Create pull request**。
6. 维护者合并后，Actions 会自动构建并部署，页面更新。

要新增一个还没收录的竞赛（系列），需要两个文件，见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 打不开 / 404 怎么办

1. 确认改动已经 **push** 到 GitHub 的 `main`：本地有 commit 不等于远端有。
2. 仓库 **Settings → Pages → Source** 必须是 **GitHub Actions**。
3. 打开 **Actions**，确认 `Deploy to GitHub Pages` 最近一次运行是绿色；红色就点进去看日志。
4. 刚 push 或首次部署，等 1–2 分钟，再用无痕窗口打开。
5. 国内网络访问 GitHub Pages 可能不稳定：换手机流量或其他网络测试。长期不稳定再考虑 Cloudflare 镜像或国内托管（见 `docs/design-review.md` 附录 D）。

## 第一次部署

1. 把仓库推到 GitHub（默认分支 `main`）。
2. 仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**（必须选这个，否则部署 workflow 会失败）。
3. 推送到 `main` 后，`.github/workflows/deploy.yml` 会自动构建并部署。
4. 地址是 `https://<owner>.github.io/<repo>/`。
5. 建议在 **Settings → Branches** 开启分支保护：要求 CI 的 `validate` 检查通过后再合并，这样坏数据进不了主分支。

### 改仓库名 / 绑定域名

编辑 `src/config.mjs`：

- `REPO_OWNER` / `REPO_NAME`：GitHub 仓库信息（提交页生成 PR 链接用）；
- `SITE`：站点域名；
- `BASE`：项目页路径，**必须**是 `/<REPO_NAME>/`（如果是自定义域名根路径则改为 `/`）。

改完重新构建即可。别忘了同步 `astro.config.mjs`（它从 `src/config.mjs` 读取，无需改）。

## 数据规则

- **只存事实**：JSON 里只放官方/可核实的时间；预计时间由代码算，不写进数据。
- **不编日期**：不知道具体日期就用 `precision: "month"` 或 `"year"`。
- **不改旧届**：往届记录保留，作为历史。
- **必须有来源**：每条届次至少一个 `sources`。

详见 [CONTRIBUTING.md](CONTRIBUTING.md) 和 [docs/design-review.md](docs/design-review.md)。

## 维护者日常

- 审 PR：看来源是否可信、有没有编造日期；格式问题 CI 已经挡住。
- 每周看一次 Issue 和失效来源。
- 需要修数据逻辑时：`src/lib/temporal.mjs`（推算）和 `scripts/validate.mjs`（校验）。
- **删数据、分支保护、协作者、交接**：见 [docs/admin.md](docs/admin.md)。

## 还没做（后续可选）

- `/health` 数据体检页（来源过期、推算窗口已过、年份缺口）
- Issue 表单 → Actions 自动生成 PR（降低门槛，但要注意 `GITHUB_TOKEN` 权限）
- 官网变更监控 / 通知（只开 Issue 提醒，不自动改数据）
- 系列级 RSS、JSON-LD

## 免责声明

本仓库为同学自发整理，与学校官方无关。所有竞赛信息以主办方 / 学校官方通知为准。
