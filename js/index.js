(() => {
const TYPE_DEFINITIONS = [
  { id: "debit", label: "借记卡" },
  { id: "credit", label: "信用卡" },
  { id: "prepaid", label: "预付卡" },
  { id: "transit", label: "交通卡" },
];

const TYPE_DISPLAY = {
  debit: "Debit",
  prepaid: "Prepaid",
  credit: "Credit",
  transit: "Transit",
};

const INITIAL_VISIBLE_COUNT = 4;

const STATUS_LABELS = {
  active: "已激活",
  inactive: "未激活",
  expired: "过期",
  cancelled: "注销",
};

const STATUS_CLASS = {
  active: "is-active",
  inactive: "is-muted",
  expired: "is-danger",
  cancelled: "is-danger",
};

const ORGANIZATION_ORDER = [
  "Mastercard",
  "VISA",
  "AMEX",
  "UnionPay",
  "JCB",
  "China T-Union",
];

const ORGANIZATION_DISPLAY = {
  mastercard: "Mastercard",
  visa: "VISA",
  amex: "AMEX",
  unionpay: "UnionPay",
  jcb: "JCB",
  "china t-union": "China T-Union",
};

const BANK_TAG_ORDER = [
  "state",
  "stock",
  "city",
  "rural",
  "village",
  "foreign",
  "private",
  "digital",
  "non-bank",
];

const BANK_TAG_LABELS = {
  state: "国有商行",
  stock: "全国性商行",
  city: "城商行",
  rural: "农商行",
  village: "村镇银行",
  foreign: "外资银行",
  private: "民营银行",
  digital: "数字银行",
  "non-bank": "其他",
};

const REGION_LABELS = {
  CN: "中国大陆",
  HK: "中国香港",
  MO: "中国澳门",
  TW: "中国台湾",
  CH: "瑞士",
};

let cards = [];
let issuerFilterValue = "all";
let issuerFilterHoverTag = "all";
let regionFilterValue = "all";
let organizationValue = "all";
let statusValue = "all";
let expandedTypeCounts = {};
let lightboxImages = [];
let lightboxIndex = 0;
let pendingOrganizationFilterValue = "all";
let pendingIssuerFilterValue = "all";
let pendingRegionFilterValue = "all";
let pendingDeepLinkCard = "";
let deepLinkHandled = false;
let initialDataLoaded = false;

const cardUtils = window.cardUtils || {};
const currencyUtils = window.currencyUtils || {};

const {
  sanitizeFilename,
  resolveImageUrl,
  toArray,
  organizationIconUrl,
  getBinOverlayText,
  loadCardsFromAssetsProgressively,
  compareText,
  queueImageLoad,
  activateDeferredImages,
  appendBankNameContent,
  getTierAccentClass,
  normalizeCardStatus,
  createFilterTag,
} = cardUtils;

const { formatCurrencyList } = currencyUtils;

const sectionRoot = document.querySelector("#cardSections");
const statsRoot = document.querySelector("#stats");
const template = document.querySelector("#cardTemplate");
const modal = document.querySelector("#cardModal");
const modalImage = document.querySelector("#modalImage");
const modalAltImage = document.querySelector("#modalAltImage");
const modalTitle = document.querySelector("#modalTitle");
const modalStatus = document.querySelector("#modalStatus");
const modalVirtual = document.querySelector("#modalVirtual");
const modalApplyLink = document.querySelector("#modalApplyLink");
const modalGrid = document.querySelector("#modalGrid");
const modalDesc = document.querySelector("#modalDesc");
const modalDescSection = modalDesc?.closest(".modal-desc") || null;
const modalBenefitSection = document.querySelector("#modalBenefitSection");
const modalBenefit = document.querySelector("#modalBenefit");
const modalPanel = document.querySelector(".card-modal-panel");
const imageLightbox = document.querySelector("#imageLightbox");
const lightboxImage = document.querySelector("#lightboxImage");
const lightboxPrev = document.querySelector("[data-lightbox-prev]");
const lightboxNext = document.querySelector("[data-lightbox-next]");
const searchInput = document.querySelector("#searchInput");
const organizationFilterWrap = document.querySelector("#organizationFilterWrap");
const organizationFilterTrigger = document.querySelector("#organizationFilterTrigger");
const organizationFilterLabel = document.querySelector("#organizationFilterLabel");
const organizationFilterPanel = document.querySelector("#organizationFilterPanel");
const organizationFilterBanks = document.querySelector("#organizationFilterBanks");
const issuerFilterWrap = document.querySelector("#issuerFilterWrap");
const issuerFilterTrigger = document.querySelector("#issuerFilterTrigger");
const issuerFilterLabel = document.querySelector("#issuerFilterLabel");
const issuerFilterPanel = document.querySelector("#issuerFilterPanel");
const issuerFilterGroups = document.querySelector("#issuerFilterGroups");
const issuerFilterBanks = document.querySelector("#issuerFilterBanks");
const regionFilterWrap = document.querySelector("#regionFilterWrap");
const regionFilterTrigger = document.querySelector("#regionFilterTrigger");
const regionFilterLabel = document.querySelector("#regionFilterLabel");
const regionFilterPanel = document.querySelector("#regionFilterPanel");
const regionFilterBanks = document.querySelector("#regionFilterBanks");
const statusFilterWrap = document.querySelector("#statusFilterWrap");
const statusFilterTrigger = document.querySelector("#statusFilterTrigger");
const statusFilterLabel = document.querySelector("#statusFilterLabel");
const statusFilterPanel = document.querySelector("#statusFilterPanel");
const statusFilterBanks = document.querySelector("#statusFilterBanks");

function normalizeOrganizationName(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  const display = ORGANIZATION_DISPLAY[text.toLowerCase()];
  return display || text.replace(/\s+/g, " ");
}

function normalizeBankTag(value) {
  const text = String(value || "")
    .trim()
    .toLowerCase();
  return text || "non-bank";
}

function normalizeBankValue(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ");
}

function normalizeRegionValue(value) {
  return String(value || "")
    .trim()
    .toUpperCase();
}

function isKnownStatus(value) {
  return Object.prototype.hasOwnProperty.call(STATUS_LABELS, value);
}

function getStatusLabel(value) {
  return isKnownStatus(value) ? STATUS_LABELS[value] : STATUS_LABELS.active;
}

function parseStatusQueryValue(value) {
  const status = normalizeCardStatus(value);
  if (status === "all" || isKnownStatus(status)) return status;
  return "all";
}

function getRegionQueryValue(value) {
  if (value === "all") return "all";
  if (value.startsWith("region:")) {
    return normalizeRegionValue(value.slice(7));
  }
  return value;
}

function parseRegionQueryValue(value) {
  const text = String(value || "").trim();
  if (!text || text === "all") return "all";
  if (/^[A-Za-z]{2}$/.test(text)) {
    return `region:${normalizeRegionValue(text)}`;
  }
  return "all";
}

function getOrganizationRank(value) {
  const normalized = normalizeOrganizationName(value).toLowerCase();
  const index = ORGANIZATION_ORDER.findIndex(
    (item) => item.toLowerCase() === normalized,
  );
  return index === -1 ? ORGANIZATION_ORDER.length : index;
}

function getBankTagRank(tag) {
  const normalized = normalizeBankTag(tag);
  const index = BANK_TAG_ORDER.indexOf(normalized);
  return index === -1 ? BANK_TAG_ORDER.length : index;
}

function getBankTagLabel(tag) {
  return BANK_TAG_LABELS[normalizeBankTag(tag)] || BANK_TAG_LABELS["non-bank"];
}

function getRegionLabel(region) {
  const normalized = normalizeRegionValue(region);
  return REGION_LABELS[normalized] || normalized || "-";
}

function getUrlState() {
  const params = new URLSearchParams(window.location.search);
  return {
    search: params.get("search") || "",
    organization: params.get("organization") || "all",
    issuer: params.get("issuer") || "all",
    region: parseRegionQueryValue(params.get("region") || "all"),
    status: parseStatusQueryValue(params.get("status") || "all"),
    card: params.get("card") || "",
  };
}

function updateUrlState() {
  const params = new URLSearchParams();
  const search = String(searchInput?.value || "").trim();
  const organization = organizationValue;
  const status = statusValue;

  if (search) params.set("search", search);
  if (issuerFilterValue !== "all") params.set("issuer", issuerFilterValue);
  if (organization !== "all") params.set("organization", organization);
  if (regionFilterValue !== "all") {
    params.set("region", getRegionQueryValue(regionFilterValue));
  }
  if (status !== "all") params.set("status", status);
  if (pendingDeepLinkCard && (!initialDataLoaded || (modal && !modal.hidden))) {
    params.set("card", pendingDeepLinkCard);
  }

  const query = params.toString();
  const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
  window.history.replaceState(null, "", nextUrl);
}

function applyUrlState(state = getUrlState()) {
  if (searchInput) searchInput.value = state.search;

  pendingOrganizationFilterValue = state.organization || "all";
  pendingIssuerFilterValue = state.issuer || "all";
  pendingRegionFilterValue = state.region || "all";
  pendingDeepLinkCard = String(state.card || "").trim();
  deepLinkHandled = false;

  organizationValue = pendingOrganizationFilterValue;
  statusValue = parseStatusQueryValue(state.status);

  issuerFilterValue = pendingIssuerFilterValue;
  if (issuerFilterValue.startsWith("tag:")) {
    issuerFilterHoverTag = normalizeBankTag(issuerFilterValue.slice(4));
  } else if (issuerFilterValue === "all") {
    issuerFilterHoverTag = "all";
  }

  regionFilterValue = pendingRegionFilterValue;
}

function initializeStaticFilters() {
  if (issuerFilterLabel) {
    issuerFilterLabel.textContent = "发行方";
  }
  if (regionFilterLabel) {
    regionFilterLabel.textContent = "区域";
  }
}

function mapCardEntry(bankKey, bankInfo, entry) {
  const cardMeta = entry.card || entry;
  const rawType = String(cardMeta.type || "")
    .trim()
    .toLowerCase();
  const typeFromOrganization = String(cardMeta.organization || "")
    .match(/\b(debit|prepaid|credit|transit)\b/i)?.[1]
    ?.toLowerCase();

  const type =
    rawType === "debit" ||
    rawType === "prepaid" ||
    rawType === "credit" ||
    rawType === "transit"
      ? rawType
      : typeFromOrganization || "credit";

  const rawOrganization = String(cardMeta.organization || "")
    .replace(/\b(debit|prepaid|credit|transit)\b/gi, "")
    .trim();

  const name = String(cardMeta.name || "").trim();
  const baseName = sanitizeFilename(name);
  const imageUrl = resolveImageUrl(
    bankKey,
    `${baseName}.${cardMeta.ext || ""}`,
  );
  const altImageUrl = resolveImageUrl(
    bankKey,
    String(cardMeta.alt_image || "").trim(),
  );
  const currency = toArray(cardMeta.currency)
    .map((item) => String(item || "").trim())
    .filter(Boolean);
  const statusKey = normalizeCardStatus(cardMeta.status);

  return {
    bankKey,
    bankTag: String(bankInfo.tag || "").trim(),
    bankNativeName: String(bankInfo.native_name || "").trim(),
    bankEnglishName: String(bankInfo.english_name || bankKey || "").trim(),
    bankParent: String(bankInfo.parent || "").trim(),
    bankWebsiteUrl: String(bankInfo.url || "").trim(),
    bankLogoUrl: resolveImageUrl(bankKey, String(bankInfo.logo || "").trim()),
    name,
    type,
    bin: String(toArray(cardMeta.bin)[0] || "").trim(),
    issuer:
      String(bankInfo.native_name || "").trim() ||
      String(bankInfo.english_name || "").trim() ||
      bankKey,
    region: String(bankInfo.region || bankInfo.country || "").trim(),
    province: String(bankInfo.province || "").trim(),
    organization: normalizeOrganizationName(
      rawOrganization || cardMeta.organization,
    ),
    organizationIcon: organizationIconUrl(
      rawOrganization || cardMeta.organization,
    ),
    tier: String(cardMeta.tier || "").trim(),
    status: isKnownStatus(statusKey) ? statusKey : "active",
    virtual: cardMeta.virtual === true,
    acquired: String(cardMeta.acquired || "").trim(),
    branch: String(cardMeta.branch || "").trim(),
    currency,
    desc: String(cardMeta.desc || ""),
    benefit: String(cardMeta.benefit || ""),
    annualFee: String(cardMeta.annual_fee || "").trim(),
    ftf: String(cardMeta.ftf || "").trim(),
    url: String(cardMeta.url || "").trim(),
    image: imageUrl,
    altImageUrl,
  };
}

function getBankOptionValue(card) {
  return normalizeBankValue(card.bankEnglishName || card.bankKey);
}

function getParentMap() {
  const parentMap = new Map();

  cards.forEach((card) => {
    const child = getBankOptionValue(card);
    const parent = normalizeBankValue(card.bankParent);
    if (!child || !parent || parentMap.has(child)) return;
    parentMap.set(child, parent);
  });

  return parentMap;
}

function bankMatchesRecursive(card, bankValue) {
  const current = getBankOptionValue(card);
  const target = normalizeBankValue(bankValue);
  if (!current || !target) return false;
  if (current === target) return true;

  const parentMap = getParentMap();
  const visited = new Set([current]);
  let cursor = parentMap.get(current) || "";

  while (cursor && !visited.has(cursor)) {
    if (cursor === target) return true;
    visited.add(cursor);
    cursor = parentMap.get(cursor) || "";
  }

  return false;
}

function getIssuerOptions() {
  const map = new Map();

  cards.forEach((card) => {
    const value = getBankOptionValue(card);
    if (!value || map.has(value)) return;
    map.set(value, {
      value,
      label: card.bankNativeName || card.bankEnglishName || value,
      logoUrl: card.bankLogoUrl || "",
      bankTag: normalizeBankTag(card.bankTag),
    });
  });

  return Array.from(map.values()).sort((a, b) => {
    const tagDiff = getBankTagRank(a.bankTag) - getBankTagRank(b.bankTag);
    if (tagDiff !== 0) return tagDiff;
    return compareText(a.label, b.label);
  });
}

function getIssuerOptionsByTag(tag) {
  const normalized = normalizeBankTag(tag);
  return getIssuerOptions().filter((option) => option.bankTag === normalized);
}

function getIssuerDisplayText(value) {
  if (value === "all") return "发行方";
  if (value.startsWith("tag:")) {
    return getBankTagLabel(value.slice(4));
  }
  if (value.startsWith("bank:")) {
    const bankValue = value.slice(5);
    const match = getIssuerOptions().find(
      (option) => option.value === bankValue,
    );
    return match?.label || "";
  }
  return "";
}

function updateIssuerGroupState() {
  if (!issuerFilterGroups) return;

  issuerFilterGroups
    .querySelectorAll(".issuer-filter-item")
    .forEach((button) => {
      const tag = button.dataset.tag || "";
      const active =
        (tag === "all" && issuerFilterValue === "all") ||
        issuerFilterHoverTag === tag ||
        issuerFilterValue === `tag:${tag}`;
      button.classList.toggle("is-active", active);
    });
}

function renderIssuerFilterBanks(activeTag) {
  if (!issuerFilterBanks) return;
  issuerFilterBanks.innerHTML = "";

  if (!activeTag || activeTag === "all") return;

  getIssuerOptionsByTag(activeTag).forEach((option) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "issuer-filter-bank-item";
    button.dataset.value = `bank:${option.value}`;
    appendBankNameContent(button, option.label, option.logoUrl, true);
    button.classList.toggle(
      "is-active",
      issuerFilterValue === button.dataset.value,
    );
    button.addEventListener("click", () => {
      setIssuerFilterValue(button.dataset.value);
      closeIssuerFilterPanel();
      render();
    });
    issuerFilterBanks.append(button);
  });
}

function renderIssuerFilterGroups() {
  if (!issuerFilterGroups) return;
  issuerFilterGroups.innerHTML = "";

  const issuerOptions = getIssuerOptions();

  const allButton = document.createElement("button");
  allButton.type = "button";
  allButton.className = "issuer-filter-item";
  allButton.dataset.tag = "all";
  allButton.textContent = `全部发行方 (${issuerOptions.length})`;
  allButton.addEventListener("mouseenter", () => {
    issuerFilterHoverTag = "all";
    updateIssuerGroupState();
    renderIssuerFilterBanks("all");
  });
  allButton.addEventListener("focus", () => {
    issuerFilterHoverTag = "all";
    updateIssuerGroupState();
    renderIssuerFilterBanks("all");
  });
  allButton.addEventListener("click", () => {
    setIssuerFilterValue("all");
    closeIssuerFilterPanel();
    render();
  });
  issuerFilterGroups.append(allButton);

  BANK_TAG_ORDER.forEach((tag) => {
    const options = getIssuerOptionsByTag(tag);
    if (!options.length) return;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "issuer-filter-item";
    button.dataset.tag = tag;
    button.textContent = `${getBankTagLabel(tag)} (${options.length})`;
    button.addEventListener("mouseenter", () => {
      issuerFilterHoverTag = tag;
      updateIssuerGroupState();
      renderIssuerFilterBanks(tag);
    });
    button.addEventListener("focus", () => {
      issuerFilterHoverTag = tag;
      updateIssuerGroupState();
      renderIssuerFilterBanks(tag);
    });
    button.addEventListener("click", () => {
      setIssuerFilterValue(`tag:${tag}`);
      closeIssuerFilterPanel();
      render();
    });
    issuerFilterGroups.append(button);
  });

  updateIssuerGroupState();
}

function setIssuerFilterValue(value) {
  const nextValue = value || "all";
  const issuerOptions = getIssuerOptions();

  if (nextValue === "all") {
    issuerFilterValue = "all";
    issuerFilterHoverTag = "all";
  } else if (!initialDataLoaded) {
    issuerFilterValue = nextValue;
    if (nextValue.startsWith("tag:")) {
      issuerFilterHoverTag = normalizeBankTag(nextValue.slice(4));
    } else if (nextValue.startsWith("bank:")) {
      issuerFilterHoverTag = "all";
    } else {
      issuerFilterHoverTag = "all";
    }
  } else if (nextValue.startsWith("tag:")) {
    const tag = nextValue.slice(4);
    const exists = getIssuerOptionsByTag(tag).length > 0;
    issuerFilterValue = exists ? nextValue : "all";
    issuerFilterHoverTag = exists ? normalizeBankTag(tag) : "all";
  } else if (nextValue.startsWith("bank:")) {
    const bankValue = nextValue.slice(5);
    const match = issuerOptions.find((option) => option.value === bankValue);
    if (match) {
      issuerFilterValue = nextValue;
      issuerFilterHoverTag = match.bankTag;
    } else {
      issuerFilterValue = "all";
      issuerFilterHoverTag = "all";
    }
  } else {
    issuerFilterValue = "all";
    issuerFilterHoverTag = "all";
  }
}

function updateIssuerFilterOptions() {
  const currentValue = pendingIssuerFilterValue || issuerFilterValue;
  setIssuerFilterValue(currentValue);
  pendingIssuerFilterValue = issuerFilterValue;
  renderIssuerFilterGroups();
  renderIssuerFilterBanks(issuerFilterHoverTag);
}

function openIssuerFilterPanel() {
  if (!issuerFilterPanel || !issuerFilterTrigger) return;
  closeOrganizationFilterPanel();
  closeRegionFilterPanel();
  closeStatusFilterPanel();
  renderIssuerFilterGroups();
  renderIssuerFilterBanks(issuerFilterHoverTag);
  issuerFilterPanel.hidden = false;
  issuerFilterTrigger.setAttribute("aria-expanded", "true");
}

function closeIssuerFilterPanel() {
  if (!issuerFilterPanel || !issuerFilterTrigger) return;
  issuerFilterPanel.hidden = true;
  issuerFilterTrigger.setAttribute("aria-expanded", "false");
}

function getRegionDisplayText(value) {
  if (value === "all") return "区域";
  if (value.startsWith("region:")) {
    return getRegionLabel(value.slice(7));
  }
  return "";
}

function renderRegionFilterBanks() {
  if (!regionFilterBanks) return;
  regionFilterBanks.innerHTML = "";

  const regions = [
    { value: "CN", label: "中国大陆" },
    { value: "HK", label: "中国香港" },
  ];

  regions.forEach((region) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "issuer-filter-bank-item";
    button.dataset.value = `region:${region.value}`;
    button.textContent = region.label;
    button.classList.toggle(
      "is-active",
      regionFilterValue === `region:${region.value}`,
    );
    button.addEventListener("click", () => {
      setRegionFilterValue(`region:${region.value}`);
      closeRegionFilterPanel();
      render();
    });
    regionFilterBanks.append(button);
  });
}

