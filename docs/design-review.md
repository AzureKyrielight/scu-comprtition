# 竞赛信息站：设计评审与重构提案

> 评审对象：分享对话中的「GitHub Pages + competitions.json + Astro」方案
> 评审时间：2026-11-27
> 结论先行：**方向对，骨架要动四处。**

原方案适合「一个人维护的静态页」，不太适合「一届届同学接力维护、数据只增不减、还要容忍大量未知日期」的院系级数据站。下面按 **架构 → 数据 → 时间 → 提交 → 前端 → 运维** 逐层给意见，最后有落地顺序。

---

## 0. 先说原方案哪里是对的

这些判断我完全同意，建议保留：

1. **静态站 + JSON 数据源 + Git 做审计**。零服务器、零成本、每次修改都可追溯，对科协这种「没有运维」的组织是正解。
2. **系列 / 届次两层模型**。系列稳定、届次独立，解决「每年时间不一样」的根本矛盾，比单层记录正确得多。
3. **状态不做手工填写，由日期推导**。避免「已结束的比赛还挂着进行中」。
4. **往届不删除**。历史本身就是这个站点的价值。
5. **Schema 作为数据门禁**。「非技术同学手写 JSON」最大的风险是语法和字段错，用机器挡比人肉审靠谱。
6. **自动化只开 PR、不直接改 main**。最后一道人工确认必须保留。

真正的问题不在「选什么框架」，而在下面四件事。

---

## 1. 四个会在真实使用中咬人的结构性问题

### 1.1 一个 `competitions.json` 是冲突制造机

原方案让所有贡献者改同一个数组文件。只要有两个人同时提 PR，**两个人都在文件末尾追加时，第二个 PR 必然冲突**，而冲突发生在 JSON 数组里，非技术同学基本无法自己解决——最后都变成你手工 rebase。

更隐蔽的问题是**字段漂移**：`seriesName`、`category` 在每个届次里重复存一份，两年后同一个系列出现两种写法，前端筛选就会分裂。

**结论：数据文件要按「一次修改一个文件」来切分。** 这也是为什么 Git 仓库里配置通常一个服务一个文件，而不是一个大 YAML。

### 1.2 「后来人打开就自动更新状态」在静态站是假的

原方案的 Astro 回答里，`进行中 / 即将开始 / 已结束` 是在 `index.astro` 的 frontmatter 里算的。Astro 默认 `output: 'static'`，frontmatter 只在**构建时**执行一次，算出来的状态会被写死进 HTML。

结果是：如果三个月没人提交，页面会一直停在构建那天的状态——「即将开始」的比赛可能已经结束两个月了，倒计时也冻结在构建日。原方案那句「后来人打开页面不需要任何维护，状态会自动变」**只有在每天重新构建时才成立**。

而 GitHub Actions 的定时构建本身也不牢靠（公开仓库长期无提交后定时任务可能被停用），等于把「页面是否准确」绑在一个会静默失效的机制上。

**结论：所有依赖「今天」的逻辑，一律不要写进 HTML，放到浏览器里按访问者当天日期算。** 页面 HTML 只承载静态事实，JS 负责把日期变成状态。这样永远不需要每日构建，也不会因为 cron 挂了而骗人。

### 1.3 一个 `status` 枚举承担了三件互不相干的事

原方案的 `status` 先后塞进了 `scheduled` / `tbd` / `cancelled` / `postponed` / `estimated`，同时又说「进行中/已结束由日期算」。这其实是三种正交语义被压进了一个字段：

| 维度 | 回答的问题 | 取值 |
|---|---|---|
| **精度** | 日期知道多细？ | 具体日期 / 月份 / 年份 / 完全不知道 |
| **来源** | 谁说的？可信吗？ | 官方公布 / 社区推算 |
| **命运** | 这届还办不办？ | 正常 / 取消 / 延期 |

压在一起的后遗症是 Zod 的 `refine` 越写越多（原方案已经写了 5 条），而且贡献者填错一个值，报错信息根本看不懂。拆成三个字段后，每条规则都只有一句话。

顺带一提：**原方案漏掉了学生最关心的那个时间——报名截止。** 「比赛 8 月 6 日到 9 日」对同学来说往往不如「报名 6 月 10 日截止」有用。报名窗口应该是一等公民，而不是可选字段。

### 1.4 把「猜的日期」写进 JSON，是最危险的一条

原方案后来提出用 `status: "estimated"` 把推算日期落库，还给了个算法：取最近三届月份众数、日期固定填 15 号、年份 +1。这条有三个硬伤：

- **它真的算错。** 全国大学生电子设计竞赛是**两年一届、在奇数年**举办的（2023 年 8 月 2—5 日、2025 年 7 月 30 日—8 月 2 日），用「上届年份 + 1」会推到 2026 这个根本不举办的偶数年；「挑战杯」课外学术科技作品竞赛同样是奇数年。越是「有规律」的比赛，这种朴素 +1 越容易翻车。
- **它伪造精度。** 把「预计 8 月」写成「2027-08-15」，等于凭空造了一个具体日子。日期一旦进了数据，后来人就分不清哪条是官方、哪条是猜的。
- **它无法撤回。** 猜测进了 Git 历史，官方公布后要一条条改；而如果算法改了呢？数据里的旧猜测不会跟着变。

**结论：JSON 里只存事实，不存猜测。推算放在渲染层，用「来源」标记区分，永远可以随算法升级而重算。** 这不是洁癖，是让后来人能信任这个页面的前提。

### 1.5 附带一笔：Astro 的 `id` 反噬了数据模型

原方案为了让 Astro 的 `file()` loader 能读 JSON 数组，被迫在每条记录里加 `id`，还要保证 `id = seriesId-year`。这是**工具约束倒推数据模型**。用「一个文件一条记录」后，文件名天然就是 id，这个字段可以消失。

---

## 2. 重构后的架构

### 2.1 一条原则

> **仓库是事实库，页面是事实的只读视图；时间相关的判断全部发生在视图层。**

对应到代码：

