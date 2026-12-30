import "./style.css";
import DATA from "./data.js";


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
    { key: "office", name: "AI 办公", desc: "信息总结、数据处理、文档撰写、生成报表" },
    { key: "process", name: "AI 流程自动化", desc: "ITSM：工单分析、工单处置" },
    { key: "ops-analysis", name: "AI 运维分析", desc: "ITOM：多维数据分析、健康度、容量规划、根因辅助定位" },
    { key: "ops-auto", name: "AI 运维自动化", desc: "ITOM：Proxy 代理执行、补丁修复、自愈" }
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
    allBtn.innerHTML = `全部<span class="n">${DATA.use_cases.length}</span>`;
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
      blk.innerHTML = `<div class="cat-head"><span class="cat-name">${cat.name}</span><span class="cat-desc">${cat.desc}</span><span class="cat-count">${ucs.length} 个场景</span></div>`;
      if (!ucs.length) {
        const empty = document.createElement("div"); empty.className = "cat-empty";
        empty.innerHTML = "本分类暂无场景。";
        blk.appendChild(empty); box.appendChild(blk); return;
      }
      const grid = document.createElement("div"); grid.className = "uc-grid";
      ucs.forEach(u => {
        const on = selected.has(u.key);
        const d = document.createElement("div");
        d.className = "uc-card" + (on ? " on" : "");
        const curPool = getPool(u);
        const pool = `<select class="mini-chip pool-chip${curPool === "deep" ? " deep" : ""}" data-key="${u.key}" title="切换所属池"><option value="general">通用池</option><option value="deep">深度池</option></select>`;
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
    if (selected.size === 0) { w.innerHTML = '<div class="empty">请先在上方勾选至少一个场景</div>'; return; }
    let opened = 0;
    CATEGORIES.forEach(cat => {
      const ucs = DATA.use_cases.filter(u => UC_CATEGORY[u.key] === cat.key && selected.has(u.key));
      if (!ucs.length) return;
      const det = document.createElement("details"); det.className = "studio-params"; det.dataset.cat = cat.key;
      if (openState[cat.key] !== undefined) det.open = openState[cat.key];
      else if (opened++ === 0) det.open = true;
      det.innerHTML = `<summary>${cat.name}<span class="cnt">${ucs.length} 个场景</span></summary>`;
      const body = document.createElement("div"); body.className = "sp-body";
      ucs.forEach(u => {
        const block = document.createElement("div"); block.className = "uc-param-block";
        const head = document.createElement("div"); head.className = "uc-param-head";
        head.innerHTML = `<span class="uc-title">${u.name}</span><span class="cat-mini">${u.studio}</span><span class="presets"><button type="button" data-preset="entry">入门/Starter</button><button type="button" data-preset="reco">常规/Regular</button></span>`;
        head.querySelector('[data-preset="entry"]').onclick = () => { u.params.forEach(p => params[u.key][p.key] = p.entry); renderParams(); renderResult(); };
        head.querySelector('[data-preset="reco"]').onclick = () => { u.params.forEach(p => params[u.key][p.key] = p.reco); renderParams(); renderResult(); };
        block.appendChild(head);
        const grid = document.createElement("div"); grid.className = "param-grid";
        const shownParams = u.params.filter(p => isSizingParam(u, p));
        if (!shownParams.length) {
          const none = document.createElement("div"); none.className = "p-src"; none.textContent = "该场景无需填写参数";
          block.appendChild(none); body.appendChild(block); return;
        }
        shownParams.forEach(p => {
          const v = params[u.key][p.key];
          const item = document.createElement("div"); item.className = "param-item";
          if (p.tiers && p.tiers.length) {
            const current = p.tiers.find(t => t.value === v) || p.tiers[0];
            item.innerHTML = `<div class="p-top"><span class="p-lbl">${p.name} <span style="color:var(--soft)">(${p.unit})</span></span><input class="p-num" type="number" min="${p.min}" max="${p.max}" step="${p.step || 1}" value="${v}" title="精确输入值" /></div>`;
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
            item.innerHTML = `<div class="p-top"><span class="p-lbl">${p.name} <span style="color:var(--soft)">(${p.unit})</span></span><input class="p-num" type="number" min="${p.min}" max="${p.max}" step="${p.step}" value="${v}" title="精确输入值" /></div>`;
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
        o.textContent = `${m.name} · ${m.params}${m.deploy === "cloud" ? " · 仅云API" : ""}`;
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
      if (se === "ecosystem" && sr === "ecosystem") { o.disabled = true; suffix = " · 两档模型均不支持"; }
      else if (se === "ecosystem" || sr === "ecosystem") suffix = " · 部分模型不支持";
      else if (se === "cards" || sr === "cards") suffix = " · 需多机(单实例超" + MAX_CPI + "卡)";
      o.textContent = `${g.name} · ${g.vram}GB${g.compat ? "" : "·非DC"}${g.fp8 ? " · FP8" : ""}${suffix}`;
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

  const ECO_LABEL = { nvidia: "NVIDIA", ascend: "昇腾", hygon: "海光", kunlun: "昆仑芯", thead: "平头哥", moore: "摩尔线程" };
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
      const depWarn = m.deploy === "cloud" ? '<span class="warn-text">仅云API</span> ' : "";
      let compat = "";
      if (m.deploy === "private") {
        const [status, cpi] = modelGpuCompat(m, g);
        if (status === "ecosystem") compat = '<span class="warn-text">⚠ 当前 GPU 生态不兼容</span>';
        else if (status === "cards") compat = `<span class="warn-cards">⚠ 需 ${cpi} 卡/实例，超单机上限</span>`;
        else {
          const fp8 = (g.fp8 && m.arch === "MoE" && m.vram) ? "（FP8 减半）" : "";
          compat = `当前 GPU 每实例 <b>${cpi} 卡</b>${fp8}`;
        }
      }
      $(id + "Info").innerHTML = `${depWarn}实例显存 <b>${m.vram}GB</b> · 吞吐 <b>${m.tps} tok/s</b> · 响应 <b>${m.latency}</b> · 能力 <b>${"★".repeat(m.ability)}</b><br>${ecoBadge(m)} ${compat}`;
    });
    [["generalGpu", "general"], ["deepGpu", "deep"]].forEach(([id, pool]) => {
      const g = GPU_BY_KEY[gpuSel[pool]];
      const dc = g.compat ? '<span class="badge priv">数据中心级</span>' : '<span class="badge cloud">非DC级</span>';
      const eco = `<span class="badge ${g.ecosystem === "nvidia" ? "eco" : "asc"}">${ECO_LABEL[g.ecosystem] || g.ecosystem}</span>`;
      const fp8 = g.fp8 ? '<span class="badge fp8">FP8</span>' : "";
      $(id + "Info").innerHTML = `${dc} ${eco} ${fp8} 单卡显存 <b>${g.vram}GB</b> · FP16 <b>${g.fp16} TFLOPS</b> · ${g.tier} · 参考价 <b>${g.price}</b>`;
    });
  }

  // ---------- calculation ----------
  function dailyTokens(uc, p) {
    if (uc.key === "uc09") {
      // 按 token-scale-report 极限数据校准：RCA 因果调查约 418.9KB / 540.28 万 Tokens（43 次模型调用）
      // 单次约 500KB 数据量 × 10,800 Tokens/KB ≈ 540 万 Tokens/会话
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
    if (!pool) return `<div class="pool"><div class="pool-name">${title}</div><div class="pool-empty">未启用（无该池场景）</div></div>`;
    const m = pool.model, g = pool.gpuModel;
    let note = "";
    if (pool.compat === "ecosystem") note = '<div class="pool-warn eco">⚠ 模型与所选 GPU 生态不兼容，请更换 GPU 或模型</div>';
    else if (pool.compat === "cards") note = `<div class="pool-warn cards">⚠ 每实例 ${pool.cardsPerInst} 卡，超单机上限（${MAX_CPI}），需多机分布，建议换更大显存 GPU 或更小模型</div>`;
    const fp8 = (g.fp8 && m.arch === "MoE" && m.vram) ? " · FP8" : "";
    return `<div class="pool">
      <div class="pool-top"><span class="pool-name">${title}</span><span class="pool-cards">${pool.gpu} 卡<small>${g.name}${fp8}</small></span></div>
      <div class="pool-model">${m.name}</div>
      <div class="pool-meta"><span>实例 <b>${pool.instances}</b></span><span>每实例 <b>${pool.cardsPerInst}</b> 卡</span><span>吞吐 <b>${fmtInt(pool.tpsUsed)} tok/s</b></span><span>显存 <b>${fmtInt(pool.vram)} GB</b></span><span>响应 <b>${m.latency}</b></span><span>能力 <b>${"★".repeat(m.ability)}</b></span></div>
      ${note}
    </div>`;
  }

  function renderResult() {
    const e = calcMulti();
    const totalTokens = e.genTok + e.deepTok;
    const totalPeak = e.genPeak + e.deepPeak;
    const hasHA = $("ha").checked;

    // demand result header
    $("result-title").textContent = selected.size === 0 ? "请先选择场景" : `已选 ${selected.size} 个场景 · 每日 ${fmt(totalTokens)} Tokens · 峰值 ${Math.round(totalPeak).toLocaleString("zh-CN")} tok/s`;

    // demand KPIs
    $("m-tokens").textContent = fmt(totalTokens);
    $("s-tokens").textContent = `通用池 ${fmt(e.genTok)} · 深度池 ${fmt(e.deepTok)}`;
    $("m-peak").textContent = `${Math.round(totalPeak).toLocaleString("zh-CN")} tok/s`;
    $("s-peak").textContent = `通用 ${Math.round(e.genPeak).toLocaleString("zh-CN")} · 深度 ${Math.round(e.deepPeak).toLocaleString("zh-CN")} tok/s`;
    $("m-conc").textContent = `${e.deepConc} 个`;
    $("s-conc").textContent = "深度池按峰值并发任务数保底实例";

    const catStats = CATEGORIES.map(cat => {
      const ucs = DATA.use_cases.filter(u => selected.has(u.key) && UC_CATEGORY[u.key] === cat.key);
      let tokens = 0, peak = 0;
      ucs.forEach(u => { const d = dailyTokens(u, params[u.key]); tokens += d; peak += peakTps(d, u.profile); });
      const total = DATA.use_cases.filter(u => UC_CATEGORY[u.key] === cat.key).length;
      return { cat, count: ucs.length, total, tokens, peak };
    });
    $("catSummary").innerHTML = catStats.map(({ cat, count, total, tokens, peak }) => {
      return `<div class="cat-card"><div class="cc-name">${cat.name}</div><div class="cc-count">已选 ${count} / ${total} 个场景</div><div class="cc-val">${fmt(tokens)}</div><div class="cc-sub">每日 Tokens · 峰值 ${Math.round(peak).toLocaleString("zh-CN")} tok/s</div></div>`;
    }).join("");
    $("summaryBox").innerHTML = `
      <div class="si">已选场景<b>${selected.size}</b></div>
      <div class="si">深度池峰值并发<b>${e.deepConc}</b></div>`;

    // config KPIs
    $("m-gpu").textContent = `${e.totalGpu} 卡`;
    $("s-gpu").innerHTML = `通用池 ${e.gen ? e.gen.gpu : 0} 卡 · 深度池 ${e.deep ? e.deep.gpu : 0} 卡 · 显存 ${fmtInt(e.totalVram)} GB${hasHA ? " · HA 另加 N+1" : ""}`;
    $("m-entry").textContent = `${e.totalEntryGpu} 卡`;
    $("s-entry").innerHTML = `通用池 ${e.entryGen ? e.entryGen.gpu : 0} 卡 · 深度池 ${e.entryDeep ? e.entryDeep.gpu : 0} 卡 · 显存 ${fmtInt(e.totalEntryVram)} GB`;
    $("m-gen").textContent = `${e.gen ? e.gen.gpu : 0} 卡`;
    $("s-gen").textContent = e.gen ? `${e.gen.instances} 实例 × ${e.gen.cardsPerInst} 卡/实例 · ${e.gen.gpuModel.name}` : "未启用";
    $("m-deep").textContent = `${e.deep ? e.deep.gpu : 0} 卡`;
    $("s-deep").textContent = e.deep ? `${e.deep.instances} 实例 × ${e.deep.cardsPerInst} 卡/实例 · ${e.deep.gpuModel.name}` : "未启用";

    $("resultBox").innerHTML = `
      <div class="tier-card">
        <div class="tier-head"><h4>入门部署配置</h4><span class="total">合计 ${e.totalEntryGpu} 卡 / ${fmtInt(e.totalEntryVram)} GB</span></div>
        ${poolHtml("通用池 · 入门部署", e.entryGen)}
        ${poolHtml("深度池 · 入门部署", e.entryDeep)}
      </div>
      <div class="tier-card reco">
        <div class="tier-head"><h4>标准业务配置</h4><span class="total">合计 ${e.totalGpu} 卡 / ${fmtInt(e.totalVram)} GB</span></div>
        ${poolHtml("通用池 · 标准业务", e.gen)}
        ${poolHtml("深度池 · 标准业务", e.deep)}
      </div>`;

    // breakdown
    const br = (p, label) => {
      if (!p) return [];
      const m = p.model, g = p.gpuModel;
      const fp8 = (g.fp8 && m.arch === "MoE" && m.vram) ? "（FP8 有效显存 50%）" : "";
      return [
        [`${label} · 实例数`, `max(ceil(峰值 ${Math.round(p.peak)} ÷ 单实例 ${p.tpsUsed} tok/s), 并发 ${p.conc || 0}) = ${p.instances}`, `${p.instances} 实例`],
        [`${label} · 每实例卡数`, `ceil(有效显存 ${fmtInt(p.effVram)}G ÷ 单卡 ${g.vram}G)${fp8}`, `${p.cardsPerInst} 卡${p.compat === "cards" ? " · 需多机" : ""}`],
      ];
    };
    const brEntry = (p, label) => {
      if (!p) return [];
      const m = p.model, g = p.gpuModel;
      const fp8 = (g.fp8 && m.arch === "MoE" && m.vram) ? "（FP8 有效显存 50%）" : "";
      return [
        [`${label} · 入门实例数`, `仅部署 1 实例（不满足业务吞吐）`, `1 实例`],
        [`${label} · 每实例卡数`, `ceil(有效显存 ${fmtInt(p.effVram)}G ÷ 单卡 ${g.vram}G)${fp8}`, `${p.cardsPerInst} 卡${p.compat === "cards" ? " · 需多机" : ""}`],
      ];
    };
    const rows = [
      ["每日 LLM Tokens", `通用池 ${fmt(e.genTok)} + 深度池 ${fmt(e.deepTok)}（base_tokens + Σ 驱动参数）`, fmt(e.genTok + e.deepTok)],
      ["总峰值吞吐", `通用 ${Math.round(e.genPeak)} + 深度 ${Math.round(e.deepPeak)} tok/s；峰均比按场景类型`, `${Math.round(e.genPeak + e.deepPeak)} tok/s`],
      ["峰值并发深度任务", `Σ conc_rca / conc_diag（深度池场景）`, String(e.deepConc)],
      ...brEntry(e.entryGen, "入门 · 通用"), ...brEntry(e.entryDeep, "入门 · 深度"),
      ...br(e.gen, "标准 · 通用"), ...br(e.deep, "标准 · 深度"),
      ["入门部署合计", "每池 1 实例 × 每实例卡数", `${e.totalEntryGpu} 卡 / ${fmtInt(e.totalEntryVram)} GB`],
      ["标准业务合计", "业务实例 × 每实例卡数", `${e.totalGpu} 卡 / ${fmtInt(e.totalVram)} GB`],
    ];
    $("breakdown-body").innerHTML = rows.map(([a, b, c]) => `<tr><td>${a}</td><td class="formula">${b}</td><td>${c}</td></tr>`).join("");

    // UC detail
    const ucDetails = DATA.use_cases.filter(u => selected.has(u.key)).map(u => {
      const p = params[u.key];
      const d = dailyTokens(u, p);
      return { u, d, peak: peakTps(d, u.profile) };
    });
    $("ucDetailCount").textContent = `${ucDetails.length} 个场景`;
    $("ucDetailBody").innerHTML = ucDetails.length ? ucDetails.map(({ u, d, peak }) => `
      <tr><td>${u.name}</td><td>${getPool(u) === "deep" ? "深度池" : "通用池"}</td><td class="num">${DATA.peak_ratio[u.profile] || 1.5}</td><td class="num">${fmt(d)}</td><td class="num">${Math.round(peak).toLocaleString("zh-CN")}</td></tr>
    `).join("") + `<tr class="total"><td colspan="3">合计</td><td class="num">${fmt(totalTokens)}</td><td class="num">${Math.round(totalPeak).toLocaleString("zh-CN")}</td></tr>` : `<tr><td colspan="5" style="text-align:center;color:var(--soft);padding:18px">未选择场景</td></tr>`;

    // warnings
    const warns = [];
    if (selected.size === 0) warns.push(["warn", "未勾选任何场景，结果为空。"]);
    [["通用池", e.gen], ["深度池", e.deep]].forEach(([label, p]) => {
      if (!p) return;
      if (p.compat === "ecosystem") warns.push(["warn", `${label}：模型 ${p.model.name} 与 GPU ${p.gpuModel.name} 生态不兼容，请更换 GPU 或模型。`]);
      if (p.compat === "cards") warns.push(["warn", `${label}：模型需 ${p.cardsPerInst} 卡/实例，超过单机 ${MAX_CPI} 卡上限，需多机分布，建议换更大显存 GPU。`]);
    });
    if (e.deepConc > 0) warns.push(["info", `深度池按峰值并发 ${e.deepConc} 任务保底实例数；RCA / 一键诊断的目标定位时长与数据量会影响实际并发。`]);
    warns.push(["info", `入门部署配置仅保证模型能部署（每池 1 实例），不保证业务吞吐；正常使用请按标准业务配置（${e.totalGpu} 卡）。`]);
    if ($("ha").checked) warns.push(["info", "已开启高可用提示：N+1 备用实例未计入上方总卡数，正式报价/方案需额外预留。"]);
    const anyModel = [e.gen, e.deep].filter(Boolean).map(p => p.model);
    const anyCloud = anyModel.find(m => m.deploy === "cloud");
    if (anyCloud) warns.push(["warn", `模型 ${anyCloud.name} 为云 API 模型，不可用于私有化部署估算。`]);
    const fp8Used = [e.gen, e.deep].filter(Boolean).some(p => p.gpuModel.fp8 && p.model.arch === "MoE" && p.model.vram);
    if (fp8Used) warns.push(["info", "已按 FP8 规则将 MoE 模型有效显存按 50% 估算；实际显存还受上下文长度、KV Cache 与并发影响。"]);
    const cardWarn = anyModel.some(m => m.latency === "慢");
    if (cardWarn) warns.push(["info", "部分所选模型响应等级为“慢”，若客户对目标定位时长 / 延迟敏感，建议改用 Flash 变体或增加并发实例。"]);
    $("warnings").innerHTML = warns.length
      ? warns.map(([t, x]) => `<div class="warning ${t === "info" ? "info" : ""}"><span class="mark">${t === "info" ? "i" : "!"}</span><span>${x}</span></div>`).join("")
      : `<div class="warning info"><span class="mark">i</span><span>当前输入未触发额外风险提示。</span></div>`;

  }

  // ---------- appendix ----------
  function buildModelTable(filterText) {
    const q = (filterText || "").trim().toLowerCase();
    const list = DATA.models.filter(m => {
      if (!q) return true;
      const blob = [m.vendor, m.region, m.major, m.minor, m.variant, m.model_id, m.params, m.arch, m.card, m.note, m.deploy].join(" ").toLowerCase();
      return blob.includes(q);
    });
    $("modelCount").textContent = `显示 ${list.length} / ${DATA.models.length} 个模型`;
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
    $("modelTable").innerHTML = `<thead><tr><th>厂商</th><th>大版本</th><th>小版本</th><th>模型 ID</th><th>参数</th><th>架构</th><th>用途</th><th>显存(GB)</th><th>吞吐(tok/s)</th><th>响应</th><th>能力</th><th>GPU 生态</th><th>推荐卡型</th><th>说明</th></tr></thead><tbody>${rows || '<tr><td colspan="14" style="text-align:center;color:var(--soft);padding:18px">无匹配模型</td></tr>'}</tbody>`;
  }
  function buildGpuTable() {
    const rows = DATA.gpu_models.map(g => `<tr>
      <td><b>${g.name}</b></td><td class="num">${g.vram}</td><td class="num">${g.fp16}</td>
      <td class="nowrap">${ECO_LABEL[g.ecosystem] || g.ecosystem}</td>
      <td class="nowrap">${g.fp8 ? "支持" : "—"}</td><td class="nowrap">${g.tier}</td><td class="nowrap">${g.price}</td><td>${g.note}</td>
    </tr>`).join("");
    $("gpuTable").innerHTML = `<thead><tr><th>GPU 型号</th><th>单卡显存(GB)</th><th>FP16(TFLOPS)</th><th>生态</th><th>FP8</th><th>定位</th><th>参考价</th><th>适用说明</th></tr></thead><tbody>${rows}</tbody>`;
  }
  function buildServer() {
    const groups = [["entry", "轻量整机样例"], ["reco", "标准整机样例"]];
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
      "Castrel 售前算力评估（v1.1 原型 · 基线 DEMO-2026.12 占位未校准）",
      `已选场景：${selected.size} 个 · 每日 Tokens：${fmt(e.genTok + e.deepTok)} · 峰值：${Math.round(e.genPeak + e.deepPeak)} tok/s`,
      `入门部署：${e.totalEntryGpu} 卡（通用 ${e.entryGen ? e.entryGen.gpu : 0} / 深度 ${e.entryDeep ? e.entryDeep.gpu : 0}）· ${fmtInt(e.totalEntryVram)} GB`,
      `标准业务：${e.totalGpu} 卡（通用 ${e.gen ? e.gen.gpu : 0} / 深度 ${e.deep ? e.deep.gpu : 0}）· ${fmtInt(e.totalVram)} GB`,
    ].join("\n");
    try { await navigator.clipboard.writeText(txt); const b = $("btn-copy"), o = b.textContent; b.textContent = "已复制"; setTimeout(() => b.textContent = o, 1500); }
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