function setRegionFilterValue(value) {
  const nextValue = value || "all";
  if (nextValue === "all") {
    regionFilterValue = "all";
  } else if (nextValue.startsWith("region:")) {
    const region = normalizeRegionValue(nextValue.slice(7));
    if (region === "CN" || region === "HK") {
      regionFilterValue = `region:${region}`;
    } else {
      regionFilterValue = "all";
    }
  } else {
    regionFilterValue = "all";
  }
}

function updateRegionFilterOptions() {
  const currentValue = pendingRegionFilterValue || regionFilterValue;
  setRegionFilterValue(currentValue);
  pendingRegionFilterValue = regionFilterValue;
}

function openRegionFilterPanel() {
  if (!regionFilterPanel || !regionFilterTrigger) return;
  closeIssuerFilterPanel();
  closeOrganizationFilterPanel();
  closeStatusFilterPanel();
  renderRegionFilterBanks();
  regionFilterPanel.hidden = false;
  regionFilterTrigger.setAttribute("aria-expanded", "true");
}

function closeRegionFilterPanel() {
  if (!regionFilterPanel || !regionFilterTrigger) return;
  regionFilterPanel.hidden = true;
  regionFilterTrigger.setAttribute("aria-expanded", "false");
}

function renderStatusFilterBanks() {
  if (!statusFilterBanks) return;
  statusFilterBanks.innerHTML = "";

  Object.entries(STATUS_LABELS).forEach(([value, label]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "issuer-filter-bank-item";
    button.dataset.value = value;
    button.textContent = label;
    button.classList.toggle("is-active", statusValue === value);
    button.addEventListener("click", () => {
      statusValue = value;
      closeStatusFilterPanel();
      render();
    });
    statusFilterBanks.append(button);
  });
}