- `src/content/**`：只存人工确认过的事实（官方日期、来源、链接）。
- `src/lib/temporal.ts`：纯函数，输入「事实 + 今天」，输出「这一条现在该显示成什么样」。
- `src/components/**`：只负责把视图模型渲染成 HTML/样式。
- 浏览器端和构建端**共用同一个 `temporal.ts`**：构建端生成日历/详情页，浏览器端算首页状态。

### 2.2 分层

```
┌─────────────────────────────────────────────────────────────┐
│  事实层  src/content/series/*.json + editions/*.json         │
│          只有官方/可核实的信息，带 sources、checkedAt         │
└──────────────────────────┬──────────────────────────────────┘
                           │  Ajv 校验 + 跨文件校验脚本
┌──────────────────────────▼──────────────────────────────────┐
│  校验层  schemas/*.schema.json  ──► CI ──► 分支保护           │
│          同一份 schema 还给：GitHub 编辑器补全 / 提交页校验    │
└──────────────────────────┬──────────────────────────────────┘
                           │  import
┌──────────────────────────▼──────────────────────────────────┐
│  视图层  src/lib/temporal.ts                                 │
│          事实 → 统一 DateView（精度/来源/推算依据）            │
└───────┬──────────────────┬──────────────────┬───────────────┘
        │                  │                  │
   构建时静态页        浏览器按今天重算     构建时日历
   (详情/系列页)       (首页时间轴/状态)     (calendar.ics)
```

关键点：**没有「运行时后端」**。GitHub 仓库是数据库，Actions 是 CI/CD，浏览器是唯一会变化的执行环境。

### 2.3 目录

```
.
├── src/
│   ├── content/
│   │   ├── series/                 # 一个系列一个文件：长期稳定的元信息
│   │   │   ├── nuedc.json
│   │   │   └── cumcm.json
│   │   └── editions/               # 一届一个文件：每年新增，互不冲突
│   │       ├── nuedc-2023.json
│   │       ├── nuedc-2025.json
│   │       └── cumcm-2026.json
│   ├── lib/
│   │   ├── temporal.ts             # 精度/推算/状态，纯函数，前后端共用
│   │   ├── format.ts               # 日期范围、倒计时、相对时间文案
│   │   └── data.ts                 # 读 JSON、组装 series+editions
│   ├── components/
│   │   ├── DateView.astro          # 三种精度 × 两种来源的唯一渲染入口
│   │   ├── EditionCard.astro
│   │   ├── SeriesCard.astro
│   │   └── StatusBadge.astro
│   ├── layouts/
│   ├── pages/
│   │   ├── index.astro             # 时间轴（浏览时算状态）
│   │   ├── series/[id].astro       # 系列详情：历届表格 + 下一届
│   │   ├── archive.astro           # 往届
│   │   ├── submit.astro            # 提交生成器（纯前端）
│   │   ├── health.astro            # 维护者数据体检（noindex）
│   │   ├── calendar.ics.ts         # 日历订阅
│   │   └── data/competitions.json.ts  # 对外 JSON API（给日历/小程序/脚本）
│   └── scripts/
│       └── timeline.client.ts      # 首页客户端渲染脚本（~5KB）
├── schemas/
│   ├── series.schema.json
│   └── edition.schema.json
├── scripts/
│   ├── validate.mjs                # Ajv + 跨文件规则
│   └── build-data.mjs              # 预生成 /public/data/competitions.json
├── tests/
│   └── temporal.test.ts            # 纯函数单测（这块逻辑最值得测）
└── .github/workflows/
    ├── ci.yml                      # PR：validate → test → build
    └── deploy.yml                  # main：build → Pages
```

### 2.4 为什么是 `series/` + `editions/` 两个目录

原方案把「届次」塞进一个数组，是为了少一个文件；但**数据布局应该服从提交流程**，不是服从文件数量。

| | 单文件 | 一赛一文件（系列内含 editions） | **系列 + 届次分离（推荐）** |
|---|---|---|---|
| 加一届要不要改旧文件 | 要 | 要 | **不要，纯新增文件** |
| 并发 PR 冲突 | 常见 | 少 | **几乎不可能** |
| 能否用「预填新文件」链接 | 不能 | 不能 | **能** |
| PR diff 可读性 | 混在数组里 | 中等 | **一个文件，只加不减** |
| 系列元信息重复 | 每届都重复 | 无重复 | 无重复 |
| 文件数量 | 1 | 中等 | 多（但对机器无感） |

最后一行是关键：**「新增一届」永远是一个纯新增文件**，这直接决定了第 4 节的提交体验，也决定了 `git blame` 上看得到「谁在什么时候加了哪一届」。多出来的文件数量对静态站是零成本。

> 代价：新增一个「系列」要同时建两个文件。这个操作频率很低，交给维护者/Issue 表单即可，不必让同学做。

### 2.5 两份数据契约

**`series/<id>.json`** —— 一个系列一生只写一次：

```json
{
  "$schema": "../../../schemas/series.schema.json",
  "id": "nuedc",
  "name": "全国大学生电子设计竞赛",
  "aliases": ["电赛", "NUEDC"],
  "category": "electronic",
  "level": "national",
  "organizer": "教育部高等教育司 / 全国大学生电子设计竞赛组委会",
  "officialUrl": "http://nuedc.xjtu.edu.cn/",
  "cadenceHint": "odd-year",
  "summary": "面向本专科生的电子设计类学科竞赛，学院通常组织校内选拔与赛前培训。",
  "tags": ["电子设计", "硬件", "团队赛"]
}
```

- `aliases`：搜索用。同学只记得「电赛」，不记得全称。
- `level`：校级/省级/国家级/国际级。**这个字段对同学的决策价值极高，原方案漏了。**
- `cadenceHint`：`annual` / `odd-year` / `even-year` / `biennial`。只在数据不足时当提示，历史数据足够时以数据为准。这是解决「冷启动时没法推算」的关键字段，且它本身是可核实的事实（不是编造的日期）。

