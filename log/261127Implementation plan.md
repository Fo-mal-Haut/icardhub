# Cards-viewer 独立化重构与演进方案

## 1. 已对齐的核心设计决策

| 维度 | 确定方案 |
| :--- | :--- |
| **Git 独立管理** | 保留完整 Git 历史并彻底独立（不再 merge 原仓库）；在 `docs/about.md` 与 `README.md` 保留致谢；修正版权与链接；采用 `main` 发布 + 功能分支迭代。 |
| **技术栈与扩展性** | 保持纯 Python 3 + 原生 HTML/CSS/JS 零依赖架构；通过**数据与视图彻底解耦 + 按页拆分生成数据 + 独立 CSS Design Tokens**，为未来迁移 Astro / Vite 等现代框架预留平滑路径。 |
| **现有页面与清理** | 保留全部 5 个业务页（收藏 / 信用卡 / BIN / 取款 / 邀请），彻底清理注释/未启用死代码与根目录空文件 `python`；**保留 `log/` 历史开发过程记录目录**并同步沉淀本方案。 |
| **前端视觉风格** | **极简现代 Apple Wallet / Stripe 式 Fintech 风**；保留明暗双主题（浅色默认清爽苹果灰白 + 深色精致深空灰）；强化 1.586 标准卡面比例、轻盈数据表格、统一筛选栏与移动端体验。 |
| **卡片日常维护** | 保持现有 `assets/banks/*/*/data.json` 与 `manifest.json` 结构和手动编辑流程不变，确保 100% 向后兼容。 |
| **羊毛专区** | **混合模式 + 精简看板**：独立导航页 `deals.html` + 结构化 `assets/deals.json`（支持官方链接或站内 Markdown 长攻略）；仅按「卡组织/银行」+「是否有效」筛选；通过 `cards` 字段**手动显式绑定**本地银行卡，点击跳转首页打开对应卡片详情。 |
| **执行节奏** | 分三个功能分支依次推进，每阶段验证通过后再合并回 `main`。 |

---

## 2. Git 独立管理与长期工作流指南

### 2.1 当前仓库状态检查结论
- `origin` 已正确指向独立仓库：`https://github.com/Fo-mal-Haut/Cards-viewer.git`，未挂载原仓库 remote。
- 历史共 26 条提交，保留原仓库早期提交记录是最规范的开源衍生做法。
- 一次性清理两处归属细节：
  1. 本地 Git 作者名统一修正为 `Fomalhaut`（`git config user.name "Fomalhaut"`）。
  2. 源码中 `js/common.js` 的仓库 URL 去掉末尾 `.git`，页脚版权更新为 `© 2026 Fomalhaut.`。

### 2.2 日常分支与提交规范
`.github/workflows/deploy.yml` 监听 `main` 分支 push 自动构建并部署 GitHub Pages，采用轻量单人分支流：

- **`main` 分支**：始终保持可部署状态，仅通过合并已验证的分支或极小的纯数据更新推进。
- **功能/重构分支**（较大改动）：
  - `refactor/arch-cleanup` — 架构与构建清理
  - `feat/fintech-ui-redesign` — 前端视觉风格重塑
  - `feat/deals-hub` — 羊毛专区功能开发
- **日常内容更新**（后续新增银行卡、更新羊毛活动、写文档）：
  - 本地 `python build.py dev` 预览无误后，使用清晰前缀提交（如 `data: add xxx card`、`deals: update hsbc promo`、`docs: ...`），直接推送 `main` 自动发布。
- **提交前习惯**：确保 `.gitignore` 忽略 `dist/`、`.dev/`、`__pycache__/`，不提交构建产物。

---

## 3. 三阶段实施路线图

### Phase 1：架构清理与构建管线修复（分支 `refactor/arch-cleanup`）

#### 目标
解决巡检发现的架构缺陷与代码债务，同时为 Phase 2/3 及未来可能的框架迁移打好解耦底座。

#### 改造清单
1. **品牌独立化与仓库整理**
   - 修改 `js/common.js`：更新 `GITHUB_REPOSITORY_URL`（去掉 `.git`）及页脚版权声明。
   - 删除根目录 0 字节空文件 `python`。
   - 保留 `log/` 目录并同步记录本方案至 `log/261127Implementation plan.md`。
2. **修复 `build.py` 文档资源与 Markdown 渲染**
   - **文档静态资源复制**：在构建文档阶段同步复制 `docs/` 下非 `.md` 资源（如 `docs/chinese-buy-us-stock-guide-main/images/` 下的图片）到输出目录对应路径，并在 `dev` 模式清理孤儿文件时不误删静态资源。
   - **补齐 Markdown 图片语法**：在 `render_inline()` 中优先解析 `![alt](src)` 为 `<figure>/<img>`（防止落入链接正则变成 `!<a ...>`）；同时将文档中类似 `/images/6-1.png` 的路径按当前文档目录存在性解析为正确相对路径。
   - 额外补齐水平分割线 `----` (`<hr>`) 渲染支持。
3. **数据拆分注入（解决文档页降级 fetch 与冗余加载）**
   - 将原先单一大文件 `js/generated/site-data.js` 拆分为按职责解耦的 4 个轻量生成文件，通过 `Object.assign(window.__CARDS_VIEWER_DATA__ || {}, ...)` 合并挂载，完全兼容现有读取接口：
     - `js/generated/site-meta.js`：`generatedAt`、`footerLinks` → **全站所有页面（含 `templates/doc-page.html`）注入**，彻底消除文档页降级 `fetch`。
     - `js/generated/cards-data.js`：`manifest`、`manifestCategories`、`banks`、`bankToCategory`、`binOverlays` → 注入 `index` / `credit` / `bin` / `withdrawal` /（后续）`deals`。
     - `js/generated/regions-data.js`：`regions` → **仅注入 `withdrawal.html`**，其他页面不再平白加载 1257 行全球地区字典。
     - `js/generated/referral-data.js`：`referral` → **仅注入 `referral.html`**。
   - 保持 `common.js` 降级 `fetch` 兼容，确保直接打开源码或未来替换构建器时接口干净清晰。