function openStatusFilterPanel() {
  if (!statusFilterPanel || !statusFilterTrigger) return;
  closeIssuerFilterPanel();
  closeOrganizationFilterPanel();
  closeRegionFilterPanel();
  renderStatusFilterBanks();
  statusFilterPanel.hidden = false;
  statusFilterTrigger.setAttribute("aria-expanded", "true");
}

function closeStatusFilterPanel() {
  if (!statusFilterPanel || !statusFilterTrigger) return;
  statusFilterPanel.hidden = true;
  statusFilterTrigger.setAttribute("aria-expanded", "false");
}

function getOrganizationOptions() {
  const values = new Set();
  cards.forEach((card) => {
    const organization = normalizeOrganizationName(card.organization);
    if (organization) values.add(organization);
  });

  return Array.from(values).sort((a, b) => {
    const rankDiff = getOrganizationRank(a) - getOrganizationRank(b);
    if (rankDiff !== 0) return rankDiff;
    return compareText(a, b);
  });
}

function renderOrganizationFilterBanks() {
  if (!organizationFilterBanks) return;
  organizationFilterBanks.innerHTML = "";
  const options = getOrganizationOptions();

  options.forEach((item) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "issuer-filter-bank-item";
    button.dataset.value = item;
    button.textContent = item;
    button.classList.toggle("is-active", organizationValue === item);
    button.addEventListener("click", () => {
      organizationValue = item;
      closeOrganizationFilterPanel();
      render();
    });
    organizationFilterBanks.append(button);
  });
}