**`editions/<seriesId>-<year>.json`** —— 一届一个，只增不改（改 = 官方信息更新，另说）：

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
    "note": "校内报名，以教务处通知为准"
  },
  "milestones": [
    { "label": "校内选拔", "date": "2025-05-24" },
    { "label": "赛前培训", "date": "2025-07-01" }
  ],
  "status": "scheduled",
  "links": [{ "label": "官方通知", "url": "https://（通知链接）" }],
  "sources": [
    {
      "url": "https://（学校通知链接）",
      "title": "关于组织参加 2025 年全国大学生电子设计竞赛的通知",
      "checkedAt": "2026-11-20"
    }
  ],
  "summary": "学院组织校内选拔，具体安排见通知。",
  "resultUrl": "https://（获奖名单）"
}
```

> 日期均为示例，实际以官方通知为准。

几个设计决定：

- **`seriesId` + `year` 不再造 `id` 字段**：文件名就是 id，构建脚本校验「文件名 == seriesId-year」，比多存一个字段更可靠。
- **`temporal` 是判别联合**，只有三种精度，且都是官方事实（见第 3 节）。
- **`signup` 与 `temporal` 平级**：报名截止不是「比赛时间」的附属，它有自己的窗口和提醒价值。
- **`sources` 是数组且必填**：这是整份数据的信任锚。没有来源的日期不该出现在页面上。
- **`status` 只表示命运**：`scheduled` / `cancelled` / `postponed`，和日期精度完全解耦。

> **同类项目已经踩过这些坑**：`hhx-gg/campus-competitions` 的数据质量层用的正是 `datePrecision`（exact/month/year）+ `dateNote` + `status` + `needsReview` 这套拆分，并且规定「非精确日期必须标记为日期待公布」、宁可进「待核验队列」也不覆盖旧数据（[dataQuality.ts](https://github.com/hhx-gg/campus-competitions/blob/master/src/lib/dataQuality.ts)）；`hust-open-atom-club/open-source-deadlines-data` 用 LLM 从官网抽取，但**自动建 PR 的步骤至今是注释掉的**，只回评 Issue（[workflow](https://github.com/hust-open-atom-club/open-source-deadlines-data/blob/main/.github/workflows/extract-activity.yml)）。别人用真实数据验证过：精度必须显式建模、自动化必须止步于人审。

### 2.6 校验分三层，别都塞给 Zod

| 层 | 工具 | 查什么 | 在哪跑 |
|---|---|---|---|
| L1 结构 | JSON Schema + Ajv | 字段类型、枚举、日期格式、URL、必填 | CI + 编辑器 + 提交页 |
| L2 跨文件 | 自写脚本（~80 行） | 文件名与内容一致、`seriesId` 存在、同系列同年不重复、`end >= start`、报名不晚于比赛、来源非空 | CI |
| L3 业务 | 构建 + 单测 | 推算逻辑、渲染不崩、页面能 build | CI |

**单一契约原则**：`schemas/*.schema.json` 是唯一真相，同时被三处消费——CI 的 Ajv、`/submit` 页面的实时校验、`github.dev`（在仓库页按 `.` 打开）里 VS Code 的 JSON 语言服务（会读 `$schema` 做补全和报错）。注意 **github.com 自带的网页编辑器是 CodeMirror，不做 schema 校验**，只有 github.dev 会；所以 CONTRIBUTING 里要明确写「想边改边有校验，按 `.` 进 github.dev」。原方案里 Zod 和 JSON Schema 是两份规则（Astro 用 Zod，编辑器看 JSON Schema），时间一长必然不一致。

> 如果你确实想用 Astro Content Collections：可以，但要接受「Zod 与 JSON Schema 必须同步」的维护成本。当前（2026-11）Astro 已是 v7，内容集合配置在 `src/content.config.ts`（v5 起的新位置，v6 起旧路径需开 legacy 兼容）；Astro 能根据 Zod 自动生成 `.astro/collections/<name>.schema.json`，需要写个脚本拷进 `schemas/` 并在 CI 里 diff，否则编辑器看到的还是旧规则。注意 Zod 4 下 `zod-to-json-schema` 已停止维护，应改用内置 `z.toJSONSchema()`（反向可用 `json-schema-to-zod`）。对院系项目，我更推荐「JSON Schema 为源，Astro 直接 import JSON」这种笨办法，少一层魔法。

### 2.7 与原方案对照

| 原方案 | 问题 | 建议 |
|---|---|---|
| 单个 `competitions.json` 数组 | PR 冲突、字段漂移 | `series/` + `editions/` 一文件一条 |
| `id: seriesId-year` | 工具约束倒推数据 | 文件名即 id |
| 构建时算状态 | 状态冻结 | 浏览器按当天算 |
| `status` 混装 5 种语义 | refine 爆炸、填错 | 精度 / 来源 / 命运 三分 |
| `estimated` 写入 JSON | 伪造精度、算法一改就作废 | 只存事实，推算在视图层 |
| 报名截止是普通字段 | 学生最关心的信息被弱化 | `signup` 一等公民 |
| Zod + JSON Schema 两份规则 | 长期不一致 | JSON Schema 单一契约 |
| `milestones` 可选、结构随意 | 无法统一渲染 | 固定 `{label,date}` |

---

## 3. 时间：不知道的时间怎么显示

这是你最核心的问题，单独展开。

### 3.1 先承认：未来时间不是「知道/不知道」两态，而是「三档事实 + 两档推算」

原方案用 `tbd` 和 `estimated` 两个状态覆盖，其实不够。完整的分类是：

| 情形 | 例子 | 属于事实吗 | 怎么来 |
|---|---|---|---|
| **知道具体日期** | 2027-08-06 ~ 08-09 | 是 | 官方通知 |
| **只知道月份/季节** | 「2027 年上半年」「预计 5 月」 | 是（官方原话就这么模糊） | 官方通知 |
| **只知道年份** | 「2027 年举办」 | 是 | 官方通知 |
| **完全不知道，但有历史规律** | 电赛两年一届在奇数年 | **不是事实，是推算** | 代码算 |
| **完全不知道，也没有历史** | 新收录的系列 | 不是 | 无 |

前三种是**可以入库的事实**，后两种**永远不入库**。这就是 2.4 里 `temporal` 只有三种精度的原因。

### 3.2 统一视图模型

渲染层只有一个入口：

```ts
type Precision = 'day' | 'month' | 'year';
type Source = 'official' | 'derived';

interface DateView {
  precision: Precision | 'unknown';
  source: Source;
  start?: string;        // precision=day
  end?: string;
  from?: string;         // precision=month，YYYY-MM
  to?: string;
  year?: number;         // precision=year
  basis?: string;        // source=derived 时的推算依据
  computedAt?: string;   // 推算日，页面注明“推算于”
  passed?: boolean;      // 推算窗口已过
}
```

`temporal.ts` 的职责只有一个：`(series, editions, today) => DateView[]`。官方记录直接映射；推算记录由历史生成。**渲染组件不关心日期从哪来**，只按 `source` 换样式和文案。

### 3.3 推算算法：怎么猜才不误导

原方案「月份众数 + 年份 +1 + 固定 15 号」要换掉。建议：

```
1. 这个系列已经有「结束时间 >= 今天」的官方届次？
   → 有则不再推算（事实优先，不要让推测和官方并列）

2. 没有历史届次？
   → 返回 unknown，文案「暂无记录，欢迎补充首条」

3. 推断周期 interval：
   - 有 cadenceHint 用 hint（annual=1，odd-year/even-year=2，biennial=2）
   - 否则取最近几届年份差的中位数，clamp 到 1..4
   - 只有 1 届且无 hint：按 1 年推，但文案必须标注「仅 1 届数据」

4. 推断下一届年份 nextYear = 最近一届年份 + interval
   - 若 nextYear 已早于今年，循环加 interval 直到 >= 今年
   - 不因为「今年该办但没消息」就跳到下一轮（可能是延期）

5. 推断窗口（只到月，不造日）：
   - 取最近 3 届开始日期的月份，min..max 作为窗口
   - 例：8/8/8 → 2027 年 8 月；7/8/8 → 2027 年 7–8 月

6. 生成 basis 文案，例如：
   「据 2021、2023、2025 三届记录，两年一届、均在 8 月举办」
```

几个必须处理的边界：

- **窗口已过**：`nextYear` 的窗口结束月已经过去，但还没官方记录 → 显示「预计窗口已过，可能延期或信息缺失」，而不是继续假装「即将开始」。
- **长期无更新**：`nextYear - 最近一届 > 2 × interval` → 降级为「信息可能过时」，不推算。
- **跨年窗口**：11 月→次年 1 月的比赛，窗口按月份比较时要处理年份边界。
- **时区**：判断「今天」用 `Asia/Shanghai`，不要用构建机的 UTC。浏览器端用 `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' })`。

### 3.4 展示规则

| 视图 | 页面文案 | 视觉 | 排序键 | 倒计时 |
|---|---|---|---|---|
| 官方·具体日期 | 2027年8月6日—9日 | 实心卡片，正常字重 | `start` | 有，精确到天 |
| 官方·月份 | 官方：2027年7—8月 | 实心卡片 + 「月份待定」小标 | `from` | 无 |
| 官方·年份 | 官方：2027年 | 实心卡片 + 「日期待定」 | `year-01` | 无 |
| 推算·月份 | **预计** 2027年7—8月 · *非官方* | 虚线边框、降透明度、灰蓝徽章 | `from` | 无 |
| 推算·窗口已过 | 预计时间已过，尚未公布 | 琥珀色提示条，不放入时间轴主序 | — | 无 |
| 无任何记录 | 日期未定 · 欢迎补充 | 占位卡 + 历年月份条 | 末尾 | 无 |

推算卡片的固定结构（这是「不误导」的关键）：

```
┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐
  全国大学生电子设计竞赛                        [预计]
  2027 年 7—8 月
  据 2021、2023、2025 三届记录推算 · 非官方
  推算于 2026-11-27
└ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘
```

规则：**推算卡片一定带「预计」徽章 + 虚线 + 依据 + 推算日期**，四者缺一不可。宁可难看一点，也不要把猜测混进官方序列。

### 3.5 「日期未定」不是空状态，是信息

系列没有未来届次、推算又不可用时，不要显示空白，而是给：

- 历年举办月份的小条（`8月 · 8月 · 8月`），让人一眼看出「往年这时候该有消息了」。
- 一个「知道日期？点此提交」的入口（链到 `/submit`）。
- 明确写「以下为历史记录，下一届时间以官方通知为准」。

这比「暂无数据」有用得多，也是这个站相对于普通日历的价值。

### 3.6 顺手加两个零成本能力

- **`calendar.ics`**：构建时从官方 `precision=day` 的届次生成订阅文件，`UID = <seriesId>-<year>@<站点域名>`。同学手机日历订阅一次，以后自动出现。同类项目里这是标准做法：ccfddl 直接提供 `.ics` 订阅（`https://ccfddl.com/conference/deadlines_en.ics`），open-source-deadlines 也能按活动生成 ICS。网页没人天天看，日历天天弹。
- **「报名截止」单独提醒**：把 `signup.end` 作为全天事件写入配套日历（`calendar-signup.ics`），或页面卡片上显示「报名截止还有 3 天」。对同学来说这是最有行动价值的信息——赛氪这类平台即使「比赛时间待定」，报名截止倒计时照常显示，说明这个字段的优先级高于比赛日期本身。

---

## 4. 提交：把 JSON 语法从同学手里拿走

### 4.1 四条路径，按「同学要碰什么」排序

| 路径 | 同学要做什么 | 同学会不会写坏 JSON | 维护成本 |
|---|---|---|---|
| A. 网页表单 → 预填 GitHub 新文件 | 填表 → 点一次「Propose new file」 | **不会**（文件由程序生成） | 极低 |
| B. Issue 表单 → Action 生成 PR | 填表 → 提交 Issue | 不会 | 中（要维护 Action） |
| C. 直接编辑 JSON 提 PR | 改 JSON、发起 PR | 会 | 低 |
| D. 问卷收集 → 管理员代录 | 填问卷 | 不会 | 高（人工） |

**推荐 A 为主、B 兜底、C 留给技术同学、D 只在起步期临时用。**

### 4.2 路径 A：`/submit` 页面（本方案的关键设计）

静态站也能有「提交表单」，因为它不需要后端：

1. `/submit` 是一个纯前端页面，读取同一份 `edition.schema.json`。
2. 同学选择系列（带搜索，显示别名）、年份、精度（具体日期/月份/年份）、报名窗口、来源链接。
3. 页面用 Ajv 在浏览器里**实时校验**，字段不合法当场红字提示。
4. 点「在 GitHub 上创建文件」→ 打开：

   ```
   https://github.com/<org>/<repo>/new/main/src/content/editions?filename=nuedc-2027.json&value=<urlencode(生成的JSON)>
   ```

   GitHub 会打开新建文件页，内容已经填好，同学只需「Propose new file」→ 自动建分支、开 PR。
5. CI 跑同一份 schema + 跨文件校验，通过后你只审「内容真不真」，格式问题机器已经挡了。

这条路径的价值：

- **零后端、零第三方 Action、零 token**，静态站就能跑，永远不会因为依赖失修而坏。
- 同学全程不碰 JSON 语法，最坏情况是 GitHub 账号没登录。
- 生成的文件天然符合目录布局和命名规则。
- 手机也能用（虽然输入体验一般，但可接受）。

> 需要核实的前置假设：GitHub 的 `/new/<branch>/<path>?filename=&value=` 预填能力目前仍可用（GitHub 未正式文档化，但社区持续在用）；提交时对话框里有「Create a new branch for this commit and start a pull request」，勾选后才进 PR。若同学没有仓库写权限，GitHub 会**自动 fork** 再走 Propose changes → PR，体验反而更顺，所以同学不需要提前 fork。若哪天该参数失效，退化为「生成 JSON + 一键复制 + 打开对应目录的新建页」，仍然比手写安全。

**新增系列**（同时要两个文件）不建议走这个页面：走 Issue 表单或直接找维护者，频率低、要求高，人工处理更稳。

### 4.3 路径 B：Issue 表单兜底

给「连 GitHub 文件页都不敢点」的同学：`.github/ISSUE_TEMPLATE/submit-edition.yml` 下拉+输入框，Action 解析后生成 PR。

三个坑，原方案没提：

1. **不要用第三方解析 Action**（如 `stefanbuck/github-issue-parser`），供应链风险 + 失修风险。Issue Forms 的 body 是固定 markdown，自己写 40 行解析脚本，可控。
2. **`GITHUB_TOKEN` 创建的 PR 不能自动跑 CI**。它触发的 `pull_request` run 会停在「approval-required」，需要有人点 Approve workflows；如果分支保护要求 `validate` 必须通过，这个 PR 会一直卡在「等待检查」。（这是防递归的官方限制，不是 bug。）解法：在**同一个 workflow 里**先把数据校验跑完再开 PR，或者用 GitHub App / PAT 创建 PR（注意 PAT 的到期与权限管理成本）。
3. Issue 提交的内容是「用户输入」，Action 里拼 JSON 要严格转义，别把用户写的引号拼进 JSON。

### 4.4 审核清单（写进 PR 模板）

格式由机器管，人只审这几条：

- [ ] 来源链接能打开，且确实是官方/学院通知
- [ ] 日期与来源一致（不是凭记忆）
- [ ] 这是「新增一届」，没有覆盖旧届
- [ ] 系列/年份没有重复
- [ ] 不确定的信息写进了 `note`，而不是编了个日期

**反编造规则（写进 CONTRIBUTING）**：
> 不确定具体日期就用 `precision: "month"` 或 `"year"`；连年份都不确定就不要提交这一届，交给推算卡片展示。**禁止凭印象填日期。**

### 4.5 维护者需要一个「数据体检」页

`/health`（noindex，构建时生成）：

- 来源超过 18 个月未核实的记录
- 推算出「窗口已过」但无官方更新的系列
- 同系列年份缺口异常（比如 2024 缺失）
- 没有 `sources` 的记录
- 系列有记录但从未被任何届次引用 / 届次引用了不存在的系列

这个页面每周花 5 分钟看一遍，比事后发现「页面上的比赛日期是错的」便宜得多。

---

## 5. 前端

### 5.1 页面清单

| 路由 | 内容 | 渲染方式 |
|---|---|---|
| `/` | 近期该做什么 + 时间轴 + 日期待定 + 筛选 | 静态壳 + 客户端按今天渲染 |
| `/series/[id]` | 系列简介 + 下一届 + 历届表格 + 来源 + 提交入口 | 构建时静态（SEO） |
| `/archive` | 往届，按年份倒序 | 构建时静态 |
| `/submit` | 提交生成器 | 纯客户端 |
| `/health` | 数据体检 | 构建时静态，noindex |
| `/calendar.ics` | 日历订阅 | 构建时生成 |
| `/data/competitions.json` | 对外数据 | 构建时生成 |

详情页静态化很重要：**系列页是别人分享链接的落点**，要有稳定 URL 和可被搜索引擎/微信抓取的 HTML。首页反而可以客户端渲染，因为它是「以今天为参数」的视图。

### 5.2 首页信息架构：先回答「我现在要做什么」

原方案的分区是「进行中 / 即将开始 / 往期」，这是**按赛事状态**分。但同学打开页面的真实问题是「最近有什么要我动手的」。建议改成：

```
┌ 现在 ─────────────────────────────────────┐
│ 报名中 · 2 个     7 天内截止 · 1 个        │  ← 行动区，按 nextAction 排序
│  · 电赛校内报名   截止 6/10（还有 12 天）  │
│  · 蓝桥杯省赛     报名开放中               │
└────────────────────────────────────────────┘
┌ 接下来 12 个月 ────────────────────────────┐
│ 按月分组的时间轴，官方在前、推算在后        │
└────────────────────────────────────────────┘
┌ 日期待定 ─────────────────────────────────┐
│ 有历史、没下一届：显示历年月份 + 提交入口    │
└────────────────────────────────────────────┘
┌ 往期（折叠）──────────────────────────────┐
```

- **「现在」区块的状态由浏览器算**，进页面就是准的，不需要重新构建。
- 排序键不是 `startDate`，而是 `nextAction`：报名截止 > 比赛开始 > 比赛结束，取最近的那个未来节点。
- 筛选：类别 / 级别 / 状态 / 关键词，状态写进 URL query，方便分享「只要计算机类」的链接。
- 每张卡只放一个「最该知道的日期」，其余进详情页，避免卡片信息过载。

### 5.3 视觉语法：用样式编码「可信度」

不要只靠颜色区分状态，要让人**不看图例也能分辨**：

| 信息类型 | 边框 | 徽章 | 透明度 | 语气 |
|---|---|---|---|---|
| 官方已确认 | 实线 | 实心「已公布」 | 100% | 确定 |
| 官方模糊（月/年） | 实线 + 虚线日期 | 空心「月份待定」 | 100% | 确定但模糊 |
| 推算 | **虚线** | 「预计」 | 85% | 推测 |
| 推算已过期 | 虚线 + 琥珀提示条 | 「待更新」 | 85% | 提醒 |
| 取消/延期 | 实线 + 删除线标题 | 「已取消/延期」 | 70% | 历史 |

颜色只做辅助：进行中=绿、临近=琥珀、已结束=灰；**不要把「官方/推算」和「进行中/已结束」用同一套颜色**，两套语义会打架。

### 5.4 技术选型：三个不要

- **不要 Hexo。** 它的模型是「文章 + 归档」，你的模型是「系列 + 届次 + 时间视图」。用它得先写模板把 JSON 循环成文章，多一层且不匹配。原方案这点判断是对的。
- **不要用 Tailwind CDN。** 官方明确不作为生产方案（运行时 JIT、体积、闪烁）。用 `@tailwindcss/vite` 在构建时生成。或者干脆手写 CSS——这个站的样式量不大，手写完全够。
- **不要引入 React/Vue。** 首页那点交互（筛选、排序、按天重算）用原生 JS 一百来行，5KB 以内。引入框架是为了团队协作和复杂状态，这里都不成立。

推荐：**Astro（构建）+ 原生 TS 脚本（客户端）+ 构建时 Tailwind**。Astro 只用来做路由、组件、静态页生成，不承担运行时。

> 但如果维护者不熟 Web（大概率如此，见附录 C），把 Astro 换成「**无框架静态站 + CI 小脚本**」更稳妥：架构原则完全不变，只是把渲染工具从框架降级成原生 HTML/CSS/JS。对这个体量的站点，框架带来的收益远小于它带来的交接成本。

### 5.5 冷启动

第一次一定数据很少，页面不能看起来像个空壳：

- 先手工录 8–12 个**真实**系列（哪怕只有 1–2 届），把「日期待定/预计」的展示效果撑起来——这正是这个站最有特色的部分。
- 系列页即使只有一届，也把「历届表格」的表格头画出来，让后来人知道该往哪加。
- 首页顶部写清楚「本页为非官方整理，以官方通知为准」，降低误导责任。
- 不要用假数据占位：宁可少，不可错。这个站的信誉比内容丰富度重要。

### 5.6 性能与可访问性

- 系统字体栈，不加载 webfont；无外部 CDN 依赖（GitHub Pages 在国内访问本身就不稳，少一个外部依赖少一个失败点）。
- 卡片用语义化 `<article>`、日期用 `<time datetime="...">`。
- 筛选结果用 `aria-live="polite"` 播报数量变化。
- `prefers-color-scheme` 跟随系统 + 手动切换存 `localStorage`。
- 移动端优先：同学大概率在手机上看，单列卡片、触控目标 ≥ 44px、筛选条 sticky。
- 详情页加 JSON-LD `Event`（仅官方具体日期），对搜索引擎和分享卡片友好。

---

## 6. 运维与治理

- **账号归属**：仓库放在**组织账号**下，不要挂在个人账号。负责人毕业了，站点不能跟着消失。维护者至少 2 人。
- **分支保护**：`main` 要求 `validate` 检查通过；PR 模板带审核清单。
- **仓库名**：现在是 `scu-comprtition`（competition 拼错）。趁 Pages 还没启用、链接还没发出去，先改名，成本最低。
- **国内可访问性**：GitHub Pages 在国内可能慢或间歇性打不开，而你的读者全在国内。建议主站仍用 GitHub Pages（与仓库同源、零配置），另用 Cloudflare Pages / Netlify 连同一个仓库做镜像（配置约 5 分钟），出问题时随时切换；绑定自定义域名后，换托管方不影响对外链接。这一条应该在做完 M0 后立刻评估，别等发完通知才发现同学打不开。
- **定时构建**：不需要。状态在浏览器算，数据变更由合并触发构建。少一个会静默失效的机制。
- **备份**：Git 本身是备份；如需额外保险，每周导出一次 `/data/competitions.json` 到 release。
- **免责声明**：页脚固定「非官方整理，信息以官方通知为准」，每条记录展示来源。
- **隐私**：联系人写「科协技术部」而不是个人手机号。

---

## 7. 路线图

### M0（半天～一天，能上线）
- [ ] 改仓库名、建 `main` 保护、开 Pages（Actions 源）
- [ ] 两份 JSON Schema + `validate.mjs`
- [ ] 录 8–12 个真实系列 + 现有届次
- [ ] 首页静态壳 + 客户端时间轴（先不筛选）
- [ ] 系列详情页 + `/calendar.ics`
- [ ] CI（validate + build）与 deploy workflow

### M1（一天～两天，能协作）
- [ ] `/submit` 生成器（预填 GitHub 新文件）
- [ ] 筛选 + 深色模式 + 移动端打磨
- [ ] `temporal.test.ts` 单测（推算、跨年、窗口已过）
- [ ] `/health` 数据体检页
- [ ] PR 模板 + CONTRIBUTING + 审核清单

### M2（可选）
- [ ] Issue 表单兜底 + 自写解析脚本
- [ ] `/data/competitions.json` 对外 API、RSS
- [ ] JSON-LD、站点地图
- [ ] 官网变更监控：定时抓取 → 生成「变更摘要 Issue」（**只提醒，不自动改数据**）

### M3（最后再想）
- [ ] LLM 从公告里抽取结构化字段 → 开 PR，标注「待核实」，永不自动合并
- [ ] 飞书/微信群机器人推送「本周截止」

**顺序理由**：先让 10 条真实数据在页面上正确地显示（包括「预计」和「日期未定」），再优化提交体验，最后才做自动抓取。自动抓取解决的是「发现」，而你这个阶段真正缺的是「可信的结构化数据」，不是发现渠道。反过来先做爬虫，会得到一堆无法审核的脏数据。

---

## 8. 建议暂缓 / 砍掉

| 事项 | 原因 |
|---|---|
| Hexo | 模型不匹配，纯增负担 |
| 单一 `competitions.json` | 冲突与漂移 |
| `estimated` 写入数据 | 伪造精度，无法随算法升级 |
| 一开始就做 Issue 表单 + 第三方 Action | 依赖多、有 token 权限坑，先跑通 A 路径再说 |
| 自动抓取 / Agent | 在数据模型和审核流程稳定前做，只会制造待审 PR |
| 费用、组队人数、保研加分等字段 | 变化快、易争议、审核成本高，先不加 |
| 每日定时构建 | 用浏览器算「今天」替代，避免静默失效 |

---

## 9. 一句话总结

原方案的**数据分层（系列/届次）和静态站方向是对的**；要改的是三件事：

1. **数据布局服从提交流程**：一文件一条记录，纯新增、零冲突。
2. **事实与推算分离**：JSON 只存官方事实，推算在视图层，用「预计/依据/推算日」三重标注避免误导。
3. **「今天」不写进 HTML**：浏览器算状态，站点永远不需要维护也永远不过期。

做到这三点，这个站就能一届届传下去；否则第一年年底就会出现「页面上的日期是错的、没人敢改」的状态。

---

## 附录 A：`edition.schema.json` 骨架（可直接开工）

不追求完备，只演示「判别联合 + 条件必填」怎么写。关键约束：

- `temporal.precision = "day"` → 必须有 `start`，`end` 可省（表示单日）；
- 若已知开始、但结束日期官方没给（少见），**不要用 day 精度硬填 end**：降级为 `month` 精度，或在 `note` 里写「结束时间以通知为准」，宁可粗略也不造日期；
- `precision = "month"` → 必须有 `from`（`YYYY-MM`），`to` 可省；
- `precision = "year"` → 必须有 `year`；
- `start <= end`、`signup.start <= signup.end`、`signup.end <= temporal.start` 这三条**跨字段规则 JSON Schema 表达不了**，放 L2 脚本；
- `sources` 至少 1 条，且每条必须有 `checkedAt`；
- `seriesId` 必须能在 `series/` 里找到（L2 校验）。

```jsonc
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "edition.schema.json",
  "type": "object",
  "additionalProperties": false,
  "required": ["seriesId", "year", "temporal", "sources"],
  "properties": {
    "seriesId": { "type": "string", "pattern": "^[a-z0-9][a-z0-9-]*$" },
    "year": { "type": "integer", "minimum": 2000, "maximum": 2100 },
    "label": { "type": "string" },
    "temporal": {
      "oneOf": [
        {
          "type": "object",
          "additionalProperties": false,
          "required": ["precision", "start"],
          "properties": {
            "precision": { "const": "day" },
            "start": { "type": "string", "format": "date" },
            "end": { "type": "string", "format": "date" },
            "note": { "type": "string" }
          }
        },
        {
          "type": "object",
          "additionalProperties": false,
          "required": ["precision", "from"],
          "properties": {
            "precision": { "const": "month" },
            "from": { "type": "string", "pattern": "^\\d{4}-(0[1-9]|1[0-2])$" },
            "to": { "type": "string", "pattern": "^\\d{4}-(0[1-9]|1[0-2])$" },
            "note": { "type": "string" }
          }
        },
        {
          "type": "object",
          "additionalProperties": false,
          "required": ["precision", "year"],
          "properties": {
            "precision": { "const": "year" },
            "year": { "type": "integer" },
            "note": { "type": "string" }
          }
        }
      ]
    },
    "signup": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "start": { "type": "string", "format": "date" },
        "end": { "type": "string", "format": "date" },
        "note": { "type": "string" }
      }
    },
    "milestones": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["label", "date"],
        "properties": {
          "label": { "type": "string" },
          "date": { "type": "string", "format": "date" }
        }
      }
    },
    "status": { "enum": ["scheduled", "cancelled", "postponed"], "default": "scheduled" },
    "links": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["label", "url"],
        "properties": {
          "label": { "type": "string" },
          "url": { "type": "string", "format": "uri" }
        }
      }
    },
    "sources": {
      "type": "array",
      "minItems": 1,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["url", "checkedAt"],
        "properties": {
          "url": { "type": "string", "format": "uri" },
          "title": { "type": "string" },
          "checkedAt": { "type": "string", "format": "date" }
        }
      }
    },
    "summary": { "type": "string" },
    "resultUrl": { "type": "string", "format": "uri" }
  }
}
```

> 注意：`"$schema"` 用相对路径（`../../../schemas/edition.schema.json`）可以让 github.dev 解析；如果遇到解析问题，换成仓库 raw URL。正式开工时建议加一个 `tests/schema.test.ts`，用「已知合法/非法样例」把 schema 自身也测一遍，避免规则写错导致全员被误拦。

## 附录 B：各种日期状态的文案速查

| 数据状态 | 页面文案 | 徽章 | 是否倒计时 |
|---|---|---|---|
| 官方具体日期 | `2027年8月6日—9日` | 已公布 | 是 |
| 官方只给月份 | `官方：2027年7—8月` | 月份待定 | 否 |
| 官方只给年份 | `官方：2027年` | 日期待定 | 否 |
| 历史推算 | `预计 2027年7—8月` | 预计·非官方 | 否 |
| 推算窗口已过 | `预计时间已过，尚未公布` | 待更新 | 否 |
| 无任何数据 | `日期未定 · 欢迎补充` | 暂无记录 | 否 |

**记住一句话：页面上每一个不精确的日期，都必须能回答「凭什么这么说」。** 答不出来，就不该显示成日期。

---

## 附录 C：维护者不熟 Web 时——无框架方案（我更推荐）

前文的 Astro 方案假设维护者看得懂前端工程。如果现实是「你只负责审 PR，下一届同学更不熟」，就把渲染层降配，别为了「先进」给交接埋雷。

**技术栈**：HTML + CSS + 原生 JS（ES Module）+ JSON + 一个**只在 CI 跑**的 Node 脚本（校验、打包数据、生成 `.ics`）+ GitHub Pages。没有框架、没有打包器、贡献者本地什么都不用装。

```
.
├── index.html            # 首页：客户端渲染时间轴
├── series.html           # 详情页：series.html?id=nuedc（客户端读 ?id）
├── submit.html           # 提交生成器（纯前端）
├── assets/
│   ├── style.css
│   ├── app.js            # 渲染、筛选
│   └── temporal.js       # 精度/推算/状态（浏览器的“今天”在这里算）
├── data/                 # 与附录 A/B 完全相同
│   ├── series/*.json
│   └── editions/*.json
├── schemas/*.json        # 给 github.dev 和 CI 用
├── scripts/build.mjs     # CI：Ajv 校验 → 生成 dist/data.json + dist/calendar.ics → 拷静态文件
└── .github/workflows/{ci,deploy}.yml
```

**取舍**：

- 系列详情页从「构建时静态页」变成「`?id=` 客户端渲染」：链接照样能分享，但微信/搜索引擎抓到的是通用标题，分享卡片和 SEO 会弱一些。对校园站通常可接受。
- 以后想要每个系列独立静态页、更好的分享卡片，再迁 Astro——**数据文件一行都不用改**，只重写渲染层。
- 维护者日常只有三件事：审 PR、看 `/health`、偶尔让懂 Node 的同学修 `build.mjs`（约 100 行）。这比「维护一个 Astro + Tailwind + 依赖树」的人肉成本低一个量级。

**什么时候值得升级到 Astro**：系列超过 ~100 个、需要静态详情页做搜索收录、或者维护团队里稳定有 2 个以上懂前端的同学。否则原生方案完全够用。

## 附录 D：托管选型——GitHub Pages 还是 Cloudflare

先给结论：**起步用 GitHub Pages，不要先加 Cloudflare。** Cloudflare 是备选和后期升级项，不是必需品。

| | GitHub Pages | Cloudflare（Pages / Workers Static Assets） | 国内云对象存储 |
|---|---|---|---|
| 免费额度 | 公开仓库免费；站点约 1GB、流量约 100GB/月（软限）；Actions 对公开仓库免费 | Pages：500 次构建/月、20,000 文件、100 个自定义域；Workers 静态资源请求**免费不限量**，Worker 脚本 10 万请求/天 | 按量，通常几元/月 |
| 大陆访问 | 不稳定，可能慢或间歇打不开 | **免费版没有大陆节点**，通常比 GitHub 稳一些但不保证，需实测 | 快 |
| 备案 | 不需要 | 不需要（海外节点） | 绑自定义域名需要 ICP 备案 |
| 上手难度 | 最低（仓库 Settings 里勾选即可） | 中（注册、连仓库、配构建） | 高（实名、备案、HTTPS、CDN） |
| 适用 | M0 直接上线 | 想要自定义域名 / 第二镜像 / 以后加服务端 | 访问速度是硬指标时的最终解 |

关于 Cloudflare 的常见误解：

- **它不是「免费服务器」**，而是一家做 CDN、DNS、静态托管和少量无服务器函数（Workers）的公司。免费账号**不需要信用卡**，用邮箱注册即可；免费额度对社团站绰绰有余。
- **免费版不会让大陆访问变快**。Cloudflare 的中国大陆节点属于「China Network」独立订阅，只对 Enterprise 客户开放，还要求每个域名有 ICP 备案、由京东云运营（[官方文档](https://developers.cloudflare.com/china-network/)）。免费版走的是境外节点，和 GitHub Pages 一样受跨境网络影响。
- **Pages 已进入维护状态**，Cloudflare 把新功能投向 Workers Static Assets，并提供了从 Pages 迁移的官方指南；纯静态站两者都能跑，Pages 的 GitHub 一键集成仍然最省事。
- 真正能改善大陆访问的，是「**自定义域名 + 国内合规托管（备案）**」或者校园网内部部署，而不是免费 CDN。这件事放到 M2 之后再考虑。

**建议路径**：

1. M0：GitHub Pages + Actions 部署，先把内容跑起来，拿班群/科协群测一下实际打开速度。
2. 如果只是偶尔慢：继续用，不折腾。
3. 如果经常打不开：花几十块买个域名，把同一仓库接到 Cloudflare（Workers Static Assets / Pages），绑域名——换托管方时链接不变。仍不满意，再走国内云 + 备案。
4. 等需要「服务端」时（自动抓取、通知、表单入库）再启用 Cloudflare Workers：免费 10 万请求/天，跑一个每天几次的定时任务完全够。


---

## 附录 E：本仓库 v0.1 的实现索引

本仓库已按本文档的架构落地，实际选择是 **Astro 7（静态输出）**，不是附录 C 的无框架方案；附录 C 保留作为「维护者完全不熟前端」时的降级备选。

| 关注点 | 位置 |
|---|---|
| 事实数据 | `src/content/series/*.json`、`src/content/editions/*.json` |
| 数据契约 | `schemas/series.schema.json`、`schemas/edition.schema.json` |
| 三层校验 | `scripts/validate.mjs`（Ajv + 跨文件规则）→ `npm test` → `npm run build` |
| 时间视图与推算 | `src/lib/temporal.mjs`（构建时与浏览器共用同一份纯函数） |
| 渲染 | `src/lib/render.mjs`（同构 HTML 渲染） |
| 首页 | `src/pages/index.astro` + `src/scripts/home.client.js`（浏览器按当天重绘） |
| 系列详情 | `src/pages/series/[id].astro`（构建时静态页，SEO/分享友好） |
| 提交生成器 | `src/pages/submit.astro` + `src/scripts/submit.client.js`（预填 GitHub 新建文件链接） |
| 日历 | `src/pages/calendar.ics.ts` + `src/lib/ics.mjs`（只含事实，不含推测） |
| 对外数据 | `src/pages/data/competitions.json.ts` |
| 往届归档 | `src/pages/archive.astro` |
| CI / 部署 | `.github/workflows/ci.yml`、`deploy.yml`（GitHub Pages） |
| 贡献说明 | `README.md`、`CONTRIBUTING.md`、Issue/PR 模板 |

与本文档相比暂未实现的部分（对应路线图 M1/M2）：`/health` 数据体检页、Issue 表单自动转 PR、官网变更监控、RSS/JSON-LD。
