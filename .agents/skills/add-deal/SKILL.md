---
name: add-deal
description: >-
  Use this skill whenever the user wants to add, summarize, or update a bank or
  card-network promotional offer in the "羊毛专区" (deals hub: `assets/deals.json`
  and optional `docs/deals/<id>.md`), whether from Xiaohongshu/web links, pasted
  text, or screenshots.
---

# Add Deal to 羊毛专区 (`add-deal`)

Follow this standardized workflow so every deal entry and Markdown guide matches the repository's exact format, data contract, and local card bindings.

## Step 1: Gather Information Efficiently

Choose the fastest extraction strategy based on the user's input:

1. **Pasted text and/or screenshots provided directly** (fastest):
   - Extract all rules directly from the user's text and images. Do **not** launch a browser unless critical details are missing and a URL was also provided.
2. **Multiple JS-rendered / social URLs** (e.g., 2+ Xiaohongshu / Rednote posts):
   - Launch **`browser` subagents in parallel** (one per URL, `Model: "flash"`) instead of reading them sequentially.
   - Instruct each subagent to close dismissible login modals (never bypass CAPTCHAs or mandatory auth walls), read the post text, and **prioritize official rules / terms / enrollment-path screenshots while skipping redundant cover or lifestyle photos**.
3. **Single official / static webpage URL**:
   - Use a single `browser` subagent (`Model: "flash"`) for JS-rendered pages or `search_web` for static/public factual lookups.

Always cross-check and merge overlapping details across multiple sources, recording:
- Official activity name, discount mechanics, threshold, per-user cap, total quota/pool
- Exact `start_date` and `end_date` (`YYYY-MM-DD`, or `""` for ongoing/long-term)
- Eligibility matrix: issuer banks, card network (`organization`), card type (`Debit` vs `Credit` vs dual-brand), and issuing region (e.g., mainland China vs HK/MO/TW)
- Payment channel & scope (offline vs online, Mobile Pay / NFC vs physical swipe vs QR)
- Step-by-step registration/enrollment path & field-tested tips/pitfalls

## Step 2: Match Local Eligible Cards Strictly

Run the helper script to list all cards currently in `assets/banks/`:

```bash
python3 .agents/skills/add-deal/scripts/validate_deals.py --list-cards
```

Match local cards for the `cards[]` field using **strict multi-dimension filtering**:
- Issuer bank matches the activity's eligible banks
- Card network (`organization`) matches (e.g., `UnionPay`, `VISA`, `Mastercard`)
- Card type matches (`Debit` vs `Credit` — never bind a bank's Credit card when that bank only qualifies for Debit, or vice versa)
- Issuing region matches (e.g., exclude `HK` cards if the campaign specifies 中国大陆不含港澳台)
- Format each bound card exactly as `"<bankKey>/<cardName>"` (matching `--list-cards` output). If no local card qualifies, leave `"cards": []`.

## Step 3: Update `assets/deals.json`

Insert the new entry near the **top** of `items[]` in `assets/deals.json` (or update the existing item if modifying an existing `id`). Follow this exact schema:

```json
{
  "id": "kebab-case-unique-id",
  "source": "UnionPay | VISA | Mastercard | AMEX | JCB | <bankKey>",
  "source_type": "organization | bank",
  "title": "简明活动标题（含核心力度）",
  "highlight": "一句话核心亮点（力度 + 适用场景 + 可叠加项）",
  "threshold": "报名要求、消费门槛或渠道限制",
  "cap": "单笔/单人上限、次数限制及总奖池提示",
  "start_date": "YYYY-MM-DD",
  "end_date": "YYYY-MM-DD 或空字符串表示长期有效",
  "url": "官方活动页链接；无干净官链且已写站内攻略时留空",
  "doc": "docs/deals/<id>.html（仅当生成了站内攻略文档时填写，否则留空）",
  "cards": [
    "<bankKey>/<cardName>"
  ],
  "note": "一至两句最关键的卡种限制或避坑提示"
}
```

Field conventions:
- `source`: Use exact `bankKey` (folder name under `assets/banks/*/*`) when `source_type` is `"bank"`, or exact network name (`UnionPay`, `VISA`, `Mastercard`, `AMEX`, `JCB`) when `source_type` is `"organization"`, so icons auto-resolve.
- Keep `highlight`, `threshold`, `cap`, and `note` concise so the Bento card stays scannable. Put multi-step instructions and test logs into the Markdown guide instead.

## Step 4: Create Long-Form Guide (`docs/deals/<id>.md`) When Appropriate

Create `docs/deals/<id>.md` whenever the activity includes detailed rules, a multi-bank eligibility table, enrollment steps, or field-test tips.

- Follow [resources/deal-doc-template.md](./resources/deal-doc-template.md) closely.
- Set `"doc": "docs/deals/<id>.html"` in `assets/deals.json`.
- **Always preserve full source URLs verbatim** (never strip query parameters such as Xiaohongshu's `xsec_token`, `source`, `xhsshare`, etc., because those links fail to open when truncated).
- **`build.py` Markdown renderer constraints**:
  - Do **NOT** use `>` blockquotes (unsupported; rendered literally). Use `**提示**：...` paragraphs instead.
  - Supported syntax: YAML front matter (`author`, `date`), `#`–`######` headings (first `#` becomes page title), `- ` / `* ` lists, `| ... |` tables (with `<` colspan / `^` rowspan), `**bold**`, `*em*`, `` `inline code` ``, `[text](url)`, `![alt](src)`, `----`, and `\[ ... \]` block math.

## Step 5: Build and Verify

Run the production build and validation script together:

```bash
python3 build.py deploy && python3 .agents/skills/add-deal/scripts/validate_deals.py --verify
```

Confirm:
- Zero build errors in `python3 build.py deploy`
- All `cards[]` references match real local cards
- Every `doc` target exists as a compiled `.html` file inside `dist/`
- All dates are valid `YYYY-MM-DD` (or empty) and no duplicate `id` exists

In your reply to the user, briefly summarize the extracted offer, state which local cards were bound (and why any similar local cards were excluded if relevant), and link the modified files.