function openOrganizationFilterPanel() {
  if (!organizationFilterPanel || !organizationFilterTrigger) return;
  closeIssuerFilterPanel();
  closeRegionFilterPanel();
  closeStatusFilterPanel();
  renderOrganizationFilterBanks();
  organizationFilterPanel.hidden = false;
  organizationFilterTrigger.setAttribute("aria-expanded", "true");
}

function closeOrganizationFilterPanel() {
  if (!organizationFilterPanel || !organizationFilterTrigger) return;
  organizationFilterPanel.hidden = true;
  organizationFilterTrigger.setAttribute("aria-expanded", "false");
}

function formatOrganizationTier(card) {
  const parts = [];
  if (card.organization) parts.push(card.organization);
  if (card.tier) parts.push(card.tier);
  const typeLabel = TYPE_DISPLAY[card.type] || "";
  if (typeLabel) parts.push(typeLabel);
  return parts.join(" ");
}

function formatAcquiredText(value) {
  return value ? `取得时间：${value}` : "";
}

function formatAcquiredDetail(card) {
  const lines = [];
  if (card.branch) lines.push(card.branch);
  if (card.acquired) lines.push(card.acquired);
  return lines.join("\n") || "-";
}

function formatMultilineText(value) {
  return String(value || "").replace(/\\n/g, "\n");
}

