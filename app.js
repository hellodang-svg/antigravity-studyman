/* =========================================================================
 * app.js  —  4가지 기능 구현
 *   A. 경로 탐색 + 환승 판단        (그래프 + 다익스트라)
 *   B. 요금 합산 + 패스 추천 비교    (리스트 sum + if/else)
 *   C. 일자별 타임라인 (시간순 정렬)  (sort + 반복문)
 *   D. 장소 정보 팝업                (매칭 + 모달 제어)
 * ========================================================================= */

"use strict";

/* ===== 0. 그래프 만들기 ==================================================
 * 노선 정의(LINES)를 인접 리스트로 변환한다.
 * graph[역] = [ { to, line, time }, ... ]
 */
const graph = {};
const STATIONS = new Set();

function buildGraph() {
  for (const lineName in LINES) {
    const { stations } = LINES[lineName];
    stations.forEach((st, i) => {
      STATIONS.add(st);
      if (!graph[st]) graph[st] = [];
      // 양옆 역과 연결
      [stations[i - 1], stations[i + 1]].forEach(nb => {
        if (nb) graph[st].push({ to: nb, line: lineName, time: HOP_MINUTES });
      });
    });
  }
}
buildGraph();

/* 자동완성 datalist 채우기 */
(function fillDatalist() {
  const dl = document.getElementById("station-list");
  [...STATIONS].sort().forEach(s => {
    const o = document.createElement("option");
    o.value = s;
    dl.appendChild(o);
  });
})();

/* ===== 1. 요금 계산 =====================================================
 * 이동한 정차역 수(hops)를 요금표(FARE_TIERS)와 비교해 1회권 요금을 구한다.
 */
function fareForHops(hops) {
  for (const tier of FARE_TIERS) {
    if (hops <= tier.maxHops) return tier.fare;
  }
  return FARE_TIERS[FARE_TIERS.length - 1].fare;
}

/* ===== 2. 경로 탐색 (다익스트라) =========================================
 * 상태 = (역, 현재 탑승 노선). 같은 노선이면 환승 비용 0,
 * 노선이 바뀌면 TRANSFER_MINUTES 만큼 비용을 더해 환승을 최소화한다.
 * 반환: { path:[{station,line}], time, transfers, hops } 또는 null
 */
function findRoute(from, to) {
  if (from === to) return null;

  const startKey = from + "|__start__";
  const dist = { [startKey]: 0 };
  const prev = {};
  // 간단한 우선순위 처리: 매번 최소 dist 상태를 선형 탐색 (역 수가 적어 충분)
  const visited = new Set();
  const frontier = new Set([startKey]);

  let goalKey = null;

  while (frontier.size) {
    // 가장 가까운 미방문 상태 선택
    let cur = null, best = Infinity;
    for (const k of frontier) {
      if (dist[k] < best) { best = dist[k]; cur = k; }
    }
    frontier.delete(cur);
    if (visited.has(cur)) continue;
    visited.add(cur);

    const [station, curLine] = cur.split("|");
    if (station === to) { goalKey = cur; break; }

    for (const edge of (graph[station] || [])) {
      const isTransfer = curLine !== "__start__" && curLine !== edge.line;
      const cost = edge.time + (isTransfer ? TRANSFER_MINUTES : 0);
      const nextKey = edge.to + "|" + edge.line;
      const nd = dist[cur] + cost;
      if (nd < (dist[nextKey] ?? Infinity)) {
        dist[nextKey] = nd;
        prev[nextKey] = cur;
        frontier.add(nextKey);
      }
    }
  }

  if (!goalKey) return null;

  // 경로 역추적
  const seq = [];
  let k = goalKey;
  while (k) {
    const [station, line] = k.split("|");
    seq.unshift({ station, line: line === "__start__" ? null : line });
    k = prev[k];
  }
  // 첫 역의 line은 두번째 역에서 탄 노선으로 맞춰준다
  if (seq.length > 1) seq[0].line = seq[1].line;

  const hops = seq.length - 1;
  let transfers = 0;
  for (let i = 2; i < seq.length; i++) {
    if (seq[i].line !== seq[i - 1].line) transfers++;
  }

  return { path: seq, time: dist[goalKey], transfers, hops, fare: fareForHops(hops) };
}

