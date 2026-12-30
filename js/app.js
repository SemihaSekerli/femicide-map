/* We Were Born Equal — site logic */
(function () {
  "use strict";

  /* ---------- language ---------- */
  let lang = "en", savedLang = null;
  try { savedLang = localStorage.getItem("uah-lang"); } catch (e) {}
  if (savedLang === "tr" || savedLang === "en") lang = savedLang;
  const T = k => (window.I18N[lang] && window.I18N[lang][k]) || window.I18N.en[k] || k;
  const V = s => {                      // translate a data value (EN only); keeps Turkish if unknown
    if (s == null || s === "") return "–";
    if (lang === "tr") return s;
    return String(s).split(/\s*,\s*/).map(p => window.VALUE_EN[p] || p).join(", ");
  };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtDate = iso => {
    if (!iso) return "–";
    return new Date(iso + "T00:00:00").toLocaleDateString(lang === "tr" ? "tr-TR" : "en-US",
      { day: "numeric", month: "long", year: "numeric" });
  };
  const nf = n => n.toLocaleString(lang === "tr" ? "tr-TR" : "en-US");

  function applyLang() {
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-i18n]").forEach(el => { el.textContent = T(el.dataset.i18n); });
    document.querySelectorAll("[data-i18n-html]").forEach(el => { el.innerHTML = T(el.dataset.i18nHtml); });
    document.querySelectorAll(".lang button").forEach(b => b.setAttribute("aria-pressed", b.dataset.lang === lang));
    document.title = T("title") + (lang === "tr" ? ": Toplumsal Cinsiyet Eşitsizliği, Şiddet ve Kadın Cinayetleri" : ": Gender Inequality, Violence and Femicide");
  }
  document.querySelectorAll(".lang button").forEach(b => b.addEventListener("click", () => {
    lang = b.dataset.lang;
    try { localStorage.setItem("uah-lang", lang); } catch (e) {}
    applyLang(); buildControls(); renderTurkey();
  }));

  /* ---------- data ---------- */
  const C = window.CASES || { fields: [], rows: [] };
  const cases = C.rows.map(r => Object.fromEntries(C.fields.map((f, i) => [f, r[i]])));
  const I = window.INJURED || { fields: [], rows: [] };
  const injured = I.rows.map(r => Object.fromEntries(I.fields.map((f, i) => [f, r[i]])));
  injured.forEach(c => { c.id = "b-" + c.slug; c.injured = true; });
  const yearsOf = arr => [...new Set(arr.map(c => c.year))].filter(y => y >= 2008).sort((a, b) => a - b);   // a few source dates are typos (e.g. 2001); those women stay under "All years"
  const years = yearsOf(cases);
  const GROUPS = ["all", "partner", "ex", "family", "acq", "stranger", "unknown"];
  let year = "all", group = "all", dataset = "killed";            // dataset: "killed" (Anıt Sayaç) | "injured" (bianet)
  const active = () => (dataset === "killed" ? cases : injured);
  const activeYears = () => yearsOf(active());

  /* ---------- language question (full screen, nothing behind it) ---------- */
  let chooserNext = null;
  function askLanguage(next) {
    const ch = document.getElementById("chooser");
    if (!ch) { next && next(); return; }
    chooserNext = next || null;
    ch.hidden = false;
    const first = ch.querySelector("button"); if (first) first.focus();
  }

  /* ---------- tabs ---------- */
  let worldDrawn = false;
  document.querySelectorAll(".tabs button").forEach(b => b.addEventListener("click", () => {
    const tab = b.dataset.tab;
    document.querySelectorAll(".tabs button").forEach(x => x.setAttribute("aria-selected", x === b));
    document.querySelectorAll(".tab-panel").forEach(p => { p.hidden = p.id !== "panel-" + tab; });
    if (tab === "turkey") { renderTROverview(); setTimeout(() => trMap.invalidateSize(), 50); }
    if (tab === "world") { if (!worldDrawn) drawWorld(); else if (globe) globe.resume(); setTimeout(() => worldMap.invalidateSize(), 50); }
    else if (globe) globe.pause();
  }));

  /* ---------- Turkey: entry cards. The blood intro plays ONLY here ---------- */
  function enterData(k) {
    dataset = k; year = "all"; group = "all";
    document.getElementById("tr-explore").hidden = false;
    buildControls();
    playIntro(() => {
      trMap.invalidateSize(); trMap.fitBounds(trLayer.getBounds(), { padding: [8, 8] }); renderTurkey();
      document.getElementById("tr-explore").scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }
  document.querySelectorAll("[data-enter]").forEach(b => b.addEventListener("click", () => enterData(b.dataset.enter)));

  /* ---------- Turkey overview: gender (in)equality over time (UNDP) ---------- */
  function renderTROverview() {
    const t = window.TR_TREND, w = (window.WORLD || {})["792"];
    if (!t || !w || !window.d3) return;
    const f1 = v => (v == null ? "–" : (Math.round(v * 10) / 10).toLocaleString(lang === "tr" ? "tr-TR" : "en-US"));
    const i1990 = t.gii.findIndex(v => v != null);
    document.getElementById("tr-ov-stats").innerHTML = `
      <div><b>${t.gii[i1990].toFixed(3)} → ${w.gii.toFixed(3)}</b><span>${T("ov_gii").replace("{y}", t.years[i1990])}</span></div>
      <div><b>${ord(w.gii_rank)}</b><span>${T("ov_rank")}</span></div>
      <div><b>${pct(f1(w.parl_f))}</b><span>${T("w_parl")}</span></div>
      <div><b>${pct(f1(w.se_f))} / ${pct(f1(w.se_m))}</b><span>${T("ov_edu")}</span></div>
      <div><b>${pct(f1(w.lfpr_f))} / ${pct(f1(w.lfpr_m))}</b><span>${T("ov_lf")}</span></div>`;

    // line chart: GII over time
    const box = document.getElementById("tr-trend"); box.innerHTML = "";
    const W = box.clientWidth || 480, H = 230, m = { t: 14, r: 16, b: 26, l: 40 };
    const pts = t.years.map((y, i) => [y, t.gii[i]]).filter(p => p[1] != null);
    const x = d3.scaleLinear([pts[0][0], 2023], [m.l, W - m.r]);
    const yS = d3.scaleLinear([0, 0.7], [H - m.b, m.t]);
    const svg = d3.select(box).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", "100%");
    svg.append("g").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(6).tickFormat(d3.format("d"))).attr("class", "axis");
    svg.append("g").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(yS).ticks(4).tickSize(-(W - m.l - m.r))).attr("class", "axis grid");
    svg.append("path").datum(pts).attr("fill", "none").attr("stroke", "#ff2a3d").attr("stroke-width", 2.5)
      .attr("d", d3.line(p => x(p[0]), p => yS(p[1])));
    const last = pts[pts.length - 1];
    svg.append("circle").attr("cx", x(last[0])).attr("cy", yS(last[1])).attr("r", 4).attr("fill", "#ff2a3d");
    svg.append("text").attr("x", x(last[0]) - 6).attr("y", yS(last[1]) - 10).attr("text-anchor", "end").attr("class", "lbl").text(last[1].toFixed(3));
    svg.append("text").attr("x", x(pts[0][0]) + 6).attr("y", yS(pts[0][1]) - 8).attr("class", "lbl").text(pts[0][1].toFixed(3));

    // bars: women vs men
    const g = document.getElementById("tr-gap"); g.innerHTML = "";
    const rows = [[T("ov_eduShort"), w.se_f, w.se_m], [T("ov_lfShort"), w.lfpr_f, w.lfpr_m], [T("ov_parlShort"), w.parl_f, 100 - w.parl_f]];
    g.innerHTML = rows.map(([lab, fv, mv]) => `
      <div class="gap-row"><p>${lab}</p>
        <div class="gap-bar"><span class="f" style="width:${fv}%"></span><em>${T("women")} ${pct(f1(fv))}</em></div>
        <div class="gap-bar"><span class="m" style="width:${mv}%"></span><em>${T("ov_men")} ${pct(f1(mv))}</em></div></div>`).join("");
  }

  /* ---------- controls ---------- */
  function buildControls() {
    const db = document.getElementById("datasets");
    if (db) {
      db.innerHTML = "";
      [["killed", "ds_killed"], ["injured", "ds_injured"]].forEach(([k, label]) => {
        const b = document.createElement("button");
        b.textContent = T(label);
        b.setAttribute("aria-pressed", k === dataset);
        b.addEventListener("click", () => {
          dataset = k;
          if (year !== "all" && !activeYears().includes(year)) year = "all";
          buildControls(); renderTurkey();
        });
        db.appendChild(b);
      });
    }
    const yb = document.getElementById("years");
    yb.innerHTML = "";
    ["all", ...activeYears()].forEach(y => {
      const b = document.createElement("button");
      b.textContent = y === "all" ? T("allYears") : y;
      b.setAttribute("aria-pressed", String(y) === String(year));
      b.addEventListener("click", () => { year = y; buildControls(); renderTurkey(); });
      yb.appendChild(b);
    });
    const gb = document.getElementById("groups");
    gb.innerHTML = "";
    GROUPS.forEach(g => {
      const b = document.createElement("button");
      b.textContent = T("g_" + g);
      b.setAttribute("aria-pressed", g === group);
      b.addEventListener("click", () => { group = g; buildControls(); renderTurkey(); });
      gb.appendChild(b);
    });
  }

  const current = () => active().filter(c =>
    (year === "all" || c.year === year) && (group === "all" || c.group === group));

  /* ---------- Turkey map (Leaflet, no tile layer = no API key needed) ---------- */
  const trMap = L.map("tr-map", { zoomSnap: 0.25, attributionControl: false, scrollWheelZoom: false });
  const EDGE = "#3a3a3a";
  const trLayer = L.geoJSON(window.TR_GEO, {
    style: () => ({ weight: 0.7, color: EDGE, fillOpacity: 1, fillColor: "#0a0a0a" }),
    onEachFeature: (f, layer) => {
      layer.on({
        mouseover: e => { e.target.setStyle({ weight: 2, color: "#ffffff" }); e.target.bringToFront(); },
        mouseout: e => e.target.setStyle({ weight: 0.7, color: EDGE }),
        click: () => openProvince(f.properties.name),
      });
    },
  }).addTo(trMap);
  trMap.setView([39, 35.2], 6);                 // fixed start view (the map may be hidden now); re-fitted when it opens

  /* heat ramp: black -> deep red -> bright red -> pale (hottest) */
  const RAMP = ["#2a0006", "#4d020d", "#6b0715", "#8f0a1c", "#b30f24", "#d3122c", "#ff2a3d", "#ff6b6b", "#ffb3b3"];
  function colorFor(n, max) {
    if (!n) return "#0a0a0a";
    const t = Math.sqrt(n / max);                       // sqrt so provinces with few cases stay visible
    return RAMP[Math.min(RAMP.length - 1, Math.floor(t * (RAMP.length - 0.001)))];
  }

  /* glowing heat layer: one point per woman, placed at a random spot inside her province
     (never an exact address). Same woman = same spot every time (seeded by her id). */
  const provFeature = new Map(window.TR_GEO.features.map(f => [f.properties.name, f]));
  const rings = f => (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates);
  function inside(pt, f) {
    let hit = false;
    rings(f).forEach(poly => {
      const ring = poly[0];
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j];
        if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) hit = !hit;
      }
    });
    return hit;
  }
  const bboxCache = new Map();
  function bbox(f) {
    if (!bboxCache.has(f)) {
      let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
      rings(f).forEach(p => p[0].forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }));
      bboxCache.set(f, [x0, y0, x1, y1]);
    }
    return bboxCache.get(f);
  }
  function seeded(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; }; }
  const spotCache = new Map();
  function spotFor(c) {
    if (spotCache.has(c.id)) return spotCache.get(c.id);
    const f = provFeature.get(c.province); if (!f) return null;
    const [x0, y0, x1, y1] = bbox(f), rnd = seeded(c.id);
    let pt = null;
    for (let k = 0; k < 60 && !pt; k++) { const p = [x0 + rnd() * (x1 - x0), y0 + rnd() * (y1 - y0)]; if (inside(p, f)) pt = p; }
    if (!pt) pt = [(x0 + x1) / 2, (y0 + y1) / 2];
    spotCache.set(c.id, pt);
    return pt;
  }
  const heat = L.heatLayer ? L.heatLayer([], {
    radius: 16, blur: 22, maxZoom: 8, minOpacity: 0.35,
    gradient: { 0.2: "#4d020d", 0.45: "#b30f24", 0.7: "#ff2a3d", 0.9: "#ff8a8a", 1: "#ffe5e5" },
  }) : null;                                   // added to the map only once it is visible

  function renderTurkey() {
    const list = current();
    const byProv = new Map();
    list.forEach(c => { if (c.province) byProv.set(c.province, (byProv.get(c.province) || 0) + 1); });
    const max = Math.max(1, ...byProv.values());
    trLayer.eachLayer(l => {
      const name = l.feature.properties.name, n = byProv.get(name) || 0;
      l.setStyle({ fillColor: colorFor(n, max) });
      l.unbindTooltip();
      l.bindTooltip(`<strong>${esc(name)}</strong><br>${n} ${n === 1 ? T("woman") : T("women")}`, { sticky: true });
    });
    document.getElementById("tr-legend").innerHTML =
      `<span>1</span><span>${Math.round(max / 4) || ""}</span><span>${max}</span>`;
    if (heat && document.getElementById("tr-map").offsetWidth > 0) {   // the heat library fails on a hidden map
      const pts = list.filter(c => c.province).map(spotFor).filter(Boolean).map(([x, y]) => [y, x, 1]);
      try {
        trMap.invalidateSize();
        if (trMap.getSize().x > 0 && !trMap.hasLayer(heat)) heat.addTo(trMap);
        if (trMap.hasLayer(heat)) heat.setOptions({ max: Math.max(2, Math.round(Math.sqrt(pts.length) / 2)) }); heat.setLatLngs(pts); } catch (e) { /* map not laid out yet */ }
    }

    const pct = g => list.length ? Math.round(100 * list.filter(c => c.group === g).length / list.length) + "%" : "–";
    const prot = list.filter(c => c.protection === "Var").length;
    const noProv = list.filter(c => !c.province).length;
    const ys = activeYears(), inj = dataset === "injured";
    document.querySelector("[data-i18n=mapHint]").textContent = T(inj ? "mapHintI" : "mapHint");
    document.querySelector("[data-i18n=killedBy]").textContent = T(inj ? "harmedBy" : "killedBy");
    document.querySelector("[data-i18n=legendText]").textContent = T(inj ? "legendTextI" : "legendText");
    document.getElementById("tr-summary").innerHTML = `<h3>${T(inj ? "summaryInjured" : "summary")}</h3>
      <div class="row"><span>${T("s_year")}</span><b>${year === "all" ? (ys.length ? `${ys[0]}–${ys[ys.length - 1]}` : "–") : year}</b></div>
      <div class="row"><span>${T(inj ? "s_totalInjured" : "s_total")}</span><b>${nf(list.length)}</b></div>
      <div class="row"><span>${T(inj ? "s_partnerI" : "s_partner")}</span><b>${pct("partner")}</b></div>
      <div class="row"><span>${T(inj ? "s_exI" : "s_ex")}</span><b>${pct("ex")}</b></div>
      <div class="row"><span>${T(inj ? "s_familyI" : "s_family")}</span><b>${pct("family")}</b></div>
      ${inj ? "" : `<div class="row"><span>${T("s_protect")}</span><b>${nf(prot)}</b></div>`}
      ${noProv ? `<div class="row"><span>${T("s_noprov")}</span><b><a href="#" id="noprov-link">${nf(noProv)} · ${T("seeList")}</a></b></div>` : ""}
      ${inj ? `<p class="small" style="margin-top:8px">${T("injuredNote")}</p>` : ""}`;
    const np = document.getElementById("noprov-link");
    if (np) np.addEventListener("click", e => { e.preventDefault(); openProvince(null); });

    const top = [...byProv.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    document.getElementById("tr-top").innerHTML = `<h3>${T("top5")}</h3><ol class="top-list">` +
      top.map(([p, n]) => `<li data-p="${esc(p)}"><span>${esc(p)}</span><b>${nf(n)}</b></li>`).join("") + "</ol>";
    document.querySelectorAll("#tr-top li").forEach(li => li.addEventListener("click", () => openProvince(li.dataset.p)));
  }

  /* ---------- province modal ---------- */
  const modal = document.getElementById("modal");
  const candle = `<svg class="candle" viewBox="0 0 14 22" aria-hidden="true">
    <path d="M7 1c2 3 3 4.5 3 6.2A3 3 0 0 1 7 10a3 3 0 0 1-3-2.8C4 5.5 5 4 7 1z" fill="#e0a84a"/>
    <rect x="4" y="11" width="6" height="10" rx="1" fill="#8b93a1"/></svg>`;
  const wound = `<svg class="candle" viewBox="0 0 24 22" aria-hidden="true">
    <path d="M12 21s-9-5.6-9-12.2A5 5 0 0 1 12 6a5 5 0 0 1 9 2.8C21 15.4 12 21 12 21z" fill="#b30f24"/>
    <path d="M12 6l-2 4 3 2-2 4" fill="none" stroke="#000" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  function openProvince(prov) {
    const list = current().filter(c => prov ? c.province === prov : !c.province)
      .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    document.getElementById("modal-title").textContent = prov || T("noProvTitle");
    document.getElementById("modal-sub").textContent =
      `${nf(list.length)} ${list.length === 1 ? T("woman") : T("women")}` +
      (year === "all" ? "" : ` · ${year}`) + (group === "all" ? "" : ` · ${T("g_" + group)}`) +
      (prov ? "" : ` — ${T("noProvSub")}`);
    let html = "", lastYear = null;
    list.forEach(c => {
      if (year === "all" && c.year !== lastYear) { html += `<p class="year-head">${c.year}</p>`; lastYear = c.year; }
      if (c.injured) {                          // a woman who survived violence (bianet)
        html += `<div class="woman" role="button" tabindex="0" aria-expanded="false">${wound}
          <div><span class="name">${esc(c.name || "–")}</span><br>
          <span class="meta">${fmtDate(c.date)} · ${esc(T("g_" + c.group))}</span></div>
          <div class="details"><p class="story">${esc(c.story)}</p>
          <a href="${esc(c.url)}" target="_blank" rel="noopener">${T("bianetRecord")} ↗</a></div></div>`;
        return;
      }
      const place = [c.province, c.district].filter(Boolean).join(" / ");
      html += `<div class="woman" role="button" tabindex="0" aria-expanded="false">${candle}
        <div><span class="name">${esc(c.name)}</span><br>
        <span class="meta">${fmtDate(c.date)} · ${T("killedByHer")} ${esc(V(c.killer)).toLowerCase()}</span></div>
        <div class="details">${c.photo ? `<div class="clip"><button class="clip-btn" type="button">${T("clipShow")}</button><p class="clip-warn" hidden>${T("clipWarn")} <button class="clip-ok" type="button">${T("clipOk")}</button></p><figure class="photo-wrap" hidden><img class="photo" data-src="${esc(c.photo)}" alt="${T("clipAlt")}" loading="lazy"><figcaption>${T("photoCredit")}</figcaption></figure></div>` : ""}<dl>
          <dt>${T("d_age")}</dt><dd>${esc(V(c.age))}</dd>
          <dt>${T("d_place")}</dt><dd>${esc(place || "–")}</dd>
          <dt>${T("d_reason")}</dt><dd>${esc(V(c.reason))}</dd>
          <dt>${T("d_killer")}</dt><dd>${esc(V(c.killer))}</dd>
          <dt>${T("d_method")}</dt><dd>${esc(V(c.method))}</dd>
          <dt>${T("d_protect")}</dt><dd>${esc(V(c.protection))}</dd>
          <dt>${T("d_perp")}</dt><dd>${esc(V(c.perp))}</dd>
        </dl>${c.source ? `<a href="${esc(c.source)}" target="_blank" rel="noopener">${T("d_source")} ↗</a>` : ""}</div></div>`;
    });
    document.getElementById("modal-list").innerHTML = html;
    document.querySelectorAll("#modal-list .woman").forEach(w => {
      const t = () => {
        const open = w.getAttribute("aria-expanded") !== "true";
        w.setAttribute("aria-expanded", open ? "true" : "false");
      };
      w.addEventListener("click", e => { if (!e.target.closest("a, .clip")) t(); });
      const clip = w.querySelector(".clip");
      if (clip) {                                   // news clipping: hidden behind a warning, loads only on request
        clip.querySelector(".clip-btn").addEventListener("click", () => { clip.querySelector(".clip-btn").hidden = true; clip.querySelector(".clip-warn").hidden = false; });
        clip.querySelector(".clip-ok").addEventListener("click", () => {
          const img = clip.querySelector("img.photo");
          img.addEventListener("error", () => clip.remove(), { once: true });
          img.src = img.dataset.src; clip.querySelector(".clip-warn").hidden = true; clip.querySelector(".photo-wrap").hidden = false;
        });
      }
      w.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); t(); } });
    });
    modal.hidden = false;
    document.getElementById("modal-close").focus();
  }
  const closeModal = () => { modal.hidden = true; };
  document.getElementById("modal-close").addEventListener("click", closeModal);
  modal.addEventListener("click", e => { if (e.target === modal) closeModal(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") { closeModal(); endIntro(); } });

  /* ---------- the world: a slowly rotating red globe (D3 orthographic) ----------
     drag to turn it, click a country to see its card; spins again after a pause */
  const ord = n => lang === "tr" ? n + "." : n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
  const pct = v => (v === "–" ? v : lang === "tr" ? "%" + v : v + "%");
  const worldMap = { invalidateSize() { if (globe) globe.resize(); } };
  let globe = null;
  function drawWorld() {
    worldDrawn = true;
    const box = document.getElementById("globe");
    const countries = topojson.feature(window.WORLD_TOPO, window.WORLD_TOPO.objects.countries).features
      .filter(f => f.properties.name !== "Antarctica");
    const W = box.clientWidth || 900, H = box.clientHeight || 600;

    // stars (static canvas)
    const stars = document.createElement("canvas");
    stars.width = W * 2; stars.height = H * 2; box.appendChild(stars);
    const sc = stars.getContext("2d");
    for (let i = 0; i < 260; i++) {
      sc.fillStyle = `rgba(255,${200 + Math.random() * 55 | 0},${200 + Math.random() * 55 | 0},${(0.15 + Math.random() * 0.6).toFixed(2)})`;
      sc.fillRect(Math.random() * stars.width, Math.random() * stars.height, Math.random() < 0.1 ? 2.4 : 1.2, Math.random() < 0.1 ? 2.4 : 1.2);
    }

    const svg = d3.select(box).append("svg").attr("viewBox", `0 0 ${W} ${H}`);
    const defs = svg.append("defs");
    const glow = defs.append("radialGradient").attr("id", "atmo");
    glow.append("stop").attr("offset", "78%").attr("stop-color", "#d3122c").attr("stop-opacity", 0.55);
    glow.append("stop").attr("offset", "100%").attr("stop-color", "#d3122c").attr("stop-opacity", 0);
    const ocean = defs.append("radialGradient").attr("id", "ocean").attr("cx", "38%").attr("cy", "32%");
    ocean.append("stop").attr("offset", "0%").attr("stop-color", "#1c0306");
    ocean.append("stop").attr("offset", "100%").attr("stop-color", "#050001");

    const R = Math.min(W, H) * 0.42;
    const proj = d3.geoOrthographic().scale(R).translate([W / 2, H / 2]).clipAngle(90).rotate([-35, -25]);
    const path = d3.geoPath(proj);

    svg.append("circle").attr("cx", W / 2).attr("cy", H / 2).attr("r", R * 1.16).attr("fill", "url(#atmo)");
    svg.append("circle").attr("cx", W / 2).attr("cy", H / 2).attr("r", R).attr("fill", "url(#ocean)")
      .attr("stroke", "#ff2a3d").attr("stroke-opacity", 0.55).attr("stroke-width", 1.2);
    const grat = svg.append("path").datum(d3.geoGraticule10()).attr("fill", "none")
      .attr("stroke", "#3a0a10").attr("stroke-width", 0.4);
    const tip = document.createElement("div"); tip.className = "globe-tip"; tip.hidden = true; box.appendChild(tip);

    // colour = Gender Inequality Index (UNDP): 0 = equal (dark), 1 = most unequal (bright red); no data = striped
    const WD = window.WORLD || {};
    const giiColor = d3.scaleSequential([0, 0.85], d3.interpolateRgbBasis(["#1c0508", "#4d020d", "#8f0a1c", "#d3122c", "#ff6b6b"]));
    const pat = defs.append("pattern").attr("id", "nodata").attr("width", 6).attr("height", 6)
      .attr("patternUnits", "userSpaceOnUse").attr("patternTransform", "rotate(45)");
    pat.append("rect").attr("width", 6).attr("height", 6).attr("fill", "#141414");
    pat.append("line").attr("x1", 0).attr("y1", 0).attr("x2", 0).attr("y2", 6).attr("stroke", "#3a3a3a").attr("stroke-width", 2);
    const rec = d => WD[d.id];
    const cname = d => { const r = rec(d); return r ? (lang === "tr" ? r.name_tr : r.name_en) : d.properties.name; };

    const lands = svg.append("g").selectAll("path").data(countries).join("path")
      .attr("class", d => "country-g" + (d.id === "792" ? " tr" : ""))
      .style("fill", d => { const r = rec(d); return r && r.gii != null ? giiColor(r.gii) : "url(#nodata)"; })
      .on("mousemove", (e, d) => {
        const r = box.getBoundingClientRect(), x = rec(d);
        tip.textContent = cname(d) + (x && x.gii != null ? ` · GII ${x.gii.toFixed(3)}` : ` · ${T("noData")}`);
        tip.hidden = false;
        tip.style.left = (e.clientX - r.left) + "px"; tip.style.top = (e.clientY - r.top) + "px";
      })
      .on("mouseleave", () => { tip.hidden = true; })
      .on("click", (e, d) => { selectCountry(d); });

    const redraw = () => { lands.attr("d", path); grat.attr("d", path); };
    redraw();

    // auto-rotation, paused while dragging and for a few seconds after a click
    let spinning = true, lastT = 0, resumeAt = 0;
    // the spin loop runs only while the globe is on screen (it is stopped on other tabs and during the intro)
    const step = t => {
      const dt = Math.min(64, t - lastT); lastT = t;
      if (!spinning && t > resumeAt && resumeAt) spinning = true;
      if (spinning) { const r = proj.rotate(); proj.rotate([r[0] + dt * 0.008, r[1]]); redraw(); }
    };
    let spinTimer = d3.timer(step);
    svg.call(d3.drag()
      .on("start", () => { spinning = false; resumeAt = 0; })
      .on("drag", e => { const r = proj.rotate(); proj.rotate([r[0] + e.dx * 0.35, Math.max(-60, Math.min(60, r[1] - e.dy * 0.35))]); redraw(); })
      .on("end", () => { resumeAt = performance.now() + 4000; }));

    // UNODC: women killed by a partner or family member (or why we cannot say)
    function femBlock(x) {
      const f = (window.FEMICIDE || {})[x.iso3]; if (!f || f.s === "t") return "";   // total-only countries (incl. Turkey): no box
      const loc = lang === "tr" ? "tr-TR" : "en-US";
      let t;
      if (f.r != null) t = `<div class="row"><span>${T("f_rate")}</span><b>${f.r.toLocaleString(loc, { minimumFractionDigits: 2 })}</b></div>`
        + (f.u >= 50 ? `<p class="small">${T("f_unknown").replace("{u}", pct(f.u))}</p>` : "")
        + (f.n < 3 ? `<p class="small">${T("f_few")}</p>` : "");
      else t = `<p class="small">${T(x.iso3 === "GBR" ? "f_uk" : "f_none")}</p>`;
      return `<div class="fem"><h4>${T("f_title")}</h4>${t}<p class="small">${T("f_src")}</p></div>`;
    }
    function selectCountry(d) {
      spinning = false; resumeAt = performance.now() + 8000;
      lands.classed("sel", x => x === d);
      // turn the globe so the clicked country faces the reader
      const c = d3.geoCentroid(d), from = proj.rotate(), to = [-c[0], -c[1] * 0.6];
      d3.transition().duration(900).tween("rotate", () => {
        const i = d3.interpolate(from, to);
        return k => { proj.rotate(i(k)); redraw(); };
      });
      const card = document.getElementById("world-card");
      const isTR = d.id === "792";
      const x = rec(d), f1 = v => (v == null ? "–" : (Math.round(v * 10) / 10).toLocaleString(lang === "tr" ? "tr-TR" : "en-US"));
      card.innerHTML = `<h3>${esc(cname(d))}</h3>` + (x && x.gii != null ? `
        <div class="row"><span>${T("w_gii")}<span class="gii-key">${T("w_giiKey")}</span></span><b>${x.gii.toFixed(3)}</b></div>
        <div class="row"><span>${T("w_rank")}</span><b>${ord(x.gii_rank)}</b></div>
        ${femBlock(x)}
        <div class="row"><span>${T("w_parl")}</span><b>${pct(f1(x.parl_f))}</b></div>
        <div class="row"><span>${T("w_eduF")}</span><b>${pct(f1(x.se_f))}</b></div>
        <div class="row"><span>${T("w_eduM")}</span><b>${pct(f1(x.se_m))}</b></div>
        <div class="row"><span>${T("w_lfF")}</span><b>${pct(f1(x.lfpr_f))}</b></div>
        <div class="row"><span>${T("w_lfM")}</span><b>${pct(f1(x.lfpr_m))}</b></div>
        <div class="row"><span>${T("w_mmr")}</span><b>${f1(x.mmr)}</b></div>
        <div class="row"><span>${T("w_abr")}</span><b>${f1(x.abr)}</b></div>
        <p class="small" style="margin-top:8px">${T("w_src")}</p>` : `<p class="small">${T("noDataText")}</p>`)
        + (x && x.gii == null ? femBlock(x) : "")
        + (isTR ? `<button class="go-turkey" type="button">${T("goTurkey")}</button>` : "");
      const gt = card.querySelector(".go-turkey");
      if (gt) gt.addEventListener("click", () => document.querySelector('.tabs button[data-tab="turkey"]').click());
    }
    globe = {
      resize() {}, relabel() { lands.classed("sel", false); },
      pause() { if (spinTimer) { spinTimer.stop(); spinTimer = null; } },
      resume() { if (!spinTimer && !document.getElementById("panel-world").hidden) { lastT = performance.now(); spinTimer = d3.timer(step); } },
    };
  }

  /* ---------- cite copy ---------- */
  document.querySelectorAll(".copy").forEach(b => b.addEventListener("click", () => {
    const txt = document.getElementById(b.dataset.copy).innerText;
    navigator.clipboard && navigator.clipboard.writeText(txt).then(() => {
      b.textContent = T("copied"); setTimeout(() => { b.textContent = T("copy"); }, 1500);
    });
  }));

  /* ---------- intro: falling red drops, then the message ---------- */
  const intro = document.getElementById("intro");
  let introTimers = [];
  const unboot = () => document.documentElement.classList.remove("booting");
  let afterIntro = null;
  function endIntro() {
    unboot();
    if (!intro || intro.hidden) return;
    introTimers.forEach(clearTimeout); introTimers = [];
    intro.classList.add("fade");
    const done = afterIntro; afterIntro = null;
    setTimeout(() => { intro.hidden = true; intro.classList.remove("fade", "play", "stage2"); setTimeout(() => { trMap.invalidateSize(); if (globe) globe.resume(); if (done) done(); }, 50); }, 600);
  }
  function playIntro(then) {
    afterIntro = typeof then === "function" ? then : null;
    const finishNow = () => { unboot(); const d = afterIntro; afterIntro = null; if (d) d(); };
    if (!intro) { finishNow(); return; }
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { finishNow(); return; }
    const drips = intro.querySelector(".drips");
    drips.innerHTML = "";
    drips.innerHTML = `<span class="pool"></span>`;
    const n = Math.max(12, Math.round(window.innerWidth / 55));
    for (let i = 0; i < n; i++) {
      const w = 7 + Math.random() * 16, h = 30 + Math.random() * 75;
      const delay = 0.3 + Math.random() * 1.4, dur = 2.6 + Math.random() * 2.2;
      const left = (i / n * 100 + Math.random() * (70 / n)).toFixed(2) + "%";
      const d = document.createElement("span");
      d.className = "drip";
      d.style.left = left;
      d.style.width = w.toFixed(1) + "px";
      d.style.setProperty("--w", w.toFixed(1) + "px");
      d.style.setProperty("--h", h.toFixed(0) + "vh");
      d.style.animationDelay = delay.toFixed(2) + "s";
      d.style.animationDuration = dur.toFixed(2) + "s";
      drips.appendChild(d);
      if (Math.random() < 0.55) {                       // a droplet breaks off and falls
        const p = document.createElement("span");
        p.className = "drop";
        p.style.left = `calc(${left} + ${(w / 2 - w * 0.45).toFixed(1)}px)`;
        p.style.setProperty("--w", (w * 0.9).toFixed(1) + "px");
        p.style.setProperty("--from", h.toFixed(0) + "vh");
        p.style.animationDelay = (delay + dur * 0.92).toFixed(2) + "s";
        drips.appendChild(p);
      }
    }
    intro.querySelector("[data-l1]").textContent = T("introLine1");
    intro.querySelector("[data-l2]").textContent = T("introLine2");
    intro.querySelector("[data-l3]").textContent = T("introLine3");
    intro.querySelector("[data-count]").textContent = T("introCount")
      .replace("{n}", nf(cases.length)).replace("{from}", years[0]).replace("{to}", years[years.length - 1])
      + (injured.length ? " " + T("introInjured").replace("{m}", nf(injured.length)) : "");
    intro.querySelector(".skip").textContent = T("skip");
    intro.querySelector("[data-aw1]").textContent = T("aw1");
    intro.querySelector("[data-aw2]").textContent = T("aw2");
    intro.querySelector("[data-aw3]").textContent = T("aw3");
    intro.querySelector("[data-aw4]").textContent = T("aw4");
    intro.querySelector("[data-awsrc]").textContent = T("awSource");
    intro.querySelector("[data-go]").textContent = T("continue");
    intro.classList.remove("play", "stage2", "fade");
    intro.hidden = false;
    void intro.offsetWidth;                // restart CSS animations
    if (globe) globe.pause();
    intro.classList.add("play");
    introTimers.push(setTimeout(() => intro.classList.add("stage2"), 13000));   // stage 2: violence is not only killing (stays until "Continue")
  }
  if (intro) {
    intro.querySelector(".skip").addEventListener("click", endIntro);
    intro.querySelector("[data-go]").addEventListener("click", endIntro);
  }

  /* ---------- awareness banner: numbers from this site's own records ---------- */
  function renderAware() {
    const el = document.getElementById("aware-data");
    if (!el) return;
    const girls = cases.filter(c => c.age === "Reşit Değil").length;
    const bf = cases.filter(c => /sevgili/i.test(c.killer || "")).length;
    const fam = cases.filter(c => c.group === "family").length;
    el.innerHTML = `
      <div><b>${nf(girls)}</b><span>${T("bGirls")}</span></div>
      <div><b>${nf(bf)}</b><span>${T("bBoyfriend")}</span></div>
      <div><b>${nf(fam)}</b><span>${T("bFamily")}</span></div>
      <div><b>${nf(injured.length)}</b><span>${T("bInjured")}</span></div>
      <div><b>${years[0]}–${years[years.length - 1]}</b><span>${T("bNote")}</span></div>`;
  }

  /* ---------- start ---------- */
  applyLang();
  buildControls();
  renderTurkey();
  renderAware();
  document.querySelectorAll(".lang button").forEach(b => b.addEventListener("click", renderAware));
  const qs = new URLSearchParams(location.search);       // test hooks: ?nointro  ?province=İstanbul  ?chooselang  ?lang=tr
  if (qs.get("lang") === "tr" || qs.get("lang") === "en") { lang = qs.get("lang"); applyLang(); buildControls(); renderTurkey(); renderAware(); }
  const chooser = document.getElementById("chooser");
  if (chooser) {
    chooser.querySelectorAll("[data-choose]").forEach(b => b.addEventListener("click", () => {
      lang = b.dataset.choose;
      try { localStorage.setItem("uah-lang", lang); } catch (e) {}
      applyLang(); buildControls(); renderTurkey(); renderAware();
      if (globe && globe.relabel) globe.relabel();
      chooser.hidden = true;
      const next = chooserNext; chooserNext = null;
      if (next) next();
    }));
  }
  // the site opens on the WORLD (gender inequality). Language is asked first; no blood here.
  const openWorld = () => { unboot(); if (!worldDrawn) drawWorld(); };
  const needChoice = !qs.has("nointro") && !qs.get("lang") && !qs.has("turkey");
  if (needChoice && chooser) askLanguage(openWorld); else openWorld();
  if (qs.has("playintro")) playIntro();
  if (qs.get("click")) { document.querySelector('.tabs button[data-tab="turkey"]').click(); document.querySelector(`[data-enter="${qs.get("click")}"]`).click(); }
  // test hooks: ?turkey  ?enter=killed|injured  ?province=X&open
  if (qs.has("turkey") || qs.get("enter") || qs.get("province")) document.querySelector('.tabs button[data-tab="turkey"]').click();
  if (qs.get("enter")) { dataset = qs.get("enter"); document.getElementById("tr-explore").hidden = false; buildControls(); setTimeout(() => { trMap.invalidateSize(); trMap.fitBounds(trLayer.getBounds(), { padding: [8, 8] }); renderTurkey(); }, 60); }
  if (qs.get("province")) { document.getElementById("tr-explore").hidden = false; openProvince(qs.get("province")); if (qs.has("open")) { const w = document.querySelector("#modal-list .woman"); if (w) w.click(); } }
})();