function formatBenefitText(card) {
  const lines = [];
  if (card.annualFee) lines.push(`年费：${card.annualFee}`);
  if (card.ftf) lines.push(`FTF: ${card.ftf}`);

  const benefitText = formatMultilineText(card.benefit).trim();
  if (benefitText) lines.push(benefitText);

  return lines.join("\n");
}

function getSummaryFields(card) {
  return [
    { label: "卡 BIN", value: card.bin || "-" },
    {
      label: "卡组织 / 等级 / 类型",
      value: formatOrganizationTier(card) || "-",
    },
    {
      label: "发行方",
      value: card.issuer || "-",
      logoUrl: card.bankLogoUrl || "",
      href: card.bankWebsiteUrl || "",
      rich: "bank",
    },
    { label: "区域", value: card.region || "-" },
    {
      label: "结算货币",
      value: formatCurrencyList(card.currency) || "-",
    },
    {
      label: "取得分行与时间",
      value: formatAcquiredDetail(card),
      multiline: true,
    },
  ];
}

function openModal(card) {
  if (!modal || !modalImage || !modalTitle) return;

  modalImage.src = card.image;
  modalImage.alt = `${card.name} 卡面`;

  if (modalAltImage) {
    if (card.altImageUrl) {
      modalAltImage.src = card.altImageUrl;
      modalAltImage.alt = `${card.name} 另一张卡面`;
      modalAltImage.hidden = false;
    } else {
      modalAltImage.src = "";
      modalAltImage.alt = "";
      modalAltImage.hidden = true;
    }
  }

  modalTitle.textContent = card.name;

  if (modalPanel) {
    const overlayText = getBinOverlayText(card.bin);
    if (overlayText) {
      modalPanel.dataset.overlayText = overlayText;
      modalPanel.classList.add("card-modal-panel-overlay");
    } else {
      delete modalPanel.dataset.overlayText;
      modalPanel.classList.remove("card-modal-panel-overlay");
    }
  }

  if (modalStatus) {
    modalStatus.textContent = getStatusLabel(card.status);
    modalStatus.className = "card-modal-status badge-pill";
    const modifier = STATUS_CLASS[card.status];
    if (modifier) modalStatus.classList.add(modifier);
  }

  if (modalVirtual) {
    modalVirtual.hidden = !card.virtual;
    modalVirtual.textContent = card.virtual ? "虚拟卡" : "";
  }

  if (modalApplyLink) {
    modalApplyLink.hidden = !card.url;
    modalApplyLink.href = card.url || "#";
  }

  if (modalGrid) {
    modalGrid.innerHTML = "";
    getSummaryFields(card).forEach((item) => {
      const wrapper = document.createElement("div");
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      dt.textContent = item.label;
      if (item.rich === "bank") {
        const contentRoot = item.href ? document.createElement("a") : dd;
        if (item.href) {
          contentRoot.href = item.href;
          contentRoot.target = "_blank";
          contentRoot.rel = "noopener noreferrer";
          contentRoot.className = "modal-bank-link external-link";
        }
        appendBankNameContent(contentRoot, item.value, item.logoUrl, true);
        if (item.href) {
          dd.append(contentRoot);
        }
      } else {
        dd.textContent = item.value;
        if (item.multiline) {
          dd.style.whiteSpace = "pre-line";
        }
      }
      wrapper.append(dt, dd);
      modalGrid.append(wrapper);
    });
  }

  if (modalDesc && modalDescSection) {
    const descText = formatMultilineText(card.desc).trim();
    modalDesc.textContent = descText;
    modalDescSection.hidden = !descText;
  }

  if (modalBenefit && modalBenefitSection) {
    const benefitText = formatBenefitText(card).trim();
    modalBenefit.textContent = benefitText;
    modalBenefitSection.hidden = !benefitText;
  }

  modal.hidden = false;
  document.body.classList.add("modal-open");
}

