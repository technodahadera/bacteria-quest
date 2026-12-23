(function () {
  const Q = window.QUEST;
  const KEY = "bacteria-quest-v1";
  const app = document.getElementById("app");
  let audioCtx = null;
  let toastTimer = null;

  const defaultState = () => ({
    screen: "story",
    storyStep: 0,
    name: "",
    score: 0,
    startedAt: null,
    finishedAt: null,
    muted: false,
    stations: {},
    labDone: false,
    labPicks: {},
    deduce: { culprit: "", route: "", action: "" },
    current: null,
    phase: "find",
    qIndex: 0,
    tries: 0,
    hintOn: false,
    simDone: false,
    selectedToken: null,
    sortState: {},
    orderState: [],
    sliderVal: null,
    feedback: null,
    teacherTaps: 0
  });

  let state = load() || defaultState();

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? Object.assign(defaultState(), JSON.parse(raw)) : null;
    } catch (e) {
      return null;
    }
  }
  function save() {
    localStorage.setItem(KEY, JSON.stringify(state));
  }
  function stationById(id) {
    return Q.stations.find((s) => s.id === id);
  }
  function doneCount() {
    return Q.stations.filter((s) => state.stations[s.id] && state.stations[s.id].done).length;
  }
  function allStationsDone() {
    return doneCount() === Q.stations.length;
  }
  function elapsedText() {
    if (!state.startedAt) return "0:00";
    const end = state.finishedAt || Date.now();
    const sec = Math.max(0, Math.floor((end - state.startedAt) / 1000));
    const m = Math.floor(sec / 60);
    const s = String(sec % 60).padStart(2, "0");
    return m + ":" + s;
  }
  function codeSoFar() {
    return Q.stations.map((s) => (state.stations[s.id] && state.stations[s.id].done ? s.code : "·")).join(" ");
  }

  function beep(kind) {
    if (state.muted) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.connect(g);
      g.connect(audioCtx.destination);
      const now = audioCtx.currentTime;
      if (kind === "ok") {
        o.frequency.value = 660;
        g.gain.setValueAtTime(0.05, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        o.start(now);
        o.stop(now + 0.2);
      } else if (kind === "bad") {
        o.frequency.value = 180;
        g.gain.setValueAtTime(0.05, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        o.start(now);
        o.stop(now + 0.22);
      } else {
        o.frequency.value = 420;
        g.gain.setValueAtTime(0.03, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        o.start(now);
        o.stop(now + 0.1);
      }
    } catch (e) {}
  }

  function toast(msg) {
    let el = document.querySelector(".toast");
    if (!el) {
      el = document.createElement("div");
      el.className = "toast";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.remove(), 1800);
  }

  function addScore(n) {
    state.score = Math.max(0, state.score + n);
  }

  function ensureStation(id) {
    if (!state.stations[id]) {
      state.stations[id] = { found: false, done: false, qDone: 0 };
    }
    return state.stations[id];
  }

  function hud() {
    return `
      <div class="topbar">
        <div class="brand">
          <div class="brand-mark" aria-hidden="true"></div>
          <div>
            <h1>${Q.title}</h1>
            <p>${state.name ? "צוות " + escapeHtml(state.name) : "תערוכת החיידקים והווירוסים"}</p>
          </div>
        </div>
        <div class="hud">
          <div class="chip">⭐ ${state.score}</div>
          <div class="chip">⏱ ${elapsedText()}</div>
          <button class="icon-btn" data-act="mute" title="קול">${state.muted ? "🔇" : "🔊"}</button>
        </div>
      </div>
      <div class="progress-wrap"><div class="progress-bar" style="width:${(doneCount() / Q.stations.length) * 100}%"></div></div>
    `;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function renderStory() {
    const step = Q.story[state.storyStep];
    app.innerHTML = `
      <div class="shell">
        ${hud()}
        <article class="hero">
          <div class="hero-photo" style="background-image:url('${step.photo}')"></div>
          <div class="hero-body">
            <p class="kicker">${step.kicker}</p>
            <h2>${step.title}</h2>
            <p class="lead">${step.text}</p>
            <div class="glow-row">
              <div class="glow-circle" style="background-image:url('img/07.jpg')"></div>
              <div class="glow-circle" style="background-image:url('img/11.jpg')"></div>
              <div class="glow-circle" style="background-image:url('img/15.jpg')"></div>
              <div class="glow-circle" style="background-image:url('img/19.jpg')"></div>
            </div>
            <div class="story-nav">
              <button class="btn-secondary" data-act="story-prev" ${state.storyStep === 0 ? "disabled" : ""}>הקודם</button>
              <button class="btn-primary" data-act="story-next">${state.storyStep === Q.story.length - 1 ? "מתחילים לחקור" : "המשך"}</button>
            </div>
          </div>
        </article>
        ${footer()}
      </div>`;
  }

  function renderName() {
    app.innerHTML = `
      <div class="shell">
        ${hud()}
        <section class="panel">
          <p class="kicker">כרטיס חוקר</p>
          <h2>איך קוראים לצוות שלכם?</h2>
          <p>אפשר שם פרטי, או שם של זוג. השם יופיע בתעודת הבלש הרפואי.</p>
          <input id="nameInput" type="text" maxlength="28" placeholder="לדוגמה: נועה ואיתי" value="${escapeHtml(state.name)}">
          <div class="btn-row">
            <button class="btn-primary btn-block" data-act="save-name">נכנסים לתערוכה</button>
          </div>
        </section>
        ${footer()}
      </div>`;
    const input = document.getElementById("nameInput");
    if (input) input.focus();
  }

  function stationNumber(id) {
    return Q.stations.findIndex((s) => s.id === id) + 1;
  }
  function wallFound(id) {
    const rec = state.stations[id];
    return !!(rec && (rec.found || rec.done));
  }

  function renderMap() {
    const tiles = Q.stations.map((s, i) => {
      const rec = state.stations[s.id] || {};
      const done = !!rec.done;
      const found = wallFound(s.id);
      return `<button class="station-tile ${done ? "done" : ""}" data-act="open-station" data-id="${s.id}">
        <div class="thumb ${found ? "" : "mystery"}" style="background-image:url('${s.photo}')"></div>
        <div>
          <strong>${found ? (i + 1) + ". " + s.title : "תחנה " + (i + 1)}</strong>
          <span>${done ? "הושלם · אות " + s.code : found ? s.wall : "מצאו את הקיר וקראו את השלט"}</span>
        </div>
      </button>`;
    }).join("");
    const next = allStationsDone()
      ? `<div class="btn-row"><button class="btn-gold btn-block" data-act="go-lab">${state.labDone ? "למעבדת הסיווג ✓" : "למעבדת הסיווג"}</button></div>`
      : `<p>אפשר לבחור כל תחנה, בכל סדר. כך כל הכיתה יכולה להתפזר בין הקירות.</p>`;
    app.innerHTML = `
      <div class="shell">
        ${hud()}
        <section class="panel">
          <p class="kicker">מפת התחנות · ${doneCount()} מתוך ${Q.stations.length}</p>
          <h2>חפשו את הקיר, ואז לחצו על התחנה</h2>
          <p>קוד סודי עד עכשיו: <strong>${codeSoFar()}</strong></p>
          ${next}
        </section>
        <div class="map-grid" style="margin-top:12px">${tiles}</div>
        ${allStationsDone() && state.labDone ? `<div class="btn-row"><button class="btn-primary btn-block" data-act="go-deduce">למסך ההכרעה</button></div>` : ""}
        ${footer()}
      </div>`;
  }

  function currentQuestion() {
    const st = stationById(state.current);
    if (state.phase === "find") return st.find;
    return st.questions[state.qIndex];
  }

  function renderStation() {
    const st = stationById(state.current);
    const rec = ensureStation(st.id);
    if (rec.done) {
      app.innerHTML = `
        <div class="shell">${hud()}
          <section class="station-card">
            <p class="kicker">תחנה הושלמה</p>
            <h2>${st.title}</h2>
            <div class="clue-card"><strong>רמז:</strong> ${st.clue}<div>האות שלכם: <span class="code-frag">${st.code}</span></div></div>
            <div class="btn-row"><button class="btn-primary" data-act="go-map">חזרה למפה</button></div>
          </section>${footer()}
        </div>`;
      return;
    }
    if (state.phase === "sim") {
      renderSim(st);
      return;
    }
    if (state.phase === "clue") {
      app.innerHTML = `
        <div class="shell">${hud()}
          <section class="station-card">
            <p class="kicker">רמז מהקיר</p>
            <h2>${st.title}</h2>
            <div class="glow-row"><div class="glow-circle" style="background-image:url('${st.photo}')"></div></div>
            <div class="clue-card">
              <p>${st.clue}</p>
              <p>אספתם את האות <span class="code-frag">${st.code}</span></p>
            </div>
            <div class="btn-row"><button class="btn-primary" data-act="finish-station">שמירת הרמז וחזרה למפה</button></div>
          </section>${footer()}
        </div>`;
      return;
    }

    const q = currentQuestion();
    const revealed = state.phase !== "find" || !!(state.feedback && state.feedback.ok) || rec.found;
    const stepLabel = state.phase === "find" ? "קודם מצאו את הקיר" : `שאלה ${state.qIndex + 1} מתוך ${st.questions.length}`;
    const displayTitle = revealed ? st.title : "תחנה " + stationNumber(st.id);
    const displayKicker = revealed ? st.wall + " · " + stepLabel : "קיר בתערוכה · " + stepLabel;
    app.innerHTML = `
      <div class="shell">${hud()}
        <section class="station-card">
          <p class="kicker">${displayKicker}</p>
          <h2>${displayTitle}</h2>
          <div class="find-box">
            <div class="find-photo ${revealed ? "" : "mystery"}" style="background-image:url('${st.photo}')"></div>
            <div>
              <p>${revealed ? "מצאתם את הקיר. עכשיו אפשר להמשיך לשאלות." : st.findHint}</p>
              ${revealed ? `<div class="plaque">${st.wall}</div>` : `<div class="plaque mystery-plaque">השלט מוסתר עד שתקראו אותו על הקיר</div>`}
            </div>
          </div>
          <h3>${q.q}</h3>
          ${renderQuestionBody(q)}
          <div class="btn-row">
            <button class="btn-ghost" data-act="hint">רמז (−3 נקודות)</button>
            <button class="btn-secondary" data-act="go-map">למפה</button>
            ${needsSubmit(q) ? `<button class="btn-primary" data-act="submit-q">בדיקה</button>` : ""}
          </div>
          ${state.hintOn ? `<div class="hint-box">💡 ${q.hint}</div>` : ""}
          ${state.feedback ? `<div class="feedback ${state.feedback.ok ? "ok" : "bad"}">${state.feedback.text}</div>` : ""}
          ${state.feedback && state.feedback.ok ? `<div class="btn-row"><button class="btn-primary" data-act="next-step">המשך</button></div>` : ""}
        </section>${footer()}
      </div>`;
    bindQuestionWidgets(q);
  }

  function needsSubmit(q) {
    return ["sort", "order", "slider"].includes(q.type);
  }

  function renderQuestionBody(q) {
    if (q.type === "mc") {
      return `<div class="choices">${q.choices.map((c, i) => `<button class="choice" data-act="answer-mc" data-i="${i}">${c}</button>`).join("")}</div>`;
    }
    if (q.type === "tf") {
      return `<div class="tf-row">
        <button class="choice" data-act="answer-tf" data-v="true">נכון</button>
        <button class="choice" data-act="answer-tf" data-v="false">לא נכון</button>
      </div>`;
    }
    if (q.type === "slider") {
      const moved = state.sliderVal != null;
      const val = moved ? state.sliderVal : q.min;
      return `<div class="slider-box">
        <div class="big-num" id="sliderNum">${moved ? val.toLocaleString("he-IL") + " " + (q.unit || "") : "הזיזו את הסרגל"}</div>
        <input id="qSlider" type="range" min="${q.min}" max="${q.max}" step="${q.step}" value="${val}">
      </div>`;
    }
    if (q.type === "order") {
      if (!state.orderState.length) state.orderState = shuffle(q.items.map((it) => it.id));
      return `<div class="order-wrap">
        <p>לחצו על פריט, ואז על משבצת כדי לסדר.</p>
        <div class="pool" data-pool="order">${state.orderState.filter((id) => !Object.values(state.sortState).includes(id)).map((id) => tokenHtml(q.items.find((x) => x.id === id))).join("") || "כל הפריטים סודרו"}</div>
        <div class="slots">${q.answer.map((_, i) => {
          const placed = state.sortState["slot" + i];
          const item = q.items.find((x) => x.id === placed);
          return `<div class="slot"><span class="slot-label">${i + 1}</span><span>${item ? item.label : "ריק"}</span><button class="btn-secondary" data-act="place-slot" data-slot="${i}">שימו כאן</button></div>`;
        }).join("")}</div>
      </div>`;
    }
    if (q.type === "sort") {
      const pool = q.items.filter((it) => !state.sortState[it.id]);
      return `<div class="sort-wrap">
        <p>לחצו על כרטיס, ואז על הקבוצה המתאימה.</p>
        <div class="pool">${pool.map(tokenHtml).join("") || "כל הכרטיסים מוינו"}</div>
          <div class="bins">${q.bins.map((b) => `<div class="bin"><h4>${b.label}</h4><button class="btn-secondary" data-act="place-bin" data-bin="${b.id}">שייכו לכאן</button>${q.items.filter((it) => state.sortState[it.id] === b.id).map(tokenHtml).join("")}</div>`).join("")}</div>
      </div>`;
    }
    return "";
  }

  function tokenHtml(item) {
    const picked = state.selectedToken === item.id ? "picked" : "";
    return `<button class="token ${picked}" data-act="pick-token" data-id="${item.id}">${item.label}</button>`;
  }

  function bindQuestionWidgets(q) {
    const slider = document.getElementById("qSlider");
    if (slider) {
      slider.addEventListener("input", () => {
        state.sliderVal = Number(slider.value);
        const num = document.getElementById("sliderNum");
        if (num) num.textContent = state.sliderVal.toLocaleString("he-IL") + " " + (q.unit || "");
      });
    }
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function grade(q, value) {
    if (q.type === "mc") return value === q.answer;
    if (q.type === "tf") return value === q.answer;
    if (q.type === "slider") return Math.abs(value - q.answer) <= (q.tolerance || 0);
    if (q.type === "order") return q.answer.every((id, i) => state.sortState["slot" + i] === id);
    if (q.type === "sort") return q.items.every((it) => state.sortState[it.id] === it.bin);
    return false;
  }

  function afterAnswer(ok, q) {
    if (ok) {
      const pts = state.tries === 0 ? 10 : state.tries === 1 ? 6 : 3;
      addScore(pts);
      beep("ok");
      state.feedback = { ok: true, text: "נכון! " + q.explain };
    } else {
      state.tries += 1;
      beep("bad");
      state.feedback = { ok: false, text: "עדיין לא. נסו שוב. " + (state.tries > 1 ? q.hint : "אפשר לבקש רמז.") };
    }
    save();
    render();
  }

  function nextStep() {
    const st = stationById(state.current);
    const rec = ensureStation(st.id);
    state.feedback = null;
    state.hintOn = false;
    state.tries = 0;
    state.selectedToken = null;
    state.sortState = {};
    state.orderState = [];
    state.sliderVal = null;
    if (state.phase === "find") {
      rec.found = true;
      state.phase = "q";
      state.qIndex = 0;
    } else if (state.phase === "q") {
      rec.qDone = state.qIndex + 1;
      if (state.qIndex + 1 < st.questions.length) {
        state.qIndex += 1;
      } else if (st.sim && !state.simDone) {
        state.phase = "sim";
      } else {
        state.phase = "clue";
      }
    }
    save();
    render();
  }

  function renderSim(st) {
    const sims = {
      timeline: simTimeline,
      herd: simHerd,
      scope: simScope,
      scale: simScale,
      double: simDouble,
      antibiotic: simAntibiotic
    };
    app.innerHTML = `
      <div class="shell">${hud()}
        <section class="station-card">
          <p class="kicker">הדמיה · ${st.title}</p>
          <h2>נסו בעצמכם</h2>
          <div class="sim" id="simRoot">${sims[st.sim]()}</div>
          <div class="btn-row">
            <button class="btn-secondary" data-act="go-map">למפה</button>
            <button class="btn-primary" data-act="sim-done" id="simDoneBtn">סיימתי את ההדמיה</button>
          </div>
        </section>${footer()}
      </div>`;
    bindSim(st.sim);
  }

  function simTimeline() {
    if (!state.orderState.length) state.orderState = shuffle(Q.timelineEvents.map((e) => e.id));
    const ordered = ["black", "typhus", "cholera", "polio", "spanish", "aids", "covid"];
    return `<p>סדרו את המגיפות לפי שנת ההתחלה, מהמוקדמת למאוחרת. לחצו על כרטיס ואז על משבצת.</p>
      <div class="pool">${state.orderState.filter((id) => !Object.values(state.sortState).includes(id)).map((id) => {
        const e = Q.timelineEvents.find((x) => x.id === id);
        return `<button class="token ${state.selectedToken === id ? "picked" : ""}" data-act="pick-token" data-id="${id}">${e.label}</button>`;
      }).join("")}</div>
      <div class="slots">${ordered.map((_, i) => {
        const id = state.sortState["slot" + i];
        const e = Q.timelineEvents.find((x) => x.id === id);
        return `<div class="slot"><span class="slot-label">${i + 1}</span><span>${e ? e.label + " · " + e.year : "ריק"}</span><button class="btn-secondary" data-act="place-slot" data-slot="${i}">שימו כאן</button></div>`;
      }).join("")}</div>
      <div class="btn-row"><button class="btn-gold" data-act="check-timeline">בדיקת הסדר</button></div>
      <div id="simMsg" class="feedback" hidden></div>`;
  }

  function simHerd() {
    const pct = state.sliderVal == null ? 40 : state.sliderVal;
    return `<p>חסנו אחוז מהאוכלוסייה, ואז הפעילו התפרצות. נקודות טורקיז מחוסנות, אדומות חולות.</p>
      <div class="slider-box"><div class="big-num" id="herdPct">${pct}% מחוסנים</div>
      <input id="herdSlider" type="range" min="0" max="100" step="5" value="${pct}"></div>
      <div class="crowd" id="crowd"></div>
      <div class="btn-row"><button class="btn-gold" data-act="run-herd">הפעלת התפרצות</button></div>
      <p id="herdMsg">ככל שיותר אנשים מחוסנים, כך קשה למחלה לקפוץ מאדם לאדם.</p>`;
  }

  function simScope() {
    const focus = state.simFocus == null ? 20 : state.simFocus;
    const zoom = state.simZoom == null ? 1 : state.simZoom;
    return `<p>כוונו את המיקוד ואת ההגדלה עד שהטפיל בתוך כדורית הדם נראה חד.</p>
        <div class="scope" id="scope" style="background-image:url('img/05.jpg'); filter: blur(${Math.abs(70 - focus) / 8}px); background-size: ${140 + zoom * 50}%;">
        <div class="scope-mask"></div>
      </div>
      <label>מיקוד</label>
      <input id="focusSlider" type="range" min="0" max="100" value="${focus}">
      <label>הגדלה</label>
      <input id="zoomSlider" type="range" min="1" max="2.4" step="0.1" value="${zoom}">
      <p id="scopeMsg">${Math.abs(70 - focus) < 8 && zoom >= 1.6 ? "התמונה חדה! רואים כדורית דם וטפילים בתוכה." : "המשיכו לכוון עד שהעיגול חד וגדול."}</p>`;
  }

  function simScale() {
    return `<p>השוו גדלים: תא אדם, חיידק, ונגיף. הנגיף קטן בהרבה.</p>
      <div class="scale-row">
        <div class="scale-item"><div class="scale-ball" style="width:120px;height:120px;background:radial-gradient(circle at 30% 30%,#fff,#7aa0c4)"></div>תא אדם</div>
        <div class="scale-item"><div class="scale-ball" style="width:42px;height:42px"></div>חיידק</div>
        <div class="scale-item"><div class="scale-ball" style="width:12px;height:12px;background:radial-gradient(circle at 30% 30%,#fff,#e4c37a)"></div>נגיף</div>
      </div>
      <p>חיידק הוא בערך מיקרומטרים בודדים. נגיף נמדד בננומטרים, ולכן צריך מיקרוסקופ חזק במיוחד כדי לראות אותו.</p>
      <div class="choices">
        <button class="choice" data-act="scale-ans" data-ok="1">הנגיף הוא הקטן ביותר</button>
        <button class="choice" data-act="scale-ans" data-ok="0">החיידק קטן מהנגיף</button>
      </div>
      <div id="simMsg" class="feedback" hidden></div>`;
  }

  function simDouble() {
    const min = state.sliderVal == null ? 0 : state.sliderVal;
    const count = Math.pow(2, Math.floor(min / 20));
    return `<p>חיידק אחד מתחלק כל 20 דקות. הזיזו את הזמן וראו איך המספר קופץ.</p>
      <div class="slider-box">
        <div class="big-num" id="dblNum">${min} דקות · ${count.toLocaleString("he-IL")} חיידקים</div>
        <input id="dblSlider" type="range" min="0" max="180" step="20" value="${min}">
      </div>
      <p>אחרי 3 שעות, אם אין מגבלה, מחיידק אחד יכולים להיות 512. לכן היגיינה חשובה כל כך.</p>`;
  }

  function simAntibiotic() {
    return `<p>בצלחת אחת חיידקים, ובשנייה נגיפים. הוסיפו אנטיביוטיקה וראו מה קורה.</p>
      <div class="petri-row">
        <div><div class="petri" id="petriB"></div><p style="text-align:center">חיידקים</p></div>
        <div><div class="petri" id="petriV"></div><p style="text-align:center">נגיפים</p></div>
      </div>
      <div class="btn-row"><button class="btn-gold" data-act="add-abx">הוספת אנטיביוטיקה</button></div>
      <p id="abxMsg">אנטיביוטיקה פוגעת בחיידקים. על נגיפים היא לא עובדת.</p>`;
  }

  function bindSim(kind) {
    if (kind === "herd") {
      const slider = document.getElementById("herdSlider");
      const draw = (sickMode) => {
        const pct = Number(slider.value);
        state.sliderVal = pct;
        document.getElementById("herdPct").textContent = pct + "% מחוסנים";
        const crowd = document.getElementById("crowd");
        const n = 40;
        const vaxN = Math.round((pct / 100) * n);
        let html = "";
        let sick = 0;
        for (let i = 0; i < n; i++) {
          const vax = i < vaxN;
          let cls = vax ? "vax" : "safe";
          if (sickMode && !vax && pct < 85 && (i % 3 !== 0 || pct < 50)) {
            cls = "sick";
            sick++;
          } else if (sickMode && !vax && pct >= 85 && i === n - 1) {
            cls = "sick";
            sick++;
          }
          html += `<div class="dot ${cls}"></div>`;
        }
        crowd.innerHTML = html;
        if (sickMode) {
          document.getElementById("herdMsg").textContent = sick <= 2
            ? "כמעט אין התפשטות. חסינות העדר מגנה גם על מי שלא יכול להתחסן."
            : "המחלה התפשטה בין מי שלא חוסנו. ככל שיש פחות מחוסנים, כך יש יותר חולים.";
        }
      };
      slider.addEventListener("input", () => draw(false));
      draw(false);
      app.querySelector("[data-act=run-herd]").onclick = () => { beep("tap"); draw(true); };
    }
    if (kind === "scope") {
      const focus = document.getElementById("focusSlider");
      const zoom = document.getElementById("zoomSlider");
      const upd = () => {
        state.simFocus = Number(focus.value);
        state.simZoom = Number(zoom.value);
        const scope = document.getElementById("scope");
        scope.style.filter = `blur(${Math.abs(70 - state.simFocus) / 8}px)`;
        scope.style.backgroundSize = `${140 + state.simZoom * 50}%`;
        document.getElementById("scopeMsg").textContent =
          Math.abs(70 - state.simFocus) < 8 && state.simZoom >= 1.6
            ? "התמונה חדה! רואים כדורית דם וטפילים בתוכה."
            : "המשיכו לכוון עד שהעיגול חד וגדול.";
      };
      focus.addEventListener("input", upd);
      zoom.addEventListener("input", upd);
    }
    if (kind === "double") {
      const slider = document.getElementById("dblSlider");
      slider.addEventListener("input", () => {
        state.sliderVal = Number(slider.value);
        const count = Math.pow(2, Math.floor(state.sliderVal / 20));
        document.getElementById("dblNum").textContent = state.sliderVal + " דקות · " + count.toLocaleString("he-IL") + " חיידקים";
      });
    }
    if (kind === "antibiotic") {
      paintPetri("petriB", 18, "#8fe0d2");
      paintPetri("petriV", 18, "#e4c37a");
      app.querySelector("[data-act=add-abx]").onclick = () => {
        paintPetri("petriB", 3, "#8fe0d2");
        paintPetri("petriV", 18, "#e4c37a");
        document.getElementById("abxMsg").textContent = "בצלחת החיידקים כמעט הכול נעלם. בצלחת הנגיפים לא השתנה דבר.";
        beep("ok");
      };
    }
  }

  function paintPetri(id, n, color) {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = "";
    for (let i = 0; i < n; i++) {
      const g = document.createElement("div");
      g.className = "germ";
      g.style.background = color;
      g.style.right = 12 + ((i * 37) % 70) + "%";
      g.style.top = 12 + ((i * 53) % 70) + "%";
      el.appendChild(g);
    }
  }

  function renderLab() {
    const bins = [
      { id: "bacterium", label: "חיידק" },
      { id: "virus", label: "נגיף" },
      { id: "fungus", label: "פטרייה" },
      { id: "parasite", label: "טפיל" }
    ];
    const pool = Q.microbes.filter((m) => !state.labPicks[m.id]);
    app.innerHTML = `
      <div class="shell">${hud()}
        <section class="station-card">
          <p class="kicker">מעבדת הסיווג</p>
          <h2>לא כל מיקרואורגניזם הוא חיידק</h2>
          <p>לחצו על שם, ואז על הקבוצה הנכונה. זה הרמז החשוב של התערוכה.</p>
          <div class="pool">${pool.map((m) => `<button class="token ${state.selectedToken === m.id ? "picked" : ""}" data-act="pick-token" data-id="${m.id}">${m.name}</button>`).join("") || "כל השמות מוינו"}</div>
          <div class="bins">${bins.map((b) => `<div class="bin"><h4>${b.label}</h4><button class="btn-secondary" data-act="place-bin" data-bin="${b.id}">שייכו לכאן</button>${Q.microbes.filter((m) => state.labPicks[m.id] === b.id).map((m) => `<button class="token" data-act="pick-token" data-id="${m.id}">${m.name}</button>`).join("")}</div>`).join("")}</div>
          ${state.feedback ? `<div class="feedback ${state.feedback.ok ? "ok" : "bad"}">${state.feedback.text}</div>` : ""}
          <div class="btn-row">
            <button class="btn-secondary" data-act="go-map">למפה</button>
            <button class="btn-primary" data-act="check-lab">בדיקת הסיווג</button>
          </div>
        </section>${footer()}
      </div>`;
  }

  function renderDeduce() {
    const eliminated = new Set();
    Q.stations.forEach((s) => {
      if (state.stations[s.id] && state.stations[s.id].done) (s.eliminate || []).forEach((id) => eliminated.add(id));
    });
    app.innerHTML = `
      <div class="shell">${hud()}
        <section class="station-card">
          <p class="kicker">הכרעה</p>
          <h2>מי פגע בד"ר מיקרו?</h2>
          <p>התסמינים: חום גבוה, שיעול, כאבי גוף, התחלה מהירה אחרי שיעול של מישהו אחר. אנטיביוטיקה לא עזרה. אין פצע, אין נשיכה, אין עקיצה.</p>
          <p>הקוד שאספתם: <strong>${Q.stations.map((s) => s.code).join("")}</strong></p>
          <h3>1. מי האשם?</h3>
          <div class="suspects">${Q.microbes.map((m) => `
            <button class="suspect ${eliminated.has(m.id) ? "out" : ""} ${state.deduce.culprit === m.id ? "selected" : ""}" data-act="pick-culprit" data-id="${m.id}">
              <span class="thumb" style="background-image:url('${m.photo}')"></span>
              <span>${m.name}<br><small>${m.kindName}</small></span>
            </button>`).join("")}</div>
          <h3>2. איך זה עבר?</h3>
          <div class="choices">
            ${[
              ["droplets", "טיפות באוויר משיעול ועיטוש"],
              ["mosquito", "עקיצת יתוש"],
              ["wound", "פצע עמוק מאדמה"],
              ["bite", "נשיכת בעל חיים"]
            ].map(([id, label]) => `<button class="choice ${state.deduce.route === id ? "selected" : ""}" data-act="pick-route" data-id="${id}">${label}</button>`).join("")}
          </div>
          <h3>3. מה עושים?</h3>
          <div class="choices">
            ${[
              ["vaccine-rest", "חיסון שנתי, מנוחה ושטיפת ידיים — בלי אנטיביוטיקה"],
              ["abx", "אנטיביוטיקה מיד, כי כל מחלה היא חיידק"],
              ["shoes", "רק לייבש את כפות הרגליים"],
              ["net", "רק כילה נגד יתושים"]
            ].map(([id, label]) => `<button class="choice ${state.deduce.action === id ? "selected" : ""}" data-act="pick-action" data-id="${id}">${label}</button>`).join("")}
          </div>
          ${state.feedback ? `<div class="feedback ${state.feedback.ok ? "ok" : "bad"}">${state.feedback.text}</div>` : ""}
          <div class="btn-row">
            <button class="btn-secondary" data-act="go-map">למפה</button>
            <button class="btn-gold" data-act="submit-deduce">סגירת התיק</button>
          </div>
        </section>${footer()}
      </div>`;
  }

  function renderFinale() {
    app.innerHTML = `
      <div class="shell">${hud()}
        <section class="cert">
          <div class="seal">בלש</div>
          <p class="kicker">טכנודע · תערוכת החיידקים והווירוסים</p>
          <h2>תעודת בלש רפואי</h2>
          <p>התעודה מוענקת לצוות</p>
          <h2>${escapeHtml(state.name)}</h2>
          <p>פיצחתם את תעלומת ד"ר מיקרו: האשם הוא <strong>וירוס שפעת</strong>, נגיף שעובר בטיפות. אנטיביוטיקה לא עוזרת נגדו, וחיסון מלמד את הגוף להתגונן.</p>
          <p>ניקוד: <strong>${state.score}</strong> · זמן: <strong>${elapsedText()}</strong></p>
          <p>הקוד הסודי: <strong>${Q.secretCode}</strong></p>
          <div class="glow-row">
            <div class="glow-circle" style="background-image:url('img/15.jpg')"></div>
            <div class="glow-circle" style="background-image:url('img/03.jpg')"></div>
          </div>
          <div class="btn-row" style="justify-content:center">
            <button class="btn-gold" data-act="print-cert">הדפסת התעודה</button>
            <button class="btn-secondary" data-act="go-map">חזרה למפה</button>
          </div>
        </section>
        ${footer()}
      </div>`;
  }

  function footer() {
    return `<div class="footer-note"><button data-act="teacher-tap">טכנודע · מועדון רפואה</button> · <a href="teacher.html" style="color:inherit">למורים</a></div>`;
  }

  function render() {
    if (state.screen === "story") renderStory();
    else if (state.screen === "name") renderName();
    else if (state.screen === "map") renderMap();
    else if (state.screen === "station") renderStation();
    else if (state.screen === "lab") renderLab();
    else if (state.screen === "deduce") renderDeduce();
    else if (state.screen === "finale") renderFinale();
    save();
  }

  function resetAll() {
    localStorage.removeItem(KEY);
    state = defaultState();
    render();
  }

  app.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-act]");
    if (!btn) return;
    const act = btn.getAttribute("data-act");
    beep("tap");

    if (act === "mute") {
      state.muted = !state.muted;
      render();
      return;
    }
    if (act === "story-next") {
      if (state.storyStep < Q.story.length - 1) state.storyStep += 1;
      else state.screen = "name";
      render();
      return;
    }
    if (act === "story-prev") {
      state.storyStep = Math.max(0, state.storyStep - 1);
      render();
      return;
    }
    if (act === "save-name") {
      const input = document.getElementById("nameInput");
      const name = (input && input.value.trim()) || "";
      if (!name) { toast("כתבו שם לצוות"); return; }
      state.name = name;
      state.startedAt = state.startedAt || Date.now();
      state.screen = "map";
      render();
      return;
    }
    if (act === "open-station") {
      state.current = btn.getAttribute("data-id");
      const rec = ensureStation(state.current);
      state.screen = "station";
      const st = stationById(state.current);
      if (rec.done) state.phase = "clue";
      else if (!rec.found) state.phase = "find";
      else if ((rec.qDone || 0) >= st.questions.length) state.phase = st.sim && !rec.simDone ? "sim" : "clue";
      else state.phase = "q";
      state.qIndex = rec.qDone || 0;
      state.feedback = null;
      state.hintOn = false;
      state.tries = 0;
      state.simDone = !!rec.simDone;
      state.sortState = {};
      state.orderState = [];
      state.sliderVal = null;
      render();
      return;
    }
    if (act === "go-map") {
      state.screen = "map";
      state.current = null;
      render();
      return;
    }
    if (act === "hint") {
      if (!state.hintOn) {
        state.hintOn = true;
        addScore(-3);
      }
      render();
      return;
    }
    if (act === "answer-mc") {
      if (state.feedback && state.feedback.ok) return;
      const q = currentQuestion();
      afterAnswer(grade(q, Number(btn.getAttribute("data-i"))), q);
      return;
    }
    if (act === "answer-tf") {
      if (state.feedback && state.feedback.ok) return;
      const q = currentQuestion();
      afterAnswer(grade(q, btn.getAttribute("data-v") === "true"), q);
      return;
    }
    if (act === "submit-q") {
      const q = currentQuestion();
      if (q.type === "slider") {
        if (state.sliderVal == null) { toast("הזיזו קודם את הסרגל"); return; }
        afterAnswer(grade(q, Number(state.sliderVal)), q);
      }
      else afterAnswer(grade(q), q);
      return;
    }
    if (act === "pick-token") {
      state.selectedToken = btn.getAttribute("data-id");
      render();
      return;
    }
    if (act === "place-slot") {
      if (!state.selectedToken) return;
      const slot = "slot" + btn.getAttribute("data-slot");
      Object.keys(state.sortState).forEach((k) => { if (state.sortState[k] === state.selectedToken) delete state.sortState[k]; });
      state.sortState[slot] = state.selectedToken;
      state.selectedToken = null;
      render();
      return;
    }
    if (act === "place-bin") {
      if (!state.selectedToken) return;
      if (state.screen === "lab") state.labPicks[state.selectedToken] = btn.getAttribute("data-bin");
      else state.sortState[state.selectedToken] = btn.getAttribute("data-bin");
      state.selectedToken = null;
      render();
      return;
    }
    if (act === "next-step") {
      nextStep();
      return;
    }
    if (act === "sim-done") {
      const rec = ensureStation(state.current);
      rec.simDone = true;
      state.simDone = true;
      addScore(8);
      state.phase = "clue";
      render();
      return;
    }
    if (act === "finish-station") {
      const rec = ensureStation(state.current);
      if (!rec.done) addScore(5);
      rec.done = true;
      state.screen = "map";
      render();
      return;
    }
    if (act === "check-timeline") {
      const ordered = ["black", "typhus", "cholera", "polio", "spanish", "aids", "covid"];
      const ok = ordered.every((id, i) => state.sortState["slot" + i] === id);
      const msg = document.getElementById("simMsg");
      msg.hidden = false;
      msg.className = "feedback " + (ok ? "ok" : "bad");
      msg.textContent = ok ? "הסדר נכון! המגפה השחורה ראשונה, והקורונה אחרונה." : "הסדר עדיין לא מדויק. היעזרו בשנים שעל הקיר.";
      beep(ok ? "ok" : "bad");
      return;
    }
    if (act === "scale-ans") {
      const ok = btn.getAttribute("data-ok") === "1";
      const msg = document.getElementById("simMsg");
      msg.hidden = false;
      msg.className = "feedback " + (ok ? "ok" : "bad");
      msg.textContent = ok ? "נכון. נגיף קטן מחיידק, וחיידק קטן מתא אדם." : "לא מדויק. הסתכלו שוב על שלושת העיגולים.";
      beep(ok ? "ok" : "bad");
      return;
    }
    if (act === "go-lab") {
      if (!allStationsDone()) { toast("קודם מסיימים את כל התחנות"); return; }
      state.screen = "lab";
      state.feedback = null;
      render();
      return;
    }
    if (act === "check-lab") {
      const ok = Q.microbes.every((m) => state.labPicks[m.id] === m.kind);
      if (ok) {
        if (!state.labDone) addScore(20);
        state.labDone = true;
        beep("ok");
        state.feedback = { ok: true, text: "מעולה! יש כאן 4 חיידקים, 2 נגיפים, פטרייה אחת וטפיל אחד." };
        save();
        state.screen = "deduce";
      } else {
        beep("bad");
        state.feedback = { ok: false, text: "יש עדיין שיוך לא נכון. זכרו: שפעת וכלבת הם נגיפים, מלריה היא טפיל, ופטרת הרגליים היא פטרייה." };
      }
      render();
      return;
    }
    if (act === "go-deduce") {
      state.screen = state.labDone ? "deduce" : "lab";
      render();
      return;
    }
    if (act === "pick-culprit") { state.deduce.culprit = btn.getAttribute("data-id"); render(); return; }
    if (act === "pick-route") { state.deduce.route = btn.getAttribute("data-id"); render(); return; }
    if (act === "pick-action") { state.deduce.action = btn.getAttribute("data-id"); render(); return; }
    if (act === "submit-deduce") {
      const s = Q.solution;
      const ok = state.deduce.culprit === s.culprit && state.deduce.route === s.route && state.deduce.action === s.action;
      if (ok) {
        addScore(30);
        state.finishedAt = Date.now();
        state.screen = "finale";
        beep("ok");
      } else {
        beep("bad");
        state.feedback = { ok: false, text: "עדיין לא. חזרו לרמזים: התחלה מהירה, שיעול, ואנטיביוטיקה שלא עזרה." };
      }
      render();
      return;
    }
    if (act === "print-cert") {
      window.print();
      return;
    }
    if (act === "teacher-tap") {
      state.teacherTaps = (state.teacherTaps || 0) + 1;
      if (state.teacherTaps >= 7) {
        state.teacherTaps = 0;
        if (confirm("לאפס את המסע של הצוות הזה?")) resetAll();
      } else {
        save();
      }
    }
  });

  render();
  setInterval(() => {
    const chip = document.querySelector(".chip:nth-child(2)");
    if (chip && state.startedAt && state.screen !== "story") chip.textContent = "⏱ " + elapsedText();
  }, 1000);
})();
