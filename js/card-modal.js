(() => {
  const cardUtils = window.cardUtils || {};
  const currencyUtils = window.currencyUtils || {};
  const {
    appendBankNameContent,
    getBinOverlayText,
    getLinkedDealsForCard,
    normalizeCardStatus,
    resolveImageUrl,
    sanitizeFilename,
    toArray,
  } = cardUtils;
  const { formatCurrencyList } = currencyUtils;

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

  const TYPE_DISPLAY = {
    debit: "Debit",
    prepaid: "Prepaid",
    credit: "Credit",
    transit: "Transit",
  };

  const MODAL_MARKUP = `
    <div class="card-modal" id="cardModal" hidden>
      <div class="card-modal-backdrop" data-close-modal></div>
      <section
        class="card-modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modalTitle"
      >
        <button
          class="card-modal-close"
          type="button"
          data-close-modal
          aria-label="关闭详情"
        >
          ×
        </button>
        <div class="card-modal-hero">
          <div class="card-modal-images">
            <img id="modalImage" alt="" />
            <img id="modalAltImage" alt="" hidden />
          </div>
          <div>
            <h2 id="modalTitle"></h2>
            <div class="card-modal-badges">
              <span
                class="card-modal-status badge-pill"
                id="modalStatus"
              ></span>
              <span
                class="virtual-badge badge-pill"
                id="modalVirtual"
                hidden
              ></span>
            </div>
            <a
              class="card-modal-link external-link"
              id="modalApplyLink"
              href="#"
              target="_blank"
              rel="noopener noreferrer"
              hidden
            >
              申卡链接
            </a>
          </div>
        </div>
        <dl class="modal-grid" id="modalGrid"></dl>
        <div class="modal-desc" id="modalDescSection" hidden>
          <h3>描述</h3>
          <p id="modalDesc"></p>
        </div>
        <div class="modal-desc" id="modalBenefitSection" hidden>
          <h3>权益</h3>
          <p id="modalBenefit"></p>
        </div>
      </section>
    </div>
  `;

  const LIGHTBOX_MARKUP = `
    <div class="image-lightbox" id="imageLightbox" hidden>
      <button
        class="image-lightbox-backdrop"
        type="button"
        data-close-lightbox
        aria-label="关闭大图"
      ></button>
      <button
        class="image-lightbox-close"
        type="button"
        data-close-lightbox
        aria-label="关闭大图"
      >
        ×
      </button>
      <button
        class="image-lightbox-nav image-lightbox-nav-prev"
        type="button"
        data-lightbox-prev
        aria-label="上一张卡面"
      >
        ‹
      </button>
      <img id="lightboxImage" alt="" />
      <button
        class="image-lightbox-nav image-lightbox-nav-next"
        type="button"
        data-lightbox-next
        aria-label="下一张卡面"
      >
        ›
      </button>
    </div>
  `;

  let initialized = false;
  let modal = null;
  let modalPanel = null;
  let modalImagesWrap = null;
  let modalImage = null;
  let modalAltImage = null;
  let modalTitle = null;
  let modalStatus = null;
  let modalVirtual = null;
  let modalApplyLink = null;
  let modalGrid = null;
  let modalDesc = null;
  let modalDescSection = null;
  let modalBenefitSection = null;
  let modalBenefit = null;
  let imageLightbox = null;
  let lightboxImage = null;
  let lightboxPrev = null;
  let lightboxNext = null;
  let lightboxImages = [];
  let lightboxIndex = 0;
  let modalLenticularCleanup = null;
  let currentModalCard = null;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function isKnownStatus(value) {
    return Object.prototype.hasOwnProperty.call(STATUS_LABELS, value);
  }

  function getStatusLabel(value) {
    return isKnownStatus(value) ? STATUS_LABELS[value] : STATUS_LABELS.active;
  }

  function formatOrganizationTier(card) {
    const parts = [];
    if (card.organization) parts.push(card.organization);
    if (card.tier) parts.push(card.tier);
    const typeLabel = TYPE_DISPLAY[card.type] || "";
    if (typeLabel) parts.push(typeLabel);
    return parts.join(" ");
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
        value:
          typeof formatCurrencyList === "function"
            ? formatCurrencyList(card.currency) || "-"
            : toArray(card.currency).join(" / ") || "-",
      },
      {
        label: "取得分行与时间",
        value: formatAcquiredDetail(card),
        multiline: true,
      },
    ];
  }

  /**
   * Build a reusable interactive lenticular (光栅双卡面) stage.
   * Supports pointer/touch tilt, angle slider, and optional auto-oscillation.
   */
  function createLenticularStage({
    imageA,
    imageB,
    alt,
    interactive = true,
    showControls = false,
    onInspect = null,
  }) {
    const root = document.createElement("div");
    root.className = showControls
      ? "lenticular-showcase"
      : "lenticular-stage-wrap";

    const stage = document.createElement("div");
    stage.className = "lenticular-stage";
    stage.style.setProperty("--tilt-x", "0deg");
    stage.style.setProperty("--tilt-y", "0deg");
    stage.style.setProperty("--mix", "0");
    stage.style.setProperty("--sheen-x", "20%");

    const cardEl = document.createElement("div");
    cardEl.className = "lenticular-card";

    const faceA = document.createElement("img");
    faceA.className = "lenticular-face lenticular-face-a";
    faceA.src = imageA;
    faceA.alt = `${alt} 卡面 A`;
    faceA.draggable = false;

    const faceB = document.createElement("img");
    faceB.className = "lenticular-face lenticular-face-b";
    faceB.src = imageB;
    faceB.alt = `${alt} 卡面 B`;
    faceB.draggable = false;

    const ribs = document.createElement("div");
    ribs.className = "lenticular-ribs";
    ribs.setAttribute("aria-hidden", "true");

    const sheen = document.createElement("div");
    sheen.className = "lenticular-sheen";
    sheen.setAttribute("aria-hidden", "true");

    cardEl.append(faceA, faceB, ribs, sheen);
    stage.append(cardEl);
    root.append(stage);

    let progress = 0; // 0 => Face A (-22deg), 1 => Face B (+22deg)
    let autoRaf = 0;
    let autoRunning = false;
    let sliderInput = null;
    let angleLabel = null;
    let btnA = null;
    let btnAuto = null;
    let btnB = null;
    let pointerDragged = false;
    let pointerDownX = 0;

    function applyState(nextProgress, tiltXDeg = 0) {
      progress = clamp(nextProgress, 0, 1);
      const centered = progress * 2 - 1; // -1 .. +1
      const tiltY = centered * 22;
      const sheenX = 12 + progress * 76;

      // Smooth S-curve lenticular transition around the midpoint
      const mix = clamp((progress - 0.14) / 0.72, 0, 1);
      const easedMix = mix * mix * (3 - 2 * mix);

      stage.style.setProperty("--tilt-y", `${tiltY.toFixed(2)}deg`);
      stage.style.setProperty("--tilt-x", `${tiltXDeg.toFixed(2)}deg`);
      stage.style.setProperty("--mix", easedMix.toFixed(4));
      stage.style.setProperty("--sheen-x", `${sheenX.toFixed(1)}%`);

      if (sliderInput) {
        sliderInput.value = String(Math.round(progress * 100));
      }
      if (angleLabel) {
        const angle = Math.round(centered * 25);
        angleLabel.textContent = `${angle > 0 ? "+" : ""}${angle}°`;
      }
      if (btnA && btnB) {
        btnA.classList.toggle("is-active", !autoRunning && progress <= 0.15);
        btnB.classList.toggle("is-active", !autoRunning && progress >= 0.85);
      }
    }

    function stopAuto() {
      autoRunning = false;
      if (autoRaf) {
        window.cancelAnimationFrame(autoRaf);
        autoRaf = 0;
      }
      if (btnAuto) {
        btnAuto.classList.remove("is-active");
        btnAuto.setAttribute("aria-pressed", "false");
      }
    }

    function startAuto() {
      stopAuto();
      autoRunning = true;
      if (btnAuto) {
        btnAuto.classList.add("is-active");
        btnAuto.setAttribute("aria-pressed", "true");
      }
      const startTime = performance.now();
      const periodMs = 3400;

      const tick = (now) => {
        if (!autoRunning) return;
        const phase = ((now - startTime) % periodMs) / periodMs;
        const wave = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
        const subtleTiltX = Math.sin(phase * Math.PI * 2) * 3;
        applyState(wave, subtleTiltX);
        autoRaf = window.requestAnimationFrame(tick);
      };
      autoRaf = window.requestAnimationFrame(tick);
    }

    function updateFromClientPoint(clientX, clientY) {
      const rect = stage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const ratioX = clamp((clientX - rect.left) / rect.width, 0, 1);
      const ratioY = clamp((clientY - rect.top) / rect.height, 0, 1);
      const tiltX = (0.5 - ratioY) * 14;
      applyState(ratioX, tiltX);
    }

    if (interactive) {
      stage.addEventListener("pointerenter", () => {
        stage.classList.add("is-interacting");
      });

      stage.addEventListener("pointermove", (event) => {
        if (event.pointerType === "touch" && event.buttons === 0) return;
        if (autoRunning) stopAuto();
        stage.classList.add("is-interacting");
        if (Math.abs(event.clientX - pointerDownX) > 6) {
          pointerDragged = true;
        }
        updateFromClientPoint(event.clientX, event.clientY);
      });

      stage.addEventListener("pointerdown", (event) => {
        pointerDragged = false;
        pointerDownX = event.clientX;
        if (event.pointerType !== "mouse") {
          if (autoRunning) stopAuto();
          stage.classList.add("is-interacting");
          updateFromClientPoint(event.clientX, event.clientY);
        }
      });

      stage.addEventListener("pointerleave", () => {
        stage.classList.remove("is-interacting");
        if (!showControls && !autoRunning) {
          applyState(0, 0);
        }
      });
    }

    if (typeof onInspect === "function") {
      stage.classList.add("is-zoomable");
      stage.title = "左右移动体验光栅效果 · 点击放大原图";
      stage.addEventListener("click", (event) => {
        event.stopPropagation();
        if (pointerDragged) {
          pointerDragged = false;
          return;
        }
        onInspect(progress >= 0.5 ? 1 : 0);
      });
    }

    if (showControls) {
      const controls = document.createElement("div");
      controls.className = "lenticular-controls";

      const sliderRow = document.createElement("div");
      sliderRow.className = "lenticular-slider-row";

      const badge = document.createElement("span");
      badge.className = "lenticular-meta-label";
      badge.textContent = "光栅视角";

      sliderInput = document.createElement("input");
      sliderInput.type = "range";
      sliderInput.min = "0";
      sliderInput.max = "100";
      sliderInput.value = "0";
      sliderInput.className = "lenticular-slider";
      sliderInput.setAttribute("aria-label", "光栅视角滑块");
      sliderInput.addEventListener("input", () => {
        stopAuto();
        applyState(Number(sliderInput.value) / 100, 0);
      });

      angleLabel = document.createElement("span");
      angleLabel.className = "lenticular-angle-value";
      angleLabel.textContent = "-25°";

      sliderRow.append(badge, sliderInput, angleLabel);

      const modeRow = document.createElement("div");
      modeRow.className = "lenticular-mode-buttons";

      btnA = document.createElement("button");
      btnA.type = "button";
      btnA.className = "lenticular-mode-btn is-active";
      btnA.textContent = "卡面 A";
      btnA.addEventListener("click", () => {
        stopAuto();
        applyState(0, 0);
      });

      btnAuto = document.createElement("button");
      btnAuto.type = "button";
      btnAuto.className = "lenticular-mode-btn";
      btnAuto.textContent = "自动晃动";
      btnAuto.setAttribute("aria-pressed", "false");
      btnAuto.addEventListener("click", () => {
        if (autoRunning) {
          stopAuto();
        } else {
          startAuto();
        }
      });

      btnB = document.createElement("button");
      btnB.type = "button";
      btnB.className = "lenticular-mode-btn";
      btnB.textContent = "卡面 B";
      btnB.addEventListener("click", () => {
        stopAuto();
        applyState(1, 0);
      });

      modeRow.append(btnA, btnAuto, btnB);
      controls.append(sliderRow, modeRow);
      root.append(controls);
    }

    applyState(0, 0);

    return {
      element: root,
      setProgress: applyState,
      startAuto,
      stopAuto,
      destroy: stopAuto,
    };
  }

  function ensureDom() {
    if (initialized) return;

    if (!document.querySelector("#cardModal")) {
      document.body.insertAdjacentHTML("beforeend", MODAL_MARKUP);
    }
    if (!document.querySelector("#imageLightbox")) {
      document.body.insertAdjacentHTML("beforeend", LIGHTBOX_MARKUP);
    }

    modal = document.querySelector("#cardModal");
    modalPanel = modal?.querySelector(".card-modal-panel") || null;
    modalImagesWrap = modal?.querySelector(".card-modal-images") || null;
    modalImage = document.querySelector("#modalImage");
    modalAltImage = document.querySelector("#modalAltImage");
    modalTitle = document.querySelector("#modalTitle");
    modalStatus = document.querySelector("#modalStatus");
    modalVirtual = document.querySelector("#modalVirtual");
    modalApplyLink = document.querySelector("#modalApplyLink");
    modalGrid = document.querySelector("#modalGrid");
    modalDesc = document.querySelector("#modalDesc");
    modalDescSection = modalDesc?.closest(".modal-desc") || null;
    modalBenefitSection = document.querySelector("#modalBenefitSection");
    modalBenefit = document.querySelector("#modalBenefit");
    imageLightbox = document.querySelector("#imageLightbox");
    lightboxImage = document.querySelector("#lightboxImage");
    lightboxPrev = document.querySelector("[data-lightbox-prev]");
    lightboxNext = document.querySelector("[data-lightbox-next]");

    if (modal) {
      modal.addEventListener("click", (event) => {
        const target = event.target;
        if (target === modalImage || target === modalAltImage) {
          openLightboxFromTarget(target);
          return;
        }
        if (target instanceof Element && target.closest("[data-close-modal]")) {
          close();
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
      if (
        event.key === "ArrowRight" &&
        imageLightbox &&
        !imageLightbox.hidden
      ) {
        switchLightboxImage(1);
        return;
      }
      if (event.key === "Escape" && modal && !modal.hidden) {
        close();
      }
    });

    initialized = true;
  }

  function updateLightboxImage() {
    const active = lightboxImages[lightboxIndex];
    if (!active || !lightboxImage) return;

    lightboxImage.src = active.src;
    lightboxImage.alt = active.alt || "";

    const multiple = lightboxImages.length > 1;
    if (lightboxPrev) lightboxPrev.hidden = !multiple;
    if (lightboxNext) lightboxNext.hidden = !multiple;
  }

  function openLightbox(items, startIndex = 0) {
    ensureDom();
    if (!imageLightbox || !Array.isArray(items) || !items.length) return;
    lightboxImages = items.filter((item) => item && item.src);
    if (!lightboxImages.length) return;
    lightboxIndex = clamp(startIndex, 0, lightboxImages.length - 1);
    updateLightboxImage();
    imageLightbox.hidden = false;
  }

  function openLightboxFromTarget(target) {
    if (!target || target.hidden || !target.src) return;
    const candidates = [modalImage, modalAltImage].filter(
      (img) => img && !img.hidden && img.src,
    );
    const items = candidates.map((img) => ({
      src: img.currentSrc || img.src,
      alt: img.alt || "",
    }));
    const index = Math.max(0, candidates.indexOf(target));
    openLightbox(items, index);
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
      (lightboxIndex + direction + lightboxImages.length) %
      lightboxImages.length;
    updateLightboxImage();
  }

  function cleanupModalLenticular() {
    if (typeof modalLenticularCleanup === "function") {
      modalLenticularCleanup();
      modalLenticularCleanup = null;
    }
    const existing = modalImagesWrap?.querySelector(".lenticular-showcase");
    if (existing) existing.remove();
    modalImagesWrap?.classList.remove("is-lenticular");
  }

  function open(card) {
    ensureDom();
    if (!card || !modal || !modalTitle) return;

    currentModalCard = card;
    cleanupModalLenticular();

    const isLenticular = Boolean(card.lenticular && card.image && card.altImageUrl);
    if (isLenticular && modalImagesWrap) {
      if (modalImage) {
        modalImage.hidden = true;
        modalImage.src = "";
      }
      if (modalAltImage) {
        modalAltImage.hidden = true;
        modalAltImage.src = "";
      }

      modalImagesWrap.classList.add("is-lenticular");
      const showcase = createLenticularStage({
        imageA: card.image,
        imageB: card.altImageUrl,
        alt: card.name,
        interactive: true,
        showControls: true,
        onInspect(index) {
          openLightbox(
            [
              { src: card.image, alt: `${card.name} 卡面 A` },
              { src: card.altImageUrl, alt: `${card.name} 卡面 B` },
            ],
            index,
          );
        },
      });
      modalImagesWrap.append(showcase.element);
      // Start gentle auto-oscillation so the dual-face lenticular effect is immediately visible.
      showcase.startAuto();
      modalLenticularCleanup = () => showcase.destroy();
    } else {
      if (modalImage) {
        modalImage.hidden = false;
        modalImage.src = card.image || "";
        modalImage.alt = `${card.name} 卡面`;
      }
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
    }

    modalTitle.textContent = card.name || "";

    if (modalPanel) {
      const overlayText =
        typeof getBinOverlayText === "function"
          ? getBinOverlayText(card.bin)
          : "";
      if (overlayText) {
        modalPanel.dataset.overlayText = overlayText;
        modalPanel.classList.add("card-modal-panel-overlay");
      } else {
        delete modalPanel.dataset.overlayText;
        modalPanel.classList.remove("card-modal-panel-overlay");
      }
    }

    if (modalStatus) {
      const statusKey = normalizeCardStatus
        ? normalizeCardStatus(card.status)
        : String(card.status || "active").toLowerCase();
      const effectiveStatus = isKnownStatus(statusKey) ? statusKey : "active";
      modalStatus.textContent = getStatusLabel(effectiveStatus);
      modalStatus.className = "card-modal-status badge-pill";
      const modifier = STATUS_CLASS[effectiveStatus];
      if (modifier) modalStatus.classList.add(modifier);
    }

    if (modalVirtual) {
      modalVirtual.hidden = !card.virtual;
      modalVirtual.textContent = card.virtual ? "虚拟卡" : "";
    }

    if (modalApplyLink) {
      const linkHref = String(card.url || card.link || "").trim();
      modalApplyLink.hidden = !linkHref;
      modalApplyLink.href = linkHref || "#";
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
          if (typeof appendBankNameContent === "function") {
            appendBankNameContent(contentRoot, item.value, item.logoUrl, true);
          } else {
            contentRoot.textContent = item.value;
          }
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
      modalBenefit.hidden = !benefitText;

      const existingLinkedDeals = modalBenefitSection.querySelector(
        ".modal-linked-deals",
      );
      if (existingLinkedDeals) existingLinkedDeals.remove();

      const linkedDeals =
        typeof getLinkedDealsForCard === "function"
          ? getLinkedDealsForCard(card)
          : [];

      if (linkedDeals.length) {
        const block = document.createElement("div");
        block.className = "modal-linked-deals";
        if (benefitText) block.classList.add("has-divider");

        const label = document.createElement("p");
        label.className = "modal-linked-deals-label";
        label.textContent = `关联羊毛活动 (${linkedDeals.length})`;
        block.append(label);

        const list = document.createElement("div");
        list.className = "modal-linked-deals-list";

        linkedDeals.forEach((deal) => {
          const link = document.createElement("a");
          link.className = "modal-deal-link";
          link.href = deal.href || "deals.html";
          if (deal.isExternal) {
            link.target = "_blank";
            link.rel = "noopener noreferrer";
          }

          const main = document.createElement("span");
          main.className = "modal-deal-link-main";

          const titleSpan = document.createElement("span");
          titleSpan.className = deal.isExternal
            ? "modal-deal-link-title external-link"
            : "modal-deal-link-title";
          titleSpan.textContent = deal.title;
          main.append(titleSpan);

          if (deal.highlight) {
            const highlightSpan = document.createElement("span");
            highlightSpan.className = "modal-deal-link-highlight";
            highlightSpan.textContent = deal.highlight;
            main.append(highlightSpan);
          }

          const meta = document.createElement("span");
          meta.className = "modal-deal-link-meta";

          const statusBadge = document.createElement("span");
          statusBadge.className = `modal-deal-status is-${deal.validity.state}`;
          statusBadge.textContent = deal.validity.label;
          meta.append(statusBadge);

          if (!deal.isExternal) {
            const arrow = document.createElement("span");
            arrow.className = "modal-deal-arrow";
            arrow.setAttribute("aria-hidden", "true");
            arrow.textContent = "→";
            meta.append(arrow);
          }

          link.append(main, meta);
          list.append(link);
        });

        block.append(list);
        modalBenefitSection.append(block);
      }

      modalBenefitSection.hidden = !benefitText && !linkedDeals.length;
    }

    modal.hidden = false;
    document.body.classList.add("modal-open");
  }

  function close() {
    if (!modal) return;
    modal.hidden = true;
    document.body.classList.remove("modal-open");
    cleanupModalLenticular();
    if (modalPanel) {
      delete modalPanel.dataset.overlayText;
      modalPanel.classList.remove("card-modal-panel-overlay");
    }
    closeLightbox();
    currentModalCard = null;
  }

  /**
   * Resolve a primary card image filename:
   * prefers explicit `cardMeta.image` when provided, otherwise `<sanitized name>.<ext>`.
   */
  function resolveCardPrimaryImage(bankKey, cardMeta) {
    const explicit = String(cardMeta?.image || "").trim();
    if (explicit) return resolveImageUrl(bankKey, explicit);
    const name = String(cardMeta?.name || "").trim();
    const baseName = sanitizeFilename(name);
    return resolveImageUrl(bankKey, `${baseName}.${cardMeta?.ext || ""}`);
  }

  window.cardModal = {
    open,
    close,
    openLightbox,
    closeLightbox,
    createLenticularStage,
    resolveCardPrimaryImage,
    isOpen: () => Boolean(modal && !modal.hidden),
    getCurrentCard: () => currentModalCard,
  };
})();
