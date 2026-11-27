# 管理者指南

给仓库维护者看的：怎么删数据、怎么做权限控制、怎么交接。

## 0. 先搞清楚权限模型

这是一个公开仓库 + 静态站，没有后台、没有数据库：

- **认证（你是谁）**：由 GitHub 完成。想提交/开 Issue，必须有 GitHub 账号，每个改动都带账号记录。
- **授权（能不能进 main）**：由仓库权限 + 分支保护 + CI 决定。普通同学可以 fork、开 PR，但**只有你能合并**。
- **数据真假**：不靠权限，靠 `sources` 来源字段 + 人工审核。

所以「身份鉴权」在这个架构里不是写登录页，而是**配置 GitHub 的合并权限**。详见第 2 节。

## 1. 删除比赛

> 删除前先确认：这确实是示例数据/错误数据，而不是想保留的历史。往届数据是这个站的价值，删了就只能从 Git 历史里找。

### 1.1 删一届（GitHub 网页操作，最省事）

1. 打开仓库里 `src/content/editions/<seriesId>-<year>.json`（例如 `nuedc-2023.json`）。
2. 点右上角 `…` → **Delete file**。
3. Commit 时：
   - 直接提交到 `main`（如果分支保护允许）；
   - 或选 **Create a new branch…** 提 PR，再合并。
4. 合并后 Actions 自动部署，约 1 分钟页面更新。

### 1.2 删一届（本地命令）

```bash
cd scu-comprtition
rm src/content/editions/nuedc-2023.json
npm run validate
git add -A
git commit -m "data: 移除 2023 年电赛记录"
git push
```

### 1.3 删整个系列

先删该系列的所有届次，再删系列文件：

```bash
rm src/content/editions/nuedc-*.json
rm src/content/series/nuedc.json
npm run validate
git add -A
git commit -m "data: 移除全国大学生电子设计竞赛"
git push
```

注意两种半删状态：

- 只删 `series/` 不删 `editions/` → `npm run validate` 会报 **seriesId 不存在**，CI 会拦住。
- 只删 `editions/` 不删 `series/` → 合法，但首页会出现一个「待补充」空系列。建议成对删。

### 1.4 清空所有示例数据（从零开始）

```bash
rm src/content/editions/*.json
rm src/content/series/*.json
npm run validate        # 0 个系列，正常通过
git add -A
git commit -m "data: 清空示例数据，准备录入真实信息"
git push
```

清空后：

- 首页只剩空状态；
- 提交页的系列下拉为空，需要先用页面里的「新增系列」模板建系列，再建届次；
- 建议不要全空——留 2～3 个真实竞赛当示例，别人照着填不容易错。

### 1.5 删错了怎么恢复

Git 是唯一数据源，删除可恢复：

```bash
git log --oneline                  # 找到删除前的提交
git checkout <commit> -- src/content/editions/nuedc-2023.json
```

或者在 GitHub 网页上找到那次删除 commit → **Revert**。

### 1.6 删除后的检查

- Actions 里 `Deploy to GitHub Pages` 是绿色；
- 首页、系列详情页、`/data/competitions.json`、`/calendar.ics` 里都不再出现；
- `npm run validate` 仍通过。

## 2. 身份鉴权

### 2.1 现在的模型

| 问题 | 答案 |
|---|---|
| 谁在提交？ | GitHub 账号（PR / commit / Issue 都带账号） |
| 谁能改线上？ | 只有合并进 `main` 的人 |
| 谁能合并？ | 仓库协作者（你） |
| 能验证是不是川大学生吗？ | **不能**。静态站没有后端，也没有学校统一认证 |

结论：**认证由 GitHub 做，授权由分支保护做，审核由你做。** 这已经能挡住「陌生人随手改线上」，但挡不住「GitHub 账号背后是谁」。

### 2.2 各提交入口的强度

| 入口 | 身份 | 可追溯 | 门槛 | 能否直接进 main |
|---|---|---|---|---|
| `/submit` 生成文件 → PR | GitHub 账号 | 是（commit + PR） | 中 | 否，需你合并 |
| 直接改 JSON 提 PR | GitHub 账号 | 是 | 高 | 否 |
| Issue 模板 | GitHub 账号 | 是（Issue） | 低 | 不进，你代录 |
| 腾讯问卷 / 飞书表单 | 平台账号（可限制校内） | 弱 | 最低 | 不进，你代录 |
| 匿名表单 | 无 | 无 | 最低 | 不建议 |

