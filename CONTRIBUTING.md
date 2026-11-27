# 贡献指南

谢谢愿意补充信息！这个站点是**数据驱动**的：页面自动从 `src/content/` 下的 JSON 生成。你只需要按格式加数据，不需要写前端代码。

## 三种贡献方式

### 方式 A：用站内「提交信息」页面（推荐，最不容易出错）

打开 `submit/` 页面 → 填表 → 生成 JSON → 点「在 GitHub 上创建文件」→ 勾选创建新分支 → Propose new file → Create pull request。

### 方式 B：直接改 JSON 提 PR（适合熟悉 Git 的同学）

1. Fork 仓库并新建分支。
2. 在 `src/content/editions/` 下新建或修改文件。
3. 本地跑 `npm run validate`，通过后提交 PR。

### 方式 C：提 Issue

在 Issues 里选「补充 / 纠错竞赛信息」，写清楚来源。维护者会处理。

## 数据模型

数据分两层：

```
src/content/
├── series/          # 竞赛系列：长期稳定的元信息，一个系列一个文件
│   └── nuedc.json
└── editions/        # 某一届：具体时间，一届一个文件
    ├── nuedc-2023.json
    └── nuedc-2025.json
```

### 系列 `series/<id>.json`

```json
{
  "$schema": "../../../schemas/series.schema.json",
  "id": "nuedc",
  "name": "全国大学生电子设计竞赛",
  "aliases": ["电赛", "NUEDC"],
  "category": "electronic",
  "level": "national",
  "organizer": "教育部高等教育司、全国大学生电子设计竞赛组委会",
  "officialUrl": "http://nuedc.xjtu.edu.cn/",
  "cadenceHint": "odd-year",
  "summary": "一句话介绍。",
  "tags": ["电子设计", "硬件"]
}
```

- `id`：稳定英文标识（小写字母/数字/连字符），文件名必须叫 `<id>.json`。
- `category`：`cs` / `electronic` / `interdisciplinary`。
- `level`：`school` / `provincial` / `national` / `international`。
- `cadenceHint`：`annual` / `odd-year` / `even-year` / `biennial`。只在历史数据不足时用于推算。

### 届次 `editions/<seriesId>-<year>.json`

```json
{
  "$schema": "../../../schemas/edition.schema.json",
  "seriesId": "nuedc",
  "year": 2025,
  "label": "2025 年",
  "temporal": {
    "precision": "day",
    "start": "2025-07-30",
    "end": "2025-08-02"
  },
  "signup": {
    "start": "2025-04-01",
    "end": "2025-06-10",
    "note": "校内报名"
  },
  "milestones": [
    { "type": "prelim", "label": "校内选拔", "date": "2025-05-24" },
    { "type": "final", "label": "决赛", "date": "2025-08-07", "note": "具体时间以通知为准" }
  ],
  "status": "scheduled",
  "links": [{ "label": "官方通知", "url": "https://example.com/notice" }],
  "sources": [
    {
      "url": "https://example.com/notice",
      "title": "关于组织参加 2025 年电赛的通知",
      "checkedAt": "2026-11-27"
    }
  ],
  "summary": "这一届的补充说明。"
}
```

#### 时间精度：三选一

| 精度 | 什么时候用 | 写法 |
|---|---|---|
| `day` | 官方给了具体日期 | `{"precision":"day","start":"2027-08-06","end":"2027-08-09"}`（单日可省略 `end`） |
| `month` | 官方只说了月份/季节 | `{"precision":"month","from":"2027-04","to":"2027-06","note":"省赛 4 月、国赛 6 月"}` |
| `year` | 只知道哪一年 | `{"precision":"year","year":2027,"note":"具体时间待通知"}` |

**不要为了“看起来完整”编一个具体日期。** 不确定就用月或年精度，页面对应的展示方式已经做好。

#### 其他字段

| 字段 | 必填 | 说明 |
|---|---|---|
| `seriesId` | 是 | 必须对应 `series/` 里的 id |
| `year` | 是 | 届次年份，要和 `temporal` 的年份对得上 |
| `label` | 否 | 展示标签，如「2025 年」「第十七届」 |
| `signup` | 否 | 报名窗口。学生最关心，有就填 |
| `milestones` | 否 | 关键时间节点，带 `type`（`signup`/`material`/`prelim`/`final`/`result`/`other`）、`label`、`date`，可选 `note`。卡片会显示最近的一个；可以早于/晚于比赛时间（报名、结果公示），偏离 180 天以上会提醒 |
| `status` | 否 | `scheduled` / `cancelled` / `postponed`，默认 `scheduled` |
| `links` | 否 | 通知、官网等链接 |
| `sources` | 是 | 至少一条，含 `url` + `checkedAt`（核对的日期） |
| `summary` | 否 | 这一届的补充说明 |
| `resultUrl` | 否 | 获奖名单/结果公示链接 |

## 四条铁律

1. **不编日期**：不知道就降精度。
2. **不改旧届**：往届是历史；官方更正时要在 PR 里说明。
3. **必须有来源**：没有来源的日期不应该出现在页面上。
4. **新增一届 = 新建一个文件**：不要覆盖旧文件。

## 新增一个竞赛系列

需要两个文件：

1. 复制 `templates/series.json` 为 `src/content/series/<id>.json`，改 `id`、`name` 等。
2. 复制 `templates/edition.json` 为 `src/content/editions/<id>-<year>.json`，改 `seriesId`、`year` 和日期。

也可以在「提交信息」页面展开「要新增一个还没收录的竞赛？」，用两个预填模板的按钮在 GitHub 上创建。

## 本地验证

```bash
npm install
npm run validate   # 结构 + 跨文件校验（CI 也会跑）
npm test           # 时间推算测试
npm run build      # 构建
```

## 日历订阅

- 全站：`/calendar.ics`
- 单个系列：`/series/<id>/calendar.ics`（例如 `/series/nuedc/calendar.ics`）

日历只包含「事实」：具体日期的比赛、报名截止、关键时间节点；预计时间不会写进日历。

## 本地验证

`npm run validate` 会检查：

- JSON Schema（字段类型、枚举、日期格式、URL、必填字段）；
- 文件名与 `id` / `seriesId`-`year` 是否一致；
- `seriesId` 是否存在、同系列同年是否重复；
- 日期先后、报名是否晚于比赛、年份是否与赛程一致；
- 来源日期不能是未来。

## 审核标准（维护者）

- 来源能打开，且确实是官方/学院通知；
- 没有凭印象填的日期；
- 没有覆盖旧届；
- 系列/年份不重复。

格式问题交给 CI，人只审内容真假。
