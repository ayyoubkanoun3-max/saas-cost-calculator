(() => {
  "use strict";

  const DATA_URL = "./data.json";
  const MIN_SEATS = 1;
  const MAX_SEATS = 10000;
  const DEFAULT_TEAM_SIZE = 10;

  const state = {
    meta: {
      currency: "USD",
      currencySymbol: "$",
      title: "SaaS Stack Cost & Annual Savings Calculator",
      subtitle: "",
      lastUpdated: "",
      pricingNote: "",
      affiliateDisclosure: ""
    },
    presets: [],
    categories: [],
    tools: [],
    toolMap: new Map(),
    categoryMap: new Map(),

    teamSize: DEFAULT_TEAM_SIZE,
    teamSizeRaw: String(DEFAULT_TEAM_SIZE),
    billingMode: "annual", // "annual" | "monthly"
    activeCategory: "all",
    searchQuery: "",
    activePresetId: null,
    selectedIds: new Set(),
    seatOverrides: new Map(), // toolId -> number
    seatOverrideErrors: new Map() // toolId -> { message, severity }
  };

  // DOM references
  const dom = {
    pageTitle: document.getElementById("page-title"),
    pageSubtitle: document.getElementById("page-subtitle"),
    headerMeta: document.getElementById("header-meta"),
    metaCurrency: document.getElementById("meta-currency"),
    metaUpdated: document.getElementById("meta-updated"),

    loadingState: document.getElementById("loading-state"),
    errorState: document.getElementById("error-state"),
    errorMessage: document.getElementById("error-message"),
    retryLoadBtn: document.getElementById("retry-load-btn"),
    calculatorApp: document.getElementById("calculator-app"),

    teamInput: document.getElementById("team-size-input"),
    teamDecBtn: document.getElementById("team-dec-btn"),
    teamIncBtn: document.getElementById("team-inc-btn"),
    teamError: document.getElementById("team-size-error"),
    teamPresets: Array.from(document.querySelectorAll("[data-team-preset]")),

    billingAnnualBtn: document.getElementById("billing-annual-btn"),
    billingMonthlyBtn: document.getElementById("billing-monthly-btn"),
    presetButtons: document.getElementById("preset-buttons"),

    searchInput: document.getElementById("tool-search-input"),
    selectedCounter: document.getElementById("selected-counter"),
    clearAllBtn: document.getElementById("clear-all-btn"),
    categoryFilters: document.getElementById("category-filters"),
    catalogGroups: document.getElementById("catalog-groups"),
    emptySearch: document.getElementById("empty-search"),
    resetFiltersBtn: document.getElementById("reset-filters-btn"),

    recommendationsSection: document.getElementById("recommendations-section"),
    recommendationsSubcopy: document.getElementById("recommendations-subcopy"),
    recommendationsGrid: document.getElementById("recommendations-grid"),
    applyAllSwapsBtn: document.getElementById("apply-all-swaps-btn"),

    summaryTotalSavings: document.getElementById("summary-total-savings"),
    summarySavingsNote: document.getElementById("summary-savings-note"),
    compMonthlyRow: document.getElementById("comp-monthly-row"),
    compAnnualRow: document.getElementById("comp-annual-row"),
    compOptimizedRow: document.getElementById("comp-optimized-row"),
    summaryMonthlyAnnualized: document.getElementById("summary-monthly-annualized"),
    summaryMonthlyPerMo: document.getElementById("summary-monthly-per-mo"),
    summaryAnnualTotal: document.getElementById("summary-annual-total"),
    summaryAnnualPerMo: document.getElementById("summary-annual-per-mo"),
    summaryBillingSavingsBadge: document.getElementById("summary-billing-savings-badge"),
    summaryOptimizedTotal: document.getElementById("summary-optimized-total"),
    summaryOptimizedPerMo: document.getElementById("summary-optimized-per-mo"),
    summarySwapSavingsBadge: document.getElementById("summary-swap-savings-badge"),
    barMonthly: document.getElementById("bar-monthly"),
    barAnnual: document.getElementById("bar-annual"),
    barOptimized: document.getElementById("bar-optimized"),

    statBillingSavings: document.getElementById("stat-billing-savings"),
    statSwapSavings: document.getElementById("stat-swap-savings"),
    itemizedCount: document.getElementById("itemized-count"),
    itemizedList: document.getElementById("itemized-list"),
    copySummaryBtn: document.getElementById("copy-summary-btn"),
    resetDefaultBtn: document.getElementById("reset-default-btn"),
    actionFeedback: document.getElementById("action-feedback"),
    pricingNote: document.getElementById("pricing-note"),

    mobileDock: document.getElementById("mobile-dock"),
    mobileDockLabel: document.getElementById("mobile-dock-label"),
    mobileDockValue: document.getElementById("mobile-dock-value"),
    mobileDockSavings: document.getElementById("mobile-dock-savings"),

    affiliateDisclosure: document.getElementById("affiliate-disclosure")
  };

  let currencyFormatter = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0
  });
  let exactCurrencyFormatter = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  let feedbackTimer = null;

  /* ------------------------------------------------------------------------
   * Helpers
   * ------------------------------------------------------------------------ */

  function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function configureFormatters(currencyCode) {
    const code = typeof currencyCode === "string" && currencyCode.trim() ? currencyCode.trim().toUpperCase() : "USD";
    try {
      currencyFormatter = new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: code,
        maximumFractionDigits: 0
      });
      exactCurrencyFormatter = new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: code,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
    } catch {
      currencyFormatter = new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0
      });
      exactCurrencyFormatter = new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
    }
  }

  function formatMoney(amount, { exact = false } = {}) {
    const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
    if (exact || (safe > 0 && safe < 20 && !Number.isInteger(safe))) {
      return exactCurrencyFormatter.format(safe);
    }
    return currencyFormatter.format(Math.round(safe));
  }

  function formatPriceShort(amount) {
    const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
    return Number.isInteger(safe) ? currencyFormatter.format(safe) : exactCurrencyFormatter.format(safe);
  }

  function formatPercent(ratio) {
    if (!Number.isFinite(ratio) || ratio <= 0) return "0%";
    const pct = Math.round(ratio * 100);
    return `${pct}%`;
  }

  function sanitizeLiveHttpsUrl(rawUrl) {
    if (typeof rawUrl !== "string" || !rawUrl.trim()) return null;
    try {
      const parsed = new URL(rawUrl.trim());
      if (parsed.protocol !== "https:" || !parsed.hostname) return null;
      const host = parsed.hostname.toLowerCase().replace(/\.+$/, "");
      if (!host || host === "example.com" || host.endsWith(".example.com")) return null;
      return parsed.href;
    } catch {
      return null;
    }
  }

  function resolveToolLink(tool) {
    if (!tool) return null;
    if (tool.affiliateUrl) {
      return {
        url: tool.affiliateUrl,
        rel: "sponsored noopener noreferrer",
        kind: "affiliate"
      };
    }
    if (tool.officialUrl) {
      return {
        url: tool.officialUrl,
        rel: "noopener noreferrer",
        kind: "official"
      };
    }
    return null;
  }

  function toSafeNonNegativeNumber(value, fallback = 0) {
    const num = Number(value);
    return Number.isFinite(num) && num >= 0 ? num : fallback;
  }

  /**
   * Validates any numeric seat input string.
   * Returns sanitized seat count plus optional user-facing message.
   */
  function validateSeatInput(rawValue, { allowZero = false, label = "Team size" } = {}) {
    const trimmed = String(rawValue ?? "").trim();

    if (trimmed === "") {
      return {
        valid: false,
        severity: "warning",
        value: 0,
        message: allowZero
          ? "Empty field treated as 0 seats."
          : "Enter a team size (1 or more) to calculate per-seat pricing."
      };
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      return {
        valid: false,
        severity: "error",
        value: 0,
        message: `${label} must be a valid whole number.`
      };
    }

    if (parsed < 0) {
      return {
        valid: false,
        severity: "error",
        value: 0,
        message: `${label} cannot be negative. Showing calculations using 0.`
      };
    }

    if (parsed === 0 && !allowZero) {
      return {
        valid: false,
        severity: "warning",
        value: 0,
        message: "Minimum recommended team size is 1 seat."
      };
    }

    if (parsed > MAX_SEATS) {
      return {
        valid: false,
        severity: "warning",
        value: MAX_SEATS,
        message: `${label} capped at ${MAX_SEATS.toLocaleString()} seats for this estimator.`
      };
    }

    if (!Number.isInteger(parsed)) {
      const rounded = Math.round(parsed);
      return {
        valid: true,
        severity: "warning",
        value: rounded,
        message: `Rounded to ${rounded.toLocaleString()} whole seats.`
      };
    }

    return {
      valid: true,
      severity: null,
      value: parsed,
      message: ""
    };
  }

  function showFeedback(text) {
    if (!dom.actionFeedback) return;
    dom.actionFeedback.textContent = text;
    dom.actionFeedback.hidden = false;
    if (feedbackTimer) clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      dom.actionFeedback.hidden = true;
    }, 3000);
  }

  /* ------------------------------------------------------------------------
   * Data Loading & Normalization
   * ------------------------------------------------------------------------ */

  function normalizeData(raw) {
    if (!raw || typeof raw !== "object") {
      throw new Error("Invalid data format: expected a JSON object.");
    }
    if (!Array.isArray(raw.categories) || !Array.isArray(raw.tools)) {
      throw new Error("Invalid data format: 'categories' and 'tools' arrays are required.");
    }
    if (raw.tools.length === 0) {
      throw new Error("Tool catalog is empty. Add at least one tool in data.json.");
    }

    const meta = raw.meta && typeof raw.meta === "object" ? raw.meta : {};
    const normalizedCategories = raw.categories
      .filter((c) => c && typeof c.id === "string" && typeof c.name === "string")
      .map((c) => ({
        id: c.id.trim(),
        name: c.name.trim(),
        description: typeof c.description === "string" ? c.description.trim() : ""
      }));

    const validCategoryIds = new Set(normalizedCategories.map((c) => c.id));

    const normalizedTools = raw.tools
      .filter((t) => t && typeof t.id === "string" && typeof t.name === "string")
      .map((t) => {
        const billingType = ["per_seat", "flat", "tiered_base"].includes(t.billingType)
          ? t.billingType
          : "per_seat";
        const monthlyPrice = toSafeNonNegativeNumber(t.monthlyPrice, 0);
        const annualMonthlyPrice = toSafeNonNegativeNumber(t.annualMonthlyPrice, monthlyPrice);
        const baseMonthlyFee = toSafeNonNegativeNumber(t.baseMonthlyFee, 0);
        const baseAnnualMonthlyFee = toSafeNonNegativeNumber(t.baseAnnualMonthlyFee, 0);
        const category = validCategoryIds.has(t.category)
          ? t.category
          : normalizedCategories[0]?.id || "general";

        return {
          id: t.id.trim(),
          category,
          name: t.name.trim(),
          planName: typeof t.planName === "string" ? t.planName.trim() : "",
          billingType,
          monthlyPrice,
          annualMonthlyPrice: monthlyPrice > 0 ? Math.min(annualMonthlyPrice, monthlyPrice) : 0,
          baseMonthlyFee,
          baseAnnualMonthlyFee: baseMonthlyFee > 0 ? Math.min(baseAnnualMonthlyFee, baseMonthlyFee) : 0,
          includedSeats: Math.max(0, Math.round(toSafeNonNegativeNumber(t.includedSeats, 0))),
          maxMonthlyFee: (Number.isFinite(Number(t.maxMonthlyFee)) && Number(t.maxMonthlyFee) > 0)
            ? Number(t.maxMonthlyFee)
            : null,
          defaultSelected: Boolean(t.defaultSelected),
          isRecommended: Boolean(t.isRecommended),
          summary: typeof t.summary === "string" ? t.summary.trim() : "",
          features: Array.isArray(t.features) ? t.features.filter((f) => typeof f === "string").slice(0, 5) : [],
          affiliateUrl: sanitizeLiveHttpsUrl(t.affiliateUrl),
          officialUrl: sanitizeLiveHttpsUrl(t.officialUrl),
          alternativeId: typeof t.alternativeId === "string" && t.alternativeId.trim() ? t.alternativeId.trim() : null,
          alternativeReason: typeof t.alternativeReason === "string" ? t.alternativeReason.trim() : ""
        };
      });

    if (normalizedCategories.length === 0) {
      normalizedCategories.push({ id: "general", name: "Software Tools", description: "" });
    }

    const toolIds = new Set(normalizedTools.map((t) => t.id));
    const normalizedPresets = Array.isArray(raw.presets)
      ? raw.presets
          .filter((p) => p && typeof p.id === "string" && typeof p.label === "string" && Array.isArray(p.toolIds))
          .map((p) => ({
            id: p.id.trim(),
            label: p.label.trim(),
            teamSize: Math.min(MAX_SEATS, Math.max(MIN_SEATS, Math.round(toSafeNonNegativeNumber(p.teamSize, DEFAULT_TEAM_SIZE)))),
            toolIds: p.toolIds.filter((id) => toolIds.has(id))
          }))
      : [];

    return {
      meta,
      categories: normalizedCategories,
      tools: normalizedTools,
      presets: normalizedPresets
    };
  }

  async function loadData() {
    dom.loadingState.hidden = false;
    dom.errorState.hidden = true;
    dom.calculatorApp.hidden = true;
    dom.mobileDock.hidden = true;

    try {
      const response = await fetch(DATA_URL, { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: Failed to fetch ${DATA_URL}.`);
      }

      const rawJson = await response.json();
      const normalized = normalizeData(rawJson);

      state.meta = { ...state.meta, ...normalized.meta };
      state.categories = normalized.categories;
      state.tools = normalized.tools;
      state.presets = normalized.presets;
      state.toolMap = new Map(state.tools.map((t) => [t.id, t]));
      state.categoryMap = new Map(state.categories.map((c) => [c.id, c]));

      configureFormatters(state.meta.currency);
      applyMetaText();
      resetToDefaults({ rerender: false });
      renderPresetButtons();
      renderCategoryFilters();
      renderCatalog();
      updateCalculations();

      dom.loadingState.hidden = true;
      dom.calculatorApp.hidden = false;
      dom.mobileDock.hidden = false;
    } catch (err) {
      dom.loadingState.hidden = true;
      dom.calculatorApp.hidden = true;
      dom.mobileDock.hidden = true;
      dom.errorState.hidden = false;
      dom.errorMessage.textContent =
        err instanceof Error
          ? `We couldn't load the calculator data (${err.message}). Please confirm data.json is present and valid JSON.`
          : "We couldn't load data.json. Please check the file and try again.";
    }
  }

  function applyMetaText() {
    if (state.meta.title) {
      document.title = state.meta.title;
      dom.pageTitle.textContent = state.meta.title;
    }
    if (state.meta.subtitle) {
      dom.pageSubtitle.textContent = state.meta.subtitle;
    }
    dom.metaCurrency.textContent = `${state.meta.currency || "USD"} sample estimates`;
    if (state.meta.lastUpdated) {
      dom.metaUpdated.textContent = `Updated ${state.meta.lastUpdated}`;
      dom.metaUpdated.hidden = false;
    } else {
      dom.metaUpdated.hidden = true;
    }
    dom.headerMeta.hidden = false;

    if (state.meta.pricingNote) {
      dom.pricingNote.textContent = state.meta.pricingNote;
    }
    if (state.meta.affiliateDisclosure) {
      dom.affiliateDisclosure.textContent = "";
      dom.affiliateDisclosure.appendChild(createEl("strong", "", "Affiliate disclosure: "));
      dom.affiliateDisclosure.appendChild(document.createTextNode(state.meta.affiliateDisclosure));
    }
  }

  function resetToDefaults({ rerender = true } = {}) {
    state.teamSize = DEFAULT_TEAM_SIZE;
    state.teamSizeRaw = String(DEFAULT_TEAM_SIZE);
    state.billingMode = "annual";
    state.activeCategory = "all";
    state.searchQuery = "";
    state.activePresetId = null;
    state.seatOverrides.clear();
    state.seatOverrideErrors.clear();
    state.selectedIds = new Set(state.tools.filter((t) => t.defaultSelected).map((t) => t.id));

    dom.teamInput.value = String(DEFAULT_TEAM_SIZE);
    dom.searchInput.value = "";
    setTeamFeedback("");
    syncTeamPresetChips();
    syncBillingToggle();
    syncPresetChips();

    if (rerender) {
      renderCategoryFilters();
      renderCatalog();
      updateCalculations();
    }
  }

  /* ------------------------------------------------------------------------
   * Pricing Engine
   * ------------------------------------------------------------------------ */

  function getEffectiveSeats(tool) {
    if (tool.billingType === "flat") return 1;
    if (state.seatOverrides.has(tool.id)) {
      return state.seatOverrides.get(tool.id);
    }
    return state.teamSize;
  }

  function calculateToolMonthlyCost(tool, billingMode, seatCount) {
    const safeSeats = Math.max(0, seatCount);
    if (safeSeats === 0 && tool.billingType !== "flat") return 0;

    let cost;
    if (tool.billingType === "flat") {
      cost = billingMode === "annual" ? tool.annualMonthlyPrice : tool.monthlyPrice;
    } else if (tool.billingType === "tiered_base") {
      const base = billingMode === "annual" ? tool.baseAnnualMonthlyFee : tool.baseMonthlyFee;
      const unit = billingMode === "annual" ? tool.annualMonthlyPrice : tool.monthlyPrice;
      const extraSeats = Math.max(0, safeSeats - tool.includedSeats);
      cost = base + extraSeats * unit;
    } else {
      // per_seat
      const unit = billingMode === "annual" ? tool.annualMonthlyPrice : tool.monthlyPrice;
      cost = safeSeats * unit;
    }

    if (tool.maxMonthlyFee && Number.isFinite(tool.maxMonthlyFee) && tool.maxMonthlyFee > 0) {
      cost = Math.min(cost, tool.maxMonthlyFee);
    }
    return cost;
  }

  function getBillingModelLabel(tool) {
    if (tool.billingType === "flat") return "Flat team price";
    if (tool.billingType === "tiered_base") return `Base + ${tool.includedSeats} seats`;
    if (tool.maxMonthlyFee && Number.isFinite(tool.maxMonthlyFee) && tool.maxMonthlyFee > 0) {
      return `Per seat (cap ${formatPriceShort(tool.maxMonthlyFee)}/mo)`;
    }
    return "Per seat";
  }

  function getUnitPriceSuffix(tool) {
    if (tool.billingType === "flat") return "/ mo flat";
    if (tool.billingType === "tiered_base") return "/ extra seat";
    return "/ seat / mo";
  }

  function computeStackMetrics() {
    let monthlyTotalPerMo = 0;
    let annualTotalPerMo = 0;
    const items = [];
    const recommendations = [];
    const suggestedTargets = new Set();

    for (const toolId of state.selectedIds) {
      const tool = state.toolMap.get(toolId);
      if (!tool) continue;

      const seats = getEffectiveSeats(tool);
      const monthlyRate = calculateToolMonthlyCost(tool, "monthly", seats);
      const annualRate = calculateToolMonthlyCost(tool, "annual", seats);
      const annualBillingSavings = Math.max(0, (monthlyRate - annualRate) * 12);

      monthlyTotalPerMo += monthlyRate;
      annualTotalPerMo += annualRate;

      items.push({
        tool,
        seats,
        hasCustomSeats: state.seatOverrides.has(tool.id),
        monthlyRate,
        annualRate,
        annualBillingSavings
      });

      if (tool.alternativeId) {
        const alt = state.toolMap.get(tool.alternativeId);
        // Only recommend an alternative if it exists, isn't already selected, and isn't duplicated
        if (alt && !state.selectedIds.has(alt.id) && !suggestedTargets.has(alt.id)) {
          const altAnnualRate = calculateToolMonthlyCost(alt, "annual", seats);
          const altMonthlyRate = calculateToolMonthlyCost(alt, "monthly", seats);
          const currentAnnual = annualRate * 12;
          const altAnnual = altAnnualRate * 12;
          const annualSavings = currentAnnual - altAnnual;

          if (annualSavings > 0.5) {
            suggestedTargets.add(alt.id);
            recommendations.push({
              current: tool,
              alternative: alt,
              seats,
              currentAnnual,
              altAnnual,
              currentMonthlyRate: monthlyRate,
              altMonthlyRate,
              annualSavings,
              savingsPercent: currentAnnual > 0 ? annualSavings / currentAnnual : 0
            });
          }
        }
      }
    }

    recommendations.sort((a, b) => b.annualSavings - a.annualSavings);

    const monthlyAnnualized = monthlyTotalPerMo * 12;
    const annualTotal = annualTotalPerMo * 12;
    const billingSwitchSavings = Math.max(0, monthlyAnnualized - annualTotal);
    const swapSavings = recommendations.reduce((sum, r) => sum + r.annualSavings, 0);
    const optimizedAnnualTotal = Math.max(0, annualTotal - swapSavings);
    const totalPotentialSavings = Math.max(0, monthlyAnnualized - optimizedAnnualTotal);

    return {
      items,
      recommendations,
      monthlyTotalPerMo,
      annualTotalPerMo,
      monthlyAnnualized,
      annualTotal,
      billingSwitchSavings,
      billingSwitchPercent: monthlyAnnualized > 0 ? billingSwitchSavings / monthlyAnnualized : 0,
      swapSavings,
      optimizedAnnualTotal,
      optimizedPerMo: optimizedAnnualTotal / 12,
      totalPotentialSavings,
      totalPotentialPercent: monthlyAnnualized > 0 ? totalPotentialSavings / monthlyAnnualized : 0
    };
  }

  /* ------------------------------------------------------------------------
   * Rendering: Controls, Filters & Tool Catalog
   * ------------------------------------------------------------------------ */

  function renderPresetButtons() {
    dom.presetButtons.textContent = "";
    if (!state.presets.length) {
      dom.presetButtons.closest(".control-group").hidden = true;
      return;
    }

    for (const preset of state.presets) {
      const btn = createEl("button", "chip", `${preset.label} (${preset.teamSize})`);
      btn.type = "button";
      btn.dataset.presetId = preset.id;
      if (state.activePresetId === preset.id) btn.classList.add("is-active");
      btn.addEventListener("click", () => applyPreset(preset));
      dom.presetButtons.appendChild(btn);
    }
  }

  function applyPreset(preset) {
    state.activePresetId = preset.id;
    state.teamSize = preset.teamSize;
    state.teamSizeRaw = String(preset.teamSize);
    state.seatOverrides.clear();
    state.seatOverrideErrors.clear();
    state.selectedIds = new Set(preset.toolIds);

    dom.teamInput.value = String(preset.teamSize);
    setTeamFeedback("");
    syncTeamPresetChips();
    syncPresetChips();
    renderCatalog();
    updateCalculations();
  }

  function syncTeamPresetChips() {
    for (const chip of dom.teamPresets) {
      const val = Number(chip.dataset.teamPreset);
      chip.classList.toggle("is-active", val === state.teamSize);
    }
  }

  function syncPresetChips() {
    const buttons = dom.presetButtons.querySelectorAll("[data-preset-id]");
    for (const btn of buttons) {
      btn.classList.toggle("is-active", btn.dataset.presetId === state.activePresetId);
    }
  }

  function syncBillingToggle() {
    const isAnnual = state.billingMode === "annual";
    dom.billingAnnualBtn.classList.toggle("is-active", isAnnual);
    dom.billingAnnualBtn.setAttribute("aria-checked", String(isAnnual));
    dom.billingMonthlyBtn.classList.toggle("is-active", !isAnnual);
    dom.billingMonthlyBtn.setAttribute("aria-checked", String(!isAnnual));
  }

  function setTeamFeedback(message, severity = null) {
    const stepper = dom.teamInput.closest(".stepper");
    if (!message) {
      dom.teamError.textContent = "";
      dom.teamError.hidden = true;
      dom.teamError.classList.remove("is-warning");
      if (stepper) stepper.classList.remove("is-invalid");
      return;
    }
    dom.teamError.textContent = message;
    dom.teamError.hidden = false;
    dom.teamError.classList.toggle("is-warning", severity === "warning");
    if (stepper) stepper.classList.toggle("is-invalid", severity === "error");
  }

  function renderCategoryFilters() {
    dom.categoryFilters.textContent = "";
    const allPill = createEl("button", "cat-pill", `All (${state.tools.length})`);
    allPill.type = "button";
    allPill.setAttribute("role", "tab");
    allPill.setAttribute("aria-selected", String(state.activeCategory === "all"));
    if (state.activeCategory === "all") allPill.classList.add("is-active");
    allPill.addEventListener("click", () => {
      state.activeCategory = "all";
      renderCategoryFilters();
      renderCatalog();
    });
    dom.categoryFilters.appendChild(allPill);

    for (const category of state.categories) {
      const count = state.tools.filter((t) => t.category === category.id).length;
      if (count === 0) continue;
      const pill = createEl("button", "cat-pill", `${category.name} (${count})`);
      pill.type = "button";
      pill.setAttribute("role", "tab");
      pill.setAttribute("aria-selected", String(state.activeCategory === category.id));
      if (state.activeCategory === category.id) pill.classList.add("is-active");
      pill.addEventListener("click", () => {
        state.activeCategory = category.id;
        renderCategoryFilters();
        renderCatalog();
      });
      dom.categoryFilters.appendChild(pill);
    }
  }

  function getFilteredTools() {
    const query = state.searchQuery.trim().toLowerCase();
    return state.tools.filter((tool) => {
      if (state.activeCategory !== "all" && tool.category !== state.activeCategory) {
        return false;
      }
      if (!query) return true;
      const categoryName = state.categoryMap.get(tool.category)?.name || "";
      const haystack = [
        tool.name,
        tool.planName,
        tool.summary,
        categoryName,
        ...tool.features
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }

  function renderCatalog() {
    dom.catalogGroups.textContent = "";
    const filtered = getFilteredTools();

    if (filtered.length === 0) {
      dom.emptySearch.hidden = false;
      return;
    }
    dom.emptySearch.hidden = true;

    for (const category of state.categories) {
      const toolsInCat = filtered.filter((t) => t.category === category.id);
      if (toolsInCat.length === 0) continue;

      const group = createEl("div", "category-group");
      const head = createEl("div", "category-group-head");
      head.appendChild(createEl("h3", "category-title", category.name));
      if (category.description) {
        head.appendChild(createEl("p", "category-desc", category.description));
      }
      group.appendChild(head);

      const grid = createEl("div", "tools-grid");
      for (const tool of toolsInCat) {
        grid.appendChild(buildToolCard(tool));
      }
      group.appendChild(grid);
      dom.catalogGroups.appendChild(group);
    }
  }

  function buildToolCard(tool) {
    const isSelected = state.selectedIds.has(tool.id);
    const isAnnual = state.billingMode === "annual";
    const card = createEl("article", isSelected ? "tool-card is-selected" : "tool-card");
    card.dataset.toolId = tool.id;

    // Header
    const header = createEl("div", "tool-card-header");
    const selectLabel = createEl("label", "tool-select-label");
    const checkbox = createEl("input", "tool-checkbox");
    checkbox.type = "checkbox";
    checkbox.checked = isSelected;
    checkbox.id = `tool-check-${tool.id}`;
    checkbox.setAttribute("aria-label", `Include ${tool.name} ${tool.planName}`);
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) {
        state.selectedIds.add(tool.id);
      } else {
        state.selectedIds.delete(tool.id);
        state.seatOverrides.delete(tool.id);
        state.seatOverrideErrors.delete(tool.id);
      }
      state.activePresetId = null;
      syncPresetChips();
      renderCatalog();
      updateCalculations();
    });

    const titleBlock = createEl("div", "tool-title-block");
    const nameRow = createEl("div", "tool-name-row");
    nameRow.appendChild(createEl("span", "tool-name", tool.name));
    if (tool.isRecommended) {
      nameRow.appendChild(createEl("span", "badge badge-value", "Value pick"));
    }
    titleBlock.appendChild(nameRow);

    const planMeta = createEl("div", "tool-plan");
    planMeta.textContent = tool.planName ? `${tool.planName} · ${getBillingModelLabel(tool)}` : getBillingModelLabel(tool);
    titleBlock.appendChild(planMeta);

    selectLabel.appendChild(checkbox);
    selectLabel.appendChild(titleBlock);

    // Price display
    const priceBlock = createEl("div", "tool-price-block");
    const displayPrice = isAnnual ? tool.annualMonthlyPrice : tool.monthlyPrice;
    const altPrice = isAnnual ? tool.monthlyPrice : tool.annualMonthlyPrice;

    priceBlock.appendChild(createEl("div", "tool-price-main", formatPriceShort(displayPrice)));
    priceBlock.appendChild(createEl("div", "tool-price-unit", getUnitPriceSuffix(tool)));
    if (tool.billingType === "tiered_base") {
      const baseAmt = isAnnual ? tool.baseAnnualMonthlyFee : tool.baseMonthlyFee;
      priceBlock.appendChild(createEl("div", "tool-price-alt", `+ ${formatPriceShort(baseAmt)} base`));
    } else if (tool.monthlyPrice > 0 && Math.abs(tool.monthlyPrice - tool.annualMonthlyPrice) > 0.001) {
      const discount = (tool.monthlyPrice - tool.annualMonthlyPrice) / tool.monthlyPrice;
      const altText = isAnnual
        ? `${formatPriceShort(altPrice)} monthly`
        : `Save ${formatPercent(discount)} annual`;
      priceBlock.appendChild(createEl("div", "tool-price-alt", altText));
    }

    header.appendChild(selectLabel);
    header.appendChild(priceBlock);
    card.appendChild(header);

    if (tool.summary) {
      card.appendChild(createEl("p", "tool-summary", tool.summary));
    }

    if (tool.features.length > 0) {
      const featList = createEl("ul", "tool-features");
      for (const feat of tool.features) {
        featList.appendChild(createEl("li", "", feat));
      }
      card.appendChild(featList);
    }

    // Selected-only details footer
    if (isSelected) {
      const footer = createEl("div", "tool-card-footer");

      // Subtotal line (updated dynamically in place too!)
      const subtotalBar = createEl("div", "tool-subtotal-bar");
      const subtotalLabel = createEl("span", "", "");
      subtotalLabel.dataset.role = "subtotal-label";
      const subtotalVal = createEl("span", "tool-subtotal-value", "");
      subtotalVal.dataset.role = "subtotal-value";
      subtotalBar.appendChild(subtotalLabel);
      subtotalBar.appendChild(subtotalVal);
      footer.appendChild(subtotalBar);

      // Optional per-tool seat override for seat-based tools
      if (tool.billingType !== "flat") {
        const overrideRow = createEl("div", "seat-override-row");
        const overrideLabel = createEl("label", "seat-override-label", "Custom seats");
        overrideLabel.htmlFor = `seats-${tool.id}`;

        const overrideControls = createEl("div", "seat-override-controls");
        const overrideInput = createEl("input", "seat-override-input");
        overrideInput.type = "number";
        overrideInput.id = `seats-${tool.id}`;
        overrideInput.min = "0";
        overrideInput.max = String(MAX_SEATS);
        overrideInput.step = "1";
        overrideInput.inputMode = "numeric";
        overrideInput.placeholder = String(state.teamSize);
        if (state.seatOverrides.has(tool.id)) {
          overrideInput.value = String(state.seatOverrides.get(tool.id));
        }

        overrideInput.addEventListener("input", () => {
          const raw = overrideInput.value.trim();
          if (raw === "") {
            state.seatOverrides.delete(tool.id);
            state.seatOverrideErrors.delete(tool.id);
            overrideInput.classList.remove("is-invalid");
            resetOverrideBtn.hidden = true;
          } else {
            const check = validateSeatInput(raw, { allowZero: true, label: "Seats" });
            if (check.message && (check.severity === "error" || check.severity === "warning")) {
              state.seatOverrideErrors.set(tool.id, {
                message: check.message,
                severity: check.severity
              });
            } else {
              state.seatOverrideErrors.delete(tool.id);
            }
            overrideInput.classList.toggle("is-invalid", check.severity === "error");
            state.seatOverrides.set(tool.id, check.value);
            resetOverrideBtn.hidden = false;
          }
          // Update numbers in place without losing input focus
          updateCalculations();
        });

        const resetOverrideBtn = createEl("button", "btn-link", "Use team");
        resetOverrideBtn.type = "button";
        resetOverrideBtn.hidden = !state.seatOverrides.has(tool.id);
        resetOverrideBtn.addEventListener("click", () => {
          state.seatOverrides.delete(tool.id);
          state.seatOverrideErrors.delete(tool.id);
          overrideInput.value = "";
          overrideInput.classList.remove("is-invalid");
          resetOverrideBtn.hidden = true;
          updateCalculations();
        });

        overrideControls.appendChild(overrideInput);
        overrideControls.appendChild(resetOverrideBtn);
        overrideRow.appendChild(overrideLabel);
        overrideRow.appendChild(overrideControls);
        footer.appendChild(overrideRow);

        const errEl = createEl("p", "input-feedback", "");
        errEl.dataset.role = "seat-error";
        errEl.hidden = true;
        footer.appendChild(errEl);
      }

      // Dynamic alternative callout placeholder (updated in updateToolCardMetrics)
      const altCallout = createEl("div", "tool-alt-callout");
      altCallout.dataset.role = "alt-callout";
      altCallout.hidden = true;
      footer.appendChild(altCallout);

      card.appendChild(footer);
    }

    return card;
  }

  function updateToolCardMetrics(metrics) {
    const isAnnual = state.billingMode === "annual";
    const cards = dom.catalogGroups.querySelectorAll(".tool-card");
    for (const card of cards) {
      const toolId = card.dataset.toolId;
      const tool = state.toolMap.get(toolId);
      if (!tool || !state.selectedIds.has(toolId)) continue;

      const seats = getEffectiveSeats(tool);
      const effectiveMonthly = calculateToolMonthlyCost(tool, state.billingMode, seats);
      const subtotalLabel = card.querySelector('[data-role="subtotal-label"]');
      const subtotalValue = card.querySelector('[data-role="subtotal-value"]');
      if (subtotalLabel && subtotalValue) {
        const seatText = tool.billingType === "flat"
          ? "Flat rate"
          : `${seats.toLocaleString()} ${seats === 1 ? "seat" : "seats"}`;
        subtotalLabel.textContent = `${seatText} · ${isAnnual ? "annual" : "monthly"} billing`;
        subtotalValue.textContent = `${formatMoney(effectiveMonthly * 12)}/yr (${formatMoney(effectiveMonthly)}/mo)`;
      }

      const seatErrEl = card.querySelector('[data-role="seat-error"]');
      if (seatErrEl) {
        const feedback = state.seatOverrideErrors.get(toolId);
        const errText = feedback ? feedback.message : "";
        seatErrEl.textContent = errText;
        seatErrEl.hidden = !errText;
        seatErrEl.classList.toggle("is-warning", Boolean(feedback && feedback.severity === "warning"));
      }

      const altCallout = card.querySelector('[data-role="alt-callout"]');
      if (altCallout) {
        const rec = metrics.recommendations.find((r) => r.current.id === toolId);
        altCallout.textContent = "";
        if (rec) {
          const textWrap = createEl("span");
          textWrap.appendChild(document.createTextNode(`Save ${formatMoney(rec.annualSavings)}/yr with `));
          textWrap.appendChild(createEl("strong", "", rec.alternative.name));

          const jumpBtn = createEl("button", "tool-alt-link", "Swap");
          jumpBtn.type = "button";
          jumpBtn.addEventListener("click", () => swapTool(rec.current.id, rec.alternative.id));

          altCallout.appendChild(textWrap);
          altCallout.appendChild(jumpBtn);
          altCallout.hidden = false;
        } else {
          altCallout.hidden = true;
        }
      }
    }
  }

  /* ------------------------------------------------------------------------
   * Recommendations & Swapping
   * ------------------------------------------------------------------------ */

  function swapTool(currentId, alternativeId) {
    const current = state.toolMap.get(currentId);
    const alt = state.toolMap.get(alternativeId);
    if (!current || !alt) return;

    const hadCustomSeats = state.seatOverrides.has(currentId);
    const customSeats = state.seatOverrides.get(currentId);

    state.selectedIds.delete(currentId);
    state.selectedIds.add(alternativeId);
    state.seatOverrides.delete(currentId);
    state.seatOverrideErrors.delete(currentId);

    if (hadCustomSeats && alt.billingType !== "flat") {
      state.seatOverrides.set(alternativeId, customSeats);
    }
    state.activePresetId = null;
    syncPresetChips();
    renderCatalog();
    updateCalculations();
    showFeedback(`Swapped ${current.name} for ${alt.name}.`);
  }

  function applyAllSwaps() {
    const { recommendations } = computeStackMetrics();
    if (!recommendations.length) return;

    for (const rec of recommendations) {
      const hadCustomSeats = state.seatOverrides.has(rec.current.id);
      const customSeats = state.seatOverrides.get(rec.current.id);
      state.selectedIds.delete(rec.current.id);
      state.selectedIds.add(rec.alternative.id);
      state.seatOverrides.delete(rec.current.id);
      state.seatOverrideErrors.delete(rec.current.id);
      if (hadCustomSeats && rec.alternative.billingType !== "flat") {
        state.seatOverrides.set(rec.alternative.id, customSeats);
      }
    }
    state.activePresetId = null;
    syncPresetChips();
    renderCatalog();
    updateCalculations();
    showFeedback(`Applied ${recommendations.length} recommended switches.`);
  }

  function renderRecommendations(metrics) {
    dom.recommendationsGrid.textContent = "";
    const recs = metrics.recommendations;

    dom.applyAllSwapsBtn.hidden = recs.length < 2;

    if (state.selectedIds.size === 0) {
      dom.recommendationsSubcopy.textContent = "Select one or more tools above to see lower-cost alternatives.";
      dom.recommendationsGrid.appendChild(
        createEl("div", "rec-empty", "Your stack is currently empty. Select tools or choose a preset to compare alternatives.")
      );
      return;
    }

    if (recs.length === 0) {
      dom.recommendationsSubcopy.textContent = "Your current selections are already cost-optimized for your team size.";
      dom.recommendationsGrid.appendChild(
        createEl(
          "div",
          "rec-empty",
          "No cheaper alternatives found for your current stack and seat counts. Try adding mainstream tools or adjusting team size."
        )
      );
      return;
    }

    dom.recommendationsSubcopy.textContent =
      `Switch ${recs.length} ${recs.length === 1 ? "tool" : "tools"} to save an extra ${formatMoney(metrics.swapSavings)}/year on annual billing.`;

    for (const rec of recs) {
      const card = createEl("article", "rec-card");

      const top = createEl("div", "rec-card-top");
      const titleWrap = createEl("div");
      titleWrap.appendChild(
        createEl("div", "rec-switch-line", `Instead of ${rec.current.name} (${rec.current.planName})`)
      );
      titleWrap.appendChild(
        createEl("h3", "rec-title", `${rec.alternative.name} · ${rec.alternative.planName}`)
      );
      top.appendChild(titleWrap);
      top.appendChild(
        createEl("span", "rec-savings-pill", `-${formatMoney(rec.annualSavings)}/yr`)
      );
      card.appendChild(top);

      const reasonText = rec.current.alternativeReason || rec.alternative.summary;
      if (reasonText) {
        card.appendChild(createEl("p", "rec-reason", reasonText));
      }

      const compareNums = createEl("div", "rec-compare-nums");
      const leftCompare = createEl("span");
      leftCompare.appendChild(createEl("span", "rec-old-cost", `${formatMoney(rec.currentAnnual)}/yr`));
      leftCompare.appendChild(document.createTextNode(" → "));
      leftCompare.appendChild(createEl("span", "rec-new-cost", `${formatMoney(rec.altAnnual)}/yr`));
      compareNums.appendChild(leftCompare);
      compareNums.appendChild(createEl("span", "badge badge-save", `${formatPercent(rec.savingsPercent)} less`));
      card.appendChild(compareNums);

      const actions = createEl("div", "rec-actions");
      const swapBtn = createEl("button", "btn btn-accent btn-sm", "Swap in calculator");
      swapBtn.type = "button";
      swapBtn.addEventListener("click", () => swapTool(rec.current.id, rec.alternative.id));
      actions.appendChild(swapBtn);

      const resolvedLink = resolveToolLink(rec.alternative);
      if (resolvedLink) {
        const extLink = createEl("a", "btn btn-secondary btn-sm", `Explore ${rec.alternative.name} ↗`);
        extLink.href = resolvedLink.url;
        extLink.target = "_blank";
        extLink.rel = resolvedLink.rel;
        actions.appendChild(extLink);
      }

      card.appendChild(actions);
      dom.recommendationsGrid.appendChild(card);
    }
  }

  /* ------------------------------------------------------------------------
   * Summary Panel & Live Updates
   * ------------------------------------------------------------------------ */

  function updateCalculations() {
    const metrics = computeStackMetrics();
    const isAnnualView = state.billingMode === "annual";
    const selectedCount = metrics.items.length;

    dom.selectedCounter.textContent = `${selectedCount} selected`;
    dom.itemizedCount.textContent = `${selectedCount} ${selectedCount === 1 ? "tool" : "tools"}`;

    // Hero savings
    dom.summaryTotalSavings.textContent = formatMoney(metrics.totalPotentialSavings);
    if (selectedCount === 0) {
      dom.summarySavingsNote.textContent = "Select tools to estimate savings.";
    } else if (metrics.totalPotentialSavings <= 0.5) {
      dom.summarySavingsNote.textContent = "Your current stack has no additional modeled savings.";
    } else if (metrics.swapSavings > 0.5) {
      dom.summarySavingsNote.textContent =
        `${formatPercent(metrics.totalPotentialPercent)} total savings (annual billing + ${metrics.recommendations.length} ${metrics.recommendations.length === 1 ? "switch" : "switches"}).`;
    } else {
      dom.summarySavingsNote.textContent =
        `${formatPercent(metrics.billingSwitchPercent)} saved by choosing annual billing.`;
    }

    // Comparison numbers
    dom.summaryMonthlyAnnualized.textContent = formatMoney(metrics.monthlyAnnualized);
    dom.summaryMonthlyPerMo.textContent = `${formatMoney(metrics.monthlyTotalPerMo)} / month`;
    dom.summaryAnnualTotal.textContent = formatMoney(metrics.annualTotal);
    dom.summaryAnnualPerMo.textContent = `${formatMoney(metrics.annualTotalPerMo)} / month`;

    if (metrics.billingSwitchSavings > 0.5) {
      dom.summaryBillingSavingsBadge.textContent = `Save ${formatPercent(metrics.billingSwitchPercent)}`;
      dom.summaryBillingSavingsBadge.hidden = false;
    } else {
      dom.summaryBillingSavingsBadge.hidden = true;
    }

    const hasSwaps = metrics.swapSavings > 0.5;
    dom.compOptimizedRow.hidden = !hasSwaps;
    if (hasSwaps) {
      dom.summaryOptimizedTotal.textContent = formatMoney(metrics.optimizedAnnualTotal);
      dom.summaryOptimizedPerMo.textContent = `${formatMoney(metrics.optimizedPerMo)} / month`;
      dom.summarySwapSavingsBadge.textContent = `Save ${formatMoney(metrics.swapSavings)} more`;
    }

    // Highlight active billing row
    dom.compMonthlyRow.classList.toggle("is-highlighted", !isAnnualView);
    dom.compAnnualRow.classList.toggle("is-highlighted", isAnnualView);

    // Proportional bars
    const maxVal = Math.max(metrics.monthlyAnnualized, metrics.annualTotal, 1);
    dom.barMonthly.style.width = `${Math.min(100, (metrics.monthlyAnnualized / maxVal) * 100)}%`;
    dom.barAnnual.style.width = `${Math.min(100, (metrics.annualTotal / maxVal) * 100)}%`;
    dom.barOptimized.style.width = hasSwaps
      ? `${Math.min(100, (metrics.optimizedAnnualTotal / maxVal) * 100)}%`
      : "0%";

    // Mini stats
    dom.statBillingSavings.textContent = formatMoney(metrics.billingSwitchSavings);
    dom.statSwapSavings.textContent = formatMoney(metrics.swapSavings);

    // Itemized breakdown
    dom.itemizedList.textContent = "";
    if (selectedCount === 0) {
      dom.itemizedList.appendChild(createEl("p", "itemized-empty", "No tools selected yet."));
    } else {
      const sorted = [...metrics.items].sort((a, b) => {
        const aCost = isAnnualView ? a.annualRate : a.monthlyRate;
        const bCost = isAnnualView ? b.annualRate : b.monthlyRate;
        return bCost - aCost;
      });
      for (const item of sorted) {
        const row = createEl("div", "itemized-row");
        const left = createEl("div");
        left.appendChild(createEl("span", "itemized-name", `${item.tool.name} (${item.tool.planName})`));
        const seatLabel = item.tool.billingType === "flat"
          ? "Flat team price"
          : `${item.seats.toLocaleString()} ${item.seats === 1 ? "seat" : "seats"}${item.hasCustomSeats ? " (custom)" : ""}`;
        left.appendChild(createEl("span", "itemized-meta", seatLabel));

        const chosenRate = isAnnualView ? item.annualRate : item.monthlyRate;
        const right = createEl("div", "itemized-amount", `${formatMoney(chosenRate * 12)}/yr`);
        right.appendChild(createEl("span", "itemized-meta", `${formatMoney(chosenRate)}/mo`));

        row.appendChild(left);
        row.appendChild(right);
        dom.itemizedList.appendChild(row);
      }
    }

    // Mobile dock
    const activeTotal = isAnnualView ? metrics.annualTotal : metrics.monthlyAnnualized;
    dom.mobileDockLabel.textContent = isAnnualView ? "Annual billing" : "Monthly (12 mo)";
    dom.mobileDockValue.textContent = `${formatMoney(activeTotal)}/yr`;
    dom.mobileDockSavings.textContent = `Save ${formatMoney(metrics.totalPotentialSavings)}/yr`;

    // Sync dynamic bits on visible tool cards and recommendations
    updateToolCardMetrics(metrics);
    renderRecommendations(metrics);
  }

  /* ------------------------------------------------------------------------
   * Clipboard Export
   * ------------------------------------------------------------------------ */

  function buildPlainTextSummary() {
    const metrics = computeStackMetrics();
    const lines = [
      `${state.meta.title}`,
      `Team size: ${state.teamSize} seats | Selected tools: ${metrics.items.length}`,
      `---`,
      `Monthly billing (12 mo): ${formatMoney(metrics.monthlyAnnualized)} (${formatMoney(metrics.monthlyTotalPerMo)}/mo)`,
      `Annual billing (12 mo):  ${formatMoney(metrics.annualTotal)} (${formatMoney(metrics.annualTotalPerMo)}/mo)`,
      `Annual billing savings:  ${formatMoney(metrics.billingSwitchSavings)} (${formatPercent(metrics.billingSwitchPercent)})`
    ];

    if (metrics.recommendations.length > 0) {
      lines.push(`Optimized annual total:  ${formatMoney(metrics.optimizedAnnualTotal)} (${formatMoney(metrics.optimizedPerMo)}/mo)`);
      lines.push(`Total potential savings: ${formatMoney(metrics.totalPotentialSavings)}/yr`);
      lines.push("");
      lines.push("Recommended switches:");
      for (const rec of metrics.recommendations) {
        lines.push(`- ${rec.current.name} -> ${rec.alternative.name}: save ${formatMoney(rec.annualSavings)}/yr`);
      }
    }

    if (metrics.items.length > 0) {
      lines.push("");
      lines.push("Selected tools (annualized):");
      for (const item of metrics.items) {
        const seatNote = item.tool.billingType === "flat" ? "flat" : `${item.seats} seats`;
        lines.push(`- ${item.tool.name} (${item.tool.planName}, ${seatNote}): ${formatMoney(item.annualRate * 12)}/yr`);
      }
    }

    lines.push("");
    lines.push("Note: Sample pricing estimates. Verify current rates with each vendor.");
    return lines.join("\n");
  }

  async function copySummary() {
    const text = buildPlainTextSummary();
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(text);
      } else {
        const temp = document.createElement("textarea");
        temp.value = text;
        temp.setAttribute("readonly", "");
        temp.style.position = "absolute";
        temp.style.left = "-9999px";
        document.body.appendChild(temp);
        temp.select();
        document.execCommand("copy");
        document.body.removeChild(temp);
      }
      showFeedback("Summary copied to clipboard.");
    } catch {
      showFeedback("Unable to copy automatically.");
    }
  }

  /* ------------------------------------------------------------------------
   * Event Binding
   * ------------------------------------------------------------------------ */

  function handleTeamInputChange(rawValue, { normalizeField = false } = {}) {
    state.teamSizeRaw = rawValue;
    const result = validateSeatInput(rawValue, { allowZero: false, label: "Team size" });
    state.teamSize = result.value;
    state.activePresetId = null;

    if (normalizeField && result.valid) {
      dom.teamInput.value = String(result.value);
    }

    setTeamFeedback(result.message, result.severity);
    syncTeamPresetChips();
    syncPresetChips();
    // Update placeholder inside custom seat inputs smoothly
    const placeholders = dom.catalogGroups.querySelectorAll(".seat-override-input");
    for (const input of placeholders) {
      input.placeholder = String(state.teamSize);
    }
    updateCalculations();
  }

  function bindEvents() {
    dom.retryLoadBtn.addEventListener("click", loadData);

    dom.teamInput.addEventListener("input", () => {
      handleTeamInputChange(dom.teamInput.value, { normalizeField: false });
    });

    dom.teamInput.addEventListener("blur", () => {
      const trimmed = dom.teamInput.value.trim();
      if (trimmed === "") return;
      const check = validateSeatInput(trimmed, { allowZero: false, label: "Team size" });
      if (check.value > 0 && check.value !== Number(trimmed)) {
        dom.teamInput.value = String(check.value);
        handleTeamInputChange(String(check.value), { normalizeField: true });
      }
    });

    dom.teamDecBtn.addEventListener("click", () => {
      const next = Math.max(MIN_SEATS, (state.teamSize || MIN_SEATS) - 1);
      dom.teamInput.value = String(next);
      handleTeamInputChange(String(next), { normalizeField: true });
    });

    dom.teamIncBtn.addEventListener("click", () => {
      const next = Math.min(MAX_SEATS, (state.teamSize || 0) + 1);
      dom.teamInput.value = String(next);
      handleTeamInputChange(String(next), { normalizeField: true });
    });

    for (const chip of dom.teamPresets) {
      chip.addEventListener("click", () => {
        const val = Number(chip.dataset.teamPreset);
        dom.teamInput.value = String(val);
        handleTeamInputChange(String(val), { normalizeField: true });
      });
    }

    dom.billingAnnualBtn.addEventListener("click", () => {
      state.billingMode = "annual";
      syncBillingToggle();
      renderCatalog();
      updateCalculations();
    });

    dom.billingMonthlyBtn.addEventListener("click", () => {
      state.billingMode = "monthly";
      syncBillingToggle();
      renderCatalog();
      updateCalculations();
    });

    dom.searchInput.addEventListener("input", () => {
      state.searchQuery = dom.searchInput.value;
      renderCatalog();
      updateToolCardMetrics(computeStackMetrics());
    });

    dom.clearAllBtn.addEventListener("click", () => {
      state.selectedIds.clear();
      state.seatOverrides.clear();
      state.seatOverrideErrors.clear();
      state.activePresetId = null;
      syncPresetChips();
      renderCatalog();
      updateCalculations();
      showFeedback("Cleared all selected tools.");
    });

    dom.resetFiltersBtn.addEventListener("click", () => {
      state.activeCategory = "all";
      state.searchQuery = "";
      dom.searchInput.value = "";
      renderCategoryFilters();
      renderCatalog();
      updateToolCardMetrics(computeStackMetrics());
    });

    dom.applyAllSwapsBtn.addEventListener("click", applyAllSwaps);
    dom.copySummaryBtn.addEventListener("click", copySummary);
    dom.resetDefaultBtn.addEventListener("click", () => {
      resetToDefaults({ rerender: true });
      showFeedback("Reset to default stack.");
    });
  }

  // Boot
  bindEvents();
  loadData();
})();