4. **前端代码整洁与作用域隔离**
   - 为 `js/index.js`、`js/credit.js`、`js/referral.js` 统一套用 IIFE `(() => { ... })()`。
   - 删除 `html/credit.html` 中已注释的筛选栏及 `js/credit.js` 中未使用的下拉筛选死代码（保留搜索框和总授信统计）。
   - 删除 `js/index.js` 中未启用的省份筛选解析与无 UI 入口的排序函数（`compareAcquiredDesc`、`compareTier`、`PROVINCE_QUERY_VALUES` 等），保持代码精干。

---

### Phase 2：Apple / Fintech 极简现代风格全面改版（分支 `feat/fintech-ui-redesign`）

#### 设计语言规范
- **色彩体系（独立抽离 `css/tokens.css`）**：
  - **Light（默认）**：背景 `#F5F5F7`（Apple 浅灰）、卡片/表面 `#FFFFFF`、柔和次级表面 `#EFEFF2`、主文字 `#1D1D1F`、次文字 `#6E6E73`、极细描边 `rgba(0, 0, 0, 0.08)`、克制系统强调色 `#0071E3`（深态 `#005BB5`）。
  - **Dark**：背景 `#0B0B0D`（深空黑）、卡片/表面 `#161618`、柔和次级表面 `#222226`、主文字 `#F5F5F7`、次文字 `#98989D`、极细描边 `rgba(255, 255, 255, 0.10)`、强调色 `#2997FF`。
  - 保留精致的卡片等级色系（Diamond / Spectrum / Platinum / Gold）作为克制的顶部细条或徽章微光。
- **排版与空间**：
  - 系统无衬线字体栈（`-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "PingFang SC", ...`），数字/金额/BIN/日期启用 `tabular-nums`。
  - 统一圆角阶梯（`10px` 控件 / `14px` 面板 / `18px` 卡片与弹窗）与柔和多层阴影。
- **组件与页面重塑**：
  - **顶部导航**：全宽半透明毛玻璃吸顶栏，精致胶囊激活态，移动端顺滑抽屉菜单。
  - **卡片收藏页**：采用标准实体卡 `1.586:1` 比例的干净卡面舞台，悬停微妙抬升与光影；筛选条与搜索栏紧凑一体；详情弹窗信息分组清晰。
  - **数据表格页（信用卡 / BIN / 取款 / 邀请）**：去重边框、轻盈分隔线、清晰的货币与状态徽章，窄屏流畅横向滚动。
  - **文档阅读页（`css/article.css`）**：清爽阅读列宽、清晰目录层级、优雅的配图/表格/代码块与 KaTeX 公式排版。

---

### Phase 3：「羊毛专区」与本地卡片联动（分支 `feat/deals-hub`）

#### 3.1 数据结构设计（`assets/deals.json`）
坚持精简看板、极低录入成本原则：

```json
{
  "items": [
    {
      "id": "hsbc-mc-cashback-2026",
      "source": "HSBC",
      "source_type": "bank",
      "title": "汇丰万事达卡扣账卡消费回赠",
      "highlight": "合资格签账 0.4% 现金回赠 + 0% FTF",
      "threshold": "无门槛",
      "cap": "无上限",
      "start_date": "2026-01-01",
      "end_date": "",
      "url": "https://www.hsbc.com.hk/zh-cn/debit-cards/products/mastercard-debit-card/",
      "doc": "",
      "cards": [
        "HSBC/HSBC Mastercard Debit 滙豐萬事達卡扣賬卡"
      ],
      "note": "支持 12 种主流外币直接扣账，免外币交易费。"
    }
  ]
}
```

- **`source` / `source_type`**：来源名称及分类（`"bank"` 或 `"organization"`），前端自动复用银行 Logo 或卡组织 Logo。
- **`end_date` 自动状态判定**：空 → `长期有效`；≤ 14 天 → `即将到期`；晚于今天 → `进行中`；早于今天 → `已结束`。
- **`cards` 手动显式绑定**：格式为 `"<bankKey>/<卡片name>"`，点击关联卡胶囊跳转 `index.html?card=<bankKey>/<cardName>` 自动定位并打开对应卡片详情弹窗。
- **`url` & `doc`**：可同时或任选其一提供官方活动外链与站内 Markdown 长攻略。

#### 3.2 页面交互
- 新增 `html/deals.html`、`js/deals.js`、`css/deals.css`，接入 `build.py`（生成 `js/generated/deals-data.js`）与 `js/common.js` 顶部导航。
- 仅按「卡组织/银行」+「是否有效」两维筛选 + 即时搜索。

---

## 4. 验证方案

每个阶段合并到 `main` 前执行统一验证：
1. **构建验证**：运行 `python build.py deploy`，确认零报错且 `dist/` 生成文件结构完整（含 `docs/` 图片、拆分后的 `js/generated/*.js`、全部页面 HTML）。
2. **功能与视觉验收**：启动 `python build.py dev`，逐页验证文档图片、控制台无报错、筛选/弹窗/灯箱、暗黑模式、响应式布局及羊毛专区卡片联动。