/* ===== 3. 경로 결과 렌더링 (시그니처 다이어그램) ========================= */
function renderRoute(route, from, to) {
  const box = document.getElementById("route-result");
  box.hidden = false;

  // 노선 구간(leg) 단위로 묶기
  const legs = [];
  route.path.forEach((stop, i) => {
    if (i === 0 || stop.line !== route.path[i - 1].line) {
      legs.push({ line: stop.line, stops: [] });
    }
    legs[legs.length - 1].stops.push(stop.station);
  });
  // 환승역은 앞 구간의 마지막 = 다음 구간의 첫 역(중복) → 자연스럽게 표시

  let html = `
    <div class="route-summary">
      <div class="stat"><div class="stat__k">소요 시간</div><div class="stat__v">${route.time}<small> 분</small></div></div>
      <div class="stat"><div class="stat__k">정차역</div><div class="stat__v">${route.hops}<small> 개역</small></div></div>
      <div class="stat"><div class="stat__k">환승</div><div class="stat__v">${route.transfers}<small> 회</small></div></div>
      <div class="stat"><div class="stat__k">1회권 요금</div><div class="stat__v">¥${route.fare}</div></div>
    </div>
    <div class="diagram">`;

  legs.forEach((leg, li) => {
    const color = LINES[leg.line].color;
    html += `<div class="leg" style="--leg-color:${color}">
      <div class="leg__head"><span class="leg__swatch" style="background:${color}"></span>${leg.line}</div>`;
    leg.stops.forEach((name, si) => {
      const isFirstOverall = li === 0 && si === 0;
      const isLastOverall = li === legs.length - 1 && si === leg.stops.length - 1;
      let cls = "stop";
      if (isFirstOverall) cls += " stop--start";
      if (isLastOverall) cls += " stop--end";
      html += `<div class="${cls}"><span class="stop__dot"></span><span class="stop__name">${name}</span></div>`;
    });
    html += `</div>`;
    // 구간 사이 = 환승 안내
    if (li < legs.length - 1) {
      const transferStation = leg.stops[leg.stops.length - 1];
      html += `<div class="transfer">⇄ ${transferStation} 환승 · ${legs[li + 1].line}</div>`;
    }
  });

  html += `</div>
    <button class="add-trip-btn" id="add-trip-btn">＋ 이 이동을 오늘 요금에 담기 (¥${route.fare})</button>`;
  box.innerHTML = html;

  document.getElementById("add-trip-btn").addEventListener("click", e => {
    addTrip(from, to, route);
    e.target.textContent = "✓ 오늘 요금에 담았습니다";
    e.target.classList.add("done");
    e.target.disabled = true;
  });
}

/* ===== 4. 경로 검색 이벤트 ============================================== */
const fromInput = document.getElementById("from-input");
const toInput = document.getElementById("to-input");
const routeMsg = document.getElementById("route-msg");

function doSearch() {
  const from = fromInput.value.trim();
  const to = toInput.value.trim();
  routeMsg.textContent = "";
  document.getElementById("route-result").hidden = true;

  // 데이터 유효성 검사
  if (!from || !to) { routeMsg.textContent = "출발역과 도착역을 모두 입력해 주세요."; return; }
  if (!STATIONS.has(from)) { routeMsg.textContent = `'${from}' 역을 찾을 수 없어요. 목록에서 골라 주세요.`; return; }
  if (!STATIONS.has(to)) { routeMsg.textContent = `'${to}' 역을 찾을 수 없어요. 목록에서 골라 주세요.`; return; }
  if (from === to) { routeMsg.textContent = "출발역과 도착역이 같습니다."; return; }

  const route = findRoute(from, to);
  if (!route) { routeMsg.textContent = "두 역을 잇는 경로를 찾지 못했어요."; return; }
  renderRoute(route, from, to);
}

document.getElementById("search-btn").addEventListener("click", doSearch);
[fromInput, toInput].forEach(inp =>
  inp.addEventListener("keydown", e => { if (e.key === "Enter") doSearch(); })
);
document.getElementById("swap-btn").addEventListener("click", () => {
  [fromInput.value, toInput.value] = [toInput.value, fromInput.value];
});

/* ===== 5. 기능 B : 오늘의 요금 + 패스 추천 ============================== */
let trips = load("osaka_trips", []);     // [{from,to,fare,summary}]
let dayType = load("osaka_daytype", "weekday");
let passPrice = load("osaka_passprice", 820);

