import "./style.css";
import DATA from "./data-en.js";


(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const fmt = (v) => v >= 1e9 ? (v / 1e9).toFixed(2) + "B" : v >= 1e6 ? (v / 1e6).toFixed(1) + "M" : v >= 1e3 ? Math.round(v / 1e3) + "K" : Math.round(v).toString();
  const fmtInt = (n) => Math.round(n).toLocaleString("zh-CN");
  const fmtT = (n) => (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2));

  const MODEL_BY_KEY = {}; DATA.models.forEach(m => MODEL_BY_KEY[m.key] = m);
  const GPU_BY_KEY = {}; DATA.gpu_models.forEach(g => GPU_BY_KEY[g.key] = g);
  const GEN_MODELS = DATA.models.filter(m => m.capability !== "deep");
  const DEEP_MODELS = DATA.models.filter(m => m.capability !== "general");
  const MAX_CPI = DATA.max_cards_per_inst || 8;


  const CATEGORIES = [
    { key: "office", name: "AI Office", desc: "Summarization, data processing, document drafting, report generation" },
    { key: "process", name: "AI Process Automation", desc: "ITSM: ticket analysis and handling" },
    { key: "ops-analysis", name: "AI Ops Analytics", desc: "ITOM: multi-dimensional analytics, health, capacity planning, RCA" },
    { key: "ops-auto", name: "AI Ops Automation", desc: "ITOM: proxy execution, patching, self-healing" }
  ];
  const UC_CATEGORY = {
    uc01: "ops-analysis", uc02: "ops-analysis", uc03: "process", uc04: "office", uc05: "ops-analysis",
    uc06: "process", uc07: "process", uc08: "ops-analysis", uc09: "ops-analysis", uc10: "ops-analysis",
    uc11: "ops-analysis", uc12: "ops-analysis", uc13: "ops-analysis", uc14: "ops-analysis", uc15: "ops-auto",
    uc16: "office", uc17: "ops-analysis", uc18: "ops-analysis", uc19: "ops-auto", uc20: "ops-auto",
    uc21: "office", uc22: "office"
  };
  let activeCategory = "all";

  let selected = new Set(DATA.use_cases.map(s => s.key));
  let params = {};
  let poolSel = {};
  function resetPools() { poolSel = {}; DATA.use_cases.forEach(u => poolSel[u.key] = u.pool); }
  function getPool(u) { return poolSel[u.key] || u.pool; }
  resetPools();
  let modelSel = { general: DATA.tier_models.reco.general, deep: DATA.tier_models.reco.deep };
  let gpuSel = JSON.parse(JSON.stringify(DATA.tier_gpu));

  function resetParams() {
    params = {};
    DATA.use_cases.forEach(s => {
      const o = {};
      s.params.forEach(p => o[p.key] = p.reco ?? p.entry);
      params[s.key] = o;
    });
  }
  resetParams();

  function studioOrder() {
    const order = [];
    DATA.use_cases.forEach(u => { if (!order.includes(u.studio)) order.push(u.studio); });
    return order;
  }

  // ---------- UC selection ----------
  function renderCategoryFilter() {
    const box = $("catFilter"); box.innerHTML = "";
    const allBtn = document.createElement("button");
    allBtn.type = "button"; allBtn.className = "cat-chip" + (activeCategory === "all" ? " active" : "");
    allBtn.innerHTML = `All<span class="n">${DATA.use_cases.length}</span>`;
    allBtn.onclick = () => { activeCategory = "all"; renderCategoryFilter(); renderUcs(); };
    box.appendChild(allBtn);
    CATEGORIES.forEach(cat => {
      const total = DATA.use_cases.filter(u => UC_CATEGORY[u.key] === cat.key).length;
      const btn = document.createElement("button");
      btn.type = "button"; btn.className = "cat-chip" + (activeCategory === cat.key ? " active" : "");
      btn.innerHTML = `${cat.name}<span class="n">${total}</span>`;
      btn.title = cat.desc;
      btn.onclick = () => { activeCategory = cat.key; renderCategoryFilter(); renderUcs(); };
      box.appendChild(btn);
    });
  }

  function renderUcs() {
    const box = $("ucGrid"); box.innerHTML = "";
    const cats = activeCategory === "all" ? CATEGORIES : CATEGORIES.filter(c => c.key === activeCategory);
    cats.forEach(cat => {
      const ucs = DATA.use_cases.filter(u => UC_CATEGORY[u.key] === cat.key);
      const blk = document.createElement("div"); blk.className = "cat-group";
      blk.innerHTML = `<div class="cat-head"><span class="cat-name">${cat.name}</span><span class="cat-desc">${cat.desc}</span><span class="cat-count">${ucs.length} scenarios</span></div>`;
      if (!ucs.length) {
        const empty = document.createElement("div"); empty.className = "cat-empty";
        empty.innerHTML = "No scenarios in this category.";
        blk.appendChild(empty); box.appendChild(blk); return;
      }
      const grid = document.createElement("div"); grid.className = "uc-grid";
      ucs.forEach(u => {
        const on = selected.has(u.key);
        const d = document.createElement("div");
        d.className = "uc-card" + (on ? " on" : "");
        const curPool = getPool(u);
        const pool = `<select class="mini-chip pool-chip${curPool === "deep" ? " deep" : ""}" data-key="${u.key}" title="Switch pool"><option value="general">General pool</option><option value="deep">Deep pool</option></select>`;
        d.innerHTML = `<span class="check">${on ? "✓" : ""}</span><span class="uc-name">${u.name}</span><span class="uc-meta">${pool}</span><span class="uc-studio" title="${u.studio}">${u.studio}</span>`;
        const poolSelEl = d.querySelector(".pool-chip");
        poolSelEl.value = curPool;
        poolSelEl.onclick = (e) => e.stopPropagation();
        poolSelEl.onchange = (e) => { e.stopPropagation(); poolSel[u.key] = poolSelEl.value; renderUcs(); renderParams(); renderResult(); };
        d.onclick = () => { on ? selected.delete(u.key) : selected.add(u.key); renderUcs(); renderParams(); renderResult(); };
        grid.appendChild(d);
      });
      blk.appendChild(grid); box.appendChild(blk);
    });
  }

  // ---------- params ----------
  function isSizingParam(u, p) {
    if (u.key === "uc09") return ["incidents", "conc_rca", "evidence_kb"].includes(p.key);
    return !!(u.drivers && u.drivers[p.key]) || p.key === "conc_rca" || p.key === "conc_diag";
  }

  function renderParams() {
    const w = $("paramsWrap");
    const openState = {};
    w.querySelectorAll("details.studio-params").forEach(d => { openState[d.dataset.cat] = d.open; });
    w.innerHTML = "";
    if (selected.size === 0) { w.innerHTML = '<div class="empty">Select at least one scenario above</div>'; return; }
    let opened = 0;
    CATEGORIES.forEach(cat => {
      const ucs = DATA.use_cases.filter(u => UC_CATEGORY[u.key] === cat.key && selected.has(u.key));
      if (!ucs.length) return;
      const det = document.createElement("details"); det.className = "studio-params"; det.dataset.cat = cat.key;
      if (openState[cat.key] !== undefined) det.open = openState[cat.key];
      else if (opened++ === 0) det.open = true;
      det.innerHTML = `<summary>${cat.name}<span class="cnt">${ucs.length} scenarios</span></summary>`;
      const body = document.createElement("div"); body.className = "sp-body";
      ucs.forEach(u => {
        const block = document.createElement("div"); block.className = "uc-param-block";
        const head = document.createElement("div"); head.className = "uc-param-head";
        head.innerHTML = `<span class="uc-title">${u.name}</span><span class="cat-mini">${u.studio}</span><span class="presets"><button type="button" data-preset="entry">Starter</button><button type="button" data-preset="reco">Regular</button></span>`;
        head.querySelector('[data-preset="entry"]').onclick = () => { u.params.forEach(p => params[u.key][p.key] = p.entry); renderParams(); renderResult(); };
        head.querySelector('[data-preset="reco"]').onclick = () => { u.params.forEach(p => params[u.key][p.key] = p.reco); renderParams(); renderResult(); };
        block.appendChild(head);
        const grid = document.createElement("div"); grid.className = "param-grid";
        const shownParams = u.params.filter(p => isSizingParam(u, p));
        if (!shownParams.length) {
          const none = document.createElement("div"); none.className = "p-src"; none.textContent = "No parameters required for this scenario";
          block.appendChild(none); body.appendChild(block); return;
        }
        shownParams.forEach(p => {
          const v = params[u.key][p.key];
          const item = document.createElement("div"); item.className = "param-item";
          if (p.tiers && p.tiers.length) {
            const current = p.tiers.find(t => t.value === v) || p.tiers[0];
            item.innerHTML = `<div class="p-top"><span class="p-lbl">${p.name} <span style="color:var(--soft)">(${p.unit})</span></span><input class="p-num" type="number" min="${p.min}" max="${p.max}" step="${p.step || 1}" value="${v}" title="Exact value" /></div>`;
            const num = item.querySelector(".p-num");
            const pills = document.createElement("div"); pills.className = "tier-pills";
            p.tiers.forEach(t => {
              const btn = document.createElement("button");
              btn.type = "button"; btn.textContent = `${t.label} · ${t.value}${p.unit}`;
              btn.className = t.value === current.value ? "active" : "";
              btn.onclick = () => {
                params[u.key][p.key] = t.value;
                num.value = t.value;
                pills.querySelectorAll("button").forEach(b => b.classList.toggle("active", b === btn));
                renderResult();
              };
              pills.appendChild(btn);
            });
            num.oninput = () => {
              const nv = +num.value;
              if (!isFinite(nv)) return;
              params[u.key][p.key] = nv;
              pills.querySelectorAll("button").forEach(b => b.classList.remove("active"));
              const hit = p.tiers.find(t => t.value === nv);
              if (hit) pills.querySelectorAll("button").forEach(b => b.classList.toggle("active", b.textContent.startsWith(hit.label + " ·")));
              renderResult();
            };
            item.appendChild(pills);
            const hint = document.createElement("div"); hint.className = "tier-hint";
            hint.textContent = p.tiers.map(t => `${t.label}=${t.value}${p.unit}`).join(" · ");
            item.appendChild(hint);
          } else {
            item.innerHTML = `<div class="p-top"><span class="p-lbl">${p.name} <span style="color:var(--soft)">(${p.unit})</span></span><input class="p-num" type="number" min="${p.min}" max="${p.max}" step="${p.step}" value="${v}" title="Exact value" /></div>`;
            const num = item.querySelector(".p-num");
            const inp = document.createElement("input");
            inp.type = "range"; inp.min = p.min; inp.max = p.max; inp.step = p.step; inp.value = v;
            inp.style.setProperty("--p", ((v - p.min) / (p.max - p.min) * 100) + "%");
            const sync = (nv) => {
              if (!isFinite(nv)) return;
              params[u.key][p.key] = nv;
              inp.value = nv; num.value = nv;
              inp.style.setProperty("--p", ((nv - p.min) / (p.max - p.min) * 100) + "%");
              renderResult();
            };
            inp.oninput = () => sync(+inp.value);
            num.oninput = () => sync(+num.value);
            item.appendChild(inp);
          }
          grid.appendChild(item);
        });
        block.appendChild(grid); body.appendChild(block);
      });
      det.appendChild(body); w.appendChild(det);
    });
  }

  // ---------- model & GPU selects ----------
  function fillModelSelect(elId, list, selKey, pool) {
    const el = $(elId); el.innerHTML = "";
    const groups = {};
    list.forEach(m => { const g = m.vendor + " · " + m.major; (groups[g] = groups[g] || []).push(m); });
    Object.keys(groups).forEach(gname => {
      const og = document.createElement("optgroup"); og.label = gname;
      groups[gname].forEach(m => {
        const o = document.createElement("option"); o.value = m.key;
        o.textContent = `${m.name} · ${m.params}${m.deploy === "cloud" ? " · Cloud API only" : ""}`;
        if (m.deploy === "cloud") o.disabled = true;
        if (m.key === selKey) o.selected = true;
        og.appendChild(o);
      });
      el.appendChild(og);
    });
    el.onchange = () => { modelSel[pool] = el.value; renderModelInfo(); renderGpuSelects(); renderResult(); };
  }

  function fillGpuSelect(elId, pool) {
    const el = $(elId); el.innerHTML = "";
    const me = MODEL_BY_KEY[modelSel[pool]];
    const mr = MODEL_BY_KEY[modelSel[pool]];
    DATA.gpu_models.forEach(g => {
      const se = modelGpuCompat(me, g)[0];
      const sr = modelGpuCompat(mr, g)[0];
      const o = document.createElement("option"); o.value = g.key;
      let suffix = "";
      if (se === "ecosystem" && sr === "ecosystem") { o.disabled = true; suffix = " · Not supported by either model"; }
      else if (se === "ecosystem" || sr === "ecosystem") suffix = " · Partially unsupported";
      else if (se === "cards" || sr === "cards") suffix = " · Multi-node required (instance >" + MAX_CPI + " cards)";
      o.textContent = `${g.name} · ${g.vram}GB${g.compat ? "" : "·Non-DC"}${g.fp8 ? " · FP8" : ""}${suffix}`;
      if (g.key === gpuSel[pool]) o.selected = true;
      el.appendChild(o);
    });
    el.onchange = () => { gpuSel[pool] = el.value; renderModelInfo(); renderResult(); };
  }

  function fillSelects() {
    fillModelSelect("generalModel", GEN_MODELS, modelSel.general, "general");
    fillModelSelect("deepModel", DEEP_MODELS, modelSel.deep, "deep");
    renderGpuSelects(); renderModelInfo();
  }
  function renderGpuSelects() { fillGpuSelect("generalGpu", "general"); fillGpuSelect("deepGpu", "deep"); }

  const ECO_LABEL = { nvidia: "NVIDIA", ascend: "Ascend", hygon: "Hygon", kunlun: "Kunlun", thead: "T-Head", moore: "Moore Threads" };
  function ecoBadge(m) {
    const e = m.ecosystems || [];
    const names = e.map(x => ECO_LABEL[x] || x);
    if (!names.length) return '<span class="badge eco">—</span>';
    return `<span class="badge ${e.includes("ascend") && !e.includes("nvidia") ? "asc" : "eco"}">${names.join("+")}</span>`;
  }

  function renderModelInfo() {
    [["generalModel", "general"], ["deepModel", "deep"]].forEach(([id, pool]) => {
      const m = MODEL_BY_KEY[modelSel[pool]];
      const g = GPU_BY_KEY[gpuSel[pool]];
      const depWarn = m.deploy === "cloud" ? '<span class="warn-text">Cloud API only</span> ' : "";
      let compat = "";
      if (m.deploy === "private") {
        const [status, cpi] = modelGpuCompat(m, g);
        if (status === "ecosystem") compat = '<span class="warn-text">⚠ GPU ecosystem incompatible</span>';
        else if (status === "cards") compat = `<span class="warn-cards">⚠ Requires ${cpi} cards/instance, above single-node limit</span>`;
        else {
          const fp8 = (g.fp8 && m.arch === "MoE" && m.vram) ? " (FP8 halved)" : "";
          compat = `This GPU: <b>${cpi} cards/instance</b>${fp8}`;
        }
      }
      $(id + "Info").innerHTML = `${depWarn}Instance VRAM <b>${m.vram}GB</b> · Throughput <b>${m.tps} tok/s</b> · Latency <b>${m.latency}</b> · Ability <b>${"★".repeat(m.ability)}</b><br>${ecoBadge(m)} ${compat}`;
    });
    [["generalGpu", "general"], ["deepGpu", "deep"]].forEach(([id, pool]) => {
      const g = GPU_BY_KEY[gpuSel[pool]];
      const dc = g.compat ? '<span class="badge priv">Datacenter-grade</span>' : '<span class="badge cloud">Non-DC</span>';
      const eco = `<span class="badge ${g.ecosystem === "nvidia" ? "eco" : "asc"}">${ECO_LABEL[g.ecosystem] || g.ecosystem}</span>`;
      const fp8 = g.fp8 ? '<span class="badge fp8">FP8</span>' : "";
      $(id + "Info").innerHTML = `${dc} ${eco} ${fp8} VRAM/card <b>${g.vram}GB</b> · FP16 <b>${g.fp16} TFLOPS</b> · ${g.tier} · Ref. price <b>${g.price}</b>`;
    });
  }

  // ---------- calculation ----------
  function dailyTokens(uc, p) {
    if (uc.key === "uc09") {
      // Calibrated from token-scale-report: RCA investigation ~418.9KB consumed 5.4028M tokens over 43 calls
      // ~500KB per case × 10,800 tokens/KB ≈ 5.4M tokens/session
      const kb = p.evidence_kb ?? 500;
      return uc.base_tokens + p.incidents * kb * 10800;
    }
    let d = uc.base_tokens;
    for (const k in uc.drivers) if (uc.drivers[k] && k in p) d += uc.drivers[k] * p[k];
    return d;
  }
  function peakTps(d, profile) { return d * (DATA.peak_ratio[profile] || 1.5) / DATA.sec_per_day; }
  function effVram(m, g) { return (g.fp8 && m.arch === "MoE" && m.vram) ? m.vram * 0.5 : m.vram; }
  function modelGpuCompat(m, g) {
    if (!m) return ["ok", 1];
    if (g.ecosystem !== "nvidia" && !(m.ecosystems || []).includes(g.ecosystem)) return ["ecosystem", null];
    const ev = effVram(m, g);
    const cpi = (ev && g.vram) ? Math.ceil(ev / g.vram) : 1;
    if (cpi > MAX_CPI) return ["cards", cpi];
    return ["ok", cpi];
  }
  function calcPool(peak, conc, m, g) {
    if (!m || !g) return null;
    if (peak <= 0 && conc <= 0) return null;
    const [status, cpi] = modelGpuCompat(m, g);
    const c = cpi || 1;
    const tpsUsed = m.tps;
    const instTp = tpsUsed ? Math.ceil(peak / tpsUsed) : 0;
    const inst = Math.max(instTp, Math.ceil(conc), 1);
    return { model: m, gpuModel: g, instances: inst, cardsPerInst: c, effVram: effVram(m, g), compat: status, gpu: inst * c, vram: g.vram * inst * c, peak, conc, tpsUsed };
  }
  function calcMulti() {
    const gm = MODEL_BY_KEY[modelSel.general];
    const dm = MODEL_BY_KEY[modelSel.deep];
    const gg = GPU_BY_KEY[gpuSel.general];
    const dg = GPU_BY_KEY[gpuSel.deep];
    let genPeak = 0, genTok = 0, deepPeak = 0, deepTok = 0, deepConc = 0;
    DATA.use_cases.forEach(u => {
      if (!selected.has(u.key)) return;
      const p = params[u.key];
      const d = dailyTokens(u, p);
      const peak = peakTps(d, u.profile);
      if (getPool(u) === "deep") { deepPeak += peak; deepTok += d; deepConc += (p.conc_rca || 0) + (p.conc_diag || 0); }
      else { genPeak += peak; genTok += d; }
    });
    const gen = calcPool(genPeak, 0, gm, gg);
    const deep = calcPool(deepPeak, deepConc, dm, dg);
    const entryPool = (p) => p ? Object.assign({}, p, { instances: 1, gpu: p.cardsPerInst, vram: p.gpuModel.vram * p.cardsPerInst, entry: true }) : null;
    const entryGen = entryPool(gen), entryDeep = entryPool(deep);
    return { genTok, deepTok, genPeak, deepPeak, deepConc, gen, deep, entryGen, entryDeep,
      totalGpu: (gen ? gen.gpu : 0) + (deep ? deep.gpu : 0),
      totalVram: (gen ? gen.vram : 0) + (deep ? deep.vram : 0),
      totalEntryGpu: (entryGen ? entryGen.gpu : 0) + (entryDeep ? entryDeep.gpu : 0),
      totalEntryVram: (entryGen ? entryGen.vram : 0) + (entryDeep ? entryDeep.vram : 0) };
  }

  function poolHtml(title, pool) {
    if (!pool) return `<div class="pool"><div class="pool-name">${title}</div><div class="pool-empty">Not enabled (no scenarios in this pool)</div></div>`;
    const m = pool.model, g = pool.gpuModel;
    let note = "";
    if (pool.compat === "ecosystem") note = '<div class="pool-warn eco">⚠ Model and GPU ecosystems are incompatible; change GPU or model</div>';
    else if (pool.compat === "cards") note = `<div class="pool-warn cards">⚠ ${pool.cardsPerInst} cards/instance exceeds single-node limit (${MAX_CPI}); multi-node required, use a larger-VRAM GPU or smaller model</div>`;
    const fp8 = (g.fp8 && m.arch === "MoE" && m.vram) ? " · FP8" : "";
    return `<div class="pool">
      <div class="pool-top"><span class="pool-name">${title}</span><span class="pool-cards">${pool.gpu} cards<small>${g.name}${fp8}</small></span></div>
      <div class="pool-model">${m.name}</div>
      <div class="pool-meta"><span>Instances <b>${pool.instances}</b></span><span>Per instance <b>${pool.cardsPerInst}</b> cards</span><span>Throughput <b>${fmtInt(pool.tpsUsed)} tok/s</b></span><span>VRAM <b>${fmtInt(pool.vram)} GB</b></span><span>Latency <b>${m.latency}</b></span><span>Ability <b>${"★".repeat(m.ability)}</b></span></div>
      ${note}
    </div>`;
  }

  function renderResult() {
    const e = calcMulti();
    const totalTokens = e.genTok + e.deepTok;
    const totalPeak = e.genPeak + e.deepPeak;
    const hasHA = $("ha").checked;

    // demand result header
    $("result-title").textContent = selected.size === 0 ? "Select scenarios first" : `Selected ${selected.size} scenarios · Daily ${fmt(totalTokens)} Tokens · Peak ${Math.round(totalPeak).toLocaleString("en-US")} tok/s`;

    // demand KPIs
    $("m-tokens").textContent = fmt(totalTokens);
    $("s-tokens").textContent = `General ${fmt(e.genTok)} · Deep ${fmt(e.deepTok)}`;
    $("m-peak").textContent = `${Math.round(totalPeak).toLocaleString("zh-CN")} tok/s`;
    $("s-peak").textContent = `General ${Math.round(e.genPeak).toLocaleString("en-US")} · Deep ${Math.round(e.deepPeak).toLocaleString("en-US")} tok/s`;
    $("m-conc").textContent = `${e.deepConc}`;
    $("s-conc").textContent = "Deep pool instances floored by peak concurrent tasks";

    const catStats = CATEGORIES.map(cat => {
      const ucs = DATA.use_cases.filter(u => selected.has(u.key) && UC_CATEGORY[u.key] === cat.key);
      let tokens = 0, peak = 0;
      ucs.forEach(u => { const d = dailyTokens(u, params[u.key]); tokens += d; peak += peakTps(d, u.profile); });
      const total = DATA.use_cases.filter(u => UC_CATEGORY[u.key] === cat.key).length;
      return { cat, count: ucs.length, total, tokens, peak };
    });
    $("catSummary").innerHTML = catStats.map(({ cat, count, total, tokens, peak }) => {
      return `<div class="cat-card"><div class="cc-name">${cat.name}</div><div class="cc-count">Selected ${count} / ${total} scenarios</div><div class="cc-val">${fmt(tokens)}</div><div class="cc-sub">Daily Tokens · Peak ${Math.round(peak).toLocaleString("en-US")} tok/s</div></div>`;
    }).join("");
    $("summaryBox").innerHTML = `
      <div class="si">Selected scenarios<b>${selected.size}</b></div>
      <div class="si">Deep pool peak concurrency<b>${e.deepConc}</b></div>`;

    // config KPIs
    $("m-gpu").textContent = `${e.totalGpu} cards`;
    $("s-gpu").innerHTML = `General ${e.gen ? e.gen.gpu : 0} cards · Deep ${e.deep ? e.deep.gpu : 0} cards · VRAM ${fmtInt(e.totalVram)} GB${hasHA ? " · HA adds N+1" : ""}`;
    $("m-entry").textContent = `${e.totalEntryGpu} cards`;
    $("s-entry").innerHTML = `General ${e.entryGen ? e.entryGen.gpu : 0} cards · Deep ${e.entryDeep ? e.entryDeep.gpu : 0} cards · VRAM ${fmtInt(e.totalEntryVram)} GB`;
    $("m-gen").textContent = `${e.gen ? e.gen.gpu : 0} cards`;
    $("s-gen").textContent = e.gen ? `${e.gen.instances} instances × ${e.gen.cardsPerInst} cards/instance · ${e.gen.gpuModel.name}` : "Not enabled";
    $("m-deep").textContent = `${e.deep ? e.deep.gpu : 0} cards`;
    $("s-deep").textContent = e.deep ? `${e.deep.instances} instances × ${e.deep.cardsPerInst} cards/instance · ${e.deep.gpuModel.name}` : "Not enabled";

    $("resultBox").innerHTML = `
      <div class="tier-card">
        <div class="tier-head"><h4>Starter deployment</h4><span class="total">Total ${e.totalEntryGpu} cards / ${fmtInt(e.totalEntryVram)} GB</span></div>
        ${poolHtml("General pool · Starter deployment", e.entryGen)}
        ${poolHtml("Deep pool · Starter deployment", e.entryDeep)}
      </div>
      <div class="tier-card reco">
        <div class="tier-head"><h4>Standard business</h4><span class="total">Total ${e.totalGpu} cards / ${fmtInt(e.totalVram)} GB</span></div>
        ${poolHtml("General pool · Standard business", e.gen)}
        ${poolHtml("Deep pool · Standard business", e.deep)}
      </div>`;

    // breakdown
    const br = (p, label) => {
      if (!p) return [];
      const m = p.model, g = p.gpuModel;
      const fp8 = (g.fp8 && m.arch === "MoE" && m.vram) ? " (FP8 effective VRAM 50%)" : "";
      return [
        [`${label} · Instances`, `max(ceil(peak ${Math.round(p.peak)} ÷ per-instance ${p.tpsUsed} tok/s), concurrency ${p.conc || 0}) = ${p.instances}`, `${p.instances} instances`],
        [`${label} · Cards per instance`, `ceil(effective VRAM ${fmtInt(p.effVram)}G ÷ per-card ${g.vram}G)${fp8}`, `${p.cardsPerInst} cards${p.compat === "cards" ? " · multi-node" : ""}`],
      ];
    };
    const brEntry = (p, label) => {
      if (!p) return [];
      const m = p.model, g = p.gpuModel;
      const fp8 = (g.fp8 && m.arch === "MoE" && m.vram) ? " (FP8 effective VRAM 50%)" : "";
      return [
        [`${label} · Starter instances`, `Deploy only: 1 instance (insufficient business throughput)`, `1 instance`],
        [`${label} · Cards per instance`, `ceil(effective VRAM ${fmtInt(p.effVram)}G ÷ per-card ${g.vram}G)${fp8}`, `${p.cardsPerInst} cards${p.compat === "cards" ? " · multi-node" : ""}`],
      ];
    };
    const rows = [
      ["Daily LLM Tokens", `General pool ${fmt(e.genTok)} + Deep pool ${fmt(e.deepTok)}(base_tokens + Σ drivers)`, fmt(e.genTok + e.deepTok)],
      ["Total peak throughput", `General ${Math.round(e.genPeak)} + Deep ${Math.round(e.deepPeak)} tok/s; peak ratio by profile`, `${Math.round(e.genPeak + e.deepPeak)} tok/s`],
      ["Peak concurrent deep tasks", `Σ conc_rca / conc_diag(deep pool scenarios)`, String(e.deepConc)],
      ...brEntry(e.entryGen, "Starter · General"), ...brEntry(e.entryDeep, "Starter · Deep"),
      ...br(e.gen, "Standard · General"), ...br(e.deep, "Standard · Deep"),
      ["Starter deployment total", "1 instance per pool × cards/instance", `${e.totalEntryGpu} cards / ${fmtInt(e.totalEntryVram)} GB`],
      ["Standard business total", "Business instances × cards/instance", `${e.totalGpu} cards / ${fmtInt(e.totalVram)} GB`],
    ];
    $("breakdown-body").innerHTML = rows.map(([a, b, c]) => `<tr><td>${a}</td><td class="formula">${b}</td><td>${c}</td></tr>`).join("");

    // UC detail
    const ucDetails = DATA.use_cases.filter(u => selected.has(u.key)).map(u => {
      const p = params[u.key];
      const d = dailyTokens(u, p);
      return { u, d, peak: peakTps(d, u.profile) };
    });
    $("ucDetailCount").textContent = `${ucDetails.length} scenarios`;
    $("ucDetailBody").innerHTML = ucDetails.length ? ucDetails.map(({ u, d, peak }) => `
      <tr><td>${u.name}</td><td>${getPool(u) === "deep" ? "Deep pool" : "General pool"}</td><td class="num">${DATA.peak_ratio[u.profile] || 1.5}</td><td class="num">${fmt(d)}</td><td class="num">${Math.round(peak).toLocaleString("zh-CN")}</td></tr>
    `).join("") + `<tr class="total"><td colspan="3">Total</td><td class="num">${fmt(totalTokens)}</td><td class="num">${Math.round(totalPeak).toLocaleString("zh-CN")}</td></tr>` : `<tr><td colspan="5" style="text-align:center;color:var(--soft);padding:18px">No scenario selected</td></tr>`;

    // warnings
    const warns = [];
    if (selected.size === 0) warns.push(["warn", "No scenarios selected; result is empty."]);
    [["General pool", e.gen], ["Deep pool", e.deep]].forEach(([label, p]) => {
      if (!p) return;
      if (p.compat === "ecosystem") warns.push(["warn", `${label}: model ${p.model.name} and GPU ${p.gpuModel.name} ecosystems are incompatible; change GPU or model.`]);
      if (p.compat === "cards") warns.push(["warn", `${label}: model requires ${p.cardsPerInst} cards/instance, above single-node limit ${MAX_CPI}; multi-node required, use a larger-VRAM GPU.`]);
    });
    if (e.deepConc > 0) warns.push(["info", `Deep pool instances floored by peak concurrency ${e.deepConc}; RCA/diagnosis MTTI and evidence size affect actual concurrency.`]);
    warns.push(["info", `Starter deployment only guarantees the model can be deployed (1 instance per pool), not business throughput; use Standard business (${e.totalGpu} cards) for normal use.`]);
    if ($("ha").checked) warns.push(["info", "HA enabled: N+1 standby instances are not included in total cards; reserve separately for quotes/designs."]);
    const anyModel = [e.gen, e.deep].filter(Boolean).map(p => p.model);
    const anyCloud = anyModel.find(m => m.deploy === "cloud");
    if (anyCloud) warns.push(["warn", `Model ${anyCloud.name} is a cloud API model and cannot be used for private deployment sizing.`]);
    const fp8Used = [e.gen, e.deep].filter(Boolean).some(p => p.gpuModel.fp8 && p.model.arch === "MoE" && p.model.vram);
    if (fp8Used) warns.push(["info", "MoE effective VRAM is estimated at 50% under FP8; actual VRAM also depends on context length, KV cache, and concurrency."]);
    const cardWarn = anyModel.some(m => m.latency === "Slow");
    if (cardWarn) warns.push(["info", "Some selected models have “Slow” latency; if MTTI/latency matters, use a Flash variant or add instances."]);
    $("warnings").innerHTML = warns.length
      ? warns.map(([t, x]) => `<div class="warning ${t === "info" ? "info" : ""}"><span class="mark">${t === "info" ? "i" : "!"}</span><span>${x}</span></div>`).join("")
      : `<div class="warning info"><span class="mark">i</span><span>No additional risk warnings for the current input.</span></div>`;

  }

  // ---------- appendix ----------
  function buildModelTable(filterText) {
    const q = (filterText || "").trim().toLowerCase();
    const list = DATA.models.filter(m => {
      if (!q) return true;
      const blob = [m.vendor, m.region, m.major, m.minor, m.variant, m.model_id, m.params, m.arch, m.card, m.note, m.deploy].join(" ").toLowerCase();
      return blob.includes(q);
    });
    $("modelCount").textContent = `Showing ${list.length} / ${DATA.models.length} models`;
    const rows = list.map(m => {
      const cloud = m.deploy === "cloud";
      const eco = (m.ecosystems || []).map(e => ECO_LABEL[e] || e).join(" + ") || "—";
      return `<tr class="${cloud ? "cloud" : ""}">
        <td class="nowrap">${m.vendor}</td><td class="nowrap">${m.major}</td><td class="nowrap">${m.minor}</td><td><b>${m.model_id}</b></td>
        <td>${m.params}</td><td class="nowrap">${m.arch}</td><td class="nowrap">${m.capability}</td>
        <td class="num">${m.vram || "—"}</td><td class="num">${m.tps || "—"}</td><td class="nowrap">${m.latency}</td>
        <td class="nowrap">${"★".repeat(m.ability)}</td><td class="eco-cell">${cloud ? "—" : eco}</td>
        <td>${m.card}</td><td>${m.note}</td>
      </tr>`;
    }).join("");
    $("modelTable").innerHTML = `<thead><tr><th>Vendor</th><th>Major</th><th>Minor</th><th>Model ID</th><th>Params</th><th>Arch</th><th>Use</th><th>VRAM(GB)</th><th>Throughput(tok/s)</th><th>Latency</th><th>Ability</th><th>GPU ecosystem</th><th>Recommended GPU</th><th>Notes</th></tr></thead><tbody>${rows || '<tr><td colspan="14" style="text-align:center;color:var(--soft);padding:18px">No matching models</td></tr>'}</tbody>`;
  }
  function buildGpuTable() {
    const rows = DATA.gpu_models.map(g => `<tr>
      <td><b>${g.name}</b></td><td class="num">${g.vram}</td><td class="num">${g.fp16}</td>
      <td class="nowrap">${ECO_LABEL[g.ecosystem] || g.ecosystem}</td>
      <td class="nowrap">${g.fp8 ? "Yes" : "—"}</td><td class="nowrap">${g.tier}</td><td class="nowrap">${g.price}</td><td>${g.note}</td>
    </tr>`).join("");
    $("gpuTable").innerHTML = `<thead><tr><th>GPU</th><th>VRAM/card(GB)</th><th>FP16(TFLOPS)</th><th>Ecosystem</th><th>FP8</th><th>Tier</th><th>Ref. price</th><th>Notes</th></tr></thead><tbody>${rows}</tbody>`;
  }
  function buildServer() {
    const groups = [["entry", "Starter server examples"], ["reco", "Standard server examples"]];
    $("serverBox").innerHTML = groups.map(([k, title]) => {
      const items = (DATA.server_examples && DATA.server_examples[k]) || [];
      return `<div class="server-col"><h5>${title}</h5>${items.map(x => `<div class="server-item"><div class="spec">${x.spec}</div><div class="note">${x.note}</div></div>`).join("")}</div>`;
    }).join("");
  }

  // ---------- events ----------
  ["ha"].forEach(id => {
    const el = $(id); if (el) { el.addEventListener("input", renderResult); el.addEventListener("change", renderResult); }
  });
  $("btnAll").addEventListener("click", () => { selected = new Set(DATA.use_cases.map(s => s.key)); renderUcs(); renderParams(); renderResult(); });
  $("btnNone").addEventListener("click", () => { selected = new Set(); renderUcs(); renderParams(); renderResult(); });
  $("btn-print").addEventListener("click", () => window.print());
  $("btn-copy").addEventListener("click", async () => {
    const e = calcMulti();
    const txt = [
      "Castrel Presales Capacity Estimate (v1.1 · Baseline DEMO-2026.12, uncalibrated)",
      `Selected scenarios: ${selected.size} · Daily Tokens: ${fmt(e.genTok + e.deepTok)} · Peak: ${Math.round(e.genPeak + e.deepPeak)} tok/s`,
      `Starter deployment: ${e.totalEntryGpu} cards (General ${e.entryGen ? e.entryGen.gpu : 0} / Deep ${e.entryDeep ? e.entryDeep.gpu : 0}) · ${fmtInt(e.totalEntryVram)} GB`,
      `Standard business: ${e.totalGpu} cards (General ${e.gen ? e.gen.gpu : 0} / Deep ${e.deep ? e.deep.gpu : 0}) · ${fmtInt(e.totalVram)} GB`,
    ].join("\n");
    try { await navigator.clipboard.writeText(txt); const b = $("btn-copy"), o = b.textContent; b.textContent = "Copied"; setTimeout(() => b.textContent = o, 1500); }
    catch (err) { alert(txt); }
  });
  $("btn-reset").addEventListener("click", () => {
    selected = new Set(DATA.use_cases.map(s => s.key));
    resetParams();
    resetPools();
    modelSel = { general: DATA.tier_models.reco.general, deep: DATA.tier_models.reco.deep };
    gpuSel = JSON.parse(JSON.stringify(DATA.tier_gpu));
    $("ha").checked = false;
    activeCategory = "all";
    fillSelects(); renderCategoryFilter(); renderUcs(); renderParams(); renderResult();
  });

  $("modelSearch").addEventListener("input", (e) => buildModelTable(e.target.value));
  buildModelTable("");
  buildGpuTable();
  buildServer();
  renderCategoryFilter(); renderUcs(); renderParams(); fillSelects(); renderResult();
})();
