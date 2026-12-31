/* ==========================================================================
   ЕХО ПУЛЬС — Admin Panel Logic
   ========================================================================== */

(function () {
  const state = {
    token: localStorage.getItem("ehopuls_admin_token") || sessionStorage.getItem("ehopuls_admin_token") || "",
    catalog: null,
    date: new Date().toISOString().slice(0, 10),
    holterMode: "month",
    holterAnchor: new Date().toISOString().slice(0, 10),
    holterFrom: new Date().toISOString().slice(0, 7) + "-01",
    holterTo: new Date().toISOString().slice(0, 10),
    holterLabel: "",
    holterData: null,
    finMode: "month",
    finAnchor: new Date().toISOString().slice(0, 10),
    finFrom: new Date().toISOString().slice(0, 7) + "-01",
    finTo: new Date().toISOString().slice(0, 10),
    finLabel: "",
    finData: null,
    lastRefreshAt: Date.now(),
    range: "day",
    schedFrom: new Date().toISOString().slice(0, 7) + "-01",
    schedTo: new Date().toISOString().slice(0, 10),
    searchQuery: "",
    activeTab: "schedule",
    dashboard: null,
    rescheduleTarget: null,
    editServicesTarget: null,
    checkboxStatus: null,
    cbPayTarget: null,
    cbPayType: "",
    cbDoneReceipt: null,
    cbLastZReport: null,
    cbZReportsList: [],
  };

  function isHolterBooking(b) {
    return Boolean(b && (b.service_id === "holter_12" || String(b.service_name || "").includes("Холтер")));
  }

  const UA_WD = ["Нд", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
  const UA_MON = ["січ", "лют", "бер", "кві", "тра", "чер", "лип", "сер", "вер", "жов", "лис", "гру"];
  const UA_MON_FULL = ["Січень", "Лютий", "Березень", "Квітень", "Травень", "Червень", "Липень", "Серпень", "Вересень", "Жовтень", "Листопад", "Грудень"];

  const STATUS_LABELS = {
    new: "Новий",
    confirmed: "Підтверджено",
    completed: "Виконано",
    cancelled: "Скасовано",
    no_show: "Не прийшов",
  };

  function fmtMoney(n) {
    return Number(n || 0).toLocaleString("uk-UA") + " ₴";
  }

  function fmtDob(dobIso, age) {
    if (!dobIso || !/^\d{4}-\d{2}-\d{2}$/.test(dobIso)) return "";
    const [y, m, d] = dobIso.split("-");
    return `${d}.${m}.${y}${age !== null && age !== undefined ? ` · ${age} р.` : ""}`;
  }

  function esc(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function toast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("is-visible");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove("is-visible"), 3000);
  }

  async function api(url, opts = {}) {
    const headers = Object.assign({ "Content-Type": "application/json" }, opts.headers || {});
    if (state.token) headers["X-Admin-Token"] = state.token;
    const res = await fetch(url, { ...opts, headers });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && url !== "/api/admin/login") {
      logout();
      throw new Error("Сесія завершилась");
    }
    if (!res.ok) throw new Error(data.error || "Помилка запиту");
    return data;
  }

  function logout() {
    state.token = "";
    localStorage.removeItem("ehopuls_admin_token");
    sessionStorage.removeItem("ehopuls_admin_token");
    document.getElementById("appView").style.display = "none";
    document.getElementById("loginView").style.display = "flex";
  }

  async function enterApp() {
    document.getElementById("loginView").style.display = "none";
    document.getElementById("appView").style.display = "block";
    const today = todayIsoLocal();
    state.date = today;
    state.schedFrom = today.slice(0, 7) + "-01";
    state.schedTo = today;
    state.finAnchor = today;
    state.holterAnchor = today;
    document.getElementById("datePicker").value = state.date;
    document.getElementById("blockDate").value = state.date;
    const sf = document.getElementById("schedFrom");
    const st = document.getElementById("schedTo");
    if (sf) sf.value = state.schedFrom;
    if (st) st.value = state.schedTo;
    syncScheduleExportLabel();
    syncFinanceBounds();
    syncHolterBounds();

    if (!state.catalog) {
      state.catalog = await fetch("/api/catalog").then((r) => r.json());
      populateModalCatalog();
      populateContentEditor();
    }
    await loadDashboard();
    await loadHolter();
    await loadFinance();
    await loadSettings();
    loadCheckboxStatus();
  }

  /* ─── Checkbox ПРРО ─── */
  async function loadCheckboxStatus() {
    const bar = document.getElementById("checkboxBar");
    if (!bar) return;
    try {
      const st = await api("/api/admin/checkbox/status");
      state.checkboxStatus = st;
      if (!st || !st.enabled || !st.configured) {
        bar.style.display = "none";
        return;
      }
      bar.style.display = "flex";
      const pill = document.getElementById("cbModePill");
      const txt = document.getElementById("cbShiftText");
      const sums = document.getElementById("cbShiftSums");
      const openBtn = document.getElementById("cbOpenShiftBtn");
      const closeBtn = document.getElementById("cbCloseShiftBtn");
      const zBtn = document.getElementById("cbLastZReportBtn");

      bar.classList.toggle("is-test", Boolean(st.is_test));
      bar.classList.toggle("is-open", Boolean(st.shift && st.shift.status === "OPENED"));

      if (!st.connected) {
        pill.className = "cb-mode-pill";
        pill.textContent = "⚠️ Checkbox: помилка";
        txt.textContent = st.error || "Не вдалося підключитися до каси";
        sums.textContent = "";
        openBtn.style.display = "none";
        closeBtn.style.display = "none";
        if (zBtn) zBtn.style.display = "none";
        return;
      }

      if (zBtn) zBtn.style.display = "inline-flex";

      pill.className = `cb-mode-pill ${st.is_test ? "is-test" : "is-live"}`;
      pill.textContent = st.is_test
        ? `🟡 ТЕСТОВА КАСА (${st.fiscal_number || "TEST"})`
        : `🟢 КАСА ПРРО (ФН ${st.fiscal_number || ""})`;

      if (st.shift && st.shift.status === "OPENED") {
        txt.textContent = `Зміна №${st.shift.serial || ""} відкрита · ${st.cashier_name || "Касир"}`;
        const netCash = Math.max(0, (st.shift.cash_sales || 0) - (st.shift.cash_returns || 0));
        const netCard = Math.max(0, (st.shift.card_sales || 0) - (st.shift.card_returns || 0));
        sums.textContent = `Готівка: ${fmtMoney(netCash)} · Карта: ${fmtMoney(netCard)}`;
        openBtn.style.display = "none";
        closeBtn.style.display = "inline-flex";
      } else {
        txt.textContent = `Зміна закрита · ${st.cashier_name || "Касир"} (відкриється автоматично при першому чеку)`;
        sums.textContent = "";
        openBtn.style.display = "inline-flex";
        closeBtn.style.display = "none";
      }
    } catch (ex) {
      bar.style.display = "none";
    }
  }

  function buildReceiptPreviewLines(bk) {
    const svcs = state.catalog?.services || [];
    const totalUah = Math.max(0, Math.round(Number(bk.price || 0)));
    const parts = String(bk.service_name || "").split(" + ").map((x) => x.trim()).filter(Boolean);
    const matched = [];
    let sum = 0;
    for (let i = 0; i < parts.length; i++) {
      const found = svcs.find((s) => s.name === parts[i]) || (i === 0 ? svcs.find((s) => s.id === bk.service_id) : null);
      if (found && Number(found.price) > 0) {
        const pr = Math.round(Number(found.price));
        matched.push({ name: found.name, price: pr });
        sum += pr;
      }
    }
    if (matched.length && sum === totalUah) return matched;
    return [{ name: bk.service_name || "Медична послуга", price: totalUah }];
  }

  function openCheckboxPayModal(bk, payType) {
    state.cbPayTarget = bk;
    state.cbPayType = payType;
    const isTest = state.checkboxStatus ? Boolean(state.checkboxStatus.is_test) : true;
    const banner = document.getElementById("cbPayModeBanner");
    if (banner) {
      banner.className = `cb-pay-banner ${isTest ? "is-test" : "is-live"}`;
      banner.textContent = isTest
        ? "🟡 ТЕСТОВИЙ РЕЖИМ — тестовий чек (у реальну податкову ДПС не передається)"
        : "🟢 Каса ПРРО — фіскальний чек буде офіційно зареєстровано в ДПС";
    }
    document.getElementById("cbPayPatient").textContent = `${bk.patient_name} · ${bk.visit_date} о ${bk.visit_time}`;
    const lines = buildReceiptPreviewLines(bk);
    document.getElementById("cbPayItems").innerHTML = lines
      .map((it) => `<div class="cb-pay-item-row"><span>${esc(it.name)}</span><strong class="tabular">${fmtMoney(it.price)}</strong></div>`)
      .join("");
    document.getElementById("cbPayMethodLabel").textContent =
      payType === "card" ? "Спосіб оплати: 💳 Картка (термінал)" : "Спосіб оплати: 💵 Готівка";
    document.getElementById("cbPayTotal").textContent = fmtMoney(bk.price);
    const err = document.getElementById("cbPayError");
    err.style.display = "none";
    const subBtn = document.getElementById("cbPaySubmitBtn");
    subBtn.disabled = false;
    subBtn.textContent = "🧾 Підтвердити і видати чек";
    document.getElementById("checkboxPayModal").classList.add("is-open");
  }

  function closeCheckboxPayModal() {
    document.getElementById("checkboxPayModal").classList.remove("is-open");
    state.cbPayTarget = null;
    state.cbPayType = "";
  }

  function openCheckboxDoneModal(rec) {
    state.cbDoneReceipt = rec;
    const payLbl = rec.payment_status === "card" ? "💳 Картка" : "💵 Готівка";
    const modeLbl = rec.is_test ? "🟡 ТЕСТОВИЙ ЧЕК" : "🟢 ФІСКАЛЬНИЙ ЧЕК ДПС";
    document.getElementById("cbDoneInfo").innerHTML =
      `<strong>${modeLbl}</strong><br>` +
      `Фіскальний код: <strong class="tabular">${esc(rec.fiscal_code || rec.receipt_id)}</strong><br>` +
      `Сума: <strong class="tabular">${fmtMoney(rec.amount)}</strong> · ${payLbl}`;
    const openLink = document.getElementById("cbDoneOpenLink");
    if (openLink) openLink.href = rec.url || `https://check.checkbox.ua/${rec.receipt_id}`;
    document.getElementById("checkboxDoneModal").classList.add("is-open");
  }

  function closeCheckboxDoneModal() {
    document.getElementById("checkboxDoneModal").classList.remove("is-open");
    state.cbDoneReceipt = null;
  }

  function renderSelectedZReport(zr, dateLabel) {
    state.cbLastZReport = zr || null;
    const titleEl = document.getElementById("cbZTitle");
    const sumEl = document.getElementById("cbZSummary");
    const txtEl = document.getElementById("cbZText");
    const prBtn = document.getElementById("cbZPrintBtn");

    if (!zr) {
      titleEl.textContent = `📄 Z-звіт за ${dateLabel || ""}`;
      sumEl.innerHTML = `<span style="color:var(--ink-muted);">За <strong>${esc(dateLabel || "обрану дату")}</strong> закритих змін (Z-звітів) не знайдено. Оберіть іншу дату вище.</span>`;
      txtEl.textContent = "";
      txtEl.style.display = "none";
      if (prBtn) prBtn.disabled = true;
      return;
    }

    titleEl.textContent = zr.is_test
      ? `📄 Тестовий Z-звіт №${zr.serial || ""}`
      : `📄 Z-звіт №${zr.serial || ""}`;
    const netCash = Math.max(0, (zr.cash_sales || 0) - (zr.cash_returns || 0));
    const netCard = Math.max(0, (zr.card_sales || 0) - (zr.card_returns || 0));
    sumEl.innerHTML =
      `Дата: <strong class="tabular">${esc(zr.date || dateLabel || "")}</strong> · ` +
      `Фіскальний код: <strong class="tabular">${esc(zr.fiscal_code || "—")}</strong> · ` +
      `Чеків: <strong>${zr.sell_count || 0}</strong>${zr.return_count ? ` · Повернень: <strong>${zr.return_count}</strong>` : ""}<br>` +
      `💵 Готівка: <strong class="tabular">${fmtMoney(netCash)}</strong> · 💳 Карта: <strong class="tabular">${fmtMoney(netCard)}</strong> · ` +
      `Разом: <strong class="tabular">${fmtMoney(netCash + netCard)}</strong>`;
    txtEl.textContent = zr.text || "Текст Z-звіту недоступний";
    txtEl.style.display = "block";
    if (prBtn) prBtn.disabled = !zr.text;
  }

  function openZReportModal(zr, list = null, dateStr = "") {
    const items = Array.isArray(list) ? list : (zr ? [zr] : []);
    state.cbZReportsList = items;
    const targetDate = dateStr || zr?.date || state.date || todayIsoLocal();
    const dateInp = document.getElementById("cbZDate");
    if (dateInp) dateInp.value = targetDate;

    const sel = document.getElementById("cbZShiftSelect");
    if (sel) {
      if (items.length > 1) {
        sel.style.display = "block";
        sel.innerHTML = items
          .map((item, idx) => `<option value="${idx}">Z-звіт №${item.serial || idx + 1} (${item.fiscal_code || ""})</option>`)
          .join("");
      } else {
        sel.style.display = "none";
        sel.innerHTML = "";
      }
    }
    renderSelectedZReport(items[0] || zr || null, targetDate);
    document.getElementById("checkboxZReportModal").classList.add("is-open");
  }

  async function loadZReportForDate(dateIso) {
    const d = dateIso || document.getElementById("cbZDate")?.value || todayIsoLocal();
    const sumEl = document.getElementById("cbZSummary");
    const txtEl = document.getElementById("cbZText");
    const prBtn = document.getElementById("cbZPrintBtn");
    if (sumEl) sumEl.textContent = `Шукаємо Z-звіт за ${d}…`;
    if (txtEl) txtEl.style.display = "none";
    if (prBtn) prBtn.disabled = true;
    try {
      const res = await api(`/api/admin/checkbox/zreport?date=${encodeURIComponent(d)}`);
      openZReportModal(res.z_report, res.z_reports || [], res.date || d);
    } catch (ex) {
      if (sumEl) sumEl.textContent = "Помилка завантаження Z-звіту: " + ex.message;
    }
  }

  function closeZReportModal() {
    document.getElementById("checkboxZReportModal").classList.remove("is-open");
  }

  function printZReportText(zr) {
    if (!zr || !zr.text) return;
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Z-звіт №${zr.serial || ""}</title>` +
      `<style>body{margin:8px;font-family:monospace;font-size:12px;white-space:pre;}@media print{body{margin:0;}}</style>` +
      `</head><body>${esc(zr.text)}</body></html>`;
    const win = window.open("", "_blank", "width=380,height=640");
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(() => { try { win.print(); } catch {} }, 350);
    }
  }

  async function printCheckboxReceipt(receiptId) {
    if (!receiptId) return;
    try {
      toast("Завантажуємо чек для друку…");
      const res = await fetch(`/api/admin/checkbox/receipt/${encodeURIComponent(receiptId)}/html`, {
        headers: { "X-Admin-Token": state.token },
      });
      if (!res.ok) throw new Error("Не вдалося завантажити чек");
      const html = await res.text();
      const win = window.open("", "_blank", "width=420,height=680");
      if (win) {
        win.document.open();
        win.document.write(html);
        win.document.close();
        win.focus();
        setTimeout(() => { try { win.print(); } catch {} }, 450);
      } else {
        window.open(`https://check.checkbox.ua/${encodeURIComponent(receiptId)}`, "_blank", "noopener");
      }
    } catch (ex) {
      toast("Помилка друку: " + ex.message);
    }
  }

  function fmtLocalDate(dt) {
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  }

  function computePeriodBounds(mode, anchorIso) {
    const clean = /^\d{4}-\d{2}-\d{2}$/.test(String(anchorIso || "")) ? anchorIso : todayIsoLocal();
    const [y, m, d] = clean.split("-").map(Number);
    const shortFmt = (iso) => `${Number(iso.slice(8, 10))} ${UA_MON[Number(iso.slice(5, 7)) - 1]}`;

    if (mode === "day") {
      return { from: clean, to: clean, label: `${d} ${UA_MON[m - 1]} ${y}` };
    }
    if (mode === "week") {
      const dt = new Date(y, m - 1, d);
      const dow = dt.getDay();
      const diffMon = dow === 0 ? -6 : 1 - dow;
      const mon = new Date(y, m - 1, d + diffMon);
      const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
      const from = fmtLocalDate(mon);
      const to = fmtLocalDate(sun);
      return { from, to, label: `${shortFmt(from)} — ${shortFmt(to)} ${sun.getFullYear()}` };
    }
    if (mode === "year") {
      return { from: `${y}-01-01`, to: `${y}-12-31`, label: `${y} рік` };
    }
    // default: month
    const lastDay = new Date(y, m, 0).getDate();
    const mp = `${y}-${String(m).padStart(2, "0")}`;
    return {
      from: `${mp}-01`,
      to: `${mp}-${String(lastDay).padStart(2, "0")}`,
      label: `${UA_MON_FULL[m - 1]} ${y}`,
    };
  }

  function shiftIsoByMode(anchorIso, mode, dir) {
    const [y, m, d] = anchorIso.split("-").map(Number);
    if (mode === "day") return fmtLocalDate(new Date(y, m - 1, d + dir));
    if (mode === "week") return fmtLocalDate(new Date(y, m - 1, d + dir * 7));
    if (mode === "year") {
      const targetLast = new Date(y + dir, m, 0).getDate();
      return fmtLocalDate(new Date(y + dir, m - 1, Math.min(d, targetLast)));
    }
    const targetLast = new Date(y, m - 1 + dir + 1, 0).getDate();
    return fmtLocalDate(new Date(y, m - 1 + dir, Math.min(d, targetLast)));
  }

  function syncFinanceBounds() {
    if (state.finMode !== "custom") {
      const b = computePeriodBounds(state.finMode, state.finAnchor);
      state.finFrom = b.from;
      state.finTo = b.to;
      state.finLabel = b.label;
    } else {
      state.finLabel = `${state.finFrom} — ${state.finTo}`;
    }
    const fEl = document.getElementById("finFrom");
    const tEl = document.getElementById("finTo");
    const lbl = document.getElementById("finPeriodLabel");
    const nav = document.getElementById("finPeriodNav");
    const cust = document.getElementById("finCustomRange");
    if (fEl) fEl.value = state.finFrom;
    if (tEl) tEl.value = state.finTo;
    if (lbl) lbl.textContent = state.finLabel;
    if (nav) nav.style.display = state.finMode === "custom" ? "none" : "inline-flex";
    if (cust) cust.style.display = state.finMode === "custom" ? "flex" : "none";
    document.querySelectorAll(".js-fin-mode").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.mode === state.finMode);
    });
    const finExpBtn = document.getElementById("exportFinanceCsvBtn");
    if (finExpBtn) {
      const mMap = { day: "День", week: "Тиждень", month: "Місяць", year: "Рік", custom: "Період" };
      finExpBtn.textContent = `📥 Excel · ${mMap[state.finMode] || "Період"}`;
    }
  }

  function syncScheduleExportLabel() {
    const expBtn = document.getElementById("exportCsvBtn");
    const custWrap = document.getElementById("schedCustomRange");
    if (custWrap) custWrap.style.display = state.range === "custom" ? "flex" : "none";
    if (expBtn) {
      const rMap = { day: "День", week: "Тиждень", month: "Місяць", year: "Рік", custom: "Період", unpaid: "Місяць", all: "Місяць" };
      expBtn.textContent = `📥 Excel · ${rMap[state.range] || "Місяць"}`;
    }
  }

  function syncHolterBounds() {
    if (state.holterMode !== "custom") {
      const b = computePeriodBounds(state.holterMode, state.holterAnchor);
      state.holterFrom = b.from;
      state.holterTo = b.to;
      state.holterLabel = b.label;
    } else {
      state.holterLabel = `${state.holterFrom} — ${state.holterTo}`;
    }
    const fEl = document.getElementById("holterFrom");
    const tEl = document.getElementById("holterTo");
    const lbl = document.getElementById("holterPeriodLabel");
    const nav = document.getElementById("holterPeriodNav");
    const cust = document.getElementById("holterCustomRange");
    const cntLbl = document.getElementById("hkCountLabel");
    if (fEl) fEl.value = state.holterFrom;
    if (tEl) tEl.value = state.holterTo;
    if (lbl) lbl.textContent = state.holterLabel;
    if (nav) nav.style.display = state.holterMode === "custom" ? "none" : "inline-flex";
    if (cust) cust.style.display = state.holterMode === "custom" ? "flex" : "none";
    if (cntLbl) {
      cntLbl.textContent =
        state.holterMode === "week" ? "Холтерів за тиждень" :
        state.holterMode === "month" ? "Холтерів за місяць" :
        state.holterMode === "year" ? "Холтерів за рік" : "Холтерів за період";
    }
    document.querySelectorAll(".js-hk-mode").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.mode === state.holterMode);
    });
    const hkExpBtn = document.getElementById("exportHolterCsvBtn");
    if (hkExpBtn) {
      const mMap = { week: "Тиждень", month: "Місяць", year: "Рік", custom: "Період" };
      hkExpBtn.textContent = `📥 Excel · ${mMap[state.holterMode] || "Період"}`;
    }
  }

  async function loadFinance() {
    try {
      const qs = new URLSearchParams({ from: state.finFrom, to: state.finTo });
      const data = await api(`/api/admin/finance?${qs}`);
      state.finData = data;
      const s = data.summary || {};
      document.getElementById("finPaid").textContent = fmtMoney(s.paid_total);
      document.getElementById("finSplit").textContent = `Готівка: ${fmtMoney(s.cash)} · Карта: ${fmtMoney(s.card)}`;
      document.getElementById("finUnpaid").textContent = `Очікується (неопл.): ${fmtMoney(s.unpaid_expected)}`;
      document.getElementById("finSkakun").textContent = fmtMoney(s.skakun_total);
      document.getElementById("finSkakunSplit").textContent = `Холтерів: ${s.holter_count || 0} · До виплати: ${fmtMoney(s.skakun_unpaid)}`;
      document.getElementById("finNet").textContent = fmtMoney(s.net_total);
      document.getElementById("finCount").textContent = s.count || 0;
      document.getElementById("finSource").textContent = `Сайт: ${s.website_count || 0} · Дзвінки: ${s.phone_count || 0}`;

      const byDateWrap = document.getElementById("finByDateWrap");
      const days = data.by_date || [];
      if (!days.length) {
        byDateWrap.innerHTML = `<p style="font-size:0.84rem;color:var(--ink-muted);">За обраний період записів немає.</p>`;
      } else {
        byDateWrap.innerHTML = `
          <div class="fin-table-wrap">
            <table class="fin-table">
              <thead>
                <tr>
                  <th>Дата</th>
                  <th class="num">Візитів</th>
                  <th class="num">Готівка</th>
                  <th class="num">Карта</th>
                  <th class="num">Скакуну</th>
                  <th class="num">Чистими</th>
                </tr>
              </thead>
              <tbody>
                ${days
                  .map(
                    (d) => `
                  <tr>
                    <td class="tabular"><button type="button" class="fin-date-link js-fin-open-day" data-date="${esc(d.date)}" title="Відкрити цей день у Розкладі">${esc(d.date)}</button></td>
                    <td class="num">${d.count}</td>
                    <td class="num">${fmtMoney(d.cash)}</td>
                    <td class="num">${fmtMoney(d.card)}</td>
                    <td class="num" style="color:${d.skakun_fee ? "var(--pulse)" : "var(--ink-muted)"};">${d.skakun_fee ? "−" + fmtMoney(d.skakun_fee) : "—"}</td>
                    <td class="num" style="font-weight:700;color:var(--ok);">${fmtMoney(d.net)}</td>
                  </tr>
                `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        `;
        byDateWrap.querySelectorAll(".js-fin-open-day").forEach((btn) => {
          btn.addEventListener("click", () => {
            state.date = btn.dataset.date;
            state.range = "day";
            document.getElementById("datePicker").value = state.date;
            document.querySelectorAll("#tab-schedule .seg-btn[data-range]").forEach((b) => b.classList.toggle("is-active", b.dataset.range === "day"));
            document.querySelector('.tab-btn[data-tab="schedule"]')?.click();
            loadDashboard();
          });
        });
      }

      const bySvcWrap = document.getElementById("finByServiceWrap");
      const svcs = data.by_service || [];
      if (!svcs.length) {
        bySvcWrap.innerHTML = `<p style="font-size:0.84rem;color:var(--ink-muted);">Даних по послугах немає.</p>`;
      } else {
        bySvcWrap.innerHTML = `
          <div class="fin-table-wrap">
            <table class="fin-table">
              <thead>
                <tr>
                  <th>Послуга</th>
                  <th class="num">К-сть</th>
                  <th class="num">Оплачено</th>
                </tr>
              </thead>
              <tbody>
                ${svcs
                  .map(
                    (sv) => `
                  <tr>
                    <td>${esc(sv.service_name)}</td>
                    <td class="num">${sv.count}</td>
                    <td class="num"><strong>${fmtMoney(sv.paid_total)}</strong>${sv.unpaid_total ? `<div style="font-size:0.72rem;color:var(--warn);">+${fmtMoney(sv.unpaid_total)} очік.</div>` : ""}</td>
                  </tr>
                `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        `;
      }
    } catch (ex) {
      console.error("Finance load error:", ex);
    }
  }

  function calcExcelRowHeight(texts, widths, minH = 24) {
    let maxLines = 1;
    for (let i = 0; i < texts.length; i++) {
      const s = String(texts[i] || "");
      if (!s) continue;
      const w = Math.max(8, (widths[i] || 14) - 2);
      const parts = s.split(/\r?\n/);
      let lines = 0;
      for (const p of parts) lines += Math.max(1, Math.ceil(p.length / w));
      if (lines > maxLines) maxLines = lines;
    }
    return Math.max(minH, maxLines * 17 + 8);
  }

  function buildBookingsSheet(sheetName, title, subtitle, rows, summaryRows) {
    const X = window.EhoXlsx;
    const S = X.S;
    const payLabels = { unpaid: "Не закрито", cash: "Готівка", card: "Карта" };
    const headers = [
      "Код", "Дата", "Час", "Трив.", "ПІБ пацієнта", "Дата народження",
      "Телефон", "Послуга", "Джерело", "Статус", "Оплата", "Сума", "Скакун О. З. (Холтер)", "Примітка",
    ];
    const cols = [13, 13, 8, 9, 34, 19, 18, 42, 11, 15, 14, 15, 20, 34];
    const banner = X.makeBanner(title, subtitle, headers.length);
    const outRows = [
      ...banner.rows,
      { h: 28, cells: headers.map((h) => ({ v: h, s: S.HEADER })) },
    ];
    const merges = [...banner.merges];

    rows.forEach((b, idx) => {
      const z = idx % 2 === 1;
      const tL = z ? S.TEXT_Z : S.TEXT;
      const tC = z ? S.CENTER_Z : S.CENTER;
      const tM = z ? S.MONEY_Z : S.MONEY;
      const isCanc = b.status === "cancelled" || b.status === "no_show";
      const stStyle = isCanc ? S.DANGER : (b.status === "completed" || b.status === "confirmed" ? S.OK : tC);
      const payStyle = isCanc
        ? S.DANGER
        : b.payment_status === "cash" || b.payment_status === "card"
        ? S.OK
        : S.WARN;

      let skakunCell = { v: "—", s: tC };
      if (isHolterBooking(b) && !isCanc) {
        const feeNum = Number(b.skakun_fee || 0);
        skakunCell = feeNum > 0
          ? { v: feeNum, s: S.MONEY_DANGER }
          : { v: "Не вказано", s: S.WARN };
      }

      const rowH = calcExcelRowHeight(
        [b.code, b.visit_date, b.visit_time, "", b.patient_name, "", b.patient_phone, b.service_name, "", "", "", "", "", b.notes],
        cols,
        24
      );

      outRows.push({
        h: rowH,
        cells: [
          { v: b.code || "", s: tC },
          { v: b.visit_date || "", s: tC },
          { v: b.visit_time || "", s: tC },
          { v: `${b.duration || 30} хв`, s: tC },
          { v: b.patient_name || "", s: tL },
          { v: fmtDob(b.birth_date, b.age), s: tC },
          { v: b.patient_phone || "", s: tC },
          { v: b.service_name || "", s: tL },
          { v: b.source === "phone" ? "Телефон" : "Сайт", s: tC },
          { v: STATUS_LABELS[b.status] || b.status || "", s: stStyle },
          { v: isCanc ? "—" : (payLabels[b.payment_status] || b.payment_status || ""), s: payStyle },
          { v: Number(b.paid_amount || 0), s: tM },
          skakunCell,
          { v: b.notes || "", s: tL },
        ],
      });
    });

    if (!rows.length) {
      const rIdx = outRows.length + 1;
      const emptyCells = [{ v: "За обраний період записів немає", s: S.CENTER }];
      for (let i = 1; i < headers.length; i++) emptyCells.push({ v: "", s: S.CENTER });
      outRows.push({ h: 24, cells: emptyCells });
      merges.push(`A${rIdx}:${X.colLetter(headers.length)}${rIdx}`);
    }

    const lastDataRow = Math.max(4, outRows.length);

    if (summaryRows && summaryRows.length) {
      outRows.push({ h: 10, cells: [] });
      for (const sr of summaryRows) {
        const rIdx = outRows.length + 1;
        const lblS = sr.net ? S.NET_LBL : S.TOTAL_LBL;
        const valS = sr.isCount ? S.TOTAL_INT : (sr.net ? S.NET_MONEY : S.TOTAL_MONEY);
        const noteS = sr.net ? S.NET_LBL : S.TOTAL_LBL;
        const rowCells = [];
        for (let i = 0; i < 8; i++) rowCells.push({ v: "", s: 0 });
        rowCells.push({ v: sr.label, s: lblS }, { v: "", s: lblS }, { v: "", s: lblS });
        rowCells.push({ v: Number(sr.amount || 0), s: valS });
        rowCells.push({ v: sr.note || "", s: noteS }, { v: "", s: noteS });
        outRows.push({ h: 24, cells: rowCells });
        merges.push(`I${rIdx}:K${rIdx}`, `M${rIdx}:N${rIdx}`);
      }
    }

    return {
      name: sheetName,
      cols,
      rows: outRows,
      merges,
      freezeRow: 4,
      autoFilter: `A4:${X.colLetter(headers.length)}${lastDataRow}`,
    };
  }

  function exportFinanceCsv() {
    const data = state.finData;
    if (!data) return toast("Спочатку завантажте дані за період");
    const X = window.EhoXlsx;
    const S = X.S;
    const rows = data.bookings || [];
    const days = [...(data.by_date || [])].sort((a, b) => a.date.localeCompare(b.date));
    const svcs = data.by_service || [];
    const s = data.summary || {};
    const exportedAt = new Date().toLocaleString("uk-UA");
    const sub = `Період: ${data.from} — ${data.to} · Сформовано: ${exportedAt}`;

    // Аркуш 1: Зведення та послуги
    const b1 = X.makeBanner("ЕХО ПУЛЬС — ФІНАНСОВИЙ ЗВІТ ЗА ПЕРІОД", sub, 4);
    const sh1Rows = [
      ...b1.rows,
      { h: 26, cells: ["Показник", "Значення", "Коментар", ""].map((v, i) => ({ v, s: S.HEADER })) },
      { h: 22, cells: [{ v: "Активних візитів", s: S.TEXT }, { v: Number(s.count || 0), s: S.INT }, { v: `Сайт: ${s.website_count || 0} · Телефон: ${s.phone_count || 0}`, s: S.TEXT }, { v: "", s: S.TEXT }] },
      { h: 22, cells: [{ v: "Готівка", s: S.TEXT_Z }, { v: Number(s.cash || 0), s: S.MONEY_Z }, { v: "Оплачено готівкою", s: S.TEXT_Z }, { v: "", s: S.TEXT_Z }] },
      { h: 22, cells: [{ v: "Карта / термінал", s: S.TEXT }, { v: Number(s.card || 0), s: S.MONEY }, { v: "Оплачено картою", s: S.TEXT }, { v: "", s: S.TEXT }] },
      { h: 24, cells: [{ v: "РАЗОМ КАСА (ВИРУЧКА)", s: S.TOTAL_LBL }, { v: Number(s.paid_total || 0), s: S.TOTAL_MONEY }, { v: s.unpaid_expected ? `Очікується (не закрито): ${s.unpaid_expected} грн` : "Усі візити закриті", s: S.TOTAL_LBL }, { v: "", s: S.TOTAL_LBL }] },
      { h: 22, cells: [{ v: "Розшифровка Холтерів (Скакун О. З.)", s: S.TEXT }, { v: Number(s.skakun_total || 0), s: S.MONEY_DANGER }, { v: `Холтерів: ${s.holter_count || 0} · До виплати: ${s.skakun_unpaid || 0} грн`, s: S.TEXT }, { v: "", s: S.TEXT }] },
      { h: 25, cells: [{ v: "ЧИСТИЙ ЗАЛИШОК КАБІНЕТУ", s: S.NET_LBL }, { v: Number(s.net_total || 0), s: S.NET_MONEY }, { v: "Виручка мінус виплати за Холтери", s: S.NET_LBL }, { v: "", s: S.NET_LBL }] },
      { h: 12, cells: [] },
    ];
    const sh1Merges = [...b1.merges, "C4:D4", "C5:D5", "C6:D6", "C7:D7", "C8:D8", "C9:D9", "C10:D10"];
    const svcSecRow = sh1Rows.length + 1;
    sh1Rows.push({ h: 24, cells: [{ v: "РОЗБИВКА ПО ПОСЛУГАХ", s: S.SECTION }, { v: "", s: S.SECTION }, { v: "", s: S.SECTION }, { v: "", s: S.SECTION }] });
    sh1Merges.push(`A${svcSecRow}:D${svcSecRow}`);
    sh1Rows.push({ h: 26, cells: ["Послуга", "Кількість", "Оплачено", "Очікується"].map((v) => ({ v, s: S.HEADER })) });
    let svCount = 0, svPaid = 0, svUnp = 0;
    svcs.forEach((sv, idx) => {
      const z = idx % 2 === 1;
      svCount += Number(sv.count || 0);
      svPaid += Number(sv.paid_total || 0);
      svUnp += Number(sv.unpaid_total || 0);
      sh1Rows.push({
        h: 21,
        cells: [
          { v: sv.service_name || "", s: z ? S.TEXT_Z : S.TEXT },
          { v: Number(sv.count || 0), s: z ? S.INT_Z : S.INT },
          { v: Number(sv.paid_total || 0), s: z ? S.MONEY_Z : S.MONEY },
          { v: Number(sv.unpaid_total || 0), s: z ? S.MONEY_Z : S.MONEY },
        ],
      });
    });
    sh1Rows.push({
      h: 24,
      cells: [
        { v: "РАЗОМ ПО ПОСЛУГАХ", s: S.TOTAL_LBL },
        { v: svCount, s: S.TOTAL_INT },
        { v: svPaid, s: S.TOTAL_MONEY },
        { v: svUnp, s: S.TOTAL_MONEY },
      ],
    });

    // Аркуш 2: Каса по днях
    const dHeaders = ["Дата", "День", "Візитів", "Готівка", "Карта", "Разом каса", "Скакуну", "Чистими", "Не закрито"];
    const b2 = X.makeBanner("ЕХО ПУЛЬС — КАСА ПО ДНЯХ", sub, dHeaders.length);
    const sh2Rows = [
      ...b2.rows,
      { h: 26, cells: dHeaders.map((h) => ({ v: h, s: S.HEADER })) },
    ];
    let dCnt = 0, dCash = 0, dCard = 0, dPaid = 0, dSk = 0, dNet = 0, dUnp = 0;
    days.forEach((d, idx) => {
      const z = idx % 2 === 1;
      const dtObj = new Date(`${d.date}T12:00:00Z`);
      const wdName = Number.isNaN(dtObj.getTime()) ? "" : UA_WD[dtObj.getUTCDay()];
      dCnt += Number(d.count || 0);
      dCash += Number(d.cash || 0);
      dCard += Number(d.card || 0);
      dPaid += Number(d.paid_total || 0);
      dSk += Number(d.skakun_fee || 0);
      dNet += Number(d.net || 0);
      dUnp += Number(d.unpaid || 0);
      sh2Rows.push({
        h: 21,
        cells: [
          { v: d.date, s: z ? S.CENTER_Z : S.CENTER },
          { v: wdName, s: z ? S.CENTER_Z : S.CENTER },
          { v: Number(d.count || 0), s: z ? S.INT_Z : S.INT },
          { v: Number(d.cash || 0), s: z ? S.MONEY_Z : S.MONEY },
          { v: Number(d.card || 0), s: z ? S.MONEY_Z : S.MONEY },
          { v: Number(d.paid_total || 0), s: z ? S.MONEY_Z : S.MONEY },
          { v: Number(d.skakun_fee || 0), s: d.skakun_fee ? S.MONEY_DANGER : (z ? S.MONEY_Z : S.MONEY) },
          { v: Number(d.net || 0), s: S.MONEY_OK },
          { v: Number(d.unpaid || 0), s: d.unpaid ? S.WARN : (z ? S.MONEY_Z : S.MONEY) },
        ],
      });
    });
    const dLastRow = Math.max(4, sh2Rows.length);
    sh2Rows.push({
      h: 25,
      cells: [
        { v: "РАЗОМ", s: S.TOTAL_LBL },
        { v: `${days.length} дн.`, s: S.TOTAL_INT },
        { v: dCnt, s: S.TOTAL_INT },
        { v: dCash, s: S.TOTAL_MONEY },
        { v: dCard, s: S.TOTAL_MONEY },
        { v: dPaid, s: S.TOTAL_MONEY },
        { v: dSk, s: S.TOTAL_MONEY },
        { v: dNet, s: S.NET_MONEY },
        { v: dUnp, s: S.TOTAL_MONEY },
      ],
    });

    // Аркуш 3: Детальний реєстр усіх записів
    const sh3 = buildBookingsSheet(
      "Детально (записи)",
      "ЕХО ПУЛЬС — ДЕТАЛЬНИЙ РЕЄСТР ЗАПИСІВ",
      sub,
      rows,
      [
        { label: "Готівка", amount: s.cash || 0 },
        { label: "Карта / термінал", amount: s.card || 0 },
        { label: "РАЗОМ ВИРУЧКА", amount: s.paid_total || 0 },
        { label: "Холтери (Скакун О. З.)", amount: s.skakun_total || 0, note: `До виплати: ${s.skakun_unpaid || 0} грн` },
        { label: "ЧИСТИЙ ЗАЛИШОК", amount: s.net_total || 0, net: true },
      ]
    );

    X.downloadXlsx(`ehopuls-fin-${data.from}_${data.to}.xlsx`, [
      { name: "Зведення та послуги", cols: [40, 18, 22, 18], rows: sh1Rows, merges: sh1Merges, freezeRow: 4 },
      { name: "Каса по днях", cols: [14, 9, 11, 16, 16, 17, 16, 17, 16], rows: sh2Rows, merges: b2.merges, freezeRow: 4, autoFilter: `A4:I${dLastRow}` },
      sh3,
    ]);
    toast(`Excel-звіт за ${data.from} — ${data.to} завантажено!`);
  }

  async function loadHolter() {
    try {
      const qs = new URLSearchParams({ from: state.holterFrom, to: state.holterTo });
      const data = await api(`/api/admin/holter?${qs}`);
      state.holterData = data;
      const s = data.summary || { count: 0, clinic_total: 0, total_fee: 0, paid_fee: 0, unpaid_fee: 0 };
      document.getElementById("hkCount").textContent = s.count;
      document.getElementById("hkUnpaid").textContent = fmtMoney(s.unpaid_fee);
      document.getElementById("hkPaid").textContent = fmtMoney(s.paid_fee);
      document.getElementById("hkTotal").textContent = fmtMoney(s.total_fee);
      document.getElementById("hkClinicSum").textContent = `Із загальної каси Холтерів: ${fmtMoney(s.clinic_total)}`;
      renderHolterList();
    } catch (ex) {
      console.error("Holter load error:", ex);
    }
  }

  function renderHolterList() {
    const wrap = document.getElementById("holterList");
    const items = state.holterData?.items || [];
    if (!items.length) {
      wrap.innerHTML = `<div class="empty-state">За період <strong>${esc(state.holterLabel || `${state.holterFrom} — ${state.holterTo}`)}</strong> записів на Холтер ЕКГ поки немає.<br /><span style="font-size:0.84rem;">Усі записи на послугу «Холтерівське моніторування ЕКГ» автоматично з’являються тут, або додайте вручну кнопкою вище.</span></div>`;
      return;
    }

    wrap.innerHTML = items
      .map(
        (item) => `
        <article class="holter-card ${item.paid ? "is-paid" : ""}" data-key="${esc(item.key)}">
          <div>
            <div class="appt-time tabular" style="font-size:1.35rem;">${esc(item.visit_date)}</div>
            <div class="appt-date tabular">${item.visit_time ? esc(item.visit_time) + " · " : ""}${esc(item.code)}</div>
          </div>

          <div>
            <div class="appt-patient" style="margin-top:0;">
              ${esc(item.patient_name)}
              ${!(Number(item.fee) > 0) ? `<span class="pill pill--unpaid" style="margin-left:6px;">⚠️ Не вказано суму</span>` : ""}
            </div>
            <div style="font-size:0.82rem;color:var(--ink-soft);margin-top:2px;">
              Ціна Холтера: <strong class="tabular">${fmtMoney(item.total_price)}</strong>
              ${item.patient_phone ? ` · <span class="tabular">${esc(item.patient_phone)}</span>` : ""}
            </div>
          </div>

          <div class="holter-fee-box">
            <label style="font-size:0.74rem;color:var(--ink-muted);font-weight:600;">Скакуну (грн):</label>
            <input type="number" class="holter-fee-input tabular js-hk-fee" value="${item.fee || ""}" placeholder="800" min="0" step="50" />
            <button type="button" class="fee-chip js-hk-preset" data-val="700">700</button>
            <button type="button" class="fee-chip js-hk-preset" data-val="800">800</button>
            <button type="button" class="fee-chip js-hk-preset" data-val="900">900</button>
            <input type="text" class="holter-note-input js-hk-note" value="${esc(item.note)}" placeholder="1 доба / 2 доби…" />
            <button type="button" class="btn btn--outline btn--sm js-hk-save">Зберегти</button>
          </div>

          <div style="display:flex;gap:6px;align-items:center;">
            <button type="button" class="btn btn--sm js-hk-toggle ${item.paid ? "btn--primary" : "btn--outline"}" style="${item.paid ? "background:var(--ok);" : ""}">
              ${item.paid ? "✓ Виплачено" : "До виплати"}
            </button>
            ${
              item.kind === "manual"
                ? `<button type="button" class="btn btn--danger btn--sm js-hk-del" data-mid="${esc(item.manual_id)}" title="Видалити">✕</button>`
                : ""
            }
          </div>
        </article>
      `
      )
      .join("");

    wrap.querySelectorAll(".holter-card").forEach((card) => {
      const key = card.dataset.key;
      const item = items.find((x) => x.key === key);
      if (!item) return;

      const saveRow = async (overridePaid) => {
        const feeVal = Number(card.querySelector(".js-hk-fee").value || 0);
        const noteVal = card.querySelector(".js-hk-note").value.trim();
        const paidVal = overridePaid !== undefined ? overridePaid : item.paid;
        const payload =
          item.kind === "manual"
            ? { kind: "manual_update", manual_id: item.manual_id, fee: feeVal, note: noteVal, paid: paidVal }
            : { booking_id: item.booking_id, fee: feeVal, note: noteVal, paid: paidVal };
        await api("/api/admin/holter", { method: "POST", body: JSON.stringify(payload) });
        toast("Дані по розшифровці збережено");
        await loadHolter();
        loadDashboard();
      };

      card.querySelector(".js-hk-save").addEventListener("click", () => saveRow());
      card.querySelectorAll(".js-hk-preset").forEach((chip) => {
        chip.addEventListener("click", () => {
          card.querySelector(".js-hk-fee").value = chip.dataset.val;
          saveRow();
        });
      });
      card.querySelector(".js-hk-fee").addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); saveRow(); }
      });
      card.querySelector(".js-hk-toggle").addEventListener("click", () => saveRow(!item.paid));
      card.querySelector(".js-hk-del")?.addEventListener("click", async (e) => {
        if (!confirm("Видалити цей ручний запис розшифровки?")) return;
        await api(`/api/admin/holter/${e.currentTarget.dataset.mid}`, { method: "DELETE" });
        toast("Запис видалено");
        await loadHolter();
      });
    });
  }

  function shiftHolterPeriod(delta) {
    if (state.holterMode === "custom") return;
    state.holterAnchor = shiftIsoByMode(state.holterAnchor, state.holterMode, delta);
    syncHolterBounds();
    loadHolter();
  }

  function exportHolterCsv() {
    const X = window.EhoXlsx;
    const S = X.S;
    const items = state.holterData?.items || [];
    const s = state.holterData?.summary || { total_fee: 0, paid_fee: 0, unpaid_fee: 0, clinic_total: 0 };
    const headers = ["Дата", "Код", "ПІБ пацієнта", "Ціна Холтера", "Сума Скакуну О. З.", "Статус виплати", "Примітка"];
    const hCols = [14, 13, 34, 17, 20, 17, 34];
    const periodText = `${state.holterLabel || `${state.holterFrom} — ${state.holterTo}`} (${state.holterFrom} — ${state.holterTo})`;
    const b = X.makeBanner(
      `ВІДОМІСТЬ РОЗШИФРОВОК ХОЛТЕРІВ — СКАКУН О. З.`,
      `Період: ${periodText} · Сформовано: ${new Date().toLocaleString("uk-UA")}`,
      headers.length
    );
    const outRows = [...b.rows, { h: 28, cells: headers.map((h) => ({ v: h, s: S.HEADER })) }];
    const merges = [...b.merges];

    items.forEach((it, idx) => {
      const z = idx % 2 === 1;
      const rowH = calcExcelRowHeight([it.visit_date, it.code, it.patient_name, "", "", "", it.note], hCols, 24);
      outRows.push({
        h: rowH,
        cells: [
          { v: it.visit_date || "", s: z ? S.CENTER_Z : S.CENTER },
          { v: it.code || "", s: z ? S.CENTER_Z : S.CENTER },
          { v: it.patient_name || "", s: z ? S.TEXT_Z : S.TEXT },
          { v: Number(it.total_price || 0), s: z ? S.MONEY_Z : S.MONEY },
          { v: Number(it.fee || 0), s: z ? S.MONEY_Z : S.MONEY },
          { v: it.paid ? "Виплачено" : "До виплати", s: it.paid ? S.OK : S.WARN },
          { v: it.note || "", s: z ? S.TEXT_Z : S.TEXT },
        ],
      });
    });

    const lastDataRow = Math.max(4, outRows.length);
    outRows.push({ h: 10, cells: [] });
    const addSum = (label, amt, note, isNet) => {
      const r = outRows.length + 1;
      const ls = isNet ? S.NET_LBL : S.TOTAL_LBL;
      const ms = isNet ? S.NET_MONEY : S.TOTAL_MONEY;
      outRows.push({
        h: 24,
        cells: [
          { v: "", s: 0 }, { v: "", s: 0 },
          { v: label, s: ls }, { v: "", s: ls },
          { v: Number(amt || 0), s: ms },
          { v: note || "", s: ls }, { v: "", s: ls },
        ],
      });
      merges.push(`C${r}:D${r}`, `F${r}:G${r}`);
    };
    addSum("Всього нараховано за період", s.total_fee, `${items.length} Холтерів`, false);
    addSum("Вже виплачено", s.paid_fee, "", false);
    addSum("ЗАЛИШИЛОСЬ ВІДДАТИ СКАКУНУ О. З.", s.unpaid_fee, "", true);

    X.downloadXlsx(`ehopuls-holter-skakun-${state.holterFrom}_${state.holterTo}.xlsx`, [
      {
        name: "Холтери · Скакун",
        cols: hCols,
        rows: outRows,
        merges,
        freezeRow: 4,
        autoFilter: `A4:G${lastDataRow}`,
      },
    ]);
    toast(`Excel-звіт по Скакуну за ${state.holterLabel || state.holterFrom} завантажено!`);
  }

  async function exportHolterYearCsv() {
    const year = (state.holterFrom || state.holterAnchor || state.date).slice(0, 4);
    try {
      const data = await api(`/api/admin/export-year?year=${encodeURIComponent(year)}`);
      const X = window.EhoXlsx;
      const S = X.S;
      const items = data.holter_items || [];
      const sub = `Медичний кабінет «ЕХО ПУЛЬС» · Сформовано: ${new Date().toLocaleString("uk-UA")}`;

      // Аркуш 1: Помісячно
      const h1 = ["Місяць", "Кількість Холтерів", "Нараховано Скакуну", "Виплачено", "Залишок до виплати"];
      const b1 = X.makeBanner(`РІЧНА ВІДОМІСТЬ ХОЛТЕРІВ — СКАКУН О. З. (${year})`, sub, h1.length);
      const r1 = [...b1.rows, { h: 28, cells: h1.map((h) => ({ v: h, s: S.HEADER })) }];

      let yCount = 0, yTotal = 0, yPaid = 0;
      for (let m = 1; m <= 12; m++) {
        const pref = `${year}-${String(m).padStart(2, "0")}`;
        const mItems = items.filter((x) => String(x.visit_date || "").startsWith(pref));
        const mTotal = mItems.reduce((s, x) => s + Number(x.fee || 0), 0);
        const mPaid = mItems.filter((x) => x.paid).reduce((s, x) => s + Number(x.fee || 0), 0);
        const mRem = mTotal - mPaid;
        yCount += mItems.length;
        yTotal += mTotal;
        yPaid += mPaid;
        const z = m % 2 === 0;
        r1.push({
          h: 23,
          cells: [
            { v: UA_MON_FULL[m - 1], s: z ? S.TEXT_Z : S.TEXT },
            { v: mItems.length, s: z ? S.INT_Z : S.INT },
            { v: mTotal, s: z ? S.MONEY_Z : S.MONEY },
            { v: mPaid, s: S.MONEY_OK },
            { v: mRem, s: mRem > 0 ? S.MONEY_DANGER : (z ? S.MONEY_Z : S.MONEY) },
          ],
        });
      }
      r1.push({
        h: 26,
        cells: [
          { v: `РАЗОМ ЗА ${year}`, s: S.TOTAL_LBL },
          { v: yCount, s: S.TOTAL_INT },
          { v: yTotal, s: S.TOTAL_MONEY },
          { v: yPaid, s: S.NET_MONEY },
          { v: yTotal - yPaid, s: S.TOTAL_MONEY },
        ],
      });

      // Аркуш 2: Деталізація по пацієнтах
      const h2 = ["Дата", "Код", "Прізвище та ім’я пацієнта", "Ціна Холтера", "Сума Скакуну", "Статус", "Примітка"];
      const cols2 = [14, 13, 34, 17, 17, 16, 34];
      const b2 = X.makeBanner(`ДЕТАЛІЗАЦІЯ ХОЛТЕРІВ ЗА ${year} РІК`, sub, h2.length);
      const r2 = [...b2.rows, { h: 28, cells: h2.map((h) => ({ v: h, s: S.HEADER })) }];
      items.forEach((it, idx) => {
        const z = idx % 2 === 1;
        const rowH = calcExcelRowHeight([it.visit_date, it.code, it.patient_name, "", "", "", it.note], cols2, 24);
        r2.push({
          h: rowH,
          cells: [
            { v: it.visit_date || "", s: z ? S.CENTER_Z : S.CENTER },
            { v: it.code || "", s: z ? S.CENTER_Z : S.CENTER },
            { v: it.patient_name || "", s: z ? S.TEXT_Z : S.TEXT },
            { v: Number(it.total_price || 0), s: z ? S.MONEY_Z : S.MONEY },
            { v: Number(it.fee || 0), s: z ? S.MONEY_Z : S.MONEY },
            { v: it.paid ? "Виплачено" : "До виплати", s: it.paid ? S.OK : S.WARN },
            { v: it.note || "", s: z ? S.TEXT_Z : S.TEXT },
          ],
        });
      });

      X.downloadXlsx(`ehopuls-holter-skakun-${year}.xlsx`, [
        { name: `Помісячно (${year})`, cols: [18, 20, 22, 18, 22], rows: r1, merges: b1.merges, freezeRow: 4 },
        { name: "По пацієнтах", cols: cols2, rows: r2, merges: b2.merges, freezeRow: 4, autoFilter: `A4:G${Math.max(4, r2.length)}` },
      ]);
      toast(`Річний Excel-звіт по Скакуну за ${year} завантажено!`);
    } catch (ex) {
      toast("Помилка експорту: " + ex.message);
    }
  }

  async function exportClinicYearCsv(explicitYear) {
    const year = String(explicitYear || state.date.slice(0, 4)).slice(0, 4);
    try {
      const data = await api(`/api/admin/export-year?year=${encodeURIComponent(year)}`);
      const X = window.EhoXlsx;
      const S = X.S;
      const rows = data.bookings || [];
      const holters = data.holter_items || [];
      const sub = `Медичний кабінет «ЕХО ПУЛЬС» · Рік: ${year} · Сформовано: ${new Date().toLocaleString("uk-UA")}`;

      const dayHeaders = ["Дата", "День", "Візитів", "Готівка", "Карта / термінал", "Разом каса", "Скакуну (Холтер)", "Чистий залишок", "Не закрито"];
      const cols = [16, 12, 12, 16, 18, 17, 20, 18, 16];
      const b1 = X.makeBanner(`ЕХО ПУЛЬС — ФІНАНСОВИЙ ЗВІТ ЗА ${year} РІК (ПОМІСЯЧНО)`, sub, dayHeaders.length);
      const r1 = [...b1.rows];
      const merges1 = [...b1.merges];

      const monthSummaries = [];
      let yDays = 0, yCnt = 0, yCash = 0, yCard = 0, yHolterFee = 0, yUnp = 0;

      for (let m = 1; m <= 12; m++) {
        const pref = `${year}-${String(m).padStart(2, "0")}`;
        const mName = UA_MON_FULL[m - 1];
        const mActive = rows.filter((r) => String(r.visit_date || "").startsWith(pref) && r.status !== "cancelled" && r.status !== "no_show");
        const mHolters = holters.filter((h) => String(h.visit_date || "").startsWith(pref));

        const secRow = r1.length + 1;
        r1.push({
          h: 24,
          cells: [{ v: `${mName.toUpperCase()} ${year}`, s: S.SECTION }, ...Array(dayHeaders.length - 1).fill({ v: "", s: S.SECTION })],
        });
        merges1.push(`A${secRow}:${X.colLetter(dayHeaders.length)}${secRow}`);
        r1.push({ h: 25, cells: dayHeaders.map((h) => ({ v: h, s: S.HEADER })) });

        const byDay = {};
        const ensureDay = (dt) => {
          if (!byDay[dt]) byDay[dt] = { date: dt, count: 0, cash: 0, card: 0, skakun: 0, unpaid: 0 };
          return byDay[dt];
        };
        for (const r of mActive) {
          const d = ensureDay(r.visit_date);
          d.count += 1;
          if (r.payment_status === "cash") d.cash += Number(r.paid_amount || 0);
          else if (r.payment_status === "card") d.card += Number(r.paid_amount || 0);
          else d.unpaid += Number(r.price || 0);
        }
        for (const h of mHolters) {
          const d = ensureDay(h.visit_date);
          d.skakun += Number(h.fee || 0);
        }

        const mDays = Object.values(byDay).sort((a, b) => a.date.localeCompare(b.date));
        let mCnt = 0, mCash = 0, mCard = 0, mFee = 0, mUnp = 0;

        if (!mDays.length) {
          const empRow = r1.length + 1;
          r1.push({
            h: 22,
            cells: [{ v: "Операцій у цьому місяці не було", s: S.CENTER }, ...Array(dayHeaders.length - 1).fill({ v: "", s: S.CENTER })],
          });
          merges1.push(`A${empRow}:${X.colLetter(dayHeaders.length)}${empRow}`);
        } else {
          mDays.forEach((d, idx) => {
            const z = idx % 2 === 1;
            const dtObj = new Date(`${d.date}T12:00:00Z`);
            const wdName = Number.isNaN(dtObj.getTime()) ? "" : UA_WD[dtObj.getUTCDay()];
            const dGross = d.cash + d.card;
            const dNet = dGross - d.skakun;
            mCnt += d.count;
            mCash += d.cash;
            mCard += d.card;
            mFee += d.skakun;
            mUnp += d.unpaid;
            r1.push({
              h: 21,
              cells: [
                { v: d.date, s: z ? S.CENTER_Z : S.CENTER },
                { v: wdName, s: z ? S.CENTER_Z : S.CENTER },
                { v: d.count, s: z ? S.INT_Z : S.INT },
                { v: d.cash, s: z ? S.MONEY_Z : S.MONEY },
                { v: d.card, s: z ? S.MONEY_Z : S.MONEY },
                { v: dGross, s: z ? S.MONEY_Z : S.MONEY },
                { v: d.skakun, s: d.skakun ? S.MONEY_DANGER : (z ? S.MONEY_Z : S.MONEY) },
                { v: dNet, s: S.MONEY_OK },
                { v: d.unpaid, s: d.unpaid ? S.WARN : (z ? S.MONEY_Z : S.MONEY) },
              ],
            });
          });
          const mGross = mCash + mCard;
          r1.push({
            h: 24,
            cells: [
              { v: `Разом за ${mName}`, s: S.TOTAL_LBL },
              { v: `${mDays.length} дн.`, s: S.TOTAL_INT },
              { v: mCnt, s: S.TOTAL_INT },
              { v: mCash, s: S.TOTAL_MONEY },
              { v: mCard, s: S.TOTAL_MONEY },
              { v: mGross, s: S.TOTAL_MONEY },
              { v: mFee, s: S.TOTAL_MONEY },
              { v: mGross - mFee, s: S.NET_MONEY },
              { v: mUnp, s: S.TOTAL_MONEY },
            ],
          });
        }

        r1.push({ h: 12, cells: [] });

        const mGross = mCash + mCard;
        monthSummaries.push({ name: mName, days: mDays.length, count: mCnt, cash: mCash, card: mCard, gross: mGross, fee: mFee, net: mGross - mFee, unpaid: mUnp });
        yDays += mDays.length;
        yCnt += mCnt;
        yCash += mCash;
        yCard += mCard;
        yHolterFee += mFee;
        yUnp += mUnp;
      }

      // Загальна підсумкова таблиця за рік нижче всіх 12 табличок
      const sumSecRow = r1.length + 1;
      r1.push({
        h: 26,
        cells: [{ v: `ЗАГАЛЬНИЙ ФІНАНСОВИЙ ПІДСУМОК ЗА ${year} РІК`, s: S.SECTION }, ...Array(dayHeaders.length - 1).fill({ v: "", s: S.SECTION })],
      });
      merges1.push(`A${sumSecRow}:${X.colLetter(dayHeaders.length)}${sumSecRow}`);
      const sumHeaders = ["Місяць", "Робочих днів", "Візитів", "Готівка", "Карта / термінал", "Разом каса", "Скакуну (Холтер)", "Чистий залишок", "Не закрито"];
      r1.push({ h: 26, cells: sumHeaders.map((h) => ({ v: h, s: S.HEADER })) });

      monthSummaries.forEach((ms, idx) => {
        const z = idx % 2 === 1;
        r1.push({
          h: 22,
          cells: [
            { v: ms.name, s: z ? S.TEXT_Z : S.TEXT },
            { v: ms.days, s: z ? S.INT_Z : S.INT },
            { v: ms.count, s: z ? S.INT_Z : S.INT },
            { v: ms.cash, s: z ? S.MONEY_Z : S.MONEY },
            { v: ms.card, s: z ? S.MONEY_Z : S.MONEY },
            { v: ms.gross, s: z ? S.MONEY_Z : S.MONEY },
            { v: ms.fee, s: ms.fee ? S.MONEY_DANGER : (z ? S.MONEY_Z : S.MONEY) },
            { v: ms.net, s: S.MONEY_OK },
            { v: ms.unpaid, s: ms.unpaid ? S.WARN : (z ? S.MONEY_Z : S.MONEY) },
          ],
        });
      });

      const yGross = yCash + yCard;
      r1.push({
        h: 26,
        cells: [
          { v: `РАЗОМ ЗА ${year}`, s: S.TOTAL_LBL },
          { v: `${yDays} дн.`, s: S.TOTAL_INT },
          { v: yCnt, s: S.TOTAL_INT },
          { v: yCash, s: S.TOTAL_MONEY },
          { v: yCard, s: S.TOTAL_MONEY },
          { v: yGross, s: S.TOTAL_MONEY },
          { v: yHolterFee, s: S.TOTAL_MONEY },
          { v: yGross - yHolterFee, s: S.NET_MONEY },
          { v: yUnp, s: S.TOTAL_MONEY },
        ],
      });

      const sh2 = buildBookingsSheet(
        `Усі записи (${year})`,
        `ЕХО ПУЛЬС — УСІ ЗАПИСИ ЗА ${year} РІК`,
        sub,
        rows,
        [
          { label: "Готівка", amount: yCash },
          { label: "Карта / термінал", amount: yCard },
          { label: "РАЗОМ КАСА", amount: yGross },
          { label: "Холтери (Скакун О. З.)", amount: yHolterFee },
          { label: "ЧИСТИЙ ЗАЛИШОК", amount: yGross - yHolterFee, net: true },
        ]
      );

      X.downloadXlsx(`ehopuls-fin-rik-pomisyachno-${year}.xlsx`, [
        { name: `Фінанси по місяцях`, cols, rows: r1, merges: merges1, freezeRow: 3 },
        sh2,
      ]);
      toast(`Річний помісячний фінзвіт за ${year} завантажено!`);
    } catch (ex) {
      toast("Помилка експорту: " + ex.message);
    }
  }

  function populateContentEditor() {
    const c = state.catalog.clinic;
    const marta = state.catalog.doctors.find((d) => d.id === "marta");
    const oleksiy = state.catalog.doctors.find((d) => d.id === "oleksiy");
    const diana = state.catalog.doctors.find((d) => d.id === "diana");
    document.getElementById("edHours").value = c.work_hours || "";
    document.getElementById("edEquipment").value = c.equipment || "";
    document.getElementById("edMartaBio").value = marta?.bio || "";
    document.getElementById("edMartaExtra").value = marta?.extra_note || "";
    document.getElementById("edOleksiyBio").value = oleksiy?.bio || "";
    const edDiana = document.getElementById("edDianaBio");
    if (edDiana) edDiana.value = diana?.bio || "";

    const pricesGrid = document.getElementById("edPricesGrid");
    pricesGrid.innerHTML = state.catalog.services
      .map(
        (s) => `
        <span style="font-size:0.84rem;">${esc(s.name)}</span>
        <input type="number" class="input tabular js-svc-price" data-id="${s.id}" value="${s.price}" min="0" step="50" style="padding:7px 10px;" />
      `
      )
      .join("");

    renderAdminGallery();
  }

  function renderAdminGallery() {
    const wrap = document.getElementById("adminGalleryPreview");
    const gal = state.catalog.gallery || [];
    if (!gal.length) {
      wrap.innerHTML = `<div style="grid-column:1/-1;font-size:0.82rem;color:var(--ink-muted);">Фото кабінету ще не додано (секція прихована на сайті).</div>`;
      return;
    }
    wrap.innerHTML = gal
      .map(
        (url, idx) => `
        <div style="position:relative;aspect-ratio:4/3;border-radius:8px;overflow:hidden;border:1px solid var(--line);">
          <img src="${esc(url)}" style="width:100%;height:100%;object-fit:cover;" />
          <button type="button" class="js-rm-gal" data-idx="${idx}" style="position:absolute;top:4px;right:4px;background:rgba(13,17,20,0.8);color:#fff;border:0;border-radius:50%;width:22px;height:22px;cursor:pointer;font-size:12px;">✕</button>
        </div>
      `
      )
      .join("");

    wrap.querySelectorAll(".js-rm-gal").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const next = (state.catalog.gallery || []).filter((_, i) => i !== Number(btn.dataset.idx));
        const res = await api("/api/admin/content", {
          method: "POST",
          body: JSON.stringify({ gallery: next }),
        });
        state.catalog = res.catalog;
        renderAdminGallery();
        toast("Фото видалено");
      });
    });
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function uploadPhoto(inputEl, target) {
    const file = inputEl.files?.[0];
    if (!file) return;
    try {
      const data_url = await readFileAsDataUrl(file);
      const res = await api("/api/admin/upload", {
        method: "POST",
        body: JSON.stringify({ data_url, target }),
      });
      state.catalog = res.catalog;
      renderAdminGallery();
      toast("Фото оновлено на сайті!");
      inputEl.value = "";
    } catch (ex) {
      toast("Помилка: " + ex.message);
    }
  }

  async function loadDashboard() {
    state.lastRefreshAt = Date.now();
    syncScheduleExportLabel();
    const qs = new URLSearchParams({ date: state.date, range: state.range });
    if (state.range === "custom") {
      qs.set("from", state.schedFrom);
      qs.set("to", state.schedTo);
    }
    if (state.searchQuery) qs.set("q", state.searchQuery);
    const data = await api(`/api/admin/dashboard?${qs}`);
    state.dashboard = data;

    // KPIs
    const d = data.stats_day;
    const m = data.stats_month;
    document.getElementById("kpiDayCount").textContent = d.count;
    document.getElementById("kpiDaySource").textContent = `Сайт: ${d.website_count} · Дзвінки: ${d.phone_count}`;
    document.getElementById("kpiDayPaid").textContent = fmtMoney(d.paid_total);
    document.getElementById("kpiDaySplit").textContent = `Готівка: ${fmtMoney(d.cash)} · Карта: ${fmtMoney(d.card)}`;
    document.getElementById("kpiDayUnpaid").textContent = fmtMoney(d.unpaid_expected);
    document.getElementById("kpiMonthPaid").textContent = fmtMoney(m.paid_total);
    document.getElementById("kpiMonthSplit").textContent = `Готівка: ${fmtMoney(m.cash)} · Карта: ${fmtMoney(m.card)}`;
    const netEl = document.getElementById("kpiMonthNet");
    if (netEl) {
      netEl.textContent = m.skakun_total
        ? `Скакуну: −${fmtMoney(m.skakun_total)} · Чистими: ${fmtMoney(m.net_total)}`
        : "";
    }

    const cbBadge = document.getElementById("cbBadge");
    if (data.new_callbacks_count > 0) {
      cbBadge.style.display = "inline-block";
      cbBadge.textContent = data.new_callbacks_count;
    } else {
      cbBadge.style.display = "none";
    }

    const unpaidBtn = document.getElementById("unpaidFilterBtn");
    if (unpaidBtn) {
      unpaidBtn.textContent = data.unpaid_all_count > 0 ? `Не закриті (${data.unpaid_all_count})` : "Не закриті";
    }

    const holterBadge = document.getElementById("holterBadge");
    if (holterBadge) {
      if (data.holter_missing_fee_count > 0) {
        holterBadge.style.display = "inline-block";
        holterBadge.textContent = data.holter_missing_fee_count;
      } else {
        holterBadge.style.display = "none";
      }
    }

    renderVisualCalendar();
    renderBookings();
    renderCallbacks();
    renderBlocks();
  }

  function buildScheduleSlots(startHHMM, endHHMM) {
    const [sh, sm] = String(startHHMM || "12:00").split(":").map(Number);
    const [eh, em] = String(endHHMM || "17:00").split(":").map(Number);
    const out = [];
    for (let m = sh * 60 + sm; m + 30 <= eh * 60 + em; m += 30) {
      out.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
    }
    return out;
  }

  function populateBlockTimeOptions() {
    const sc = state.catalog?.schedule || { weekday_start: "12:00", weekday_end: "17:00" };
    const slots = buildScheduleSlots(sc.weekday_start, sc.weekday_end);
    const el = document.getElementById("blockTime");
    if (!el) return;
    el.innerHTML = `<option value="ALL">Весь день</option>` + slots.map((t) => `<option value="${t}">${t}</option>`).join("");
  }

  function renderVisualCalendar() {
    const calDays = state.dashboard?.calendar_days || state.dashboard?.calendar_14 || [];
    const calMonths = state.dashboard?.calendar_months || [];
    const calMode = state.dashboard?.calendar_mode || "days14";
    const todayStr = state.dashboard?.today_str || todayIsoLocal();
    const strip = document.getElementById("adminCalStrip");
    const titleEl = document.getElementById("calBoxTitle");
    const wdHead = document.getElementById("adminCalWeekdays");
    const navInline = document.getElementById("calNavInline");

    if (titleEl) {
      if (calMode === "year") {
        titleEl.textContent = `Календар на ${state.date.slice(0, 4)} рік — оберіть місяць`;
      } else if (calMode === "week5" || calMode === "week7") {
        const first = calDays[0]?.date || state.date;
        const last = calDays[calDays.length - 1]?.date || state.date;
        const fmtShort = (iso) => `${Number(iso.slice(8, 10))} ${UA_MON[Number(iso.slice(5, 7)) - 1]}`;
        titleEl.textContent = `Тиждень: ${fmtShort(first)} — ${fmtShort(last)} ${last.slice(0, 4)} (${calMode === "week5" ? "Пн–Пт" : "Пн–Нд"})`;
      } else if (calMode === "month") {
        const mIdx = Number(state.date.slice(5, 7)) - 1;
        titleEl.textContent = `Календар: ${UA_MON_FULL[mIdx] || ""} ${state.date.slice(0, 4)} (1–${calDays.length})`;
      } else {
        titleEl.textContent = "Календар на 2 тижні — оберіть день";
      }
    }

    if (wdHead) wdHead.style.display = calMode === "month" ? "grid" : "none";
    if (navInline) navInline.style.display = (calMode === "week5" || calMode === "week7" || calMode === "month" || calMode === "year") ? "inline-flex" : "none";

    if (strip && calMode === "year" && calMonths.length) {
      strip.classList.remove("cal-strip--week5", "cal-strip--month");
      strip.classList.add("cal-strip--year");
      strip.innerHTML = calMonths
        .map((m) => {
          let statusCls = "";
          let tag = `<span class="cal-day-tag cal-day-tag--free">вільно</span>`;
          if (m.day_status === "unclosed") {
            statusCls = "is-unclosed";
            tag = `<span class="cal-day-tag cal-day-tag--unclosed">! ${m.unclosed_count} не закр.</span>`;
          } else if (m.day_status === "done") {
            statusCls = "is-done";
            tag = `<span class="cal-day-tag cal-day-tag--done">✓ ${m.count} вик.</span>`;
          } else if (m.day_status === "upcoming") {
            statusCls = "has-upcoming";
            tag = `<span class="cal-day-tag cal-day-tag--upcoming">${m.count} зап.</span>`;
          } else if (m.day_status === "past_empty") {
            statusCls = "is-past-empty";
            tag = `<span class="cal-day-tag cal-day-tag--past">—</span>`;
          }
          const cls = [
            "cal-day",
            m.is_selected ? "is-selected" : "",
            m.is_current ? "is-today" : "",
            statusCls,
          ].filter(Boolean).join(" ");
          return `
            <button type="button" class="${cls}" data-cal-month="${m.month}" title="Відкрити ${UA_MON_FULL[m.m - 1]} ${m.year}">
              ${m.is_current ? `<span class="cal-today-dot">поточний</span>` : ""}
              <span class="cal-month-name">${UA_MON_FULL[m.m - 1]}</span>
              ${tag}
            </button>
          `;
        })
        .join("");

      strip.querySelectorAll("[data-cal-month]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const mp = btn.dataset.calMonth;
          state.date = mp === todayStr.slice(0, 7) ? todayStr : `${mp}-01`;
          state.range = "month";
          document.getElementById("datePicker").value = state.date;
          document.querySelectorAll("#tab-schedule .seg-btn[data-range]").forEach((b) => {
            b.classList.toggle("is-active", b.dataset.range === "month");
          });
          loadDashboard();
        });
      });
    } else if (strip && calDays.length) {
      strip.classList.remove("cal-strip--week5", "cal-strip--month", "cal-strip--year");
      if (calMode === "week5") strip.classList.add("cal-strip--week5");
      else if (calMode === "month") strip.classList.add("cal-strip--month");

      let prefixHtml = "";
      if (calMode === "month") {
        const firstWd = calDays[0].wd; // 0=Нд, 1=Пн .. 6=Сб
        const leading = (firstWd + 6) % 7; // Пн=0 .. Нд=6
        for (let s = 0; s < leading; s++) {
          prefixHtml += `<div class="cal-day-spacer" aria-hidden="true"></div>`;
        }
      }

      const cardsHtml = calDays
        .map((d) => {
          const dayNum = Number(d.date.slice(8, 10));
          const mon = UA_MON[Number(d.date.slice(5, 7)) - 1];
          const isToday = d.is_today || d.date === todayStr;
          const isWkndOff = d.is_weekend !== undefined ? d.is_weekend : (d.is_closed && !d.is_full_blocked);
          const status = d.day_status || (
            d.is_full_blocked ? "blocked" : isWkndOff ? "weekend" : d.count > 0 ? "upcoming" : (d.date < todayStr ? "past_empty" : "free")
          );

          let statusCls = "";
          let tag = `<span class="cal-day-tag cal-day-tag--free">вільно</span>`;
          let tipExtra = "";

          if (status === "unclosed") {
            statusCls = "is-unclosed";
            tag = `<span class="cal-day-tag cal-day-tag--unclosed">! ${d.unclosed_count} не закр.</span>`;
            tipExtra = ` · Не закрито оплату: ${d.unclosed_count} з ${d.count}`;
          } else if (status === "done") {
            statusCls = "is-done";
            tag = `<span class="cal-day-tag cal-day-tag--done">✓ ${d.count} вик.</span>`;
            tipExtra = ` · Усі візити виконано й оплачено (${d.count})`;
          } else if (status === "upcoming") {
            statusCls = "has-upcoming";
            tag = `<span class="cal-day-tag cal-day-tag--upcoming">${d.count} зап.</span>`;
            tipExtra = ` · Заплановано записів: ${d.count}`;
          } else if (status === "blocked" || d.is_full_blocked) {
            statusCls = "is-blocked";
            tag = `<span class="cal-day-tag cal-day-tag--off">закрито</span>`;
          } else if (status === "weekend" || isWkndOff) {
            statusCls = "is-weekend";
            tag = `<span class="cal-day-tag cal-day-tag--off">вихідний</span>`;
          } else if (status === "past_empty") {
            statusCls = "is-past-empty";
            tag = `<span class="cal-day-tag cal-day-tag--past">—</span>`;
          }

          const cls = [
            "cal-day",
            d.date === state.date ? "is-selected" : "",
            isToday ? "is-today" : "",
            statusCls,
          ].filter(Boolean).join(" ");

          const wdLabel = calMode === "month"
            ? (isToday ? `<span class="cal-today-dot">сьогодні</span>` : "")
            : `<span class="cal-day-wd">${UA_WD[d.wd]} · ${mon}${isToday ? " · ●" : ""}</span>`;

          return `
            <button type="button" class="${cls}" data-cal-date="${d.date}" title="${d.date}${isToday ? " (сьогодні)" : ""}${tipExtra}">
              ${wdLabel}
              <span class="cal-day-num tabular">${dayNum}</span>
              ${tag}
            </button>
          `;
        })
        .join("");

      strip.innerHTML = prefixHtml + cardsHtml;

      strip.querySelectorAll("[data-cal-date]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.date = btn.dataset.calDate;
          document.getElementById("datePicker").value = state.date;
          loadDashboard();
        });
      });
    }

    // Сітка годин обраного дня
    const slotsWrap = document.getElementById("adminDaySlots");
    const headEl = document.getElementById("daySlotsHeading");
    const fullBtn = document.getElementById("toggleFullDayBlockBtn");
    const daySlots = state.dashboard?.day_slots || [];
    const fullBlock = state.dashboard?.full_day_block || null;

    if (headEl) headEl.textContent = `Години прийому на ${state.date}`;

    if (fullBtn) {
      if (state.dashboard?.day_is_closed) {
        fullBtn.style.display = "none";
      } else if (fullBlock) {
        fullBtn.style.display = "inline-flex";
        fullBtn.textContent = "🔓 Відкрити весь день";
        fullBtn.onclick = async () => {
          await api(`/api/admin/blocks/${fullBlock.id}`, { method: "DELETE" });
          toast("День знову відкрито для запису");
          loadDashboard();
        };
      } else {
        fullBtn.style.display = "inline-flex";
        fullBtn.textContent = "🔒 Закрити весь день";
        fullBtn.onclick = async () => {
          await api("/api/admin/blocks", {
            method: "POST",
            body: JSON.stringify({ block_date: state.date, block_time: "ALL", reason: "Вихідний" }),
          });
          toast("Весь день закрито для онлайн-запису");
          loadDashboard();
        };
      }
    }

    if (!slotsWrap) return;
    if (!daySlots.length) {
      slotsWrap.innerHTML = `<div style="grid-column:1/-1;font-size:0.84rem;color:var(--ink-muted);padding:8px 0;">На ${esc(state.date)} — вихідний день (робочі години не задані). Оберіть робочий день у календарі вище.</div>`;
      return;
    }

    slotsWrap.innerHTML = daySlots
      .map((s) => {
        if (s.state === "booked") {
          const contNote = s.is_continuation ? ` <span style="opacity:0.75;">(2-га пол. години)</span>` : s.duration >= 60 ? ` <span style="opacity:0.75;">(1 год)</span>` : "";
          return `
            <div class="slot-tile slot-tile--booked js-slot-jump" data-booking-id="${s.booking_id}" title="Натисніть, щоб перейти до картки пацієнта">
              <div class="slot-tile-top">
                <span class="slot-tile-time tabular">${esc(s.time)}</span>
                <span style="font-size:0.7rem;font-weight:700;color:var(--pulse);">${s.source === "phone" ? "📞" : "🌐"} Зайнято</span>
              </div>
              <div class="slot-tile-info" title="${esc(s.patient_name)} — ${esc(s.service_name)}"><strong>${esc(s.patient_name)}</strong>${contNote}</div>
              <div class="slot-tile-info">${esc(s.service_name)}</div>
            </div>
          `;
        }
        if (s.state === "blocked") {
          return `
            <div class="slot-tile slot-tile--blocked">
              <div class="slot-tile-top">
                <span class="slot-tile-time tabular">${esc(s.time)}</span>
                <span style="font-size:0.7rem;font-weight:700;color:var(--warn);">🔒 Закрито</span>
              </div>
              <div class="slot-tile-info">${esc(s.reason)}</div>
              <div class="slot-tile-actions">
                <button type="button" class="slot-mini-btn slot-mini-btn--unlock js-slot-unlock" data-block-id="${s.block_id}">Відкрити ✕</button>
              </div>
            </div>
          `;
        }
        return `
          <div class="slot-tile slot-tile--free">
            <div class="slot-tile-top">
              <span class="slot-tile-time tabular">${esc(s.time)}</span>
              <span style="font-size:0.7rem;font-weight:700;color:var(--ok);">Вільно</span>
            </div>
            <div class="slot-tile-actions">
              <button type="button" class="slot-mini-btn js-slot-book" data-time="${esc(s.time)}">+ Запис</button>
              <button type="button" class="slot-mini-btn slot-mini-btn--lock js-slot-lock" data-time="${esc(s.time)}" title="Закрити годину">🔒</button>
            </div>
          </div>
        `;
      })
      .join("");

    slotsWrap.querySelectorAll(".js-slot-jump").forEach((tile) => {
      tile.addEventListener("click", () => {
        const card = document.querySelector(`.appt-card[data-id="${tile.dataset.bookingId}"]`);
        if (card) {
          card.scrollIntoView({ behavior: "smooth", block: "center" });
          card.classList.add("is-flash");
          setTimeout(() => card.classList.remove("is-flash"), 1400);
        }
      });
    });

    slotsWrap.querySelectorAll(".js-slot-book").forEach((btn) => {
      btn.addEventListener("click", () => openPhoneModal({ time: btn.dataset.time }));
    });

    slotsWrap.querySelectorAll(".js-slot-lock").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await api("/api/admin/blocks", {
          method: "POST",
          body: JSON.stringify({ block_date: state.date, block_time: btn.dataset.time, reason: "Закрито вручну" }),
        });
        toast(`Годину ${btn.dataset.time} закрито`);
        loadDashboard();
      });
    });

    slotsWrap.querySelectorAll(".js-slot-unlock").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await api(`/api/admin/blocks/${btn.dataset.blockId}`, { method: "DELETE" });
        toast("Годину знову відкрито");
        loadDashboard();
      });
    });
  }

  function normalizeUaPhone(phone) {
    let digits = String(phone || "").replace(/\D/g, "");
    if (digits.startsWith("0") && digits.length === 10) digits = "38" + digits;
    else if (digits.length === 9) digits = "380" + digits;
    return digits;
  }

  function buildReminderText(b) {
    const prep = b.service_id === "echo_tee" || String(b.service_name || "").includes("ЧСЕХО")
      ? " Нагадуємо: ЧСЕХО проводиться строго натщесерце (не їсти за 6 год, не пити за 2 год)."
      : isHolterBooking(b)
      ? " Перед візитом бажано прийняти душ і прийти у вільній бавовняній футболці."
      : "";
    return `Добрий день, ${b.patient_name}! Нагадуємо про ваш запис у кабінет «ЕХО ПУЛЬС» (вул. Гетьмана Мазепи, 89, навпроти міської лікарні): ${b.visit_date} о ${b.visit_time} — ${b.service_name}.${prep} За потреби телефонуйте: +380 (98) 071 96 21.`;
  }

  function renderBookings() {
    const list = document.getElementById("bookingsList");
    const rows = state.dashboard?.bookings || [];

    if (!rows.length) {
      const emptyMsg = state.searchQuery
        ? `За запитом «${esc(state.searchQuery)}» пацієнтів не знайдено.`
        : `На обраний період записів поки немає.<br /><br /><button type="button" class="btn btn--primary btn--sm" id="emptyNewBtn">+ Додати запис по телефону</button>`;
      list.innerHTML = `<div class="empty-state">${emptyMsg}</div>`;
      document.getElementById("emptyNewBtn")?.addEventListener("click", () => openPhoneModal());
      return;
    }

    list.innerHTML = rows
      .map((b) => {
        const isCancelled = b.status === "cancelled" || b.status === "no_show";
        const digits = normalizeUaPhone(b.patient_phone);
        const reminder = buildReminderText(b);
        const srcPill =
          b.source === "phone"
            ? `<span class="pill pill--phone">📞 Дзвінок</span>`
            : `<span class="pill pill--web">🌐 Сайт</span>`;
        const payPill =
          b.payment_status === "cash"
            ? `<span class="pill pill--paid">💵 Готівка · ${fmtMoney(b.paid_amount)}</span>`
            : b.payment_status === "card"
            ? `<span class="pill pill--paid">💳 Карта · ${fmtMoney(b.paid_amount)}</span>`
            : `<span class="pill pill--unpaid">Не закрито · ${fmtMoney(b.price)}</span>`;

        const rec = b.receipt || null;
        const hasActiveRec = Boolean(rec && !rec.returned_receipt_id);
        const receiptBlock = hasActiveRec
          ? `<div class="cb-receipt-row">
              <span class="pill ${rec.is_test ? "pill--receipt-test" : "pill--receipt"}">🧾 ${rec.is_test ? "ТЕСТ " : ""}${esc(rec.fiscal_code || "Чек")}</span>
              <button type="button" class="quick-chip js-cb-print" data-rid="${esc(rec.receipt_id)}" title="Друкувати фіскальний чек">🖨️ Друк</button>
              <button type="button" class="quick-chip js-cb-show" data-id="${b.id}" title="QR-код та посилання на чек">🔗 Чек</button>
              <button type="button" class="quick-chip js-cb-storno" data-id="${b.id}" title="Офіційний чек повернення (сторно) без повернення грошей на карту">↩️ Сторно</button>
            </div>`
          : rec && rec.returned_receipt_id
          ? `<div class="cb-receipt-row"><span class="pill pill--storno">↩️ Сторно ${esc(rec.returned_fiscal_code || "")}</span></div>`
          : "";

        return `
          <article class="appt-card ${isCancelled ? "is-cancelled" : ""}" data-id="${b.id}">
            <div>
              <div class="appt-time tabular">${esc(b.visit_time)}</div>
              <div class="appt-date tabular">${esc(b.visit_date)} · ${b.duration} хв</div>
              <div style="font-size:0.72rem;color:var(--ink-muted);margin-top:3px;">${esc(b.code)}</div>
            </div>

            <div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                ${srcPill}
                ${payPill}
              </div>
              <div class="appt-patient">
                ${esc(b.patient_name)}
                ${b.birth_date ? `<span class="dob-tag tabular">🎂 ${esc(fmtDob(b.birth_date, b.age))}</span>` : ""}
              </div>
              <a class="appt-phone tabular" href="tel:+${esc(digits)}">${esc(b.patient_phone)}</a>
              <div class="appt-quick-links">
                <a class="quick-chip js-copy-remind" data-text="${esc(reminder)}" href="viber://chat?number=%2B${esc(digits)}" title="Скопіювати нагадування і відкрити Viber">Viber ↗</a>
                <a class="quick-chip js-copy-remind" data-text="${esc(reminder)}" href="https://t.me/+${esc(digits)}" target="_blank" rel="noopener" title="Скопіювати нагадування і відкрити Telegram">TG ↗</a>
                <button type="button" class="quick-chip js-copy-only" data-text="${esc(reminder)}" title="Скопіювати текст нагадування для SMS/месенджера">📋 Текст</button>
                <button type="button" class="quick-chip js-reschedule" data-id="${b.id}">📅 Перенести</button>
                <button type="button" class="quick-chip js-edit-services" data-id="${b.id}" title="Змінити процедуру або додати додаткову">🩺 Послуги</button>
              </div>
            </div>

            <div>
              <div class="appt-service">${esc(b.service_name)}</div>
              <div class="appt-doc">${esc(b.doctor_name)}</div>
              ${b.notes ? `<div class="appt-notes">«${esc(b.notes)}»</div>` : ""}
            </div>

            <div class="appt-controls">
              <div class="control-row">
                <select class="select select--compact js-status" data-id="${b.id}">
                  ${Object.entries(STATUS_LABELS)
                    .map(([k, lbl]) => `<option value="${k}" ${b.status === k ? "selected" : ""}>${lbl}</option>`)
                    .join("")}
                </select>
                <button type="button" class="btn btn--danger btn--sm js-del" data-id="${b.id}" title="Видалити запис">✕</button>
              </div>
              <div class="pay-chips">
                <button type="button" class="pay-chip js-pay ${b.payment_status === "unpaid" ? "is-active-unpaid" : ""}" data-id="${b.id}" data-pay="unpaid">Не закр.</button>
                <button type="button" class="pay-chip js-pay ${b.payment_status === "cash" ? "is-active" : ""}" data-id="${b.id}" data-pay="cash">💵 Готівка</button>
                <button type="button" class="pay-chip js-pay ${b.payment_status === "card" ? "is-active" : ""}" data-id="${b.id}" data-pay="card">💳 Карта</button>
              </div>
              ${receiptBlock}
            </div>
          </article>
        `;
      })
      .join("");

    list.querySelectorAll(".js-copy-remind").forEach((a) => {
      a.addEventListener("click", () => {
        navigator.clipboard?.writeText(a.dataset.text).catch(() => {});
        toast("Текст нагадування скопійовано — просто вставте в чат!");
      });
    });

    list.querySelectorAll(".js-copy-only").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(btn.dataset.text);
          toast("Текст нагадування скопійовано!");
        } catch {
          prompt("Скопіюйте текст нагадування:", btn.dataset.text);
        }
      });
    });

    list.querySelectorAll(".js-reschedule").forEach((btn) => {
      btn.addEventListener("click", () => {
        const bk = rows.find((r) => String(r.id) === String(btn.dataset.id));
        if (bk) openRescheduleModal(bk);
      });
    });

    list.querySelectorAll(".js-edit-services").forEach((btn) => {
      btn.addEventListener("click", () => {
        const bk = rows.find((r) => String(r.id) === String(btn.dataset.id));
        if (bk) openEditServicesModal(bk);
      });
    });

    list.querySelectorAll(".js-status").forEach((sel) => {
      sel.addEventListener("change", async () => {
        await api(`/api/admin/bookings/${sel.dataset.id}`, {
          method: "PATCH",
          body: JSON.stringify({ status: sel.value }),
        });
        toast("Статус оновлено");
        loadDashboard();
      });
    });

    list.querySelectorAll(".js-pay").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const pay = btn.dataset.pay;
        const bk = rows.find((r) => String(r.id) === String(btn.dataset.id));
        const cbOn = Boolean(state.dashboard?.checkbox_enabled);
        const activeRec = bk?.receipt && !bk.receipt.returned_receipt_id ? bk.receipt : null;

        if (cbOn) {
          if (pay === "unpaid") {
            if (activeRec) {
              return toast("Спочатку сторнуйте фіскальний чек («↩️ Сторно»)");
            }
          } else if (pay === "cash" || pay === "card") {
            if (activeRec) {
              if (activeRec.payment_status === pay) {
                return toast(`Фіскальний чек (${activeRec.fiscal_code || "видано"}) вже сформовано`);
              }
              return toast("Спочатку натисніть «↩️ Сторно» старого чека, а потім пробийте правильний");
            }
            if (bk) return openCheckboxPayModal(bk, pay);
          }
        }

        const payload = { payment_status: pay };
        if (pay === "cash" || pay === "card") payload.status = "completed";
        await api(`/api/admin/bookings/${btn.dataset.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        toast(pay === "unpaid" ? "Оплату скинуто" : "Оплату зафіксовано");
        loadDashboard();
      });
    });

    list.querySelectorAll(".js-cb-print").forEach((btn) => {
      btn.addEventListener("click", () => printCheckboxReceipt(btn.dataset.rid));
    });

    list.querySelectorAll(".js-cb-show").forEach((btn) => {
      btn.addEventListener("click", () => {
        const bk = rows.find((r) => String(r.id) === String(btn.dataset.id));
        if (bk?.receipt) openCheckboxDoneModal(bk.receipt);
      });
    });

    list.querySelectorAll(".js-cb-storno").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const bk = rows.find((r) => String(r.id) === String(btn.dataset.id));
        if (!bk?.receipt) return;
        const pLbl = bk.receipt.payment_status === "card" ? "Картка" : "Готівка";
        if (!confirm(`Сторнувати фіскальний чек ${bk.receipt.fiscal_code || ""} (${fmtMoney(bk.receipt.amount)}, ${pLbl})?\n\nУ податкову піде офіційний чек повернення, гроші з банківської картки пацієнту НЕ списуються. Після цього зможете видати новий правильний чек.`)) {
          return;
        }
        try {
          btn.disabled = true;
          const res = await api("/api/admin/checkbox/storno", {
            method: "POST",
            body: JSON.stringify({ booking_id: bk.id }),
          });
          toast(`Чек сторновано (${res.return_fiscal_code || "OK"})! Тепер можна видати правильний чек.`);
          await loadDashboard();
          loadCheckboxStatus();
        } catch (ex) {
          toast("Помилка сторно: " + ex.message);
          btn.disabled = false;
        }
      });
    });

    list.querySelectorAll(".js-del").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("Видалити цей запис остаточно?")) return;
        await api(`/api/admin/bookings/${btn.dataset.id}`, { method: "DELETE" });
        toast("Запис видалено");
        loadDashboard();
      });
    });
  }

  function renderCallbacks() {
    const list = document.getElementById("callbacksList");
    const rows = state.dashboard?.callbacks || [];
    if (!rows.length) {
      list.innerHTML = `<div class="empty-state">Запитів на зворотний дзвінок поки немає.</div>`;
      return;
    }

    list.innerHTML = rows
      .map((c) => {
        const cm = String(c.comment || "").toLowerCase();
        let prepHint = "";
        if (cm.includes("чсехо") || cm.includes("стравох") || cm.includes("tee")) {
          prepHint = "⚠️ ЧСЕХО: нагадайте по телефону — строго натщесерце (не їсти 6 год, не пити 2 год)!";
        } else if (cm.includes("холтер") || cm.includes("holter")) {
          prepHint = "ℹ️ Холтер: попередьте про душ перед візитом і вільну бавовняну футболку.";
        } else if (cm.includes("холестерин") || cm.includes("ліпід")) {
          prepHint = "ℹ️ Холестерин: попередьте не їсти жирної їжі за 4–6 год до візиту.";
        }
        return `
        <article class="appt-card" style="grid-template-columns:1fr auto;">
          <div>
            <div style="display:flex;gap:8px;align-items:center;">
              <span class="pill ${c.status === "new" ? "pill--phone" : "pill--paid"}">${c.status === "new" ? "Новий дзвінок" : "Опрацьовано"}</span>
              <span style="font-size:0.78rem;color:var(--ink-muted);" class="tabular">${esc(c.created_at.replace("T", " "))}</span>
            </div>
            <div class="appt-patient" style="margin-top:6px;">${esc(c.patient_name)}</div>
            <a class="appt-phone tabular" href="tel:${esc(c.patient_phone.replace(/[^+\d]/g, ""))}">${esc(c.patient_phone)}</a>
            ${c.comment ? `<div class="appt-notes">«${esc(c.comment)}»</div>` : ""}
            ${prepHint ? `<div style="margin-top:6px;padding:6px 10px;border-radius:8px;background:var(--warn-soft);color:var(--warn);font-size:0.78rem;font-weight:600;">${esc(prepHint)}</div>` : ""}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn--primary btn--sm js-cb-book" data-name="${esc(c.patient_name)}" data-phone="${esc(c.patient_phone)}" data-id="${c.id}">Записати на прийом</button>
            ${
              c.status === "new"
                ? `<button type="button" class="btn btn--outline btn--sm js-cb-done" data-id="${c.id}">Позначити опрацьованим</button>`
                : ""
            }
          </div>
        </article>
      `;
      })
      .join("");

    list.querySelectorAll(".js-cb-done").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await api(`/api/admin/callbacks/${btn.dataset.id}`, {
          method: "PATCH",
          body: JSON.stringify({ status: "called" }),
        });
        toast("Запит позначено як опрацьований");
        loadDashboard();
      });
    });

    list.querySelectorAll(".js-cb-book").forEach((btn) => {
      btn.addEventListener("click", () => {
        openPhoneModal({
          name: btn.dataset.name,
          phone: btn.dataset.phone,
          callbackId: btn.dataset.id,
        });
      });
    });
  }

  function renderBlocks() {
    const list = document.getElementById("blocksList");
    const rows = state.dashboard?.blocks || [];
    if (!rows.length) {
      list.innerHTML = `<p style="color:var(--ink-muted);font-size:0.86rem;">Немає заблокованих дат або годин.</p>`;
      return;
    }
    const docNames = { all: "Весь кабінет", marta: "Марта Гудзенко", oleksiy: "Олексій Скакун" };
    list.innerHTML = rows
      .map(
        (b) => `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 14px;border:1px solid var(--line);border-radius:10px;">
          <div>
            <strong class="tabular">${esc(b.block_date)} · ${b.block_time === "ALL" ? "Весь день" : esc(b.block_time)}</strong>
            <div style="font-size:0.82rem;color:var(--ink-soft);">${esc(docNames[b.doctor_id] || b.doctor_id)}${b.reason ? ` — ${esc(b.reason)}` : ""}</div>
          </div>
          <button type="button" class="btn btn--danger btn--sm js-del-block" data-id="${b.id}">Зняти</button>
        </div>
      `
      )
      .join("");

    list.querySelectorAll(".js-del-block").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await api(`/api/admin/blocks/${btn.dataset.id}`, { method: "DELETE" });
        toast("Блокування знято");
        loadDashboard();
      });
    });
  }

  /* ─── Phone Booking Modal (Standard & Unplanned) ─── */
  let activeCallbackId = null;
  let isUnplannedMode = false;

  function todayIsoLocal() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function nextWorkingDateIso(fromIso) {
    const sc = state.catalog?.schedule || { saturday_open: false, sunday_open: false };
    const [y, m, day] = (fromIso || todayIsoLocal()).split("-").map(Number);
    const dt = new Date(y, m - 1, day);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (dt < today) dt.setTime(today.getTime());
    for (let i = 0; i < 14; i++) {
      const wd = dt.getDay();
      const closed = (wd === 0 && !sc.sunday_open) || (wd === 6 && !sc.saturday_open);
      if (!closed) {
        return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
      }
      dt.setDate(dt.getDate() + 1);
    }
    return todayIsoLocal();
  }

  function populateModalCatalog() {
    const svcEl = document.getElementById("pbService");
    svcEl.innerHTML = state.catalog.services
      .map((s) => `<option value="${s.id}">${esc(s.name)} (~${s.duration >= 60 ? "1 год" : s.duration + " хв"}) — ${fmtMoney(s.price)}</option>`)
      .join("");

    svcEl.addEventListener("change", () => refreshModalSlots());
    document.getElementById("pbDate").addEventListener("change", () => refreshModalSlots());
    populateBlockTimeOptions();
  }

  async function refreshModalSlots(preferredTime = "") {
    const dateVal = document.getElementById("pbDate").value;
    const svcVal = document.getElementById("pbService").value;
    const timeEl = document.getElementById("pbTime");
    const errEl = document.getElementById("pbError");
    const submitBtn = document.getElementById("pbSubmitBtn");
    const durHint = document.getElementById("pbDurationHint");

    const svcObj = state.catalog?.services?.find((s) => s.id === svcVal);
    const isHour = (svcObj?.duration || 30) >= 60;
    if (durHint) {
      durHint.textContent = isHour
        ? "⏱ Процедура триває приблизно 1 годину — автоматично бронюються 2 суміжні слоти по 30 хв."
        : "⏱ Орієнтовна тривалість процедури: ~30 хв (1 слот).";
      durHint.style.color = isHour ? "var(--pulse)" : "var(--ink-muted)";
    }

    const prepBox = document.getElementById("pbPrepBox");
    const prepText = document.getElementById("pbPrepText");
    const prepCheck = document.getElementById("pbPrepConfirmed");
    if (prepBox && prepText && prepCheck) {
      if (svcObj?.prep) {
        if (prepBox.dataset.lastSvc !== svcObj.id) {
          prepCheck.checked = false;
          prepBox.dataset.lastSvc = svcObj.id;
        }
        prepText.textContent = svcObj.prep;
        prepBox.style.display = "block";
      } else {
        prepBox.style.display = "none";
        prepBox.dataset.lastSvc = "";
        prepCheck.checked = false;
      }
    }

    if (isUnplannedMode) {
      errEl.style.display = "none";
      submitBtn.disabled = false;
      return;
    }

    const today = todayIsoLocal();
    if (!dateVal || dateVal < today) {
      timeEl.innerHTML = `<option value="">Минула дата недоступна</option>`;
      errEl.textContent = "Для звичайного запису не можна обрати минулу дату. Для запису заднім числом скористайтесь кнопкою «⚡ Позаплановий».";
      errEl.style.display = "block";
      submitBtn.disabled = true;
      return;
    }

    try {
      const qs = new URLSearchParams({ date: dateVal, service_id: svcVal });
      const data = await fetch(`/api/slots?${qs}`).then((r) => r.json());
      if (data.closed || !data.slots || !data.slots.length) {
        timeEl.innerHTML = `<option value="">Вихідний або день закрито</option>`;
        errEl.textContent = "Цей день є вихідним або заблокованим. Оберіть робочий день (Пн–Пт) або скористайтесь кнопкою «⚡ Позаплановий».";
        errEl.style.display = "block";
        submitBtn.disabled = true;
        return;
      }

      const anyAvail = data.slots.some((s) => s.available);
      timeEl.innerHTML = data.slots
        .map((s) => {
          const suffix = s.available
            ? isHour
              ? " — вільно (1 год)"
              : " — вільно"
            : s.reason === "need_60"
            ? " — недоступно (треба 1 год, сусідній слот зайнятий)"
            : " — зайнято";
          return `<option value="${s.time}" ${!s.available ? "disabled" : ""}>${s.time}${suffix}</option>`;
        })
        .join("");

      if (!anyAvail) {
        errEl.textContent = isHour
          ? "На обрану дату немає вільного 1-годинного вікна (2 суміжні слоти). Оберіть інший день або «⚡ Позаплановий»."
          : "На обрану дату всі робочі години зайняті. Оберіть інший день або «⚡ Позаплановий».";
        errEl.style.display = "block";
        submitBtn.disabled = true;
        return;
      }

      errEl.style.display = "none";
      submitBtn.disabled = false;

      if (preferredTime && data.slots.find((s) => s.time === preferredTime && s.available)) {
        timeEl.value = preferredTime;
      } else {
        const firstFree = data.slots.find((s) => s.available);
        if (firstFree) timeEl.value = firstFree.time;
      }
    } catch (_) {
      errEl.textContent = "Не вдалося перевірити вільні години.";
      errEl.style.display = "block";
    }
  }

  function openPhoneModal(prefill = {}) {
    activeCallbackId = prefill.callbackId || null;
    isUnplannedMode = Boolean(prefill.unplanned);

    document.getElementById("phoneBookingForm").reset();
    document.getElementById("pbName").value = prefill.name || "";
    document.getElementById("pbPhone").value = prefill.phone || "";
    document.getElementById("pbError").style.display = "none";
    document.getElementById("pbSubmitBtn").disabled = false;

    const dateInp = document.getElementById("pbDate");
    const timeSel = document.getElementById("pbTime");
    const timeCustom = document.getElementById("pbTimeCustom");
    const titleEl = document.getElementById("pbModalTitle");
    const bannerEl = document.getElementById("pbUnplannedBanner");

    if (isUnplannedMode) {
      titleEl.textContent = "⚡ Позаплановий запис";
      bannerEl.style.display = "block";
      dateInp.removeAttribute("min");
      dateInp.value = prefill.date || state.date || todayIsoLocal();
      timeSel.style.display = "none";
      timeCustom.style.display = "block";
      timeCustom.value = prefill.time || "10:00";
    } else {
      titleEl.textContent = "Новий запис (по телефону)";
      bannerEl.style.display = "none";
      const today = todayIsoLocal();
      dateInp.min = today;
      dateInp.value = prefill.date ? (prefill.date < today ? nextWorkingDateIso(today) : prefill.date) : nextWorkingDateIso(state.date);
      timeSel.style.display = "block";
      timeCustom.style.display = "none";
    }

    document.getElementById("newBookingModal").classList.add("is-open");
    refreshModalSlots(prefill.time || "");
    setTimeout(() => document.getElementById("pbName").focus(), 50);
  }

  function closePhoneModal() {
    document.getElementById("newBookingModal").classList.remove("is-open");
  }

  async function refreshRescheduleSlots() {
    const bk = state.rescheduleTarget;
    if (!bk) return;
    const dateVal = document.getElementById("rsDate").value;
    const timeEl = document.getElementById("rsTime");
    const sc = state.catalog?.schedule || { weekday_start: "12:00", weekday_end: "17:00" };
    const workingSlots = buildScheduleSlots(sc.weekday_start, sc.weekday_end);

    try {
      const qs = new URLSearchParams({ date: dateVal, service_id: bk.service_id });
      const data = await fetch(`/api/slots?${qs}`).then((r) => r.json());
      if (data.closed || !data.slots || !data.slots.length) {
        timeEl.innerHTML = `<option value="">Вихідний день</option>` +
          workingSlots.map((t) => `<option value="${t}">${t} (поза графіком)</option>`).join("");
        return;
      }
      timeEl.innerHTML = data.slots
        .map((s) => {
          const isOwn = dateVal === bk.visit_date && s.time === bk.visit_time;
          const avail = s.available || isOwn;
          const label = isOwn
            ? " — поточний час"
            : avail
            ? " — вільно"
            : s.reason === "need_60"
            ? " — недоступно (треба 1 год)"
            : " — зайнято";
          return `<option value="${s.time}" ${!avail ? "disabled" : ""}>${s.time}${label}</option>`;
        })
        .join("");
      const firstFree = data.slots.find((s) => s.available);
      if (firstFree) timeEl.value = firstFree.time;
      return;
    } catch (_) {}

    timeEl.innerHTML = workingSlots.map((t) => `<option value="${t}">${t}</option>`).join("");
  }

  function syncRescheduleTimeMode() {
    const isCustom = Boolean(document.getElementById("rsCustomTimeToggle")?.checked);
    const rsTime = document.getElementById("rsTime");
    const rsTimeCustom = document.getElementById("rsTimeCustom");
    if (!rsTime || !rsTimeCustom) return;
    rsTime.style.display = isCustom ? "none" : "block";
    rsTime.required = !isCustom;
    rsTimeCustom.style.display = isCustom ? "block" : "none";
    rsTimeCustom.required = isCustom;
  }

  function openRescheduleModal(bk) {
    state.rescheduleTarget = bk;
    document.getElementById("rescheduleSummary").textContent =
      `${bk.patient_name} · ${bk.service_name} (зараз: ${bk.visit_date} о ${bk.visit_time})`;
    const digits = normalizeUaPhone(bk.patient_phone);
    const contactBar = document.getElementById("rescheduleContactBar");
    if (contactBar) {
      contactBar.innerHTML =
        `<a class="quick-chip tabular" href="tel:+${esc(digits)}">📞 ${esc(bk.patient_phone)}</a>` +
        `<a class="quick-chip" href="viber://chat?number=%2B${esc(digits)}">Viber ↗</a>` +
        `<a class="quick-chip" href="https://t.me/+${esc(digits)}" target="_blank" rel="noopener">TG ↗</a>`;
    }
    const rsDate = document.getElementById("rsDate");
    rsDate.min = todayIsoLocal();
    rsDate.value = bk.visit_date < todayIsoLocal() ? nextWorkingDateIso(todayIsoLocal()) : bk.visit_date;
    const customToggle = document.getElementById("rsCustomTimeToggle");
    if (customToggle) customToggle.checked = false;
    const customTime = document.getElementById("rsTimeCustom");
    if (customTime) customTime.value = bk.visit_time || "12:00";
    syncRescheduleTimeMode();
    const blockOldCb = document.getElementById("rsBlockOldSlot");
    if (blockOldCb) blockOldCb.checked = false;
    const blockOldLbl = document.getElementById("rsBlockOldLabel");
    if (blockOldLbl) {
      blockOldLbl.textContent = `🔒 Заблокувати старий час (${bk.visit_date} о ${bk.visit_time}) на сайті, щоб ніхто інший на нього не записався`;
    }
    document.getElementById("rsError").style.display = "none";
    document.getElementById("rescheduleModal").classList.add("is-open");
    refreshRescheduleSlots();
  }

  function closeRescheduleModal() {
    document.getElementById("rescheduleModal").classList.remove("is-open");
    state.rescheduleTarget = null;
  }

  function syncEditServicesUi() {
    const svcs = state.catalog?.services || [];
    const primaryId = document.getElementById("esPrimaryService")?.value || "";
    const primarySvc = svcs.find((s) => s.id === primaryId);
    let total = Number(primarySvc?.price || 0);

    document.querySelectorAll("#esExtrasList .js-es-extra").forEach((cb) => {
      const item = cb.closest(".extra-svc-item");
      const isPrimary = cb.value === primaryId;
      cb.disabled = isPrimary;
      if (isPrimary) cb.checked = false;
      if (item) {
        item.classList.toggle("is-disabled", isPrimary);
        item.classList.toggle("is-checked", cb.checked && !isPrimary);
      }
      if (cb.checked && !isPrimary) {
        const extraSvc = svcs.find((s) => s.id === cb.value);
        total += Number(extraSvc?.price || 0);
      }
    });

    const totalEl = document.getElementById("esTotalPrice");
    if (totalEl) totalEl.textContent = fmtMoney(total);
  }

  function openEditServicesModal(bk) {
    state.editServicesTarget = bk;
    const svcs = state.catalog?.services || [];
    const sumEl = document.getElementById("editSvcSummary");
    if (sumEl) {
      sumEl.textContent = `${bk.patient_name} · ${bk.visit_date} о ${bk.visit_time} (зараз: ${bk.service_name} — ${fmtMoney(bk.price)})`;
    }

    const selEl = document.getElementById("esPrimaryService");
    selEl.innerHTML = svcs
      .map((s) => `<option value="${esc(s.id)}">${esc(s.name)} — ${fmtMoney(s.price)}</option>`)
      .join("");

    const parts = String(bk.service_name || "").split(" + ").map((x) => x.trim()).filter(Boolean);
    const matchedPrimary = svcs.find((s) => s.id === bk.service_id) || svcs.find((s) => s.name === parts[0]) || svcs[0];
    if (matchedPrimary) selEl.value = matchedPrimary.id;

    const preCheckedExtras = new Set();
    for (const extraName of parts.slice(1)) {
      const found = svcs.find((s) => s.name === extraName && s.id !== selEl.value);
      if (found) preCheckedExtras.add(found.id);
    }

    const listEl = document.getElementById("esExtrasList");
    listEl.innerHTML = svcs
      .map((s) => {
        const checked = preCheckedExtras.has(s.id) ? "checked" : "";
        return `
          <label class="extra-svc-item">
            <span class="extra-svc-item-left">
              <input type="checkbox" class="js-es-extra" value="${esc(s.id)}" ${checked} />
              <span>${esc(s.name)}</span>
            </span>
            <span class="extra-svc-price tabular">+${fmtMoney(s.price)}</span>
          </label>
        `;
      })
      .join("");

    listEl.querySelectorAll(".js-es-extra").forEach((cb) => {
      cb.addEventListener("change", syncEditServicesUi);
    });

    const paidNote = document.getElementById("esPaidNote");
    if (paidNote) {
      paidNote.style.display = (bk.payment_status === "cash" || bk.payment_status === "card") ? "block" : "none";
    }
    document.getElementById("esError").style.display = "none";
    syncEditServicesUi();
    document.getElementById("editServicesModal").classList.add("is-open");
  }

  function closeEditServicesModal() {
    document.getElementById("editServicesModal").classList.remove("is-open");
    state.editServicesTarget = null;
  }

  async function exportMonthCsv() {
    let fromDate, toDate, periodTitle, fileTag;
    if (state.range === "day") {
      fromDate = state.date;
      toDate = state.date;
      periodTitle = `день ${state.date}`;
      fileTag = state.date;
    } else if (state.range === "week") {
      const wb = computePeriodBounds("week", state.date);
      fromDate = wb.from;
      toDate = wb.to;
      periodTitle = `тиждень ${wb.label}`;
      fileTag = `tyzhden-${wb.from}_${wb.to}`;
    } else if (state.range === "year") {
      const yb = computePeriodBounds("year", state.date);
      fromDate = yb.from;
      toDate = yb.to;
      periodTitle = yb.label;
      fileTag = state.date.slice(0, 4);
    } else if (state.range === "custom") {
      fromDate = state.schedFrom;
      toDate = state.schedTo;
      periodTitle = `період ${fromDate} — ${toDate}`;
      fileTag = `${fromDate}_${toDate}`;
    } else {
      const mb = computePeriodBounds("month", state.date);
      fromDate = mb.from;
      toDate = mb.to;
      periodTitle = mb.label;
      fileTag = state.date.slice(0, 7);
    }

    try {
      const qs = new URLSearchParams({ from: fromDate, to: toDate });
      const data = await api(`/api/admin/export?${qs}`);
      const X = window.EhoXlsx;
      const S = X.S;
      const rows = data.bookings || [];
      const sub = `Медичний кабінет «ЕХО ПУЛЬС» · ${periodTitle} (${fromDate} — ${toDate}) · Сформовано: ${new Date().toLocaleString("uk-UA")}`;

      let totalCash = 0, totalCard = 0, totalUnpaid = 0, activeCount = 0, holterCount = 0;
      for (const b of rows) {
        const active = b.status !== "cancelled" && b.status !== "no_show";
        if (!active) continue;
        activeCount += 1;
        if (isHolterBooking(b)) holterCount += 1;
        const paid = Number(b.paid_amount || 0);
        if (b.payment_status === "cash") totalCash += paid;
        else if (b.payment_status === "card") totalCard += paid;
        else totalUnpaid += Number(b.price || 0);
      }

      const skakunTotal = Number(data.skakun_total || 0);
      const gross = totalCash + totalCard;

      const summaryList = [
        { label: "Усього активних візитів", amount: activeCount, isCount: true, note: `Усього рядків: ${rows.length}` },
        { label: "Готівка", amount: totalCash },
        { label: "Карта / термінал", amount: totalCard },
        { label: "РАЗОМ ОПЛАЧЕНО", amount: gross, note: totalUnpaid ? `Не закрито: ${totalUnpaid} грн` : "Усі записи закриті" },
      ];
      if (holterCount > 0 || skakunTotal > 0) {
        summaryList.push({ label: "Розшифровка Холтерів (Скакун О. З.)", amount: skakunTotal, note: `Холтерів: ${holterCount}` });
      }

      const shBookings = buildBookingsSheet(
        "Журнал пацієнтів",
        `ЕХО ПУЛЬС — ЖУРНАЛ ПАЦІЄНТІВ (${periodTitle.toUpperCase()})`,
        sub,
        rows,
        summaryList
      );

      X.downloadXlsx(`ehopuls-patsiyenty-${fileTag}.xlsx`, [shBookings]);
      toast(`Журнал пацієнтів (${periodTitle}) завантажено!`);
    } catch (ex) {
      toast("Помилка експорту: " + ex.message);
    }
  }

  async function exportPatientsYearMonthlyCsv(explicitYear) {
    const year = String(explicitYear || state.date.slice(0, 4)).slice(0, 4);
    try {
      const data = await api(`/api/admin/export-year?year=${encodeURIComponent(year)}`);
      const X = window.EhoXlsx;
      const S = X.S;
      const rows = data.bookings || [];
      const sub = `Медичний кабінет «ЕХО ПУЛЬС» · Рік: ${year} · Сформовано: ${new Date().toLocaleString("uk-UA")}`;

      const payLabels = { unpaid: "Не закрито", cash: "Готівка", card: "Карта" };
      const headers = [
        "Код", "Дата", "Час", "Трив.", "ПІБ пацієнта", "Дата народження",
        "Телефон", "Послуга", "Джерело", "Статус", "Оплата", "Сума", "Скакун О. З. (Холтер)", "Примітка",
      ];
      const cols = [13, 13, 8, 9, 34, 19, 18, 42, 11, 15, 14, 15, 20, 34];
      const colCount = headers.length;
      const lastColL = X.colLetter(colCount);

      const banner = X.makeBanner(`ЕХО ПУЛЬС — ЖУРНАЛ ПАЦІЄНТІВ ЗА ${year} РІК (ПОМІСЯЧНО)`, sub, colCount);
      const outRows = [...banner.rows];
      const merges = [...banner.merges];

      const monthSummaries = [];
      let yAct = 0, yWeb = 0, yPh = 0, yHlt = 0, yCanc = 0, yCash = 0, yCard = 0, yUnp = 0, ySkakun = 0;

      for (let m = 1; m <= 12; m++) {
        const pref = `${year}-${String(m).padStart(2, "0")}`;
        const mName = UA_MON_FULL[m - 1];
        const mAll = rows.filter((r) => String(r.visit_date || "").startsWith(pref));
        const mAct = mAll.filter((r) => r.status !== "cancelled" && r.status !== "no_show");
        const mCanc = mAll.length - mAct.length;
        const mWeb = mAct.filter((r) => r.source !== "phone").length;
        const mPh = mAct.filter((r) => r.source === "phone").length;
        const mHlt = mAct.filter((r) => isHolterBooking(r)).length;

        let mCash = 0, mCard = 0, mUnp = 0, mSkakun = 0;
        for (const r of mAct) {
          if (r.payment_status === "cash") mCash += Number(r.paid_amount || 0);
          else if (r.payment_status === "card") mCard += Number(r.paid_amount || 0);
          else mUnp += Number(r.price || 0);
          if (isHolterBooking(r)) mSkakun += Number(r.skakun_fee || 0);
        }
        const mGross = mCash + mCard;

        // Заголовок місячної таблички
        const secR = outRows.length + 1;
        outRows.push({
          h: 24,
          cells: [{ v: `${mName.toUpperCase()} ${year}`, s: S.SECTION }, ...Array(colCount - 1).fill({ v: "", s: S.SECTION })],
        });
        merges.push(`A${secR}:${lastColL}${secR}`);
        outRows.push({ h: 26, cells: headers.map((h) => ({ v: h, s: S.HEADER })) });

        if (!mAll.length) {
          const empR = outRows.length + 1;
          outRows.push({
            h: 22,
            cells: [{ v: "Записів у цьому місяці не було", s: S.CENTER }, ...Array(colCount - 1).fill({ v: "", s: S.CENTER })],
          });
          merges.push(`A${empR}:${lastColL}${empR}`);
        } else {
          mAll.forEach((b, idx) => {
            const z = idx % 2 === 1;
            const tL = z ? S.TEXT_Z : S.TEXT;
            const tC = z ? S.CENTER_Z : S.CENTER;
            const tM = z ? S.MONEY_Z : S.MONEY;
            const isCanc = b.status === "cancelled" || b.status === "no_show";
            const stStyle = isCanc ? S.DANGER : (b.status === "completed" || b.status === "confirmed" ? S.OK : tC);
            const payStyle = isCanc
              ? S.DANGER
              : b.payment_status === "cash" || b.payment_status === "card"
              ? S.OK
              : S.WARN;

            let skakunCell = { v: "—", s: tC };
            if (isHolterBooking(b) && !isCanc) {
              const feeNum = Number(b.skakun_fee || 0);
              skakunCell = feeNum > 0
                ? { v: feeNum, s: S.MONEY_DANGER }
                : { v: "Не вказано", s: S.WARN };
            }

            const rowH = calcExcelRowHeight(
              [b.code, b.visit_date, b.visit_time, "", b.patient_name, "", b.patient_phone, b.service_name, "", "", "", "", "", b.notes],
              cols,
              24
            );

            outRows.push({
              h: rowH,
              cells: [
                { v: b.code || "", s: tC },
                { v: b.visit_date || "", s: tC },
                { v: b.visit_time || "", s: tC },
                { v: `${b.duration || 30} хв`, s: tC },
                { v: b.patient_name || "", s: tL },
                { v: fmtDob(b.birth_date, b.age), s: tC },
                { v: b.patient_phone || "", s: tC },
                { v: b.service_name || "", s: tL },
                { v: b.source === "phone" ? "Телефон" : "Сайт", s: tC },
                { v: STATUS_LABELS[b.status] || b.status || "", s: stStyle },
                { v: isCanc ? "—" : (payLabels[b.payment_status] || b.payment_status || ""), s: payStyle },
                { v: Number(b.paid_amount || 0), s: tM },
                skakunCell,
                { v: b.notes || "", s: tL },
              ],
            });
          });

          // Підсумок по місяцю
          const totR = outRows.length + 1;
          const mLabel = `Разом за ${mName}: ${mAct.length} активн. візитів (Сайт: ${mWeb}, Тел.: ${mPh}${mHlt ? `, Холтерів: ${mHlt}` : ""}${mCanc ? `, Скасов.: ${mCanc}` : ""})`;
          const mNote = `Готівка: ${mCash.toLocaleString("uk-UA")} · Карта: ${mCard.toLocaleString("uk-UA")}${mUnp ? ` · Не закр.: ${mUnp.toLocaleString("uk-UA")}` : ""}`;
          outRows.push({
            h: 24,
            cells: [
              { v: mLabel, s: S.TOTAL_LBL },
              ...Array(10).fill({ v: "", s: S.TOTAL_LBL }),
              { v: mGross, s: S.TOTAL_MONEY },
              { v: mSkakun, s: S.TOTAL_MONEY },
              { v: mNote, s: S.TOTAL_LBL },
            ],
          });
          merges.push(`A${totR}:K${totR}`);
        }

        outRows.push({ h: 12, cells: [] });

        monthSummaries.push({ name: mName, act: mAct.length, web: mWeb, ph: mPh, hlt: mHlt, canc: mCanc, cash: mCash, card: mCard, gross: mGross, skakun: mSkakun, unp: mUnp });
        yAct += mAct.length;
        yWeb += mWeb;
        yPh += mPh;
        yHlt += mHlt;
        yCanc += mCanc;
        yCash += mCash;
        yCard += mCard;
        yUnp += mUnp;
        ySkakun += mSkakun;
      }

      // Загальна підсумкова таблиця за рік нижче всіх 12 табличок
      const sumSecR = outRows.length + 1;
      outRows.push({
        h: 26,
        cells: [{ v: `ЗАГАЛЬНИЙ ПІДСУМОК ПО ПАЦІЄНТАХ ЗА ${year} РІК`, s: S.SECTION }, ...Array(colCount - 1).fill({ v: "", s: S.SECTION })],
      });
      merges.push(`A${sumSecR}:${lastColL}${sumSecR}`);

      const sumHdrR = outRows.length + 1;
      outRows.push({
        h: 26,
        cells: [
          { v: "Місяць", s: S.HEADER }, { v: "", s: S.HEADER },
          { v: "Візитів", s: S.HEADER }, { v: "", s: S.HEADER },
          { v: "Джерело (Сайт / Телефон)", s: S.HEADER },
          { v: "Із сайту", s: S.HEADER },
          { v: "По телефону", s: S.HEADER },
          { v: "Скасовано / Холтери", s: S.HEADER },
          { v: "Холтерів", s: S.HEADER },
          { v: "Готівка", s: S.HEADER },
          { v: "Карта", s: S.HEADER },
          { v: "Оплачено", s: S.HEADER },
          { v: "Скакун О. З.", s: S.HEADER },
          { v: "Не закрито", s: S.HEADER },
        ],
      });
      merges.push(`A${sumHdrR}:B${sumHdrR}`, `C${sumHdrR}:D${sumHdrR}`);

      monthSummaries.forEach((ms, idx) => {
        const z = idx % 2 === 1;
        const rIdx = outRows.length + 1;
        outRows.push({
          h: 22,
          cells: [
            { v: ms.name, s: z ? S.TEXT_Z : S.TEXT }, { v: "", s: z ? S.TEXT_Z : S.TEXT },
            { v: ms.act, s: z ? S.INT_Z : S.INT }, { v: "", s: z ? S.INT_Z : S.INT },
            { v: `Сайт: ${ms.web} · Телефон: ${ms.ph}`, s: z ? S.TEXT_Z : S.TEXT },
            { v: ms.web, s: z ? S.INT_Z : S.INT },
            { v: ms.ph, s: z ? S.INT_Z : S.INT },
            { v: `Холтерів: ${ms.hlt} · Скасовано: ${ms.canc}`, s: z ? S.TEXT_Z : S.TEXT },
            { v: ms.hlt, s: z ? S.INT_Z : S.INT },
            { v: ms.cash, s: z ? S.MONEY_Z : S.MONEY },
            { v: ms.card, s: z ? S.MONEY_Z : S.MONEY },
            { v: ms.gross, s: z ? S.MONEY_Z : S.MONEY },
            { v: ms.skakun, s: ms.skakun ? S.MONEY_DANGER : (z ? S.MONEY_Z : S.MONEY) },
            { v: ms.unp, s: ms.unp ? S.WARN : (z ? S.MONEY_Z : S.MONEY) },
          ],
        });
        merges.push(`A${rIdx}:B${rIdx}`, `C${rIdx}:D${rIdx}`);
      });

      const grandR = outRows.length + 1;
      const yGross = yCash + yCard;
      outRows.push({
        h: 26,
        cells: [
          { v: `РАЗОМ ЗА ${year}`, s: S.TOTAL_LBL }, { v: "", s: S.TOTAL_LBL },
          { v: yAct, s: S.TOTAL_INT }, { v: "", s: S.TOTAL_INT },
          { v: `Сайт: ${yWeb} · Телефон: ${yPh}`, s: S.TOTAL_LBL },
          { v: yWeb, s: S.TOTAL_INT },
          { v: yPh, s: S.TOTAL_INT },
          { v: `Холтерів: ${yHlt} · Скасовано: ${yCanc}`, s: S.TOTAL_LBL },
          { v: yHlt, s: S.TOTAL_INT },
          { v: yCash, s: S.TOTAL_MONEY },
          { v: yCard, s: S.TOTAL_MONEY },
          { v: yGross, s: S.TOTAL_MONEY },
          { v: ySkakun, s: S.TOTAL_MONEY },
          { v: yUnp, s: S.TOTAL_MONEY },
        ],
      });
      merges.push(`A${grandR}:B${grandR}`, `C${grandR}:D${grandR}`);

      X.downloadXlsx(`ehopuls-patsiyenty-rik-pomisyachno-${year}.xlsx`, [
        { name: `Пацієнти по місяцях`, cols, rows: outRows, merges, freezeRow: 3 },
      ]);
      toast(`Помісячний журнал пацієнтів за ${year} завантажено!`);
    } catch (ex) {
      toast("Помилка експорту: " + ex.message);
    }
  }

  async function loadSettings() {
    const s = await api("/api/admin/settings");
    state.initialBotSnapshot = JSON.stringify({
      telegram_enabled: Boolean(s.telegram_enabled),
      telegram_chat_id: s.telegram_chat_id || "",
      bot_prefs: s.bot_prefs || {},
      checkbox_enabled: Boolean(s.checkbox_enabled),
    });
    document.getElementById("tgEnabled").checked = Boolean(s.telegram_enabled);
    document.getElementById("tgToken").value = s.telegram_bot_token || "";
    document.getElementById("tgChatId").value = s.telegram_chat_id || "";
    const cbEn = document.getElementById("cbEnabled");
    if (cbEn) cbEn.checked = Boolean(s.checkbox_enabled);
    const cbKeyInp = document.getElementById("cbLicenseKey");
    if (cbKeyInp) cbKeyInp.value = "";
    const cbPinInp = document.getElementById("cbCashierPin");
    if (cbPinInp) cbPinInp.value = "";
    const cbKeySt = document.getElementById("cbKeyStatus");
    if (cbKeySt) cbKeySt.textContent = s.checkbox_license_masked ? `Поточний ключ: ${s.checkbox_license_masked}` : "Ключ ще не задано";
    const cbPinSt = document.getElementById("cbPinStatus");
    if (cbPinSt) cbPinSt.textContent = s.checkbox_has_pin ? "PIN-код збережено" : "PIN-код ще не задано";
    const bp = s.bot_prefs || {};
    const setChk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = v !== false; };
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    setChk("bpDaily", bp.daily_enabled);
    setVal("bpDailyTime", bp.daily_time || "11:00");
    setChk("bpPre1h", bp.pre1h_enabled);
    setChk("bpPrep", bp.prep_enabled);
    setVal("bpPrepTime", bp.prep_time || "16:50");
    setChk("bpEod", bp.eod_enabled);
    setVal("bpEodTime", bp.eod_time || "17:00");
    setChk("bpFriAudit", bp.fri_audit_enabled);
    setChk("bpNewLogin", bp.notify_new_login);
    const pwWrap = document.getElementById("botConfirmPwWrap");
    if (pwWrap) pwWrap.style.display = "none";
    const pwInp = document.getElementById("botConfirmPassword");
    if (pwInp) pwInp.value = "";
    document.getElementById("wdStart").value = s.weekday_start || "12:00";
    document.getElementById("wdEnd").value = s.weekday_end || "17:00";
    document.getElementById("saturdayOpen").checked = Boolean(s.saturday_open);
    document.getElementById("sundayOpen").checked = Boolean(s.sunday_open);
  }

  function readCurrentBotPrefsFromForm() {
    return {
      daily_enabled: Boolean(document.getElementById("bpDaily")?.checked),
      daily_time: document.getElementById("bpDailyTime")?.value || "11:00",
      pre1h_enabled: Boolean(document.getElementById("bpPre1h")?.checked),
      prep_enabled: Boolean(document.getElementById("bpPrep")?.checked),
      prep_time: document.getElementById("bpPrepTime")?.value || "16:50",
      eod_enabled: Boolean(document.getElementById("bpEod")?.checked),
      eod_time: document.getElementById("bpEodTime")?.value || "17:00",
      fri_audit_enabled: Boolean(document.getElementById("bpFriAudit")?.checked),
      notify_new_login: Boolean(document.getElementById("bpNewLogin")?.checked),
    };
  }

  function updateBotPwRequirementUi() {
    const snapNow = JSON.stringify({
      telegram_enabled: Boolean(document.getElementById("tgEnabled")?.checked),
      telegram_chat_id: (document.getElementById("tgChatId")?.value || "").trim(),
      bot_prefs: readCurrentBotPrefsFromForm(),
      checkbox_enabled: Boolean(document.getElementById("cbEnabled")?.checked),
    });
    const hasNewToken =
      Boolean((document.getElementById("tgToken")?.value || "").trim()) ||
      Boolean((document.getElementById("cbLicenseKey")?.value || "").trim()) ||
      Boolean((document.getElementById("cbCashierPin")?.value || "").trim());
    const changed = hasNewToken || (state.initialBotSnapshot && snapNow !== state.initialBotSnapshot);
    const wrap = document.getElementById("botConfirmPwWrap");
    if (wrap) wrap.style.display = changed ? "block" : "none";
    return changed;
  }

  function shiftDate(days) {
    const [y, m, d] = state.date.split("-").map(Number);
    const dt = new Date(y, m - 1, d + days);
    state.date = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    document.getElementById("datePicker").value = state.date;
    loadDashboard();
  }

  function shiftMonthBy(delta) {
    const [y, m, d] = state.date.split("-").map(Number);
    const targetMonthLastDay = new Date(y, m - 1 + delta + 1, 0).getDate();
    const dt = new Date(y, m - 1 + delta, Math.min(d, targetMonthLastDay));
    state.date = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    document.getElementById("datePicker").value = state.date;
    loadDashboard();
  }

  function shiftYearBy(delta) {
    const [y, m, d] = state.date.split("-").map(Number);
    const targetLast = new Date(y + delta, m, 0).getDate();
    const dt = new Date(y + delta, m - 1, Math.min(d, targetLast));
    state.date = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    document.getElementById("datePicker").value = state.date;
    loadDashboard();
  }

  function shiftActivePeriod(dir) {
    if (state.range === "year") shiftYearBy(dir);
    else if (state.range === "month") shiftMonthBy(dir);
    else if (state.range === "week") shiftDate(dir * 7);
    else shiftDate(dir);
  }

  /* ─── Bind Events ─── */
  function init() {
    document.getElementById("loginForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const err = document.getElementById("loginError");
      err.style.display = "none";
      try {
        const res = await api("/api/admin/login", {
          method: "POST",
          body: JSON.stringify({ password: document.getElementById("adminPassword").value }),
        });
        state.token = res.token;
        localStorage.setItem("ehopuls_admin_token", res.token);
        enterApp();
      } catch (ex) {
        err.textContent = ex.message;
        err.style.display = "block";
      }
    });

    document.getElementById("logoutBtn").addEventListener("click", logout);
    document.getElementById("openNewBookingBtn").addEventListener("click", () => openPhoneModal());
    document.getElementById("openUnplannedBtn").addEventListener("click", () => openPhoneModal({ unplanned: true }));
    document.getElementById("closeModalBtn").addEventListener("click", closePhoneModal);
    document.getElementById("cancelModalBtn").addEventListener("click", closePhoneModal);
    document.getElementById("newBookingModal").addEventListener("click", (e) => {
      if (e.target.id === "newBookingModal") closePhoneModal();
    });

    document.getElementById("prevDayBtn").addEventListener("click", () => shiftActivePeriod(-1));
    document.getElementById("nextDayBtn").addEventListener("click", () => shiftActivePeriod(1));
    document.getElementById("calPrevPeriodBtn")?.addEventListener("click", () => shiftActivePeriod(-1));
    document.getElementById("calNextPeriodBtn")?.addEventListener("click", () => shiftActivePeriod(1));
    document.getElementById("yesterdayBtn")?.addEventListener("click", () => {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      state.date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      document.getElementById("datePicker").value = state.date;
      loadDashboard();
    });
    document.getElementById("todayBtn").addEventListener("click", () => {
      state.date = todayIsoLocal();
      document.getElementById("datePicker").value = state.date;
      loadDashboard();
    });
    document.getElementById("sendTomorrowRemindersBtn")?.addEventListener("click", async () => {
      try {
        const res = await api("/api/admin/send-reminders-digest", {
          method: "POST",
          body: JSON.stringify({ date: state.date }),
        });
        if (res.count === 0) toast(res.message || `На ${res.date} записів немає`);
        else toast(`Список на ${res.date} (${res.count} пац.) надіслано в Telegram!`);
      } catch (ex) {
        toast("Помилка: " + ex.message);
      }
    });
    document.getElementById("datePicker").addEventListener("change", (e) => {
      if (e.target.value) {
        state.date = e.target.value;
        loadDashboard();
      }
    });

    let searchTimer = null;
    document.getElementById("patientSearch").addEventListener("input", (e) => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.searchQuery = e.target.value.trim();
        loadDashboard();
      }, 280);
    });

    document.getElementById("exportCsvBtn").addEventListener("click", exportMonthCsv);
    document.getElementById("exportYearCsvBtn").addEventListener("click", () => exportPatientsYearMonthlyCsv(state.date.slice(0, 4)));

    document.getElementById("closeRescheduleBtn").addEventListener("click", closeRescheduleModal);
    document.getElementById("cancelRescheduleBtn").addEventListener("click", closeRescheduleModal);
    document.getElementById("rescheduleModal").addEventListener("click", (e) => {
      if (e.target.id === "rescheduleModal") closeRescheduleModal();
    });
    document.getElementById("rsDate").addEventListener("change", refreshRescheduleSlots);
    document.getElementById("rsCustomTimeToggle")?.addEventListener("change", syncRescheduleTimeMode);
    document.getElementById("rescheduleForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const err = document.getElementById("rsError");
      err.style.display = "none";
      const bk = state.rescheduleTarget;
      const newDate = document.getElementById("rsDate").value;
      const isCustom = Boolean(document.getElementById("rsCustomTimeToggle")?.checked);
      const newTime = isCustom
        ? (document.getElementById("rsTimeCustom")?.value || "").slice(0, 5)
        : document.getElementById("rsTime").value;
      const blockOld = Boolean(document.getElementById("rsBlockOldSlot")?.checked);
      if (!bk || !newDate || !newTime) {
        err.textContent = "Оберіть нову дату та час";
        err.style.display = "block";
        return;
      }
      const oldDate = bk.visit_date;
      const oldTime = bk.visit_time;
      const btn = document.getElementById("rsSubmitBtn");
      if (btn) btn.disabled = true;
      try {
        await api(`/api/admin/bookings/${bk.id}`, {
          method: "PATCH",
          body: JSON.stringify({ visit_date: newDate, visit_time: newTime }),
        });
        if (blockOld && (oldDate !== newDate || oldTime !== newTime)) {
          await api("/api/admin/blocks", {
            method: "POST",
            body: JSON.stringify({
              block_date: oldDate,
              block_time: oldTime,
              reason: `Зайнято (перенесено ${bk.patient_name})`,
            }),
          }).catch(() => {});
        }
        closeRescheduleModal();
        state.date = newDate;
        document.getElementById("datePicker").value = newDate;
        toast(
          blockOld && (oldDate !== newDate || oldTime !== newTime)
            ? `Запис перенесено на ${newDate} о ${newTime}, а ${oldTime} заблоковано на сайті!`
            : `Запис перенесено на ${newDate} о ${newTime}!`
        );
        loadDashboard();
      } catch (ex) {
        err.textContent = ex.message;
        err.style.display = "block";
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    document.getElementById("closeEditSvcBtn")?.addEventListener("click", closeEditServicesModal);
    document.getElementById("cancelEditSvcBtn")?.addEventListener("click", closeEditServicesModal);
    document.getElementById("editServicesModal")?.addEventListener("click", (e) => {
      if (e.target.id === "editServicesModal") closeEditServicesModal();
    });
    document.getElementById("esPrimaryService")?.addEventListener("change", syncEditServicesUi);
    document.getElementById("editServicesForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const err = document.getElementById("esError");
      err.style.display = "none";
      const bk = state.editServicesTarget;
      const primaryId = document.getElementById("esPrimaryService").value;
      const extraIds = [...document.querySelectorAll("#esExtrasList .js-es-extra:checked")]
        .map((cb) => cb.value)
        .filter((id) => id && id !== primaryId);
      if (!bk || !primaryId) {
        err.textContent = "Оберіть основну процедуру";
        err.style.display = "block";
        return;
      }
      try {
        await api(`/api/admin/bookings/${bk.id}`, {
          method: "PATCH",
          body: JSON.stringify({ service_id: primaryId, extra_service_ids: extraIds }),
        });
        closeEditServicesModal();
        toast("Процедури та суму візиту оновлено!");
        await loadDashboard();
        if (state.finData || state.activeTab === "finance") loadFinance();
        if (state.holterData || primaryId === "holter_12" || extraIds.includes("holter_12") || isHolterBooking(bk)) loadHolter();
      } catch (ex) {
        err.textContent = ex.message;
        err.style.display = "block";
      }
    });

    document.querySelectorAll("#tab-schedule .seg-btn[data-range]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#tab-schedule .seg-btn[data-range]").forEach((b) => b.classList.remove("is-active"));
        btn.classList.add("is-active");
        state.range = btn.dataset.range;
        syncScheduleExportLabel();
        loadDashboard();
      });
    });

    document.getElementById("schedApplyRangeBtn")?.addEventListener("click", () => {
      state.schedFrom = document.getElementById("schedFrom")?.value || state.schedFrom;
      state.schedTo = document.getElementById("schedTo")?.value || state.schedTo;
      state.range = "custom";
      syncScheduleExportLabel();
      loadDashboard();
    });

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tab = btn.dataset.tab;
        state.activeTab = tab;
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("is-active", b === btn));
        ["schedule", "finance", "holter", "callbacks", "blocks", "content", "settings"].forEach((id) => {
          document.getElementById(`tab-${id}`).style.display = id === tab ? "block" : "none";
        });
        if (tab === "holter") loadHolter();
        if (tab === "finance") loadFinance();
      });
    });

    document.querySelectorAll(".js-fin-mode").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.finMode = btn.dataset.mode;
        syncFinanceBounds();
        if (state.finMode !== "custom") loadFinance();
      });
    });
    document.getElementById("finPrevBtn")?.addEventListener("click", () => {
      if (state.finMode === "custom") return;
      state.finAnchor = shiftIsoByMode(state.finAnchor, state.finMode, -1);
      syncFinanceBounds();
      loadFinance();
    });
    document.getElementById("finNextBtn")?.addEventListener("click", () => {
      if (state.finMode === "custom") return;
      state.finAnchor = shiftIsoByMode(state.finAnchor, state.finMode, 1);
      syncFinanceBounds();
      loadFinance();
    });
    document.getElementById("finTodayBtn")?.addEventListener("click", () => {
      state.finAnchor = todayIsoLocal();
      if (state.finMode === "custom") state.finMode = "month";
      syncFinanceBounds();
      loadFinance();
    });
    document.getElementById("finApplyBtn")?.addEventListener("click", () => {
      state.finFrom = document.getElementById("finFrom").value || state.finFrom;
      state.finTo = document.getElementById("finTo").value || state.finTo;
      state.finMode = "custom";
      syncFinanceBounds();
      loadFinance();
    });
    document.getElementById("exportFinanceCsvBtn")?.addEventListener("click", exportFinanceCsv);
    document.getElementById("exportFinanceYearBtn")?.addEventListener("click", () => {
      const y = (state.finFrom || state.finAnchor || state.date).slice(0, 4);
      exportClinicYearCsv(y);
    });

    document.querySelectorAll(".js-hk-mode").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.holterMode = btn.dataset.mode;
        syncHolterBounds();
        if (state.holterMode !== "custom") loadHolter();
      });
    });
    document.getElementById("prevHolterMonthBtn")?.addEventListener("click", () => shiftHolterPeriod(-1));
    document.getElementById("nextHolterMonthBtn")?.addEventListener("click", () => shiftHolterPeriod(1));
    document.getElementById("holterTodayBtn")?.addEventListener("click", () => {
      state.holterAnchor = todayIsoLocal();
      if (state.holterMode === "custom") state.holterMode = "month";
      syncHolterBounds();
      loadHolter();
    });
    document.getElementById("holterApplyBtn")?.addEventListener("click", () => {
      state.holterFrom = document.getElementById("holterFrom").value || state.holterFrom;
      state.holterTo = document.getElementById("holterTo").value || state.holterTo;
      state.holterMode = "custom";
      syncHolterBounds();
      loadHolter();
    });
    document.getElementById("exportHolterCsvBtn").addEventListener("click", exportHolterCsv);
    document.getElementById("exportHolterYearCsvBtn").addEventListener("click", exportHolterYearCsv);
    document.getElementById("markMonthHolterPaidBtn").addEventListener("click", async () => {
      if (!confirm(`Позначити всі розшифровки за ${state.holterLabel || `${state.holterFrom} — ${state.holterTo}`} (де вказано суму) як виплачені Скакуну О. З.?`)) return;
      await api("/api/admin/holter", {
        method: "POST",
        body: JSON.stringify({ action: "mark_period_paid", from: state.holterFrom, to: state.holterTo }),
      });
      toast("Усі розшифровки за період позначено виплаченими!");
      loadHolter();
    });

    const closeHolterModal = () => document.getElementById("manualHolterModal").classList.remove("is-open");
    document.getElementById("openManualHolterBtn").addEventListener("click", () => {
      document.getElementById("manualHolterForm").reset();
      document.getElementById("mhDate").value = todayIsoLocal();
      document.getElementById("mhTotalPrice").value = 1800;
      document.getElementById("mhError").style.display = "none";
      document.getElementById("manualHolterModal").classList.add("is-open");
    });
    document.getElementById("closeHolterModalBtn").addEventListener("click", closeHolterModal);
    document.getElementById("cancelHolterModalBtn").addEventListener("click", closeHolterModal);
    document.getElementById("manualHolterModal").addEventListener("click", (e) => {
      if (e.target.id === "manualHolterModal") closeHolterModal();
    });
    document.getElementById("manualHolterForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const err = document.getElementById("mhError");
      err.style.display = "none";
      try {
        const dtVal = document.getElementById("mhDate").value;
        await api("/api/admin/holter", {
          method: "POST",
          body: JSON.stringify({
            kind: "manual_add",
            visit_date: dtVal,
            patient_name: document.getElementById("mhPatient").value.trim(),
            total_price: Number(document.getElementById("mhTotalPrice").value || 1800),
            fee: Number(document.getElementById("mhFee").value || 0),
            note: document.getElementById("mhNote").value.trim(),
          }),
        });
        closeHolterModal();
        state.holterAnchor = dtVal;
        syncHolterBounds();
        toast("Розшифровку додано в облік!");
        loadHolter();
      } catch (ex) {
        err.textContent = ex.message;
        err.style.display = "block";
      }
    });

    document.getElementById("phoneBookingForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const err = document.getElementById("pbError");
      err.style.display = "none";
      const chosenDate = document.getElementById("pbDate").value;
      const chosenTime = isUnplannedMode
        ? document.getElementById("pbTimeCustom").value
        : document.getElementById("pbTime").value;
      const chosenSvcId = document.getElementById("pbService").value;
      const chosenSvc = state.catalog?.services?.find((s) => s.id === chosenSvcId);
      const prepCheck = document.getElementById("pbPrepConfirmed");
      if (chosenSvc?.prep && prepCheck && !prepCheck.checked) {
        err.textContent = "Позначте галочкою, що ви попередили пацієнта про правила підготовки до цієї процедури.";
        err.style.display = "block";
        return;
      }
      if (!chosenDate || !chosenTime) {
        err.textContent = "Оберіть коректну дату та час";
        err.style.display = "block";
        return;
      }
      const rawNotes = document.getElementById("pbNotes").value.trim();
      const notes = isUnplannedMode ? (rawNotes ? `⚡ Позапланово · ${rawNotes}` : "⚡ Позаплановий запис") : rawNotes;

      try {
        await api("/api/admin/bookings", {
          method: "POST",
          body: JSON.stringify({
            patient_name: document.getElementById("pbName").value.trim(),
            patient_phone: document.getElementById("pbPhone").value.trim(),
            birth_date: document.getElementById("pbDob")?.value || "",
            service_id: document.getElementById("pbService").value,
            visit_date: chosenDate,
            visit_time: chosenTime,
            payment_status: document.getElementById("pbPayment").value,
            notes,
            unplanned: isUnplannedMode,
            source: "phone",
            status: "confirmed",
          }),
        });
        if (activeCallbackId) {
          await api(`/api/admin/callbacks/${activeCallbackId}`, {
            method: "PATCH",
            body: JSON.stringify({ status: "booked" }),
          });
          activeCallbackId = null;
        }
        closePhoneModal();
        state.date = chosenDate;
        document.getElementById("datePicker").value = chosenDate;
        toast(isUnplannedMode ? "Позаплановий запис додано (і надіслано в TG)!" : "Запис додано в розклад і надіслано в Telegram!");
        loadDashboard();
        if (document.getElementById("pbService").value === "holter_12") loadHolter();
      } catch (ex) {
        err.textContent = ex.message;
        err.style.display = "block";
      }
    });

    document.getElementById("blockForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      await api("/api/admin/blocks", {
        method: "POST",
        body: JSON.stringify({
          block_date: document.getElementById("blockDate").value,
          block_time: document.getElementById("blockTime").value,
          reason: document.getElementById("blockReason").value.trim(),
        }),
      });
      document.getElementById("blockReason").value = "";
      toast("Час заблоковано");
      loadDashboard();
    });

    document.getElementById("contentForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const service_prices = {};
      document.querySelectorAll(".js-svc-price").forEach((inp) => {
        service_prices[inp.dataset.id] = Number(inp.value) || 0;
      });
      const res = await api("/api/admin/content", {
        method: "POST",
        body: JSON.stringify({
          clinic: {
            work_hours: document.getElementById("edHours").value.trim(),
            equipment: document.getElementById("edEquipment").value.trim(),
          },
          doctors: {
            marta: {
              bio: document.getElementById("edMartaBio").value.trim(),
              extra_note: document.getElementById("edMartaExtra").value.trim(),
            },
            oleksiy: {
              bio: document.getElementById("edOleksiyBio").value.trim(),
            },
            diana: {
              bio: document.getElementById("edDianaBio")?.value.trim() || "",
            },
          },
          service_prices,
        }),
      });
      state.catalog = res.catalog;
      populateModalCatalog();
      toast("Зміни збережено та оновлено на сайті!");
    });

    document.getElementById("uploadGalleryInput").addEventListener("change", (e) => uploadPhoto(e.target, "gallery"));
    document.getElementById("uploadMartaInput").addEventListener("change", (e) => uploadPhoto(e.target, "marta"));
    document.getElementById("uploadOleksiyInput").addEventListener("change", (e) => uploadPhoto(e.target, "oleksiy"));
    document.getElementById("uploadDianaInput")?.addEventListener("change", (e) => uploadPhoto(e.target, "diana"));

    document.querySelectorAll(".js-bot-setting").forEach((el) => {
      el.addEventListener("change", updateBotPwRequirementUi);
      el.addEventListener("input", updateBotPwRequirementUi);
    });

    document.getElementById("settingsForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const botChanged = updateBotPwRequirementUi();
        const confirmPw = (document.getElementById("botConfirmPassword")?.value || "").trim();
        if (botChanged && !confirmPw) {
          document.getElementById("botConfirmPassword")?.focus();
          return toast("Введіть поточний пароль адмінки для збереження змін бота");
        }
        await api("/api/admin/settings", {
          method: "POST",
          body: JSON.stringify({
            telegram_enabled: document.getElementById("tgEnabled").checked,
            telegram_bot_token: document.getElementById("tgToken").value.trim(),
            telegram_chat_id: document.getElementById("tgChatId").value.trim(),
            bot_prefs: readCurrentBotPrefsFromForm(),
            checkbox_enabled: Boolean(document.getElementById("cbEnabled")?.checked),
            checkbox_license_key: (document.getElementById("cbLicenseKey")?.value || "").trim(),
            checkbox_cashier_pin: (document.getElementById("cbCashierPin")?.value || "").trim(),
            confirm_password: confirmPw,
            weekday_start: document.getElementById("wdStart").value,
            weekday_end: document.getElementById("wdEnd").value,
            saturday_open: document.getElementById("saturdayOpen").checked,
            sunday_open: document.getElementById("sundayOpen").checked,
          }),
        });
        await loadSettings();
        state.catalog = await fetch("/api/catalog").then((r) => r.json());
        populateContentEditor();
        populateBlockTimeOptions();
        await loadDashboard();
        loadCheckboxStatus();
        toast("Налаштування бота, ПРРО та графіка збережено!");
      } catch (ex) {
        toast("Помилка: " + ex.message);
      }
    });

    document.getElementById("sendPwCodeBtn")?.addEventListener("click", async () => {
      const btn = document.getElementById("sendPwCodeBtn");
      try {
        btn.disabled = true;
        await api("/api/admin/password-code", { method: "POST" });
        toast("6-значний код надіслано в Telegram (діє 10 хв)!");
        document.getElementById("pwResetCode")?.focus();
      } catch (ex) {
        toast("Помилка: " + ex.message);
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("changePasswordForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const newPw = (document.getElementById("newPassword")?.value || "").trim();
      const code = (document.getElementById("pwResetCode")?.value || "").trim();
      if (newPw.length < 6) return toast("Новий пароль має містити щонайменше 6 символів");
      if (!/^\d{6}$/.test(code)) return toast("Спочатку натисніть «Надіслати код у TG» та введіть 6 цифр");
      try {
        const res = await api("/api/admin/change-password", {
          method: "POST",
          body: JSON.stringify({ new_password: newPw, code }),
        });
        if (res.token) {
          state.token = res.token;
          localStorage.setItem("ehopuls_admin_token", res.token);
        }
        document.getElementById("newPassword").value = "";
        document.getElementById("pwResetCode").value = "";
        toast("Пароль успішно змінено! Старі пристрої розлогінено.");
      } catch (ex) {
        toast("Помилка: " + ex.message);
      }
    });

    document.getElementById("logoutAllBtn")?.addEventListener("click", async () => {
      const pw = (document.getElementById("logoutAllPassword")?.value || "").trim();
      if (!pw) {
        document.getElementById("logoutAllPassword")?.focus();
        return toast("Введіть поточний пароль адмінки");
      }
      if (!confirm("Завершити сесію на всіх інших телефонах і комп’ютерах?")) return;
      try {
        const res = await api("/api/admin/logout-all", {
          method: "POST",
          body: JSON.stringify({ confirm_password: pw }),
        });
        if (res.token) {
          state.token = res.token;
          localStorage.setItem("ehopuls_admin_token", res.token);
        }
        document.getElementById("logoutAllPassword").value = "";
        toast("Усі інші пристрої розлогінено!");
      } catch (ex) {
        toast("Помилка: " + ex.message);
      }
    });

    document.getElementById("testTgBtn").addEventListener("click", async () => {
      try {
        await api("/api/admin/telegram-test", {
          method: "POST",
          body: JSON.stringify({
            telegram_bot_token: document.getElementById("tgToken").value.trim(),
            telegram_chat_id: document.getElementById("tgChatId").value.trim(),
          }),
        });
        toast("Тестове повідомлення надіслано в Telegram!");
      } catch (ex) {
        toast(ex.message);
      }
    });

    document.getElementById("cbRefreshShiftBtn")?.addEventListener("click", async () => {
      await loadCheckboxStatus();
      toast("Стан каси Checkbox оновлено");
    });

    document.getElementById("cbTestStatusBtn")?.addEventListener("click", async () => {
      try {
        const st = await api("/api/admin/checkbox/status");
        if (!st.configured) return toast("Спочатку введіть Ключ ліцензії та PIN-код і натисніть «Зберегти налаштування»");
        if (!st.connected) return toast("Помилка підключення: " + (st.error || "перевірте ключ і PIN"));
        toast(`Підключено! ${st.is_test ? "Тестова каса" : "Каса ПРРО"} ${st.fiscal_number || ""} · ${st.cashier_name || ""}`);
        loadCheckboxStatus();
      } catch (ex) {
        toast("Помилка: " + ex.message);
      }
    });

    document.getElementById("cbOpenShiftBtn")?.addEventListener("click", async () => {
      const btn = document.getElementById("cbOpenShiftBtn");
      try {
        btn.disabled = true;
        btn.textContent = "Відкриваємо…";
        await api("/api/admin/checkbox/shift/open", { method: "POST" });
        toast("Касову зміну Checkbox відкрито!");
        await loadCheckboxStatus();
      } catch (ex) {
        toast("Помилка відкриття зміни: " + ex.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "▶ Відкрити зміну";
      }
    });

    document.getElementById("cbCloseShiftBtn")?.addEventListener("click", async () => {
      if (!confirm("Закрити поточну касову зміну Checkbox і сформувати Z-звіт за день?")) return;
      const btn = document.getElementById("cbCloseShiftBtn");
      try {
        btn.disabled = true;
        btn.textContent = "Закриваємо…";
        const res = await api("/api/admin/checkbox/shift/close", { method: "POST" });
        toast("Зміну закрито, Z-звіт сформовано!");
        await loadCheckboxStatus();
        if (res.z_report) openZReportModal(res.z_report);
      } catch (ex) {
        toast("Помилка закриття зміни: " + ex.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "■ Закрити зміну (Z-звіт)";
      }
    });

    document.getElementById("cbLastZReportBtn")?.addEventListener("click", async () => {
      document.getElementById("checkboxZReportModal").classList.add("is-open");
      const targetDate = state.date || todayIsoLocal();
      const dateInp = document.getElementById("cbZDate");
      if (dateInp) dateInp.value = targetDate;
      try {
        const res = await api(`/api/admin/checkbox/zreport?date=${encodeURIComponent(targetDate)}`);
        if (res.z_report) {
          openZReportModal(res.z_report, res.z_reports || [], res.date || targetDate);
        } else {
          const latest = await api("/api/admin/checkbox/zreport/latest");
          openZReportModal(latest.z_report, latest.z_reports || [], latest.date || targetDate);
        }
      } catch (ex) {
        toast("Помилка: " + ex.message);
      }
    });

    document.getElementById("cbZLoadDateBtn")?.addEventListener("click", () => {
      loadZReportForDate(document.getElementById("cbZDate")?.value);
    });
    document.getElementById("cbZDate")?.addEventListener("change", (e) => {
      if (e.target.value) loadZReportForDate(e.target.value);
    });
    document.getElementById("cbZTodayBtn")?.addEventListener("click", () => {
      const td = todayIsoLocal();
      const inp = document.getElementById("cbZDate");
      if (inp) inp.value = td;
      loadZReportForDate(td);
    });
    document.getElementById("cbZShiftSelect")?.addEventListener("change", (e) => {
      const idx = Number(e.target.value || 0);
      const item = state.cbZReportsList[idx];
      if (item) renderSelectedZReport(item, document.getElementById("cbZDate")?.value || item.date);
    });

    document.getElementById("closeCbZBtn")?.addEventListener("click", closeZReportModal);
    document.getElementById("closeCbZFooterBtn")?.addEventListener("click", closeZReportModal);
    document.getElementById("checkboxZReportModal")?.addEventListener("click", (e) => {
      if (e.target.id === "checkboxZReportModal") closeZReportModal();
    });
    document.getElementById("cbZPrintBtn")?.addEventListener("click", () => {
      if (state.cbLastZReport) printZReportText(state.cbLastZReport);
    });

    document.getElementById("closeCbPayBtn")?.addEventListener("click", closeCheckboxPayModal);
    document.getElementById("cancelCbPayBtn")?.addEventListener("click", closeCheckboxPayModal);
    document.getElementById("checkboxPayModal")?.addEventListener("click", (e) => {
      if (e.target.id === "checkboxPayModal") closeCheckboxPayModal();
    });
    document.getElementById("cbPaySubmitBtn")?.addEventListener("click", async () => {
      const bk = state.cbPayTarget;
      const payType = state.cbPayType;
      const err = document.getElementById("cbPayError");
      const btn = document.getElementById("cbPaySubmitBtn");
      if (!bk || !payType) return;
      err.style.display = "none";
      btn.disabled = true;
      btn.textContent = "Фіскалізація чека…";
      try {
        const res = await api("/api/admin/checkbox/receipt", {
          method: "POST",
          body: JSON.stringify({ booking_id: bk.id, payment_status: payType }),
        });
        closeCheckboxPayModal();
        toast(`Чек ${res.receipt?.fiscal_code || ""} сформовано!`);
        await loadDashboard();
        loadCheckboxStatus();
        if (state.finData || state.activeTab === "finance") loadFinance();
        if (res.receipt) openCheckboxDoneModal(res.receipt);
      } catch (ex) {
        err.textContent = ex.message;
        err.style.display = "block";
        btn.disabled = false;
        btn.textContent = "🧾 Підтвердити і видати чек";
      }
    });

    document.getElementById("closeCbDoneBtn")?.addEventListener("click", closeCheckboxDoneModal);
    document.getElementById("checkboxDoneModal")?.addEventListener("click", (e) => {
      if (e.target.id === "checkboxDoneModal") closeCheckboxDoneModal();
    });
    document.getElementById("cbDonePrintBtn")?.addEventListener("click", () => {
      if (state.cbDoneReceipt?.receipt_id) printCheckboxReceipt(state.cbDoneReceipt.receipt_id);
    });
    document.getElementById("cbDoneCopyBtn")?.addEventListener("click", async () => {
      const url = state.cbDoneReceipt?.url || (state.cbDoneReceipt?.receipt_id ? `https://check.checkbox.ua/${state.cbDoneReceipt.receipt_id}` : "");
      if (!url) return;
      try {
        await navigator.clipboard.writeText(`Ваш фіскальний чек «ЕХО ПУЛЬС»: ${url}`);
        toast("Посилання на чек скопійовано — можна вставити у Viber/SMS!");
      } catch {
        prompt("Скопіюйте посилання на чек:", url);
      }
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible" || !state.token) return;
      if (document.querySelector(".modal-backdrop.is-open")) return;
      if (Date.now() - state.lastRefreshAt < 15000) return;
      state.lastRefreshAt = Date.now();
      loadDashboard().catch(() => {});
      if (state.activeTab === "finance") loadFinance().catch(() => {});
      if (state.activeTab === "holter") loadHolter().catch(() => {});
    });

    if (state.token) {
      enterApp().catch(() => logout());
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
