(() => {
  "use strict";
  const R = document.documentElement, B = document.body;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const KEY = "awr_hub_v1";
  let st = {};
  try { st = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { st = {}; }
  const save = (k, v) => { st[k] = v; try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* đầy bộ nhớ: bỏ qua */ } };

  let toastT;
  const toast = (msg) => { const el = $("#toast"); el.textContent = msg; el.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove("show"), 2600); };

  /* ---------- tải từng phần ---------- */
  const loaded = {}, waiting = {};
  let TERMS = null;
  window.HUB = {
    part(name, html) {
      if (name === "pop") TERMS = JSON.parse(html);
      else $(`[data-part="${name}"]`).innerHTML = html;
      loaded[name] = true;
      if (name === "qa") veCanOn();
      (waiting[name] || []).forEach((w) => w.ok());
      delete waiting[name];
    },
  };
  function load(name) {
    if (loaded[name]) return Promise.resolve();
    return new Promise((ok, no) => {
      if (waiting[name]) { waiting[name].push({ ok, no }); return; }
      waiting[name] = [{ ok, no }];
      const s = document.createElement("script");
      s.src = `data/${name}.js?v=${window.HUB_VER}`;
      s.onerror = () => { s.remove(); const w = waiting[name] || []; delete waiting[name]; w.forEach((x) => x.no()); toast("Chưa tải được phần này, kiểm tra mạng rồi thử lại nhé"); };
      document.body.appendChild(s);
    });
  }

  /* ---------- chuyển mục ---------- */
  const VIEWS = ["overview", "docs", "terms", "qa", "script"], TABS = ["proposal", "tools", "sources"];
  let view = "overview", tab = "proposal";
  function jumpTo(id) {
    const el = id && document.getElementById(id);
    if (!el) return;
    if (el.tagName === "DETAILS") el.open = true;
    el.scrollIntoView({ block: "start", behavior: "instant" });
    flash(el);
  }
  function flash(el) { el.classList.remove("loe"); void el.offsetWidth; el.classList.add("loe"); setTimeout(() => el.classList.remove("loe"), 1800); }
  function show(v, t, anchor, push) {
    view = VIEWS.includes(v) ? v : "overview";
    if (view === "docs") tab = TABS.includes(t) ? t : tab;
    $$(".hub-view").forEach((s) => s.classList.toggle("active", s.id === "view-" + view));
    $$(".nav-item,.bnav-btn").forEach((b) => b.classList.toggle("on", b.dataset.view === view));
    $$(".tab").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
    $$(".tab-body").forEach((d) => d.classList.toggle("on", d.dataset.part === tab));
    closePop();
    const hash = "#" + view + (view === "docs" ? "/" + tab : "");
    if (push && location.hash !== hash) history.pushState(null, "", hash);
    save("view", view); save("tab", tab);
    const name = view === "docs" ? tab : view;
    if (!anchor) window.scrollTo({ top: 0, behavior: "instant" });
    if (name === "overview") { if (anchor) jumpTo(anchor); return Promise.resolve(); }
    return load(name).then(() => { if (anchor) requestAnimationFrame(() => jumpTo(anchor)); });
  }
  function fromHash(push) {
    const [path, anchor] = location.hash.slice(1).split("#");
    const [v, t] = (path || "").split("/");
    show(v || st.view || "overview", t || st.tab, anchor, push);
  }
  const go = (spec) => { const [path, anchor] = spec.split("#"); const [v, t] = path.split("/"); return show(v, t, anchor, true); };
  window.addEventListener("popstate", () => fromHash(false));

  /* ---------- chế độ đọc ---------- */
  function setMode(m) {
    B.dataset.mode = m; save("mode", m);
    $$("#mode button").forEach((b) => b.classList.toggle("on", b.dataset.m === m));
    $$(".pair.open").forEach((p) => p.classList.remove("open"));
  }
  const PILLS = [["#t-ipa", "noipa", true], ["#t-hl", "nohl", true], ["#t-cloze", "cloze", false]];
  PILLS.forEach(([sel, cls, inverted]) => {
    const btn = $(sel);
    const apply = (on) => {
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", String(on));
      B.classList.toggle(cls, inverted ? !on : on);
    };
    apply(st[cls] === undefined ? inverted : st[cls]);
    btn.addEventListener("click", () => {
      const on = !btn.classList.contains("on");
      apply(on); save(cls, on);
      if (cls === "cloze") $$(".tn.rev").forEach((x) => x.classList.remove("rev"));
    });
  });

  /* ---------- sáng / tối, bảng màu ---------- */
  function setTheme(t) {
    R.dataset.theme = t;
    $("#btn-theme use").setAttribute("href", t === "dark" ? "#i-sun" : "#i-moon");
  }
  setTheme(st.theme || "light");
  $("#btn-theme").addEventListener("click", () => { const t = R.dataset.theme === "dark" ? "light" : "dark"; setTheme(t); save("theme", t); });
  const pal = $("#palette");
  pal.value = st.palette || "pastel"; R.dataset.palette = pal.value;
  pal.addEventListener("change", () => { R.dataset.palette = pal.value; save("palette", pal.value); });
  $("#sb-toggle").addEventListener("click", () => save("sb", B.classList.toggle("sb-collapsed")));
  if (st.sb) B.classList.add("sb-collapsed");

  /* ---------- giọng đọc ---------- */
  let acc = st.acc === "uk" ? "uk" : "us", rate = Number(st.rate) || 1;
  const audio = new Audio();
  audio.preload = "auto";
  let queue = [], total = 0, cur = null, token = 0;
  const player = $("#player");
  function clearMark() {
    $$(".spk.playing").forEach((b) => b.classList.remove("playing"));
    $$(".dang-doc").forEach((b) => b.classList.remove("dang-doc"));
  }
  function stop() {
    token++; queue = []; cur = null; audio.pause(); clearMark(); player.hidden = true;
    if (window.speechSynthesis) window.speechSynthesis.cancel();
  }
  function textOf(btn) {
    const box = btn.closest(".pair .studio-en-row, .thuat header, h3");
    const en = box && (box.querySelector(".en") || box.querySelector("[lang=en]"));
    if (!en) return "";
    const c = en.cloneNode(true);
    c.querySelectorAll("rt").forEach((x) => x.remove());
    return c.textContent.replace(/\u2060/g, "");
  }
  function next() {
    clearMark();
    const btn = queue.shift();
    if (!btn) { stop(); return; }
    cur = btn;
    const my = ++token;
    btn.classList.add("playing");
    const pair = btn.closest(".pair");
    if (pair) { pair.classList.add("dang-doc"); if (total > 1) pair.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
    player.hidden = false;
    $("#player-next").hidden = total < 2 || !queue.length;
    $("#player-txt").textContent = `${acc === "uk" ? "Anh–Anh" : "Anh–Mỹ"} · ${total - queue.length}/${total}`;
    audio.src = `audio/${acc}/${btn.dataset.a}.mp3`;
    audio.defaultPlaybackRate = rate; audio.playbackRate = rate;
    audio.onended = () => { if (my === token) next(); };
    audio.onplaying = () => { audio.playbackRate = rate; };
    let failed = false;
    const fallback = () => {
      if (failed || my !== token) return;
      failed = true;
      const s = window.speechSynthesis, text = textOf(btn);
      if (!s || !text) { toast("Chưa phát được tệp tiếng"); next(); return; }
      toast("Chưa tải được tệp tiếng, đang đọc bằng giọng của máy");
      const u = new SpeechSynthesisUtterance(text);
      u.lang = acc === "uk" ? "en-GB" : "en-US"; u.rate = rate;
      u.onend = () => { if (my === token) next(); };
      if (s.speaking || s.pending) s.cancel();
      s.speak(u);
    };
    audio.onerror = fallback;
    const p = audio.play();
    if (p) p.catch((err) => { if (err && err.name === "NotAllowedError") { toast("Bấm loa thêm lần nữa để phát"); stop(); } else if (!err || err.name !== "AbortError") fallback(); });
  }
  function play(list) { stop(); queue = list.slice(); total = list.length; next(); }
  $("#player-stop").addEventListener("click", stop);
  $("#player-next").addEventListener("click", () => { audio.pause(); if (window.speechSynthesis) window.speechSynthesis.cancel(); next(); });
  function setAccent(a) {
    acc = a; save("acc", a);
    $$("#accent-seg button").forEach((b) => b.classList.toggle("on", b.dataset.acc === a));
  }
  setAccent(acc);
  const rateSel = $("#rate-sel");
  rateSel.value = String(rate);
  rateSel.addEventListener("change", () => { rate = Number(rateSel.value); audio.playbackRate = rate; audio.defaultPlaybackRate = rate; save("rate", rate); });

  /* ---------- thuật ngữ ---------- */
  const pop = $("#the-term");
  function closePop() { pop.hidden = true; }
  function openPop(id) {
    load("pop").then(() => {
      if (!TERMS[id]) return;
      $(".pop-body", pop).innerHTML = TERMS[id];
      pop.hidden = false; pop.scrollTop = 0;
    });
  }

  /* ---------- luyện phản xạ: đánh dấu câu cần ôn, chỉ từ khoá ---------- */
  let locOn = false;
  const canOn = () => new Set(st.canOn || []);
  function veCanOn() {
    const ds = canOn();
    $$(".can-on").forEach((b) => {
      const co = ds.has(b.dataset.on);
      b.classList.toggle("on", co); b.setAttribute("aria-pressed", String(co));
      const bai = b.closest(".hoi");
      bai.classList.toggle("da-on", co); bai.hidden = locOn && !co;
      const so = $(`.so-chips [data-jump="${b.dataset.on}"]`); if (so) so.classList.toggle("co", co);
    });
    const nut = $("#loc-on");
    if (!nut) return;
    nut.classList.toggle("on", locOn); nut.setAttribute("aria-pressed", String(locOn));
    nut.textContent = `Chỉ câu cần ôn (${ds.size})`;
    $(".trong-on").hidden = !(locOn && !ds.size);
    $$(".du-phong").forEach((h) => { h.hidden = locOn; });
  }
  function doiCanOn(id) { const ds = canOn(); if (ds.has(id)) ds.delete(id); else ds.add(id); save("canOn", [...ds]); veCanOn(); }
  function chiKhoa(on) {
    B.classList.toggle("chi-khoa", on);
    const nut = $("#chi-khoa"); if (nut) { nut.classList.toggle("on", on); nut.setAttribute("aria-pressed", String(on)); }
    $$(".the.mo").forEach((x) => x.classList.remove("mo"));
  }

  /* ---------- chiều cao phần dính trên đầu (để nhảy không bị che) ---------- */
  function doCao() {
    const top = $(".topbar"), bar = $(".ctrl-bar");
    const dinh = bar.offsetHeight + (getComputedStyle(top).position === "sticky" ? top.offsetHeight : 0);
    R.style.setProperty("--dinh", dinh + "px");
  }
  addEventListener("resize", doCao);

  /* ---------- màu đồng bộ Anh – Việt ---------- */
  function light(el) {
    const pair = el.closest(".pair");
    if (!pair) return;
    const on = !el.classList.contains("lit");
    $$(".lit").forEach((x) => x.classList.remove("lit"));
    if (on) $$(`[data-c="${el.dataset.c}"]`, pair).forEach((x) => x.classList.add("lit"));
  }

  /* ---------- tìm kiếm ---------- */
  const inp = $("#global-search"), box = $("#search-results");
  const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f\u2060]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
  let index = null, hits = [];
  const plain = (el) => { if (!el) return ""; const c = el.cloneNode(true); c.querySelectorAll("rt,button").forEach((x) => x.remove()); return c.textContent.replace(/\u2060/g, "").replace(/\s+/g, " ").trim(); };
  function buildIndex() {
    index = [];
    const add = (el, where, spec, en, vi) => index.push({ el, where, spec, en, vi, key: norm(en + " " + vi) });
    [["overview", "Tổng quan", "#view-overview"], ["docs/proposal", "Proposal", '[data-part="proposal"]'], ["docs/tools", "Công cụ", '[data-part="tools"]'],
     ["docs/sources", "Nguồn", '[data-part="sources"]'], ["terms", "Thuật ngữ", '[data-part="terms"]'], ["qa", "Hỏi–đáp", '[data-part="qa"]'], ["script", "Kịch bản", '[data-part="script"]']]
      .forEach(([spec, where, sel]) => {
        const root = $(sel);
        $$(".pair", root).forEach((p) => add(p, where, spec, plain($(".en", p)), plain($(".line-vi", p))));
        $$(".apa,.hop.vs p,.meo,.thuat header,.hoi li,.hoi .bay", root).forEach((p) => add(p, where, spec, "", plain(p)));
      });
  }
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function runSearch() {
    const q = norm(inp.value.trim());
    $("#search-wrap").classList.toggle("co-chu", !!inp.value);
    if (q.length < 2) { box.classList.remove("open"); return; }
    box.innerHTML = '<p class="sr-trong">Đang tìm…</p>'; box.classList.add("open");
    Promise.all(["proposal", "tools", "sources", "terms", "qa", "script"].map(load)).then(() => {
      if (norm(inp.value.trim()) !== q) return;
      if (!index) buildIndex();
      const all = index.filter((x) => x.key.includes(q));
      hits = all.slice(0, 40);
      box.innerHTML = hits.length
        ? `<p class="sr-trong">${all.length} chỗ khớp${all.length > 40 ? " · hiện 40 chỗ đầu" : ""}</p>` + hits.map((h, i) =>
            `<button type="button" class="sr-item" data-hit="${i}"><span class="sr-noi">${h.where}</span>${h.en ? `<span class="sr-en">${esc(h.en.slice(0, 130))}</span>` : ""}<span class="sr-vi">${esc(h.vi.slice(0, 130))}</span></button>`).join("")
        : '<p class="sr-trong">Không thấy. Thử từ ngắn hơn nhé.</p>';
    });
  }
  let searchT;
  inp.addEventListener("input", () => { clearTimeout(searchT); searchT = setTimeout(runSearch, 180); });
  inp.addEventListener("focus", () => { if (inp.value.trim().length > 1) runSearch(); });
  $("#search-clr").addEventListener("click", () => { inp.value = ""; runSearch(); inp.focus(); });
  function openHit(i) {
    const h = hits[i];
    if (!h) return;
    clearTimeout(searchT); box.classList.remove("open"); inp.blur();
    go(h.spec).then(() => requestAnimationFrame(() => {
      for (let d = h.el.closest("details"); d; d = d.parentElement.closest("details")) d.open = true;
      const bai = h.el.closest(".hoi"); if (bai && bai.hidden) { locOn = false; veCanOn(); }
      const the = h.el.closest(".the"); if (the) the.classList.add("mo");
      h.el.classList.add("open");
      h.el.scrollIntoView({ block: "center", behavior: "instant" }); flash(h.el);
    }));
  }

  /* ---------- bấm ---------- */
  document.addEventListener("click", (ev) => {
    const t = ev.target;
    const hit = t.closest("[data-hit]");
    if (hit) { openHit(Number(hit.dataset.hit)); return; }
    if (!t.closest("#search-wrap")) box.classList.remove("open");
    const seq = t.closest(".spk-seq");
    if (seq) { const list = $$(".spk[data-a]", seq.closest("[data-seq]")); if (list.length) play(list); return; }
    const spk = t.closest(".spk[data-a]");
    if (spk) { if (cur === spk) stop(); else play([spk]); return; }
    if (t.closest(".dong-pop")) { closePop(); return; }
    const goEl = t.closest("[data-go]");
    if (goEl) { closePop(); go(goEl.dataset.go); return; }
    const tn = t.closest(".tn");
    if (tn) {
      if (B.classList.contains("cloze") && !tn.classList.contains("rev")) { tn.classList.add("rev"); return; }
      openPop(tn.dataset.tn); return;
    }
    if (!pop.hidden && !t.closest("#the-term")) closePop();
    const nav = t.closest(".nav-item,.bnav-btn");
    if (nav) { show(nav.dataset.view, tab, null, true); return; }
    const tabBtn = t.closest(".tab");
    if (tabBtn) { show("docs", tabBtn.dataset.tab, null, true); return; }
    const danhDau = t.closest(".can-on");
    if (danhDau) { doiCanOn(danhDau.dataset.on); return; }
    if (t.closest("#loc-on")) { locOn = !locOn; veCanOn(); return; }
    if (t.closest("#chi-khoa")) { chiKhoa(!B.classList.contains("chi-khoa")); return; }
    const moThe = t.closest(".mo-the");
    if (moThe) { moThe.closest(".the").classList.toggle("mo"); return; }
    const jump = t.closest("[data-jump]");
    if (jump) {
      const dich = document.getElementById(jump.dataset.jump);
      if (dich && dich.hidden) { locOn = false; veCanOn(); }
      jumpTo(jump.dataset.jump); return;
    }
    const mode = t.closest("#mode button");
    if (mode) { setMode(mode.dataset.m); return; }
    const a = t.closest("#accent-seg button");
    if (a) { stop(); setAccent(a.dataset.acc); return; }
    if (t.closest(".line-vi-hint")) { t.closest(".pair").classList.add("open"); return; }
    const color = t.closest("[data-c]");
    if (color) light(color);
    else if (B.dataset.mode === "click") { const en = t.closest(".pair .en"); if (en) en.closest(".pair").classList.toggle("open"); }
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") { closePop(); box.classList.remove("open"); stop(); }
    if (ev.key === "/" && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) { ev.preventDefault(); inp.focus(); }
    if ((ev.key === "Enter" || ev.key === " ") && ev.target.classList.contains("tn")) { ev.preventDefault(); ev.target.click(); }
  });

  setMode(st.mode || "both");
  doCao();
  if (document.fonts) document.fonts.ready.then(doCao);
  fromHash(false);
})();
