(() => {
  const cardUtils = window.cardUtils || {};
  const cardModal = window.cardModal || {};
  const {
    compareText,
    createExternalLink,
    createFilterTag,
    loadCardsFromAssets,
    loadDealsItems,
    normalizeCardStatus,
    organizationIconUrl,
    resolveImageUrl,
    sanitizeFilename,
    toArray,
  } = cardUtils;

  const STATUS_LABELS = {
    active: "已激活",
    inactive: "未激活",
    expired: "过期",
    cancelled: "注销",
  };

  const EXPIRING_SOON_DAYS = 14;

  const statsRoot = document.querySelector("#dealsStats");
  const searchInput = document.querySelector("#dealsSearchInput");
  const validityGroup = document.querySelector("#dealsValidityGroup");
  const sourceFilterWrap = document.querySelector("#dealsSourceFilterWrap");
  const sourceFilterTrigger = document.querySelector("#dealsSourceFilterTrigger");
  const sourceFilterLabel = document.querySelector("#dealsSourceFilterLabel");
  const sourceFilterPanel = document.querySelector("#dealsSourceFilterPanel");
  const sourceFilterOptions = document.querySelector("#dealsSourceFilterOptions");
  const activeFiltersRoot = document.querySelector("#activeFilters");
  const dealsGrid = document.querySelector("#dealsGrid");
  const template = document.querySelector("#dealCardTemplate");

  let deals = [];
  let localCards = [];
  let banksByKey = new Map();
  let validityFilter = "valid";
  let sourceFilter = "all";

  function getTodayLocalDate() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  function parseIsoDate(value) {
    const text = String(value || "").trim();
    const match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const parsed = new Date(year, month, day);
    if (
      parsed.getFullYear() !== year ||
      parsed.getMonth() !== month ||
      parsed.getDate() !== day
    ) {
      return null;
    }
    return parsed;
  }

  function computeDealValidity(startDateStr, endDateStr) {
    const endDate = parseIsoDate(endDateStr);
    if (!endDate) {
      return {
        state: "ongoing",
        label: "长期有效",
        isExpired: false,
        isExpiringSoon: false,
        sortGroup: 2,
        daysLeft: Number.POSITIVE_INFINITY,
      };
    }

    const today = getTodayLocalDate();
    const msPerDay = 24 * 60 * 60 * 1000;
    const diffDays = Math.round((endDate.getTime() - today.getTime()) / msPerDay);

    if (diffDays < 0) {
      return {
        state: "expired",
        label: "已结束",
        isExpired: true,
        isExpiringSoon: false,
        sortGroup: 3,
        daysLeft: diffDays,
      };
    }

    if (diffDays <= EXPIRING_SOON_DAYS) {
      return {
        state: "expiring",
        label: diffDays === 0 ? "今日截止" : `剩 ${diffDays} 天`,
        isExpired: false,
        isExpiringSoon: true,
        sortGroup: 0,
        daysLeft: diffDays,
      };
    }

    return {
      state: "active",
      label: "进行中",
      isExpired: false,
      isExpiringSoon: false,
      sortGroup: 1,
      daysLeft: diffDays,
    };
  }

  function formatPeriod(startDate, endDate) {
    const start = String(startDate || "").trim();
    const end = String(endDate || "").trim();
    if (start && end) return `${start} ~ ${end}`;
    if (end) return `截至 ${end}`;
    if (start) return `${start} 起 · 长期`;
    return "长期有效";
  }

  function resolveSourceMeta(source, sourceType) {
    const raw = String(source || "").trim();
    const type = String(sourceType || "").trim().toLowerCase();
    const lower = raw.toLowerCase();

    if (type !== "organization") {
      const bank = banksByKey.get(lower);
      if (bank) {
        return {
          key: raw,
          label: bank.nativeName || bank.englishName || raw,
          iconUrl: bank.logoUrl || "",
          iconType: "bank",
        };
      }
    }

    const orgIcon = organizationIconUrl(raw);
    if (orgIcon && (type === "organization" || orgIcon.includes("."))) {
      const knownOrg = [
        "mastercard",
        "visa",
        "amex",
        "unionpay",
        "jcb",
        "china t-union",
      ].includes(lower);
      if (knownOrg || type === "organization") {
        return {
          key: raw,
          label: raw,
          iconUrl: knownOrg ? orgIcon : "",
          iconType: "organization",
        };
      }
    }

    return {
      key: raw,
      label: raw || "其他",
      iconUrl: "",
      iconType: type || "other",
    };
  }

  function resolveBoundCard(ref) {
    const raw = String(ref || "").trim();
    if (!raw) return null;

    const slashIndex = raw.indexOf("/");
    let bankPart = "";
    let namePart = raw;

    if (slashIndex > 0) {
      bankPart = raw.slice(0, slashIndex).trim();
      namePart = raw.slice(slashIndex + 1).trim();
    }

    let matched = null;
    if (bankPart) {
      const bankLower = bankPart.toLowerCase();
      matched = localCards.find(
        (card) =>
          (card.bankKey.toLowerCase() === bankLower ||
            card.bankEnglishName.toLowerCase() === bankLower ||
            card.bankNativeName.toLowerCase() === bankLower) &&
          card.name === namePart,
      );
    }

    if (!matched) {
      matched = localCards.find((card) => card.name === namePart) || null;
    }

    if (matched) {
      return {
        found: true,
        card: matched,
        label: matched.name,
        bankLabel: matched.bankNativeName || matched.bankEnglishName || matched.bankKey,
        logoUrl: matched.bankLogoUrl,
        status: matched.status,
        searchText: `${matched.bankNativeName} ${matched.bankEnglishName} ${matched.name}`,
      };
    }

    return {
      found: false,
      card: null,
      label: namePart || raw,
      bankLabel: bankPart,
      logoUrl: "",
      status: "",
      searchText: raw,
    };
  }

  function normalizeDeal(entry) {
    const source = String(entry?.source || "").trim();
    const sourceType = String(entry?.source_type || "").trim().toLowerCase();
    const sourceMeta = resolveSourceMeta(source, sourceType);
    const title = String(entry?.title || "").trim();
    const highlight = String(entry?.highlight || "").trim();
    const threshold = String(entry?.threshold || "").trim() || "-";
    const cap = String(entry?.cap || "").trim() || "-";
    const startDate = String(entry?.start_date || "").trim();
    const endDate = String(entry?.end_date || "").trim();
    const url = String(entry?.url || "").trim();
    const doc = String(entry?.doc || "").trim();
    const note = String(entry?.note || "").trim();
    const validity = computeDealValidity(startDate, endDate);
    const boundCards = toArray(entry?.cards)
      .map(resolveBoundCard)
      .filter(Boolean);

    return {
      id: String(entry?.id || title).trim(),
      sourceKey: sourceMeta.key,
      sourceLabel: sourceMeta.label,
      sourceIconUrl: sourceMeta.iconUrl,
      sourceIconType: sourceMeta.iconType,
      sourceType,
      title,
      highlight,
      threshold,
      cap,
      startDate,
      endDate,
      period: formatPeriod(startDate, endDate),
      url,
      doc,
      note,
      validity,
      boundCards,
      searchText: [
        source,
        sourceMeta.label,
        title,
        highlight,
        threshold,
        cap,
        note,
        ...boundCards.map((c) => c.searchText),
      ]
        .join(" ")
        .toLowerCase(),
    };
  }

  function sortDeals(list) {
    return list.slice().sort((a, b) => {
      const groupDiff = a.validity.sortGroup - b.validity.sortGroup;
      if (groupDiff !== 0) return groupDiff;

      if (!a.validity.isExpired && a.validity.daysLeft !== b.validity.daysLeft) {
        return a.validity.daysLeft - b.validity.daysLeft;
      }

      if (a.validity.isExpired && b.validity.isExpired) {
        const endDiff = compareText(b.endDate, a.endDate);
        if (endDiff !== 0) return endDiff;
      }

      const sourceDiff = compareText(a.sourceLabel, b.sourceLabel);
      if (sourceDiff !== 0) return sourceDiff;

      return compareText(a.title, b.title);
    });
  }

  function getUrlState() {
    const params = new URLSearchParams(window.location.search);
    const validity = String(params.get("validity") || "valid").trim().toLowerCase();
    return {
      search: params.get("search") || "",
      source: params.get("source") || "all",
      validity: ["valid", "all", "expired"].includes(validity) ? validity : "valid",
    };
  }

  function applyUrlState(state = getUrlState()) {
    if (searchInput) searchInput.value = state.search;
    sourceFilter = state.source || "all";
    validityFilter = state.validity || "valid";
  }

  function updateUrlState() {
    const params = new URLSearchParams();
    const search = String(searchInput?.value || "").trim();

    if (search) params.set("search", search);
    if (sourceFilter !== "all") params.set("source", sourceFilter);
    if (validityFilter !== "valid") params.set("validity", validityFilter);

    const query = params.toString();
    const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
    window.history.replaceState(null, "", nextUrl);
  }

  function getSourceOptions() {
    const map = new Map();
    deals.forEach((deal) => {
      if (!deal.sourceKey || map.has(deal.sourceKey)) return;
      map.set(deal.sourceKey, {
        key: deal.sourceKey,
        label: deal.sourceLabel,
        iconUrl: deal.sourceIconUrl,
        iconType: deal.sourceIconType,
        count: 0,
      });
    });
    deals.forEach((deal) => {
      const item = map.get(deal.sourceKey);
      if (item) item.count += 1;
    });
    return Array.from(map.values()).sort((a, b) => {
      if (a.iconType !== b.iconType) {
        if (a.iconType === "organization") return -1;
        if (b.iconType === "organization") return 1;
      }
      return compareText(a.label, b.label);
    });
  }

  function updateSourceTriggerLabel() {
    if (!sourceFilterLabel) return;
    if (sourceFilter === "all") {
      sourceFilterLabel.textContent = "来源：全部";
      return;
    }
    const matched = getSourceOptions().find((opt) => opt.key === sourceFilter);
    sourceFilterLabel.textContent = matched
      ? `来源：${matched.label}`
      : `来源：${sourceFilter}`;
  }

  function renderSourceFilterOptions() {
    if (!sourceFilterOptions) return;
    sourceFilterOptions.replaceChildren();

    const allButton = document.createElement("button");
    allButton.type = "button";
    allButton.className = "issuer-filter-bank-item";
    allButton.classList.toggle("is-active", sourceFilter === "all");
    allButton.textContent = `全部来源 (${deals.length})`;
    allButton.addEventListener("click", () => {
      sourceFilter = "all";
      closeSourcePanel();
      render();
    });
    sourceFilterOptions.append(allButton);

    getSourceOptions().forEach((option) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "issuer-filter-bank-item deals-source-option";
      button.classList.toggle("is-active", sourceFilter === option.key);

      const content = document.createElement("span");
      content.className = "bank-name-inline";
      if (option.iconUrl) {
        const icon = document.createElement("img");
        icon.className =
          option.iconType === "organization"
            ? "deals-source-org-icon"
            : "bank-logo-inline";
        icon.src = option.iconUrl;
        icon.alt = "";
        icon.setAttribute("aria-hidden", "true");
        content.append(icon);
      }
      const labelSpan = document.createElement("span");
      labelSpan.textContent = `${option.label} (${option.count})`;
      content.append(labelSpan);

      button.append(content);
      button.addEventListener("click", () => {
        sourceFilter = option.key;
        closeSourcePanel();
        render();
      });
      sourceFilterOptions.append(button);
    });
  }

  function openSourcePanel() {
    if (!sourceFilterPanel || !sourceFilterTrigger) return;
    renderSourceFilterOptions();
    sourceFilterPanel.hidden = false;
    sourceFilterTrigger.setAttribute("aria-expanded", "true");
  }

  function closeSourcePanel() {
    if (!sourceFilterPanel || !sourceFilterTrigger) return;
    sourceFilterPanel.hidden = true;
    sourceFilterTrigger.setAttribute("aria-expanded", "false");
  }

  function syncValidityButtons() {
    if (!validityGroup) return;
    validityGroup.querySelectorAll(".deals-validity-btn").forEach((button) => {
      const active = button.dataset.validity === validityFilter;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function renderStats() {
    if (!statsRoot) return;
    const validCount = deals.filter((d) => !d.validity.isExpired).length;
    const expiringCount = deals.filter((d) => d.validity.isExpiringSoon).length;
    const expiredCount = deals.filter((d) => d.validity.isExpired).length;

    const items = [
      { label: "有效活动", count: validCount, targetValidity: "valid" },
      { label: "即将到期", count: expiringCount, targetValidity: "valid" },
      { label: "已结束", count: expiredCount, targetValidity: "expired" },
    ];

    statsRoot.replaceChildren();
    items.forEach((item) => {
      const tile = document.createElement("div");
      tile.className = "stat";
      tile.tabIndex = 0;
      tile.setAttribute("role", "button");
      tile.setAttribute("aria-label", `${item.label} ${item.count}`);
      tile.innerHTML = `<strong>${item.count}</strong><span>${item.label}</span>`;
      const activate = () => {
        validityFilter = item.targetValidity;
        render();
      };
      tile.addEventListener("click", activate);
      tile.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          activate();
        }
      });
      statsRoot.append(tile);
    });
  }

  function renderActiveFilters() {
    if (!activeFiltersRoot) return;
    activeFiltersRoot.replaceChildren();

    if (sourceFilter !== "all") {
      const matched = getSourceOptions().find((opt) => opt.key === sourceFilter);
      activeFiltersRoot.append(
        createFilterTag(matched?.label || sourceFilter, () => {
          sourceFilter = "all";
          render();
        }),
      );
    }

    if (validityFilter !== "valid") {
      const label = validityFilter === "expired" ? "已结束" : "全部活动";
      activeFiltersRoot.append(
        createFilterTag(label, () => {
          validityFilter = "valid";
          render();
        }),
      );
    }
  }

  function buildDealCard(deal) {
    const node = template.content.firstElementChild.cloneNode(true);
    if (deal.validity.isExpired) {
      node.classList.add("is-expired");
    }

    const sourceBadge = node.querySelector(".deal-source-badge");
    if (sourceBadge) {
      if (deal.sourceIconUrl) {
        const icon = document.createElement("img");
        icon.className =
          deal.sourceIconType === "organization"
            ? "deals-source-org-icon"
            : "bank-logo-inline";
        icon.src = deal.sourceIconUrl;
        icon.alt = "";
        icon.setAttribute("aria-hidden", "true");
        sourceBadge.append(icon);
      }
      const text = document.createElement("span");
      text.textContent = deal.sourceLabel;
      sourceBadge.append(text);
    }

    const statusPill = node.querySelector(".deal-status-pill");
    if (statusPill) {
      statusPill.textContent = deal.validity.label;
      statusPill.classList.add(`is-${deal.validity.state}`);
    }

    node.querySelector(".deal-title").textContent = deal.title;
    node.querySelector(".deal-highlight").textContent = deal.highlight || "-";
    node.querySelector('[data-field="threshold"]').textContent = deal.threshold;
    node.querySelector('[data-field="cap"]').textContent = deal.cap;
    node.querySelector('[data-field="period"]').textContent = deal.period;

    const noteNode = node.querySelector(".deal-note");
    if (noteNode && deal.note) {
      noteNode.textContent = deal.note;
      noteNode.hidden = false;
    }

    const cardsSection = node.querySelector(".deal-cards-section");
    const chipsContainer = node.querySelector(".deal-card-chips");
    if (cardsSection && chipsContainer && deal.boundCards.length) {
      deal.boundCards.forEach((bound) => {
        const chip = bound.found
          ? document.createElement("button")
          : document.createElement("span");
        chip.className = "deal-card-chip";
        if (bound.found) {
          chip.type = "button";
          chip.title = `查看卡片详情：${bound.label}`;
          chip.addEventListener("click", () => {
            if (typeof cardModal.open === "function") {
              cardModal.open(bound.card);
            }
          });
        } else {
          chip.classList.add("is-unmatched");
        }

        if (bound.logoUrl) {
          const logo = document.createElement("img");
          logo.className = "deal-card-chip-logo";
          logo.src = bound.logoUrl;
          logo.alt = "";
          logo.setAttribute("aria-hidden", "true");
          chip.append(logo);
        }

        const label = document.createElement("span");
        label.className = "deal-card-chip-name";
        label.textContent = bound.label;
        chip.append(label);

        if (bound.found && bound.status && bound.status !== "active") {
          const statusTag = document.createElement("span");
          statusTag.className = "deal-card-chip-status";
          statusTag.textContent = STATUS_LABELS[bound.status] || bound.status;
          chip.append(statusTag);
        }

        chipsContainer.append(chip);
      });
      cardsSection.hidden = false;
    }

    const actionsNode = node.querySelector(".deal-actions");
    if (actionsNode && (deal.url || deal.doc)) {
      if (deal.url) {
        const externalLink = createExternalLink(deal.url, "活动详情");
        externalLink.className = "deal-action-btn is-primary external-link";
        actionsNode.append(externalLink);
      }
      if (deal.doc) {
        const docLink = document.createElement("a");
        docLink.className = "deal-action-btn";
        docLink.href = deal.doc;
        docLink.textContent = "查看攻略 →";
        actionsNode.append(docLink);
      }
      actionsNode.hidden = false;
    }

    return node;
  }

  function render() {
    if (!dealsGrid) return;

    const availableSources = new Set(deals.map((d) => d.sourceKey));
    if (sourceFilter !== "all" && !availableSources.has(sourceFilter)) {
      sourceFilter = "all";
    }

    updateUrlState();
    syncValidityButtons();
    updateSourceTriggerLabel();
    renderActiveFilters();

    const search = String(searchInput?.value || "")
      .trim()
      .toLowerCase();

    const filtered = sortDeals(
      deals.filter((deal) => {
        if (validityFilter === "valid" && deal.validity.isExpired) return false;
        if (validityFilter === "expired" && !deal.validity.isExpired) return false;
        if (sourceFilter !== "all" && deal.sourceKey !== sourceFilter) return false;
        if (search && !deal.searchText.includes(search)) return false;
        return true;
      }),
    );

    dealsGrid.replaceChildren();
    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "empty deals-empty";
      empty.textContent = "暂无符合条件的优惠活动。";
      dealsGrid.append(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    filtered.forEach((deal) => fragment.append(buildDealCard(deal)));
    dealsGrid.append(fragment);
  }

  function bindEvents() {
    searchInput?.addEventListener("input", render);

    validityGroup?.querySelectorAll(".deals-validity-btn").forEach((button) => {
      button.addEventListener("click", () => {
        validityFilter = button.dataset.validity || "valid";
        render();
      });
    });

    sourceFilterTrigger?.addEventListener("click", () => {
      if (sourceFilterPanel?.hidden) {
        openSourcePanel();
      } else {
        closeSourcePanel();
      }
    });

    document.addEventListener("click", (event) => {
      if (
        sourceFilterWrap &&
        event.target instanceof Node &&
        !sourceFilterWrap.contains(event.target)
      ) {
        closeSourcePanel();
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        closeSourcePanel();
      }
    });

    window.addEventListener("popstate", () => {
      applyUrlState();
      render();
    });
  }

  async function init() {
    applyUrlState();
    bindEvents();

    localCards = await loadCardsFromAssets((bankKey, bankInfo, entry) => {
      const cardMeta = entry?.card || entry;
      const name = String(cardMeta?.name || "").trim();
      if (!name) return null;

      const bankNativeName = String(bankInfo?.native_name || "").trim();
      const bankEnglishName = String(bankInfo?.english_name || bankKey || "").trim();
      const bankLogoUrl = resolveImageUrl(
        bankKey,
        String(bankInfo?.logo || "").trim(),
      );

      const bankRecord = {
        bankKey,
        nativeName: bankNativeName,
        englishName: bankEnglishName,
        logoUrl: bankLogoUrl,
      };
      [bankKey, bankEnglishName, bankNativeName]
        .filter(Boolean)
        .forEach((alias) => {
          const lower = alias.toLowerCase();
          if (!banksByKey.has(lower)) {
            banksByKey.set(lower, bankRecord);
          }
        });

      const status = normalizeCardStatus(cardMeta?.status) || "active";
      const rawType = String(cardMeta?.type || "").trim().toLowerCase();
      const type = ["debit", "prepaid", "credit", "transit"].includes(rawType)
        ? rawType
        : "credit";
      const explicitImage = String(cardMeta?.image || "").trim();
      const image = explicitImage
        ? resolveImageUrl(bankKey, explicitImage)
        : resolveImageUrl(
            bankKey,
            `${sanitizeFilename(name)}.${cardMeta?.ext || ""}`,
          );
      const altImageUrl = resolveImageUrl(
        bankKey,
        String(cardMeta?.alt_image || "").trim(),
      );

      return {
        bankKey,
        bankNativeName,
        bankEnglishName,
        bankWebsiteUrl: String(bankInfo?.url || "").trim(),
        bankLogoUrl,
        issuer: bankNativeName || bankEnglishName || bankKey,
        name,
        type,
        bin: String(toArray(cardMeta?.bin)[0] || "").trim(),
        region: String(bankInfo?.region || bankInfo?.country || "").trim(),
        organization: String(cardMeta?.organization || "").trim(),
        tier: String(cardMeta?.tier || "").trim(),
        status,
        virtual: cardMeta?.virtual === true,
        acquired: String(cardMeta?.acquired || "").trim(),
        branch: String(cardMeta?.branch || "").trim(),
        currency: toArray(cardMeta?.currency)
          .map((item) => String(item || "").trim())
          .filter(Boolean),
        desc: String(cardMeta?.desc || ""),
        benefit: String(cardMeta?.benefit || ""),
        annualFee: String(cardMeta?.annual_fee || "").trim(),
        ftf: String(cardMeta?.ftf || "").trim(),
        url: String(cardMeta?.url || cardMeta?.link || "").trim(),
        image,
        altImageUrl,
        lenticular: cardMeta?.lenticular === true,
      };
    });

    const rawDeals = await loadDealsItems({ warn: true });
    deals = rawDeals.map(normalizeDeal);
    renderStats();
    render();
  }

  init();
})();