function addTrip(from, to, route) {
  const lineNames = [...new Set(route.path.map(p => p.line))].join(" → ");
  trips.push({ from, to, fare: route.fare, summary: lineNames, transfers: route.transfers });
  save("osaka_trips", trips);
  renderTrips();
}

function renderTrips() {
  const list = document.getElementById("trip-list");
  if (trips.length === 0) {
    list.innerHTML = `<div class="empty">아직 담은 이동이 없어요.<br>‘경로·환승 조회’에서 이동을 검색하고 ‘오늘 요금에 담기’를 눌러 주세요.</div>`;
    document.getElementById("fare-verdict").hidden = true;
    return;
  }
  list.innerHTML = trips.map((t, i) => `
    <div class="trip-row">
      <div class="trip-row__path">${t.from} → ${t.to}
        <small>${t.summary}${t.transfers ? ` · 환승 ${t.transfers}회` : " · 환승 없음"}</small>
      </div>
      <div class="trip-row__fare">¥${t.fare}</div>
      <button class="trip-row__del" data-i="${i}" aria-label="삭제">✕</button>
    </div>`).join("");

  list.querySelectorAll(".trip-row__del").forEach(btn =>
    btn.addEventListener("click", () => {
      trips.splice(Number(btn.dataset.i), 1);
      save("osaka_trips", trips);
      renderTrips();
    })
  );
  renderVerdict();
}

/* 요금 합산 + if/else 비교 + 차액 계산 */
function renderVerdict() {
  const total = trips.reduce((sum, t) => sum + t.fare, 0);   // 리스트 합산(Sum)
  const diff = total - passPrice;                             // 차액 계산
  const box = document.getElementById("fare-verdict");
  box.hidden = false;

  let cls, msg;
  if (diff > 0) {
    // 총 요금이 더 비쌈 → 패스가 이득
    cls = "good";
    msg = `패스를 사면 <b class="good">¥${diff}</b> 이득입니다`;
  } else if (diff < 0) {
    // 총 요금이 더 쌈 → 개별 발권이 이득
    cls = "bad";
    msg = `개별 발권이 <b class="bad">¥${-diff}</b> 더 저렴합니다`;
  } else {
    cls = "";
    msg = `개별 발권과 패스 가격이 똑같습니다`;
  }

  box.className = "verdict " + cls;
  box.innerHTML = `
    <div class="verdict__tag">RECOMMENDATION</div>
    <div class="verdict__msg">${msg}</div>
    <div class="verdict__rows">
      <div><span>개별 발권 합계</span><b>¥${total}</b></div>
      <div><span>패스 가격</span><b>¥${passPrice}</b></div>
      <div><span>차액</span><b>${diff >= 0 ? "+" : "−"}¥${Math.abs(diff)}</b></div>
    </div>`;
}

/* 패스 가격/요일 컨트롤 */
const passInput = document.getElementById("pass-price");
passInput.value = passPrice;
passInput.addEventListener("input", () => {
  passPrice = Number(passInput.value) || 0;
  save("osaka_passprice", passPrice);
  if (trips.length) renderVerdict();
});
document.querySelectorAll(".day-toggle .chip").forEach(chip => {
  if (chip.dataset.day === dayType) {
    document.querySelectorAll(".day-toggle .chip").forEach(c => c.classList.remove("is-active"));
    chip.classList.add("is-active");
  }
  chip.addEventListener("click", () => {
    document.querySelectorAll(".day-toggle .chip").forEach(c => c.classList.remove("is-active"));
    chip.classList.add("is-active");
    dayType = chip.dataset.day;
    passPrice = PASSES[dayType].price;
    passInput.value = passPrice;
    save("osaka_daytype", dayType);
    save("osaka_passprice", passPrice);
    if (trips.length) renderVerdict();
  });
});
document.getElementById("clear-trips").addEventListener("click", () => {
  trips = [];
  save("osaka_trips", trips);
  renderTrips();
});

/* ===== 6. 기능 C : 일자별 타임라인 ===================================== */
let days = load("osaka_days", [[]]);        // days[i] = [{place,time}]
let activeDay = 0;

