/* ==========================================================================
   ЕХО ПУЛЬС — Live Admin Sync for Dedicated SEO Service Pages
   Автоматично підтягує актуальні ціни, фото лікарів, телефон і графік з адмінки
   ========================================================================== */
(function () {
  function fmtPrice(v) {
    const n = Number(v || 0);
    return `${n.toLocaleString("uk-UA")} ₴`;
  }

  async function syncFromCatalog() {
    try {
      const res = await fetch("/api/catalog");
      if (!res.ok) return;
      const cat = await res.json();

      const svcMap = {};
      (cat.services || []).forEach((s) => {
        svcMap[s.id] = s;
      });
      const docMap = {};
      (cat.doctors || []).forEach((d) => {
        docMap[d.id] = d;
      });

      document.querySelectorAll("[data-service-price]").forEach((el) => {
        const s = svcMap[el.dataset.servicePrice];
        if (s) el.textContent = fmtPrice(s.price);
      });

      document.querySelectorAll("[data-service-dur]").forEach((el) => {
        const s = svcMap[el.dataset.serviceDur];
        if (s) el.textContent = s.duration >= 60 ? "~1 год" : `~${s.duration} хв`;
      });

      document.querySelectorAll("[data-doctor-photo]").forEach((el) => {
        const d = docMap[el.dataset.doctorPhoto];
        if (d && d.photo) el.src = d.photo;
      });

      document.querySelectorAll("[data-doctor-name]").forEach((el) => {
        const d = docMap[el.dataset.doctorName];
        if (d && d.name) el.textContent = d.name;
      });

      document.querySelectorAll("[data-doctor-role]").forEach((el) => {
        const d = docMap[el.dataset.doctorRole];
        if (d && d.role) el.textContent = d.role;
      });

      document.querySelectorAll("[data-doctor-bio]").forEach((el) => {
        const d = docMap[el.dataset.doctorBio];
        if (d && d.bio) el.textContent = d.bio;
      });

      if (cat.clinic) {
        document.querySelectorAll("[data-clinic-hours]").forEach((el) => {
          if (cat.clinic.work_hours) el.textContent = cat.clinic.work_hours;
        });
        document.querySelectorAll("[data-clinic-address]").forEach((el) => {
          if (cat.clinic.address) el.textContent = cat.clinic.address;
        });
        document.querySelectorAll("[data-clinic-phone]").forEach((el) => {
          if (cat.clinic.phone_display) el.textContent = cat.clinic.phone_display;
          if (el.tagName === "A" && cat.clinic.phone_raw) el.href = `tel:${cat.clinic.phone_raw}`;
        });
      }
    } catch (_) {
      // Якщо API недоступний, залишаються статичні актуальні дані з HTML
    }
  }

  document.addEventListener("DOMContentLoaded", syncFromCatalog);
})();