function findCardByRef(ref) {
  const raw = String(ref || "").trim();
  if (!raw) return null;

  const slashIndex = raw.indexOf("/");
  if (slashIndex > 0) {
    const bankPart = raw.slice(0, slashIndex).trim().toLowerCase();
    const namePart = raw.slice(slashIndex + 1).trim();
    const exactMatch = cards.find(
      (card) =>
        (card.bankKey.toLowerCase() === bankPart ||
          card.bankEnglishName.toLowerCase() === bankPart ||
          card.bankNativeName.toLowerCase() === bankPart) &&
        card.name === namePart,
    );
    if (exactMatch) return exactMatch;
    const byNameOnly = cards.find((card) => card.name === namePart);
    if (byNameOnly) return byNameOnly;
  }

  return cards.find((card) => card.name === raw) || null;
}

function tryOpenDeepLinkCard() {
  if (!pendingDeepLinkCard || deepLinkHandled) return;
  const matched = findCardByRef(pendingDeepLinkCard);
  if (!matched) return;
  deepLinkHandled = true;
  openModal(matched);
}

function closeModal() {
  if (!modal) return;
  modal.hidden = true;
  document.body.classList.remove("modal-open");
  if (modalPanel) {
    delete modalPanel.dataset.overlayText;
    modalPanel.classList.remove("card-modal-panel-overlay");
  }
  closeLightbox();
  if (pendingDeepLinkCard) {
    pendingDeepLinkCard = "";
    updateUrlState();
  }
}

function updateLightboxImage() {
  const activeImage = lightboxImages[lightboxIndex];
  if (!activeImage || !lightboxImage) return;

  lightboxImage.src = activeImage.currentSrc || activeImage.src;
  lightboxImage.alt = activeImage.alt || "";

  const multiple = lightboxImages.length > 1;
  if (lightboxPrev) lightboxPrev.hidden = !multiple;
  if (lightboxNext) lightboxNext.hidden = !multiple;
}

function openLightbox(target) {
  if (!target || target.hidden || !target.src || !imageLightbox) return;

  lightboxImages = [modalImage, modalAltImage].filter(
    (image) => image && !image.hidden && image.src,
  );
  lightboxIndex = Math.max(0, lightboxImages.indexOf(target));
  updateLightboxImage();
  imageLightbox.hidden = false;
}

function closeLightbox() {
  if (!imageLightbox || !lightboxImage) return;
  imageLightbox.hidden = true;
  lightboxImage.src = "";
  lightboxImage.alt = "";
  lightboxImages = [];
  lightboxIndex = 0;
}

function switchLightboxImage(direction) {
  if (lightboxImages.length < 2) return;
  lightboxIndex =
    (lightboxIndex + direction + lightboxImages.length) % lightboxImages.length;
  updateLightboxImage();
}

function cardMatchesIssuer(card, issuerValue) {
  if (issuerValue === "all") return true;

  if (issuerValue.startsWith("tag:")) {
    return (
      normalizeBankTag(card.bankTag) === normalizeBankTag(issuerValue.slice(4))
    );
  }

  if (issuerValue.startsWith("bank:")) {
    return bankMatchesRecursive(card, issuerValue.slice(5));
  }

  return true;
}

function cardMatchesRegion(card, value) {
  if (value === "all") return true;

  if (value.startsWith("region:")) {
    return (
      normalizeRegionValue(card.region) === normalizeRegionValue(value.slice(7))
    );
  }

  return true;
}

function buildSearchableText(card) {
  return [
    card.name,
    card.bin,
    card.issuer,
    card.bankNativeName,
    card.bankEnglishName,
    card.bankParent,
    card.organization,
    card.tier,
    card.region,
    card.province,
    card.bankTag,
    card.status,
    getStatusLabel(card.status),
    card.acquired,
    card.currency.join(" "),
    card.desc,
    card.benefit,
    card.annualFee,
    card.ftf,
    card.url,
  ]
    .join(" ")
    .toLowerCase();
}

function cardMatches(card) {
  const search = String(searchInput?.value || "")
    .trim()
    .toLowerCase();
  const organization = organizationValue;
  const status = statusValue;

  return (
    (organization === "all" ||
      normalizeOrganizationName(card.organization) === organization) &&
    (status === "all" || card.status === status) &&
    cardMatchesIssuer(card, issuerFilterValue) &&
    cardMatchesRegion(card, regionFilterValue) &&
    (!search || buildSearchableText(card).includes(search))
  );
}