function renderDayTabs() {
  const wrap = document.getElementById("day-tabs");
  wrap.innerHTML = days.map((_, i) =>
    `<button class="day-tab ${i === activeDay ? "is-active" : ""}" data-day="${i}">${i + 1}일차</button>`
  ).join("");
  wrap.querySelectorAll(".day-tab").forEach(b =>
    b.addEventListener("click", () => { activeDay = Number(b.dataset.day); renderDayTabs(); renderTimeline(); })
  );
}

function renderTimeline() {
  const tl = document.getElementById("timeline");
  const items = days[activeDay] || [];

  // 시간순 오름차순 정렬
  items.sort((a, b) => a.time.localeCompare(b.time));

  if (items.length === 0) {
    tl.innerHTML = `<div class="empty">${activeDay + 1}일차 일정이 비어 있어요.<br>장소와 시간을 추가해 보세요.</div>`;
    return;
  }

  // 정렬된 리스트를 반복문으로 출력
  tl.innerHTML = items.map((it, i) => {
    const info = findPlaceInfo(it.place);
    return `
      <div class="tl-item">
        <div class="tl-time">${it.time}</div>
        <div class="tl-rail"><div class="tl-node"></div></div>
        <div class="tl-card">
          <span class="tl-card__name">${escapeHtml(it.place)}</span>
          ${info ? `<button class="tl-info" data-info="${info.idx}" aria-label="장소 정보">?</button>` : ""}
          <button class="tl-del" data-i="${i}" aria-label="삭제">🗑</button>
        </div>
      </div>`;
  }).join("");

  tl.querySelectorAll(".tl-del").forEach(btn =>
    btn.addEventListener("click", () => {
      days[activeDay].splice(Number(btn.dataset.i), 1);
      save("osaka_days", days);
      renderTimeline();
    })
  );
  tl.querySelectorAll(".tl-info").forEach(btn =>
    btn.addEventListener("click", () => openModal(Number(btn.dataset.info)))
  );
}

document.getElementById("add-place").addEventListener("click", () => {
  const place = document.getElementById("place-input").value.trim();
  const time = document.getElementById("time-input").value;
  if (!place) { document.getElementById("place-input").focus(); return; }
  days[activeDay].push({ place, time: time || "00:00" });
  save("osaka_days", days);
  document.getElementById("place-input").value = "";
  renderTimeline();
});
document.getElementById("place-input").addEventListener("keydown", e => {
  if (e.key === "Enter") document.getElementById("add-place").click();
});
document.getElementById("add-day").addEventListener("click", () => {
  days.push([]);
  activeDay = days.length - 1;
  save("osaka_days", days);
  renderDayTabs();
  renderTimeline();
});

/* ===== 7. 기능 D : 장소 정보 매칭 + 팝업 =============================== */
function findPlaceInfo(place) {
  const lower = place.toLowerCase();
  for (let i = 0; i < PLACE_INFO.length; i++) {
    if (PLACE_INFO[i].keys.some(k => lower.includes(k.toLowerCase()))) {
      return { ...PLACE_INFO[i], idx: i };
    }
  }
  return null;
}

const modal = document.getElementById("info-modal");
function openModal(idx) {
  const info = PLACE_INFO[idx];
  document.getElementById("modal-title").textContent = info.title;
  document.getElementById("modal-body").textContent = info.body;
  modal.hidden = false;
}
function closeModal() { modal.hidden = true; }
modal.querySelectorAll("[data-close]").forEach(el => el.addEventListener("click", closeModal));
document.addEventListener("keydown", e => { if (e.key === "Escape" && !modal.hidden) closeModal(); });

/* ===== 8. 탭 전환 ====================================================== */
document.querySelectorAll(".tab").forEach(tab =>
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(t => { t.classList.remove("is-active"); t.setAttribute("aria-selected", "false"); });
    document.querySelectorAll(".panel").forEach(p => p.classList.remove("is-active"));
    tab.classList.add("is-active");
    tab.setAttribute("aria-selected", "true");
    document.getElementById("panel-" + tab.dataset.tab).classList.add("is-active");
  })
);

/* ===== 9. 유틸 (저장/이스케이프) ====================================== */
function save(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {} }
function load(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
  catch (e) { return fallback; }
}
function escapeHtml(s) {
  return s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* ===== 10. 첫 렌더 ==================================================== */
renderTrips();
renderDayTabs();
renderTimeline();
