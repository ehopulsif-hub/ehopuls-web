/* ==========================================================================
   ЕХО ПУЛЬС — Interactive Frontend Logic (Production)
   ========================================================================== */

(function () {
  const state = {
    catalog: null,
    activeCategory: "Усі послуги",
    selectedServiceId: "echo_std",
    selectedDate: null,
    selectedTime: null,
    slotsData: null,
  };

  const UA_WEEKDAYS = ["Нд", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
  const UA_MONTHS = ["січ", "лют", "бер", "кві", "тра", "чер", "лип", "сер", "вер", "жов", "лис", "гру"];

  function formatPrice(num) {
    return Number(num).toLocaleString("uk-UA") + " ₴";
  }

  function toISODate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function formatDateHuman(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return `${d} ${UA_MONTHS[m - 1]} (${UA_WEEKDAYS[dt.getDay()]})`;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function initNavigation() {
    const header = document.getElementById("siteHeader");
    const onScroll = () => header.classList.toggle("is-scrolled", window.scrollY > 48);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    const drawer = document.getElementById("mobileDrawer");
    const toggleDrawer = (open) => {
      drawer.classList.toggle("is-open", open);
      drawer.setAttribute("aria-hidden", String(!open));
      document.body.style.overflow = open ? "hidden" : "";
    };
    document.getElementById("openDrawer")?.addEventListener("click", () => toggleDrawer(true));
    document.getElementById("closeDrawer")?.addEventListener("click", () => toggleDrawer(false));
    drawer?.querySelectorAll(".drawer-link").forEach((a) => a.addEventListener("click", () => toggleDrawer(false)));

    document.getElementById("scrollToCallback")?.addEventListener("click", () => {
      document.getElementById("callbackCard")?.scrollIntoView({ behavior: "smooth", block: "center" });
      setTimeout(() => document.getElementById("cbPhone")?.focus(), 450);
    });
  }

  function initReveal() {
    const items = document.querySelectorAll(".reveal");
    if (!("IntersectionObserver" in window)) {
      items.forEach((el) => el.classList.add("is-visible"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1, rootMargin: "0px 0px -24px 0px" }
    );
    items.forEach((el) => io.observe(el));
  }

  function renderClinicInfo() {
    const c = state.catalog.clinic;
    if (c.equipment) document.getElementById("heroEquipment").textContent = c.equipment;
    if (c.work_hours) {
      document.getElementById("heroHours").textContent = c.work_hours;
      document.getElementById("sideHours").textContent = c.work_hours;
      document.getElementById("contactHours").textContent = c.work_hours;
    }

    const lb = document.getElementById("photoLightbox");
    const lbImg = document.getElementById("lightboxImg");
    const openLb = (src) => {
      if (!lb || !lbImg) return;
      lbImg.src = src;
      lb.classList.add("is-open");
      lb.setAttribute("aria-hidden", "false");
    };
    const closeLb = () => {
      lb?.classList.remove("is-open");
      lb?.setAttribute("aria-hidden", "true");
    };
    document.getElementById("lightboxClose")?.addEventListener("click", closeLb);
    lb?.addEventListener("click", (e) => { if (e.target === lb) closeLb(); });
    document.querySelectorAll(".js-lightbox-img").forEach((img) => {
      img.addEventListener("click", () => openLb(img.src));
    });

    const gal = state.catalog.gallery || [];
    const galWrap = document.getElementById("cabinetCarouselWrap");
    if (gal.length > 0 && galWrap) {
      galWrap.style.display = "block";
      const viewport = document.getElementById("galleryViewport");
      const track = document.getElementById("galleryGrid");
      const thumbsWrap = document.getElementById("galleryThumbs");
      const dotsWrap = document.getElementById("galleryDots");
      const counterEl = document.getElementById("galleryCounter");
      const prevBtn = document.getElementById("galleryPrev");
      const nextBtn = document.getElementById("galleryNext");

      track.innerHTML = gal
        .map(
          (url, i) =>
            `<div class="gallery-item" data-idx="${i}"><img src="${escapeHtml(url)}" alt="Кабінет ЕХО ПУЛЬС — фото ${i + 1}" loading="lazy" /></div>`
        )
        .join("");

      if (thumbsWrap) {
        thumbsWrap.innerHTML = gal
          .map(
            (url, i) =>
              `<button type="button" class="carousel-thumb ${i === 0 ? "is-active" : ""}" data-idx="${i}" aria-label="Показати фото ${i + 1}"><img src="${escapeHtml(url)}" alt="" loading="lazy" /></button>`
          )
          .join("");
      }

      dotsWrap.innerHTML = gal
        .map((_, i) => `<button type="button" class="carousel-dot ${i === 0 ? "is-active" : ""}" data-idx="${i}" aria-label="Фото ${i + 1}"></button>`)
        .join("");

      let activeIdx = 0;
      const goTo = (idx) => {
        activeIdx = ((idx % gal.length) + gal.length) % gal.length;
        track.style.transform = `translateX(-${activeIdx * 100}%)`;
        if (counterEl) counterEl.textContent = `${activeIdx + 1} / ${gal.length}`;
        dotsWrap.querySelectorAll(".carousel-dot").forEach((d, i) => d.classList.toggle("is-active", i === activeIdx));
        thumbsWrap?.querySelectorAll(".carousel-thumb").forEach((t, i) => t.classList.toggle("is-active", i === activeIdx));
      };

      prevBtn?.addEventListener("click", () => goTo(activeIdx - 1));
      nextBtn?.addEventListener("click", () => goTo(activeIdx + 1));
      dotsWrap.querySelectorAll(".carousel-dot").forEach((dot) => {
        dot.addEventListener("click", () => goTo(Number(dot.dataset.idx)));
      });
      thumbsWrap?.querySelectorAll(".carousel-thumb").forEach((th) => {
        th.addEventListener("click", () => goTo(Number(th.dataset.idx)));
      });

      // Touch swipe support on mobile
      let touchStartX = 0;
      viewport?.addEventListener("touchstart", (e) => { touchStartX = e.touches[0].clientX; }, { passive: true });
      viewport?.addEventListener("touchend", (e) => {
        const dx = e.changedTouches[0].clientX - touchStartX;
        if (Math.abs(dx) > 40) goTo(dx < 0 ? activeIdx + 1 : activeIdx - 1);
      }, { passive: true });

      goTo(0);

      track.querySelectorAll(".gallery-item img").forEach((img) => {
        img.addEventListener("click", () => openLb(img.src));
      });
    }
  }

  function renderDoctors() {
    const { doctors } = state.catalog;
    const container = document.getElementById("doctorsContainer");
    const marta = doctors.find((d) => d.id === "marta") || doctors[0];
    const oleksiy = doctors.find((d) => d.id === "oleksiy");
    const diana = doctors.find((d) => d.id === "diana");

    const renderExtraNote = (note) => {
      if (!note) return "";
      const parts = String(note).split("·").map((s) => s.trim()).filter(Boolean);
      if (parts.length >= 2) {
        return `<div class="doctor-cred-pills">${parts.map((p) => `<span class="doctor-cred-pill">${escapeHtml(p)}</span>`).join("")}</div>`;
      }
      return `<div class="doctor-extra-note">${escapeHtml(note)}</div>`;
    };

    const martaHtml = `
      <article class="doctor-lead-card">
        <div class="doctor-lead-photo">
          <img src="${escapeHtml(marta.photo)}" alt="${escapeHtml(marta.name)}" />
        </div>
        <div class="doctor-lead-body">
          <div class="doctor-role">${escapeHtml(marta.role)}</div>
          <h3 class="doctor-name" style="margin-top:8px;">${escapeHtml(marta.name)}</h3>
          ${renderExtraNote(marta.extra_note)}
          <p class="doctor-bio">${escapeHtml(marta.bio)}</p>
          <ul class="doctor-list" style="margin-bottom:24px;">
            ${(marta.focus || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
          </ul>
          <div>
            <button type="button" class="btn btn--dark btn--sm" id="bookMartaBtn">
              Записатись на прийом →
            </button>
          </div>
        </div>
      </article>
    `;

    const oleksiyHtml = oleksiy
      ? `
      <article class="doctor-secondary-card doctor-secondary-card--wide">
        <div class="doctor-secondary-photo">
          <img src="${escapeHtml(oleksiy.photo)}" alt="${escapeHtml(oleksiy.name)}" loading="lazy" />
        </div>
        <div>
          <div class="doctor-role">${escapeHtml(oleksiy.role)}</div>
          <h3 class="doctor-name" style="font-size:1.7rem;margin:6px 0 10px;">${escapeHtml(oleksiy.name)}</h3>
          <p class="doctor-bio" style="margin-bottom:12px;">${escapeHtml(oleksiy.bio)}</p>
          ${oleksiy.extra_note ? `<div class="doctor-extra-note">${escapeHtml(oleksiy.extra_note)}</div>` : ""}
          <ul class="doctor-list" style="padding-top:12px;margin-bottom:0;">
            ${(oleksiy.focus || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
          </ul>
        </div>
      </article>
    `
      : "";

    const dianaHtml = diana
      ? `
      <article class="doctor-secondary-card doctor-secondary-card--wide">
        <div class="doctor-secondary-photo">
          <img src="${escapeHtml(diana.photo)}" alt="${escapeHtml(diana.name)}" loading="lazy" />
        </div>
        <div>
          <div class="doctor-role">${escapeHtml(diana.role)}</div>
          <h3 class="doctor-name" style="font-size:1.7rem;margin:6px 0 10px;">${escapeHtml(diana.name)}</h3>
          <p class="doctor-bio" style="margin-bottom:12px;">${escapeHtml(diana.bio)}</p>
          ${diana.extra_note ? `<div class="doctor-extra-note">${escapeHtml(diana.extra_note)}</div>` : ""}
          <ul class="doctor-list" style="padding-top:12px;margin-bottom:0;">
            ${(diana.focus || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
          </ul>
        </div>
      </article>
    `
      : "";

    container.innerHTML = martaHtml + oleksiyHtml + dianaHtml;

    document.getElementById("bookMartaBtn")?.addEventListener("click", () => {
      document.getElementById("booking")?.scrollIntoView({ behavior: "smooth" });
    });
  }

  const SERVICE_PAGE_URLS = {
    echo_std: "/poslugy/eho-sertsya/",
    echo_3d: "/poslugy/chseho-3d-eho/",
    echo_speckle: "/poslugy/chseho-3d-eho/",
    echo_tee: "/poslugy/chseho-3d-eho/",
    consult_primary: "/poslugy/kardiolog/",
    consult_repeat: "/poslugy/kardiolog/",
    holter_12: "/poslugy/holter-ekg/",
    ecg: "/poslugy/ekg/",
    us_carotid: "/poslugy/uzd-sudyn-shyyi/",
    us_thyroid: "/poslugy/uzd-shchytopodibnoyi/",
    cholesterol_fast: "/poslugy/holesteryn/",
  };

  function renderServices() {
    const { services } = state.catalog;
    const categories = ["Усі послуги", ...new Set(services.map((s) => s.category))];
    const filtersEl = document.getElementById("serviceFilters");
    filtersEl.innerHTML = categories
      .map(
        (cat) =>
          `<button type="button" class="filter-tab ${cat === state.activeCategory ? "is-active" : ""}" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`
      )
      .join("");

    filtersEl.querySelectorAll(".filter-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeCategory = btn.dataset.cat;
        renderServices();
      });
    });

    const filtered =
      state.activeCategory === "Усі послуги"
        ? services
        : services.filter((s) => s.category === state.activeCategory);

    const ledgerEl = document.getElementById("priceLedger");
    ledgerEl.innerHTML = filtered
      .map((s) => {
        const pageUrl = SERVICE_PAGE_URLS[s.id] || "";
        const titleHtml = pageUrl
          ? `<a href="${pageUrl}" class="price-name-link">${escapeHtml(s.name)}</a>`
          : escapeHtml(s.name);
        const moreHtml = pageUrl
          ? `<a href="${pageUrl}" class="price-more-link">Детальніше про обстеження →</a>`
          : "";
        return `
          <div class="price-row">
            <div>
              <div class="price-cat">${escapeHtml(s.category)}</div>
              <h3 class="price-name">${titleHtml}</h3>
              <p class="price-desc">${escapeHtml(s.desc)}</p>
              ${moreHtml}
              <span class="price-dur-mobile">⏱ ~${s.duration >= 60 ? "1 год (60 хв)" : s.duration + " хв"}</span>
            </div>
            <div class="price-meta">
              <div>~${s.duration >= 60 ? "1 год" : s.duration + " хв"}</div>
            </div>
            <div class="price-amount tabular">${formatPrice(s.price)}</div>
            <button type="button" class="price-action" data-book-service="${escapeHtml(s.id)}">Обрати →</button>
          </div>
        `;
      })
      .join("");

    ledgerEl.querySelectorAll("[data-book-service]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectServiceForBooking(btn.dataset.bookService);
        document.getElementById("booking")?.scrollIntoView({ behavior: "smooth" });
      });
    });
  }

  function getCurrentService() {
    return state.catalog?.services.find((s) => s.id === state.selectedServiceId) || state.catalog?.services[0];
  }

  function selectServiceForBooking(serviceId) {
    state.selectedServiceId = serviceId;
    showBookingFormAgain();
    syncBookingUI();
    loadSlots();
  }

  function kyivNowMins() {
    try {
      const parts = new Intl.DateTimeFormat("sv-SE", {
        timeZone: "Europe/Kyiv",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date()).split(":");
      return Number(parts[0]) * 60 + Number(parts[1]);
    } catch {
      const d = new Date();
      return d.getHours() * 60 + d.getMinutes();
    }
  }

  function hhmmToMins(s, fallback) {
    const [h, m] = String(s || "").split(":").map(Number);
    return Number.isNaN(h) || Number.isNaN(m) ? fallback : h * 60 + m;
  }

  function initBookingWidget() {
    const selectEl = document.getElementById("bookingService");
    const grouped = {};
    state.catalog.services.forEach((s) => {
      if (!grouped[s.category]) grouped[s.category] = [];
      grouped[s.category].push(s);
    });

    selectEl.innerHTML = Object.entries(grouped)
      .map(
        ([cat, items]) => `
        <optgroup label="${escapeHtml(cat)}">
          ${items.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)} — ${formatPrice(s.price)}</option>`).join("")}
        </optgroup>
      `
      )
      .join("");

    const urlSvc = new URLSearchParams(window.location.search).get("service");
    if (urlSvc && state.catalog.services.some((s) => s.id === urlSvc)) {
      state.selectedServiceId = urlSvc;
    }

    selectEl.addEventListener("change", () => selectServiceForBooking(selectEl.value));

    const sc = state.catalog.schedule || { weekday_end: "17:00", saturday_end: "14:00", saturday_open: false, sunday_open: false };
    const today = new Date();
    const todayDow = today.getDay();
    const todayEndMin = (todayDow === 0 || todayDow === 6)
      ? hhmmToMins(sc.saturday_end, 14 * 60)
      : hhmmToMins(sc.weekday_end, 17 * 60);
    // Останній 30-хв слот = end - 30 хв, прийом записів закривається за 20 хв до слоту
    const todayClosedByTime = kyivNowMins() >= (todayEndMin - 50);
    const todayClosedByDay = (todayDow === 0 && !sc.sunday_open) || (todayDow === 6 && !sc.saturday_open);
    const startOffset = (todayClosedByTime || todayClosedByDay) ? 1 : 0;

    const dates = [];
    for (let i = startOffset; i < startOffset + 14; i++) {
      const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
      const dow = dt.getDay();
      const isClosed = (dow === 0 && !sc.sunday_open) || (dow === 6 && !sc.saturday_open);
      dates.push({
        iso: toISODate(dt),
        wd: UA_WEEKDAYS[dow],
        day: dt.getDate(),
        mon: UA_MONTHS[dt.getMonth()],
        isClosed,
      });
    }
    state.dates = dates;
    const firstOpen = dates.find((d) => !d.isClosed) || dates[0];
    state.selectedDate = firstOpen.iso;

    const customDateInput = document.getElementById("customDateInput");
    const minBookableIso = dates[0].iso;
    customDateInput.min = minBookableIso;
    customDateInput.value = state.selectedDate;
    customDateInput.addEventListener("change", () => {
      if (!customDateInput.value) return;
      if (customDateInput.value < minBookableIso) {
        customDateInput.value = state.selectedDate;
        const msg = document.getElementById("slotsMessage");
        if (msg) msg.textContent = "На минулі дати запис неможливий — оберіть актуальний робочий день.";
        return;
      }
      state.selectedDate = customDateInput.value;
      state.selectedTime = null;
      renderDateStrip(state.dates);
      loadSlots();
    });

    renderDateStrip(state.dates);
    syncBookingUI();
    loadSlots({ autoAdvance: true, triesLeft: 7 });

    document.getElementById("bookingForm").addEventListener("submit", handleBookingSubmit);
    document.getElementById("callbackForm").addEventListener("submit", handleCallbackSubmit);
    attachUaPhoneMask(document.getElementById("patientPhone"));
    attachUaPhoneMask(document.getElementById("cbPhone"));
  }

  const UA_PHONE_CARET_POS = [6, 7, 10, 11, 12, 14, 15, 17, 18, 19];

  function extractUaLocalDigits(raw) {
    let s = String(raw || "");
    if (/^\s*\+?380/.test(s)) s = s.replace(/^\s*\+?380/, "");
    let d = s.replace(/\D/g, "");
    if (d.length >= 12 && d.startsWith("380")) d = d.slice(3);
    else if (d.length === 11 && d.startsWith("80")) d = d.slice(2);
    while (d.startsWith("0")) d = d.slice(1);
    return d.slice(0, 9);
  }

  function formatUaPhoneMask(digits) {
    const d = String(digits || "").replace(/\D/g, "").slice(0, 9);
    const ch = (i) => (i < d.length ? d[i] : "_");
    return `+380 (${ch(0)}${ch(1)}) ${ch(2)}${ch(3)}${ch(4)} ${ch(5)}${ch(6)} ${ch(7)}${ch(8)}`;
  }

  function attachUaPhoneMask(input) {
    if (!input || input.dataset.uaMaskBound) return;
    input.dataset.uaMaskBound = "1";
    input.dataset.lastDigits = "";

    const setCaret = (pos) => {
      try {
        input.setSelectionRange(pos, pos);
      } catch (_) {}
    };

    const syncView = (digits) => {
      input.dataset.lastDigits = digits;
      input.value = formatUaPhoneMask(digits);
      const pos = UA_PHONE_CARET_POS[digits.length] ?? 19;
      setCaret(pos);
    };

    input.addEventListener("focus", () => {
      const digits = extractUaLocalDigits(input.value);
      syncView(digits);
      setTimeout(() => setCaret(UA_PHONE_CARET_POS[extractUaLocalDigits(input.value).length] ?? 19), 0);
    });

    input.addEventListener("click", () => {
      const digits = extractUaLocalDigits(input.value);
      const maxPos = UA_PHONE_CARET_POS[digits.length] ?? 19;
      if (input.selectionStart < 6 || input.selectionStart > maxPos) {
        setCaret(maxPos);
      }
    });

    input.addEventListener("keydown", (e) => {
      if (e.key === "Backspace" && input.selectionStart === input.selectionEnd) {
        const digits = extractUaLocalDigits(input.value);
        if (!digits.length) {
          e.preventDefault();
          setCaret(6);
          return;
        }
        const pos = input.selectionStart;
        const maxPos = UA_PHONE_CARET_POS[digits.length] ?? 19;
        if (pos >= maxPos || pos <= 6) {
          e.preventDefault();
          syncView(pos <= 6 ? digits : digits.slice(0, -1));
        }
      }
    });

    input.addEventListener("input", (e) => {
      const prev = input.dataset.lastDigits || "";
      let digits = extractUaLocalDigits(input.value);
      if (e && e.inputType === "deleteContentBackward" && digits === prev && prev.length > 0) {
        digits = prev.slice(0, -1);
      }
      syncView(digits);
    });

    input.addEventListener("paste", (e) => {
      const pasted = (e.clipboardData || window.clipboardData)?.getData("text");
      if (!pasted) return;
      e.preventDefault();
      syncView(extractUaLocalDigits(pasted));
    });

    input.addEventListener("blur", () => {
      const digits = extractUaLocalDigits(input.value);
      if (!digits.length) {
        input.value = "";
        input.dataset.lastDigits = "";
      } else {
        input.dataset.lastDigits = digits;
        input.value = formatUaPhoneMask(digits);
      }
    });
  }

  function renderDateStrip(dates) {
    const strip = document.getElementById("dateStrip");
    strip.innerHTML = dates
      .map(
        (d) => `
        <button type="button" class="date-chip ${d.iso === state.selectedDate ? "is-selected" : ""}" data-date="${d.iso}" ${d.isClosed ? `disabled title="${d.closedReason || "Вихідний"}"` : ""}>
          <span class="date-chip-wd">${d.wd}</span>
          <span class="date-chip-day tabular">${d.day}</span>
          <span class="date-chip-mon">${d.mon}</span>
        </button>
      `
      )
      .join("");

    strip.querySelectorAll(".date-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedDate = btn.dataset.date;
        state.selectedTime = null;
        document.getElementById("customDateInput").value = state.selectedDate;
        renderDateStrip(state.dates);
        loadSlots();
      });
    });
  }

  function syncBookingUI() {
    const svc = getCurrentService();
    if (!svc) return;

    document.getElementById("bookingService").value = svc.id;
    document.getElementById("summaryPrice").textContent = formatPrice(svc.price);
    document.getElementById("selectedDurationBadge").textContent =
      svc.duration >= 60 ? "⏱ ~1 год (бронюється 60 хв)" : `⏱ ~${svc.duration} хв`;

    const prepEl = document.getElementById("servicePrepAlert");
    if (svc.prep) {
      prepEl.style.display = "block";
      prepEl.innerHTML = `<strong>Підготовка:</strong> ${escapeHtml(svc.prep)}`;
    } else {
      prepEl.style.display = "none";
    }
  }

  async function loadSlots(opts = {}) {
    const grid = document.getElementById("slotsGrid");
    const msg = document.getElementById("slotsMessage");
    grid.innerHTML = `<div style="grid-column:1/-1;font-size:0.86rem;color:var(--ink-muted);padding:10px 0;">Завантаження вільних годин…</div>`;
    msg.textContent = "";

    try {
      const qs = new URLSearchParams({
        date: state.selectedDate,
        service_id: state.selectedServiceId,
      });
      const res = await fetch(`/api/slots?${qs}`);
      const data = await res.json();
      state.slotsData = data;

      const anyAvail = !data.closed && Array.isArray(data.slots) && data.slots.some((s) => s.available);

      // Якщо це перше відкриття сайту й обраний день уже закритий або повністю зайнятий — автоматично переходимо на найближчий вільний день!
      if (!anyAvail && opts.autoAdvance && (opts.triesLeft || 0) > 0 && Array.isArray(state.dates)) {
        const curIdx = state.dates.findIndex((d) => d.iso === state.selectedDate);
        if (curIdx >= 0 && data.closed) {
          state.dates[curIdx].isClosed = true;
          state.dates[curIdx].closedReason = "Немає прийому";
        }
        const nextOpen = state.dates.find((d, i) => i > curIdx && !d.isClosed);
        if (nextOpen) {
          state.selectedDate = nextOpen.iso;
          state.selectedTime = null;
          document.getElementById("customDateInput").value = state.selectedDate;
          renderDateStrip(state.dates);
          return loadSlots({ autoAdvance: true, triesLeft: (opts.triesLeft || 1) - 1 });
        }
      }

      if (data.closed || !data.slots.length) {
        grid.innerHTML = "";
        msg.textContent = data.past
          ? "На минулу дату запис неможливий. Оберіть актуальний робочий день."
          : "На цю дату прийом не ведеться. Оберіть інший день.";
        state.selectedTime = null;
        return;
      }

      const svc = getCurrentService();
      const isHour = (svc?.duration || 30) >= 60;
      const hasNeed60 = data.slots.some((s) => s.reason === "need_60");
      if (!anyAvail) {
        msg.textContent = isHour
          ? "Для цієї процедури потрібна ~1 година (2 суміжні слоти по 30 хв). На цю дату немає вільного 1-годинного вікна — оберіть інший день або зателефонуйте."
          : "На цю дату всі години зайняті — оберіть наступний день або зателефонуйте.";
        state.selectedTime = null;
      } else {
        if (!state.selectedTime || !data.slots.find((s) => s.time === state.selectedTime && s.available)) {
          const firstFree = data.slots.find((s) => s.available);
          state.selectedTime = firstFree ? firstFree.time : null;
        }
        if (isHour) {
          msg.textContent = hasNeed60
            ? "⏱ Процедура займає приблизно 1 годину (бронюються 2 суміжні слоти по 30 хв). Неактивні години недоступні, бо сусідній слот уже зайнятий або прийом завершується раніше."
            : "⏱ Процедура займає приблизно 1 годину — автоматично бронюється 60-хвилинний інтервал.";
        }
      }

      renderSlots();
    } catch (err) {
      grid.innerHTML = "";
      msg.textContent = "Не вдалося завантажити розклад. Зателефонуйте: +380 (98) 071 96 21.";
    }
  }

  function renderSlots() {
    const grid = document.getElementById("slotsGrid");
    const slots = state.slotsData?.slots || [];
    grid.innerHTML = slots
      .map((s) => {
        const title =
          !s.available && s.reason === "need_60"
            ? 'title="Недоступно: процедура займає ~1 год, сусідня година зайнята"'
            : !s.available && s.reason === "booked"
            ? 'title="Зайнято"'
            : "";
        return `
        <button type="button" class="slot-btn tabular ${s.time === state.selectedTime ? "is-selected" : ""}" data-time="${s.time}" ${!s.available ? "disabled" : ""} ${title}>
          ${s.time}
        </button>
      `;
      })
      .join("");

    grid.querySelectorAll(".slot-btn:not(:disabled)").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedTime = btn.dataset.time;
        renderSlots();
      });
    });
  }

  function buildCalendarTimes(visitDate, visitTime, durationMin) {
    const [y, m, d] = visitDate.split("-").map(Number);
    const [hh, mm] = visitTime.split(":").map(Number);
    const start = new Date(y, m - 1, d, hh, mm, 0);
    const end = new Date(start.getTime() + (Number(durationMin) || 30) * 60000);
    const pad = (n) => String(n).padStart(2, "0");
    const fmt = (dt) =>
      `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}T${pad(dt.getHours())}${pad(dt.getMinutes())}00`;
    return { startStr: fmt(start), endStr: fmt(end) };
  }

  function buildGoogleCalendarUrl(b, prep) {
    const { startStr, endStr } = buildCalendarTimes(b.visit_date, b.visit_time, b.duration);
    const details = [
      `Послуга: ${b.service_name} (${formatPrice(b.price)})`,
      `Лікар: ${b.doctor_name}`,
      `Код запису: ${b.code}`,
      `Телефон кабінету: +380 (98) 071 96 21`,
      prep ? `Підготовка: ${prep}` : "",
    ].filter(Boolean).join("\n");
    const qs = new URLSearchParams({
      action: "TEMPLATE",
      text: `ЕХО ПУЛЬС — ${b.service_name}`,
      dates: `${startStr}/${endStr}`,
      ctz: "Europe/Kyiv",
      location: "м. Івано-Франківськ, вул. Гетьмана Мазепи, 89",
      details,
    });
    return `https://calendar.google.com/calendar/render?${qs.toString()}`;
  }

  function downloadBookingIcs(b, prep) {
    const { startStr, endStr } = buildCalendarTimes(b.visit_date, b.visit_time, b.duration);
    const escIcs = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
    const desc = [
      `Послуга: ${b.service_name} (${b.price} грн)`,
      `Лікар: ${b.doctor_name}`,
      `Код запису: ${b.code}`,
      `Телефон: +380 (98) 071 96 21`,
      prep ? `Підготовка: ${prep}` : "",
    ].filter(Boolean).join("\n");

    const alarms = [
      "BEGIN:VALARM",
      "TRIGGER:-PT2H",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escIcs(`Нагадування: візит в ЕХО ПУЛЬС через 2 години (${b.visit_time})`)}`,
      "END:VALARM",
    ];
    if (b.service_id === "echo_tee") {
      alarms.push(
        "BEGIN:VALARM",
        "TRIGGER:-PT6H",
        "ACTION:DISPLAY",
        `DESCRIPTION:${escIcs("Підготовка до ЧСЕХО: не їсти за 6 год, не пити за 2 год до обстеження!")}`,
        "END:VALARM"
      );
    }

    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//EHO PULS//Booking//UK",
      "BEGIN:VEVENT",
      `UID:${b.code}@ehopuls.if.ua`,
      `DTSTART;TZID=Europe/Kyiv:${startStr}`,
      `DTEND;TZID=Europe/Kyiv:${endStr}`,
      `SUMMARY:${escIcs(`ЕХО ПУЛЬС — ${b.service_name}`)}`,
      `LOCATION:${escIcs("м. Івано-Франківськ, вул. Гетьмана Мазепи, 89")}`,
      `DESCRIPTION:${escIcs(desc)}`,
      ...alarms,
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    const blob = new Blob([lines], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ehopuls-${b.code}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function showBookingFormAgain() {
    document.getElementById("bookingForm").style.display = "block";
    document.getElementById("bookingConfirmation").style.display = "none";
  }

  async function handleBookingSubmit(e) {
    e.preventDefault();
    const errEl = document.getElementById("bookingError");
    errEl.style.display = "none";

    const patient_name = document.getElementById("patientName").value.trim();
    const phoneInput = document.getElementById("patientPhone");
    const phoneDigits = extractUaLocalDigits(phoneInput.value);
    const patient_phone = phoneDigits.length === 9 ? formatUaPhoneMask(phoneDigits) : "";
    const birth_date = document.getElementById("patientDob")?.value || "";
    const notes = document.getElementById("patientNotes").value.trim();

    if (!state.selectedTime) {
      errEl.textContent = "Оберіть вільний час прийому.";
      errEl.style.display = "block";
      return;
    }
    if (patient_name.length < 2) {
      errEl.textContent = "Вкажіть ім’я та прізвище.";
      errEl.style.display = "block";
      return;
    }
    if (phoneDigits.length < 9) {
      errEl.textContent = "Введіть повний номер телефону (9 цифр після +380).";
      errEl.style.display = "block";
      phoneInput.focus();
      return;
    }

    const btn = document.getElementById("submitBookingBtn");
    btn.disabled = true;
    btn.textContent = "Зберігаємо…";

    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patient_name,
          patient_phone,
          birth_date,
          service_id: state.selectedServiceId,
          visit_date: state.selectedDate,
          visit_time: state.selectedTime,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        errEl.textContent = data.error || "Помилка збереження. Спробуйте інший час.";
        errEl.style.display = "block";
        if (res.status === 409) loadSlots();
        return;
      }

      const b = data.booking;
      const gcalUrl = buildGoogleCalendarUrl(b, data.prep);
      const conf = document.getElementById("bookingConfirmation");
      conf.innerHTML = `
        <div class="confirm-badge">✓ Запис створено · ${escapeHtml(b.code)}</div>
        <h3 class="confirm-title">Ви записані в «ЕХО ПУЛЬС»</h3>
        <p style="color:var(--ink-soft);margin:0;">Обраний час зафіксовано в розкладі кабінету.</p>
        <div class="confirm-details">
          <div class="confirm-kv"><span>Дата та час</span><strong class="tabular">${escapeHtml(formatDateHuman(b.visit_date))} о ${escapeHtml(b.visit_time)}</strong></div>
          <div class="confirm-kv"><span>Лікар</span><strong>${escapeHtml(b.doctor_name)}</strong></div>
          <div class="confirm-kv"><span>Послуга</span><strong>${escapeHtml(b.service_name)}</strong></div>
          <div class="confirm-kv"><span>Вартість (оплата в кабінеті)</span><strong class="tabular">${formatPrice(b.price)}</strong></div>
        </div>
        ${data.prep ? `<div class="prep-alert" style="margin-top:0;margin-bottom:20px;"><strong>Підготовка:</strong> ${escapeHtml(data.prep)}</div>` : ""}
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
          <button type="button" class="btn btn--dark btn--sm" id="downloadIcsBtn">📅 Додати в календар (iPhone / Android)</button>
          <a href="${escapeHtml(gcalUrl)}" target="_blank" rel="noopener" class="btn btn--outline btn--sm">Google Календар ↗</a>
          <button type="button" class="btn btn--outline btn--sm" id="newBookingBtn">Ще один запис</button>
        </div>
      `;
      document.getElementById("bookingForm").style.display = "none";
      conf.style.display = "block";
      document.getElementById("downloadIcsBtn").addEventListener("click", () => downloadBookingIcs(b, data.prep));
      document.getElementById("newBookingBtn").addEventListener("click", () => {
        document.getElementById("patientNotes").value = "";
        showBookingFormAgain();
        loadSlots();
      });
    } catch (err) {
      errEl.textContent = "Помилка з’єднання. Зателефонуйте: +380 (98) 071 96 21.";
      errEl.style.display = "block";
    } finally {
      btn.disabled = false;
      btn.innerHTML = `Підтвердити запис <span aria-hidden="true">→</span>`;
    }
  }

  async function handleCallbackSubmit(e) {
    e.preventDefault();
    const resEl = document.getElementById("cbResult");
    const cbPhoneEl = document.getElementById("cbPhone");
    const cbDigits = extractUaLocalDigits(cbPhoneEl.value);
    const phone = cbDigits.length === 9 ? formatUaPhoneMask(cbDigits) : "";
    const name = document.getElementById("cbName").value.trim();
    const comment = document.getElementById("cbComment").value.trim();

    if (cbDigits.length < 9) {
      resEl.style.display = "block";
      resEl.innerHTML = `<div style="color:#f5b5be;font-size:0.84rem;">Введіть повний номер телефону (9 цифр після +380).</div>`;
      cbPhoneEl.focus();
      return;
    }

    const btn = document.getElementById("cbSubmitBtn");
    btn.disabled = true;
    btn.textContent = "Надсилаємо…";

    try {
      const res = await fetch("/api/callback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patient_name: name, patient_phone: phone, comment }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Помилка");

      document.getElementById("callbackForm").reset();
      cbPhoneEl.dataset.lastDigits = "";
      resEl.style.display = "block";
      resEl.innerHTML = `<div class="callback-ok">✓ Запит надіслано — ми перетелефонуємо вам найближчим часом.</div>`;
    } catch (err) {
      resEl.style.display = "block";
      resEl.innerHTML = `<div style="color:#f5b5be;font-size:0.84rem;">Не вдалося надіслати. Телефонуйте: 098 071 96 21.</div>`;
    } finally {
      btn.disabled = false;
      btn.textContent = "Замовити дзвінок";
    }
  }

  async function boot() {
    initNavigation();
    initReveal();
    try {
      const res = await fetch("/api/catalog");
      state.catalog = await res.json();
      renderClinicInfo();
      renderDoctors();
      renderServices();
      initBookingWidget();
    } catch (err) {
      console.error("Failed to load catalog:", err);
    }
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