function renderStats(filteredCards) {
  if (!statsRoot) return;
  statsRoot.innerHTML = "";

  TYPE_DEFINITIONS.forEach((type) => {
    const count = filteredCards.filter((card) => card.type === type.id).length;
    const item = document.createElement("div");
    item.className = "stat";
    item.dataset.target = type.id;
    item.tabIndex = 0;
    item.setAttribute("role", "button");
    item.setAttribute("aria-label", `${type.label}分组`);
    item.innerHTML = `<strong>${count}</strong><span>${type.label}</span>`;
    item.addEventListener("click", () => scrollToTypeSection(type.id));
    item.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        scrollToTypeSection(type.id);
      }
    });
    statsRoot.append(item);
  });
}

function scrollToTypeSection(typeId) {
  const target = sectionRoot?.querySelector(`[data-section-id="${typeId}"]`);
  if (!target) return;
  target.scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderCard(card) {
  const node = template.content.firstElementChild.cloneNode(true);
  const body = node.querySelector(".card-body");
  const image = node.querySelector(".card-visual img");
  if (image) {
    image.alt = card.name;
    queueImageLoad(image, card.image);
  }

  if (body) {
    body.classList.add(getTierAccentClass(card.tier, "tier-accent-none"));
    const overlayText = getBinOverlayText(card.bin);
    if (overlayText) {
      body.dataset.overlayText = overlayText;
      body.classList.add("card-body-overlay");
    }
  }

  const organizationBadge = node.querySelector(".card-organization-badge");
  if (organizationBadge) {
    if (card.organizationIcon) {
      organizationBadge.alt = card.organization || "";
      organizationBadge.hidden = false;
      queueImageLoad(organizationBadge, card.organizationIcon);
    } else {
      organizationBadge.alt = "";
      organizationBadge.hidden = true;
    }
  }

  const title = node.querySelector("h2");
  if (title) title.textContent = card.name;

  const statusNode = node.querySelector(".status");
  if (statusNode) {
    statusNode.textContent = getStatusLabel(card.status);
    statusNode.className = "status";
    const modifier = STATUS_CLASS[card.status];
    if (modifier) statusNode.classList.add(modifier);
  }

  const virtualBadge = node.querySelector(".virtual-badge");
  if (virtualBadge) {
    virtualBadge.hidden = !card.virtual;
    virtualBadge.textContent = card.virtual ? "虚拟卡" : "";
  }

  const binNode = node.querySelector('[data-field="bin"]');
  if (binNode) binNode.textContent = card.bin || "";

  const organizationNode = node.querySelector(
    '[data-field="organization-tier"]',
  );
  if (organizationNode) {
    organizationNode.textContent = formatOrganizationTier(card);
  }

  const issuerNode = node.querySelector('[data-field="issuer"]');
  if (issuerNode) {
    issuerNode.innerHTML = "";
    appendBankNameContent(issuerNode, card.issuer, card.bankLogoUrl, false);
  }

  const regionNode = node.querySelector('[data-field="region"]');
  if (regionNode) regionNode.textContent = card.region || "";

  const currencyNode = node.querySelector('[data-field="currency"]');
  if (currencyNode) {
    currencyNode.textContent = formatCurrencyList(card.currency) || "";
  }

  const acquiredNode = node.querySelector('[data-field="acquired"]');
  if (acquiredNode) {
    acquiredNode.textContent = formatAcquiredText(card.acquired);
  }

  node.addEventListener("click", () => openModal(card));
  node.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openModal(card);
    }
  });

  activateDeferredImages(node);
  return node;
}

function getVisibleCountForType(typeId) {
  return Math.max(
    INITIAL_VISIBLE_COUNT,
    Number(expandedTypeCounts[typeId]) || INITIAL_VISIBLE_COUNT,
  );
}

function createShowMoreActions(typeId, totalCount) {
  const wrap = document.createElement("div");
  wrap.className = "show-more-wrap";

  const moreButton = document.createElement("button");
  moreButton.type = "button";
  moreButton.className = "show-more-button";
  moreButton.textContent = "展示更多";
  moreButton.addEventListener("click", () => {
    expandedTypeCounts[typeId] = Math.min(
      totalCount,
      getVisibleCountForType(typeId) + INITIAL_VISIBLE_COUNT,
    );
    render();
  });

  const allButton = document.createElement("button");
  allButton.type = "button";
  allButton.className = "show-more-button";
  allButton.textContent = "展示全部";
  allButton.addEventListener("click", () => {
    expandedTypeCounts[typeId] = totalCount;
    render();
  });

  wrap.append(moreButton, allButton);
  return wrap;
}
function updateActiveFilters() {
  const container = document.querySelector("#activeFilters");
  if (!container) return;
  container.innerHTML = "";

  const org = organizationValue;
  if (org && org !== "all") {
    container.append(createFilterTag(org, () => {
      organizationValue = "all";
      pendingOrganizationFilterValue = "all";
      render();
    }));
  }

  if (issuerFilterValue !== "all") {
    const label = getIssuerDisplayText(issuerFilterValue);
    if (label) {
      container.append(createFilterTag(label, () => {
        setIssuerFilterValue("all");
        render();
      }));
    }
  }

  if (regionFilterValue !== "all") {
    const label = getRegionDisplayText(regionFilterValue);
    if (label) {
      container.append(createFilterTag(label, () => {
        setRegionFilterValue("all");
        render();
      }));
    }
  }

  const status = statusValue;
  if (status && status !== "all") {
    const label = STATUS_LABELS[status] || status;
    container.append(createFilterTag(label, () => {
      statusValue = "all";
      render();
    }));
  }
}