推荐：**主力用 `/submit` + PR，Issue 做兜底**。这样每条数据都能追到人、追到来源。

### 2.3 开启分支保护（最重要的一步）

Settings → **Rules → Rulesets**（新界面）或 **Branches → Add branch protection rule**（旧界面）：

- Target branch：`main`
- ✅ **Require a pull request before merging**（批准人数可设 0，你自己合）
- ✅ **Require status checks to pass**：选 CI 里的 `validate`
- ✅ **Block force pushes**
- 可选：Require linear history（历史更干净）

两个注意点：

1. 管理员默认可以 bypass 规则；要严格，在 ruleset 的 bypass list 里把自己也拿掉（代价是你也必须走 PR）。
2. 开了以后**你不能直接 push `main`**，所有改动包括删数据都要走 PR 或网页合并。这是「可追溯」的正常代价。

### 2.4 添加 / 移除维护者

Settings → **Collaborators and teams** → Add people：

- `Write`：可以审 PR、合并、push 分支；
- `Admin`：可以改设置、加人、删仓库（交接时给）。

交接建议：新负责人加 Admin，自己毕业后降级或移除。多人维护时可以加 `.github/CODEOWNERS`：

```
/src/content/  @maintainer1 @maintainer2
/schemas/      @maintainer1
```

然后在分支保护里打开 **Require review from Code Owners**，数据目录就必须由维护者审。

### 2.5 防滥用 / 防安全坑

- 公开仓库**无法禁止**别人 fork 和开 PR；但分支保护保证他们进不了 `main`。不合并即可，必要时关闭 PR、拉黑用户。
- CI 只跑 `validate / test / build`，**不读 secrets**，所以别人 fork 提 PR 也拿不到你的凭据。
- **不要**把 CI 改成 `pull_request_target` 并检出 PR 代码 + 使用 secrets——这是 GitHub Actions 的经典提权漏洞。
- Issue 模板能减少垃圾；仓库 Settings → Moderation 可以限制交互。
- 想「只有组织成员能提 PR」：公开仓库做不到（fork 就能提），除非转私有仓库；但 GitHub Pages 免费版要求公开仓库。不建议为了这个改架构。

### 2.6 如果一定要「校内身份」

两条现实路径：

1. **用平台做认证**（推荐，零开发）：腾讯问卷 / 飞书表单可限制校内账号或企业成员填写，你收到后手动录入 JSON。身份由平台保证，代价是人工。
2. **自建后端**（工程量大）：Cloudflare Workers + 学校统一身份认证（CAS/OAuth）+ 提交队列 + 管理后台。需要处理隐私与合规，现阶段不建议。

> **不要把学号、手机号写进公开的 JSON**——那是隐私泄露。需要联系方式的，写「科协技术部」这类部门名即可。

## 3. 日常审核清单

格式问题 CI 已经挡住，人只看内容：

- [ ] 来源链接能打开，且确实是官方/学院通知
- [ ] 日期与来源一致，不是凭记忆
- [ ] 没有改旧届的历史记录
- [ ] 系列 + 年份不重复
- [ ] 不确定的时间用了 `month` / `year` 精度，而不是编了个日期

## 4. 交接清单

- [ ] 把仓库从个人账号转到**社团/学院组织账号**（个人账号失联 = 站点消失）。转移后 Pages 地址会变，记得同步 `src/config.mjs` 的 `REPO_OWNER / REPO_NAME / SITE / BASE`。
- [ ] 至少 2 个维护者，都有 Admin/Write。
- [ ] 记录：Pages 设置、Actions、自定义域名（如有）、Cloudflare（如有）。
- [ ] 交接文档就是本文件和 `README.md`、`CONTRIBUTING.md`。

## 5. 速查

```bash
npm run validate   # 校验数据（CI 也会跑）
npm test           # 时间逻辑测试
npm run build      # 构建（会先 validate）
npm run dev        # 本地预览 http://localhost:4321/scu-comprtition/
```

删除模板：

```bash
# 删一届
rm src/content/editions/<seriesId>-<year>.json
# 删一个系列（先删届次，再删系列）
rm src/content/editions/<seriesId>-*.json src/content/series/<seriesId>.json
# 清空
rm src/content/editions/*.json src/content/series/*.json
```

删除完记得 `npm run validate`，再 commit / PR。