function render() {
  if (!sectionRoot) return;
  pendingOrganizationFilterValue = organizationValue;
  pendingIssuerFilterValue = issuerFilterValue;
  pendingRegionFilterValue = regionFilterValue;
  updateUrlState();

  const filteredCards = cards.filter(cardMatches);
  renderStats(filteredCards);
  sectionRoot.innerHTML = "";

  TYPE_DEFINITIONS.forEach((type) => {
    const categoryCards = filteredCards.filter((card) => card.type === type.id);
    const visibleCount = getVisibleCountForType(type.id);
    const visibleCards = categoryCards.slice(0, visibleCount);
    const section = document.createElement("section");
    section.dataset.sectionId = type.id;

    const heading = document.createElement("div");
    heading.className = "section-heading";

    const title = document.createElement("h2");
    title.textContent = type.label;

    const count = document.createElement("p");
    count.textContent = `${categoryCards.length} 张`;

    heading.append(title, count);
    section.append(heading);

    if (!categoryCards.length) {
      const empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = "暂无符合条件的卡片。";
      section.append(empty);
      sectionRoot.append(section);
      return;
    }

    const grid = document.createElement("div");
    grid.className = "card-grid";
    visibleCards.forEach((card) => {
      grid.append(renderCard(card));
    });
    section.append(grid);

    if (categoryCards.length > visibleCards.length) {
      section.append(createShowMoreActions(type.id, categoryCards.length));
    }

    sectionRoot.append(section);
  });

  updateActiveFilters();
}

function bindEvents() {
  searchInput?.addEventListener("input", render);

  if (organizationFilterTrigger) {
    organizationFilterTrigger.addEventListener("click", () => {
      if (organizationFilterPanel?.hidden) {
        openOrganizationFilterPanel();
      } else {
        closeOrganizationFilterPanel();
      }
    });
  }

  if (statusFilterTrigger) {
    statusFilterTrigger.addEventListener("click", () => {
      if (statusFilterPanel?.hidden) {
        openStatusFilterPanel();
      } else {
        closeStatusFilterPanel();
      }
    });
  }

  if (issuerFilterTrigger) {
    issuerFilterTrigger.addEventListener("click", () => {
      if (issuerFilterPanel?.hidden) {
        openIssuerFilterPanel();
      } else {
        closeIssuerFilterPanel();
      }
    });
  }

  if (regionFilterTrigger) {
    regionFilterTrigger.addEventListener("click", () => {
      if (regionFilterPanel?.hidden) {
        openRegionFilterPanel();
      } else {
        closeRegionFilterPanel();
      }
    });
  }

  document.addEventListener("click", (event) => {
    if (
      issuerFilterWrap &&
      event.target instanceof Node &&
      !issuerFilterWrap.contains(event.target)
    ) {
      closeIssuerFilterPanel();
    }

    if (
      organizationFilterWrap &&
      event.target instanceof Node &&
      !organizationFilterWrap.contains(event.target)
    ) {
      closeOrganizationFilterPanel();
    }

    if (
      regionFilterWrap &&
      event.target instanceof Node &&
      !regionFilterWrap.contains(event.target)
    ) {
      closeRegionFilterPanel();
    }

    if (
      statusFilterWrap &&
      event.target instanceof Node &&
      !statusFilterWrap.contains(event.target)
    ) {
      closeStatusFilterPanel();
    }
  });

  if (modal) {
    modal.addEventListener("click", (event) => {
      const target = event.target;
      if (target === modalImage || target === modalAltImage) {
        openLightbox(target);
        return;
      }
      if (target instanceof Element && target.closest("[data-close-modal]")) {
        closeModal();
      }
    });
  }

  if (imageLightbox) {
    imageLightbox.addEventListener("click", (event) => {
      const target = event.target;
      if (target === lightboxPrev) {
        switchLightboxImage(-1);
        return;
      }
      if (target === lightboxNext) {
        switchLightboxImage(1);
        return;
      }
      if (
        target instanceof Element &&
        target.closest("[data-close-lightbox]")
      ) {
        closeLightbox();
      }
    });
  }

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && imageLightbox && !imageLightbox.hidden) {
      closeLightbox();
      return;
    }
    if (event.key === "ArrowLeft" && imageLightbox && !imageLightbox.hidden) {
      switchLightboxImage(-1);
      return;
    }
    if (event.key === "ArrowRight" && imageLightbox && !imageLightbox.hidden) {
      switchLightboxImage(1);
      return;
    }
    if (event.key === "Escape" && modal && !modal.hidden) {
      closeModal();
    }
  });
}

async function init() {
  initialDataLoaded = false;
  initializeStaticFilters();
  applyUrlState();
  setIssuerFilterValue(issuerFilterValue);
  setRegionFilterValue(regionFilterValue);
  updateIssuerFilterOptions();
  updateRegionFilterOptions();
  render();

  await loadCardsFromAssetsProgressively(mapCardEntry, {
    warn: true,
    onBatch(batch) {
      cards = cards.concat(batch);
      updateIssuerFilterOptions();
      updateRegionFilterOptions();
      render();
      tryOpenDeepLinkCard();
    },
  });

  initialDataLoaded = true;
  updateIssuerFilterOptions();
  updateRegionFilterOptions();
  render();
  tryOpenDeepLinkCard();
}

bindEvents();
window.addEventListener("popstate", () => {
  applyUrlState();
  updateIssuerFilterOptions();
  updateRegionFilterOptions();
  render();
});
init();
})();
