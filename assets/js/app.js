/*!
 * 퇴직·이직 건보료·국민연금 비교 계산소 — 화면 조작
 * 입력 → 계산 → 결과·표·요약 카드. 모든 값은 브라우저 안에서만 다룹니다.
 */
(function () {
  'use strict';

  var L = window.RetireInsurance;
  var $ = function (id) { return document.getElementById(id); };
  var STORE_KEY = 'retireInsuranceLab.v1';
  var current = { 1: null, 2: null, 3: null, 4: null };
  var TAB = '1';

  /* ------------------------------------------------------------
     작은 도구
     ------------------------------------------------------------ */
  function toast(msg) {
    var t = $('toast');
    if (!t) { return; }
    t.textContent = msg;
    t.classList.add('is-on');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('is-on'); }, 2400);
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function digitsBefore(el) {
    var raw = el.value.slice(0, el.selectionStart || 0);
    return (raw.match(/\d/g) || []).length;
  }

  function placeCaret(el, count) {
    if (document.activeElement !== el) { return; }
    var seen = 0;
    var pos = el.value.length;
    for (var i = 0; i < el.value.length; i++) {
      if (/\d/.test(el.value[i])) {
        seen++;
        if (seen === count) { pos = i + 1; break; }
      }
    }
    try { el.setSelectionRange(pos, pos); } catch (e) { /* noop */ }
  }

  function bindMoneyInputs(root) {
    Array.prototype.forEach.call(root.querySelectorAll('input.money'), function (el) {
      el.addEventListener('input', function () {
        var caret = digitsBefore(el);
        var digits = el.value.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '').slice(0, 12);
        el.value = digits ? L.comma(digits) : '';
        placeCaret(el, caret);
        schedule();
      });
      el.addEventListener('blur', function () { schedule(); });
    });
  }

  function readNum(id) {
    var el = $(id);
    return el ? L.num(el.value) : 0;
  }
  function readRaw(id) {
    var el = $(id);
    return el ? el.value.trim() : '';
  }
  function readChecked(id) {
    var el = $(id);
    return !!(el && el.checked);
  }
  function setVal(id, value) {
    var el = $(id);
    if (!el) { return; }
    el.value = (value === '' || value === undefined || value === null) ? '' : L.comma(value);
  }
  function setText(id, html) {
    var el = $(id);
    if (el) { el.innerHTML = html; }
  }
  function show(el, on) {
    if (!el) { return; }
    if (on) { el.removeAttribute('hidden'); } else { el.setAttribute('hidden', ''); }
  }

  /* ------------------------------------------------------------
     탭
     ------------------------------------------------------------ */
  function showTab(id, focus) {
    TAB = String(id);
    ['1', '2', '3', '4'].forEach(function (n) {
      var tab = $('tab-' + n), panel = $('panel-' + n);
      var on = n === TAB;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.setAttribute('tabindex', on ? '0' : '-1');
      tab.classList.toggle('is-on', on);
      panel.hidden = !on;
    });
    if (focus) { $('tab-' + TAB).focus(); }
    save();
    render(TAB);
  }

  function bindTabs() {
    Array.prototype.forEach.call(document.querySelectorAll('[role=tab]'), function (tab) {
      tab.addEventListener('click', function () { showTab(tab.getAttribute('data-tab')); });
      tab.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') { return; }
        e.preventDefault();
        var n = Number(TAB);
        if (e.key === 'ArrowRight') { n = n % 4 + 1; }
        else if (e.key === 'ArrowLeft') { n = (n + 2) % 4 + 1; }
        else if (e.key === 'Home') { n = 1; }
        else { n = 4; }
        showTab(n, true);
      });
    });
  }

  /* ------------------------------------------------------------
     저장·복원
     ------------------------------------------------------------ */
  var FIELDS = {
    1: ['f1-pay', 'f1-retire', 'f1-months18', 'f1-extra', 'f1-business', 'f1-wage',
        'f1-property', 'f1-deposit', 'f1-rent'],
    2: ['f2-business', 'f2-wage', 'f2-pension', 'f2-property', 'f2-deposit', 'f2-rent', 'f2-rural'],
    3: ['f3-noincome', 'f3-base', 'f3-months', 'f3-start', 'f3-prior-y', 'f3-prior-m'],
    4: ['f4-base', 'f4-months', 'f4-voluntary', 'f4-split', 'f4-prior-y', 'f4-prior-m']
  };

  function save() {
    try {
      var data = { tab: TAB };
      Object.keys(FIELDS).forEach(function (t) {
        data[t] = FIELDS[t].map(function (id) {
          var el = $(id);
          if (!el) { return ['', '']; }
          return [id, el.type === 'checkbox' ? (el.checked ? '1' : '0') : el.value];
        });
      });
      localStorage.setItem(STORE_KEY, JSON.stringify(data));
    } catch (e) { /* 저장이 막혀도 계산은 계속 */ }
  }

  function restore() {
    var data;
    try { data = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { data = null; }
    if (!data) { return false; }
    Object.keys(FIELDS).forEach(function (t) {
      (data[t] || []).forEach(function (pair) {
        var el = $(pair[0]);
        if (!el) { return; }
        if (el.type === 'checkbox') { el.checked = pair[1] === '1'; }
        else if (pair[1]) { el.value = pair[1]; }
      });
    });
    if (data.tab) { TAB = data.tab; }
    return true;
  }

  /* ------------------------------------------------------------
     결과 표·목록 만들기
     ------------------------------------------------------------ */
  function kvRows(rows) {
    return '<dl class="kv">' + rows.map(function (r) {
      var cls = r.cls ? ' ' + r.cls : '';
      return '<div class="kv-row' + cls + '"><dt>' + r.k + '</dt><dd>' + r.v + '</dd></div>';
    }).join('') + '</dl>';
  }

  function adviceList(items) {
    if (!items.length) { return ''; }
    return '<ul class="advice">' + items.map(function (it) {
      var cls = it.kind ? ' ' + it.kind : '';
      return '<li class="adv' + cls + '">' + it.text + '</li>';
    }).join('') + '</ul>';
  }

  function tableHtml(head, rows) {
    return '<thead><tr>' + head.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead>' +
      '<tbody>' + rows.map(function (r) {
        var cls = r.cls ? ' class="' + r.cls + '"' : '';
        return '<tr' + cls + '><th>' + r.k + '</th><td class="num">' + r.v + '</td></tr>';
      }).join('') + '</tbody>';
  }

  function barRows(items) {
    var max = Math.max.apply(null, items.map(function (i) { return i.value; }).concat([1]));
    return items.map(function (i) {
      var w = Math.max(2, Math.round(i.value / max * 1000) / 10);
      return '<div class="bc-row"><span class="bc-label">' + i.label + '</span>' +
        '<span class="bc-track"><span class="bc-seg ' + i.color + '" style="width:' + w + '%"></span></span>' +
        '<p class="bc-total"><b>' + L.won(i.value) + '</b></p></div>';
    }).join('');
  }

  /* ------------------------------------------------------------
     ① 퇴직 후 건보료 비교
     ------------------------------------------------------------ */
  function render1() {
    var pay = readNum('f1-pay');
    var big = $('r1-big'), sub = $('r1-sub'), tag = $('r1-tag');
    if (!pay) {
      big.textContent = '평균 보수월액을 넣어 주세요';
      big.style.color = 'var(--ink-2)';
      big.style.fontSize = '26px';
      sub.textContent = '';
      tag.textContent = '대기 중';
      tag.className = 'res-tag';
      setText('r1-kv', '');
      setText('r1-notes', '');
      show($('r1-bars'), false);
      show($('r1-detail-wrap'), false);
      show($('r1-actions'), false);
      current[1] = null;
      return;
    }

    var months18 = Number(readRaw('f1-months18')) || 18;
    var c = L.compareAfterRetirement({
      avgPay: pay,
      extraIncome: readNum('f1-extra'),
      business: readNum('f1-business'),
      wage: readNum('f1-wage'),
      pension: readNum('f1-pension'),
      property: readNum('f1-property'),
      deposit: readNum('f1-deposit'),
      rent: readNum('f1-rent'),
      months18: months18,
      retireDate: readRaw('f1-retire')
    });
    current[1] = c;

    var better = c.continuedUsable && c.diffMonth > 0;
    big.style.fontSize = '';
    big.style.color = '';
    if (!c.continuedUsable) {
      tag.textContent = '임의계속 자격 미달';
      tag.className = 'res-tag warn';
      big.textContent = '지역가입자 월 ' + L.won(c.local.total);
      sub.textContent = c.continued.eligiblePay
        ? '퇴직 전 18개월 중 직장가입 기간이 1년 미만이라 임의계속가입을 신청할 수 없습니다.'
        : '퇴직 전 보수월액을 넣으면 임의계속가입 금액과 비교합니다.';
    } else if (better) {
      tag.textContent = '임의계속가입 유리';
      tag.className = 'res-tag green';
      big.textContent = '월 ' + L.won(c.diffMonth) + ' 아껴요';
      sub.textContent = '임의계속 ' + L.won(c.continued.total) + ' vs 지역 ' + L.won(c.local.total) +
        ' · 36개월이면 ' + L.won(c.saveTotal) + ' 차이';
    } else {
      tag.textContent = '지역가입자 유리';
      tag.className = 'res-tag';
      big.textContent = '지역가입자가 월 ' + L.won(Math.abs(c.diffMonth)) + ' 싸요';
      sub.textContent = '임의계속 ' + L.won(c.continued.total) + ' vs 지역 ' + L.won(c.local.total) +
        ' · 임의계속가입은 의무가 아닙니다';
    }

    setText('r1-bars', barRows([
      { label: '재직 때', value: c.employee.total, color: 's4' },
      { label: '임의계속', value: c.continued.total, color: 's1' },
      { label: '지역가입자', value: c.local.total, color: 's3' }
    ]));
    show($('r1-bars'), true);

    var rows = [
      { k: '재직 중 본인부담 (건보 + 장기요양)', v: L.won(c.employee.total) },
      { k: '임의계속가입 월 보험료', v: L.won(c.continued.total), cls: 'em' },
      { k: '지역가입자 월 보험료', v: L.won(c.local.total) },
      { k: '월 차액 (지역 − 임의계속)', v: (c.diffMonth > 0 ? L.won(c.diffMonth) : (c.continuedUsable ? '-' + L.won(-c.diffMonth) : '—')), cls: 'total' },
      { k: '36개월 누적 차액', v: (c.saveTotal ? L.won(c.saveTotal) : '—'), cls: 'minor' }
    ];
    if (c.deadline) {
      rows.push({ k: '임의계속 신청기한(예상)', v: L.fmtDate(c.deadline.deadline), cls: 'minor' });
    }
    setText('r1-kv', kvRows(rows));

    var notes = [];
    if (!c.eligible) {
      notes.push({ kind: 'risk', text: '퇴직 전 18개월 동안 직장가입자였던 기간이 통산 1년(365일) 이상이어야 임의계속가입을 신청할 수 있습니다.' });
    } else {
      notes.push({
        kind: better ? 'good' : '',
        text: better
          ? '임의계속가입은 퇴직 전 12개월 평균 보수월액으로 정해져 재산·소득이 늘어도 금액이 바뀌지 않습니다. 36개월까지 유지됩니다.'
          : '퇴직 전 보수가 높고 퇴직 후 소득·재산이 적으면 지역가입자가 더 쌀 수 있습니다. 지역보험료는 매년 11월 소득 자료로 다시 정해집니다.'
      });
      notes.push({ text: '임의계속가입 중에도 배우자·자녀를 피부양자로 등재할 수 있습니다. 직장가입자와 같은 기준(소득 연 2,000만원, 재산 과세표준 5억 4,000만원 등)입니다.' });
    }
    if (c.deadline) {
      notes.push({
        kind: 'risk',
        text: '신청기한은 최초 지역보험료 고지서의 납부기한에서 2개월입니다. 이 예시에서는 ' + L.fmtDate(c.deadline.deadline) + '경까지로, 기한을 넘기면 신청할 수 없습니다.'
      });
    }
    notes.push({ text: '지역가입자 금액에는 재산 기본공제 1억원과 자동차 보험료 폐지(2024.2.)가 반영되어 있습니다.' });
    setText('r1-notes', adviceList(notes));

    var detail = [
      { k: '직장 보수월액보험료 (7.19%)', v: L.won(c.employee.healthAll) },
      { k: '└ 본인부담 50%', v: L.won(c.employee.health) },
      { k: '└ 장기요양 (건보료 × 13.14%)', v: L.won(c.employee.ltc) },
      { k: '임의계속 보수월액보험료 × 50% 경감', v: L.won(c.continued.health) },
      { k: '└ 보수 외 소득월액보험료', v: L.won(c.continued.extraHealth) },
      { k: '└ 장기요양', v: L.won(c.continued.ltc) },
      { k: '지역 소득분', v: L.won(c.local.incomePart) },
      { k: '지역 재산분 (' + c.local.grade + '등급 ' + L.comma(c.local.score) + '점)', v: L.won(c.local.propertyPart) },
      { k: '└ 장기요양', v: L.won(c.local.ltc) }
    ];
    setText('r1-detail', tableHtml(['항목', '금액'], detail).replace('<thead><tr><th>항목</th><th>금액</th></tr></thead>', ''));
    show($('r1-detail-wrap'), true);
    show($('r1-actions'), true);
  }

  /* ------------------------------------------------------------
     ② 지역가입자
     ------------------------------------------------------------ */
  function render2() {
    var any = readNum('f2-business') + readNum('f2-wage') + readNum('f2-pension') +
      readNum('f2-property') + readNum('f2-deposit') + readNum('f2-rent');
    var big = $('r2-big'), sub = $('r2-sub'), tag = $('r2-tag');
    if (!any) {
      big.textContent = '소득과 재산을 넣으면 계산됩니다';
      big.style.color = 'var(--ink-2)';
      big.style.fontSize = '26px';
      sub.textContent = '소득이 없어도 최저보험료 20,160원은 부과됩니다.';
      tag.textContent = '대기 중';
      tag.className = 'res-tag';
      setText('r2-kv', '');
      setText('r2-notes', '');
      show($('r2-table-wrap'), false);
      show($('r2-actions'), false);
      current[2] = null;
      return;
    }

    var r = L.localPremium({
      business: readNum('f2-business'),
      wage: readNum('f2-wage'),
      pension: readNum('f2-pension'),
      property: readNum('f2-property'),
      deposit: readNum('f2-deposit'),
      rent: readNum('f2-rent'),
      rural: readChecked('f2-rural')
    });
    current[2] = r;

    big.style.fontSize = '';
    big.style.color = '';
    big.innerHTML = L.won(r.total) + '<span class="won-unit">/월</span>';
    tag.className = 'res-tag';
    tag.textContent = r.bound === 'min' ? '최저보험료 적용' : (r.bound === 'max' ? '상한 적용' : '계산 완료');
    sub.textContent = '건강보험 ' + L.won(r.health) + ' + 장기요양 ' + L.won(r.ltc) +
      ' · 소득월액 ' + L.won(r.incomeMonth);

    setText('r2-kv', kvRows([
      { k: '연 소득 (반영분)', v: L.won(r.incomeYear) },
      { k: '소득월액', v: L.won(r.incomeMonth), cls: 'minor' },
      { k: '소득분 보험료', v: L.won(r.incomePart) },
      { k: '재산 평가액 (과표 + 전월세)', v: L.won(r.propertySum), cls: 'minor' },
      { k: '1억원 공제 후', v: L.won(r.deducted), cls: 'minor' },
      { k: '재산등급 ' + r.grade + '등급 · ' + L.comma(r.score) + '점', v: L.won(r.propertyPart) },
      { k: '건강보험료', v: L.won(r.health) },
      { k: '장기요양보험료', v: L.won(r.ltc) },
      { k: '월 합계', v: L.won(r.total), cls: 'total' }
    ]));

    setText('r2-table', tableHtml(['부과 요소', '금액'], [
      { k: '사업·기타소득 (100%)', v: L.won(readNum('f2-business')) },
      { k: '근로소득 (50%)', v: L.won(readNum('f2-wage') * 0.5) },
      { k: '연금소득 (50%)', v: L.won(readNum('f2-pension') * 0.5) },
      { k: '재산세 과세표준', v: L.won(readNum('f2-property')) },
      { k: '전월세 평가액', v: L.won(r.jeonse) },
      { k: '재산 점수', v: L.comma(r.score) + '점' },
      { k: '건강보험료', v: L.won(r.health), cls: 'hl' }
    ]));
    show($('r2-table-wrap'), true);

    var notes = [];
    if (r.bound === 'min') {
      notes.push({ kind: 'risk', text: '소득월액이 28만원 이하라 소득분은 최저보험료 20,160원으로 계산했습니다. 재산분은 그대로 더해집니다.' });
    }
    if (r.bound === 'max') {
      notes.push({ kind: 'risk', text: '계산 결과가 월 상한 4,591,740원을 넘어 상한으로 맞췄습니다.' });
    }
    if (!r.deducted && r.propertySum > 0) {
      notes.push({ text: '재산 평가액이 1억원 이하라 재산분이 0원입니다. 재산 기본공제는 2024년 2월부터 5,000만원에서 1억원으로 늘었습니다.' });
    }
    if (r.jeonse > 0) {
      notes.push({ text: '전월세는 (보증금 + 월세 × 40) × 30%로 평가해 재산에 합산했습니다. 실제 공단 부과에서는 인정 대출 등 추가 공제가 있을 수 있습니다.' });
    }
    notes.push({ text: '자동차 보험료는 2024년 2월부터 폐지되어 계산에 들어가지 않습니다.' });
    notes.push({ text: '소득은 국세청 전년도 자료를 쓰고, 근로·연금소득은 50%만 반영됩니다. 매년 11월 새 소득 자료로 보험료가 바뀝니다.' });
    if (r.ruralCut) {
      notes.push({ kind: 'good', text: '농어촌 경감 22%를 적용해 ' + L.won(r.ruralCut) + '을 뺐습니다.' });
    }
    setText('r2-notes', adviceList(notes));
    show($('r2-actions'), true);
  }

  /* ------------------------------------------------------------
     ③ 국민연금 임의계속가입
     ------------------------------------------------------------ */
  function render3() {
    var noIncome = readChecked('f3-noincome');
    var base = readNum('f3-base');
    var months = readNum('f3-months') || 60;
    var big = $('r3-big'), sub = $('r3-sub'), tag = $('r3-tag');
    if (!base && !noIncome) {
      big.textContent = '기준소득월액을 넣어 주세요';
      big.style.color = 'var(--ink-2)';
      big.style.fontSize = '26px';
      sub.textContent = '소득이 없으면 ‘소득이 없음’을 체크하세요.';
      tag.textContent = '대기 중';
      tag.className = 'res-tag';
      setText('r3-kv', '');
      setText('r3-notes', '');
      show($('r3-table-wrap'), false);
      show($('r3-actions'), false);
      current[3] = null;
      return;
    }

    var prior = (readNum('f3-prior-y') || 0) * 12 + (readNum('f3-prior-m') || 0);
    var r = L.npContinued({
      noIncome: noIncome,
      base: base,
      months: months,
      startYear: readRaw('f3-start'),
      priorMonths: prior
    });
    current[3] = r;

    big.style.fontSize = '';
    big.style.color = '';
    big.innerHTML = L.won(r.monthly) + '<span class="won-unit">/월</span>';
    tag.className = 'res-tag green';
    tag.textContent = r.medianApplied ? '중위수 101.3만원 적용' : (r.minApplied ? '하한 41만원 적용' : (r.maxApplied ? '상한 659만원 적용' : '계산 완료'));
    sub.textContent = '보험료율 ' + (r.monthlyRate * 100) + '% · ' + r.months + '개월 총 ' + L.won(r.total);

    var rows = [
      { k: '기준소득월액', v: L.won(r.base) },
      { k: '월 연금보험료 (전액 본인)', v: L.won(r.monthly), cls: 'em' },
      { k: '가입 개월', v: r.months + '개월', cls: 'minor' },
      { k: '총 납부액 (요율 인상 반영)', v: L.won(r.total) },
      { k: '가입 후 총 가입기간', v: Math.floor(r.gain.afterMonths / 12) + '년 ' + (r.gain.afterMonths % 12) + '개월' },
      { k: '예상 월연금 (가입 전 → 후)', v: L.won(r.gain.before) + ' → ' + L.won(r.gain.after) },
      { k: '월연금 증가', v: L.won(r.gain.gain), cls: 'total' }
    ];
    setText('r3-kv', kvRows(rows));

    setText('r3-table', tableHtml(['연도', '보험료율 · 월 보험료'], r.byYear.map(function (y) {
      return { k: y.year + '년 (' + y.months + '개월)', v: (y.rate * 100) + '% · ' + L.won(y.monthly) };
    }).concat([{ k: '합계', v: L.won(r.total), cls: 'hl' }])));
    show($('r3-table-wrap'), true);

    var notes = [];
    if (r.medianApplied) {
      notes.push({ text: '소득이 없는 기타임의계속가입자는 중위수 기준소득월액 101만 3,000원 이상으로 가입합니다(2026.4.~2027.3.).' });
    }
    if (r.gain.beforeMonths < 120 && r.gain.afterMonths >= 120) {
      notes.push({ kind: 'good', text: '가입 후 10년(120개월)을 채워 노령연금 수급 요건을 갖추게 됩니다. 이 계산의 연금액은 10년 기준 지급률 50%로 계산했습니다.' });
    } else if (r.gain.afterMonths < 120) {
      notes.push({ kind: 'risk', text: '가입 후에도 10년(120개월)에 못 미치면 노령연금 대신 반환일시금 대상이 됩니다. ' + (120 - r.gain.afterMonths) + '개월이 더 필요합니다.' });
    }
    notes.push({ text: '예상 연금액은 2026년 이후 가입기간에 적용되는 비례상수 1.29와 2026년 A값 319만 3,511원으로 계산한 추정치입니다. 2008~2025년 가입분의 상수(1.5→1.245)와 재평가율은 반영하지 않았습니다.' });
    notes.push({ text: '임의계속가입은 60세가 된 뒤 65세 생일 전까지 신청할 수 있고, 6개월 이상 연속 미납하면 직권으로 자격이 상실됩니다.' });
    setText('r3-notes', adviceList(notes));
    show($('r3-actions'), true);
  }

  /* ------------------------------------------------------------
     ④ 국민연금 추납
     ------------------------------------------------------------ */
  function render4() {
    var base = readNum('f4-base');
    var months = readNum('f4-months');
    var big = $('r4-big'), sub = $('r4-sub'), tag = $('r4-tag');
    if (!base || !months) {
      big.textContent = '기준소득월액과 개월을 넣어 주세요';
      big.style.color = 'var(--ink-2)';
      big.style.fontSize = '26px';
      sub.textContent = '추납은 최대 119개월까지 가능합니다.';
      tag.textContent = '대기 중';
      tag.className = 'res-tag';
      setText('r4-kv', '');
      setText('r4-notes', '');
      show($('r4-actions'), false);
      current[4] = null;
      return;
    }

    var prior = (readNum('f4-prior-y') || 0) * 12 + (readNum('f4-prior-m') || 0);
    var split = readChecked('f4-split');
    var r = L.npBackPay({
      base: base,
      months: months,
      priorMonths: prior,
      voluntary: readChecked('f4-voluntary'),
      installments: split ? 60 : 1
    });
    current[4] = r;

    big.style.fontSize = '';
    big.style.color = '';
    big.innerHTML = L.won(r.total) + '<span class="won-unit">총</span>';
    tag.className = 'res-tag';
    tag.textContent = r.months + '개월 추납';
    sub.textContent = '월 ' + L.won(r.monthly) + ' × ' + r.months + '개월 · 보험료율 ' + (r.rate * 100) + '%';

    var rows = [
      { k: '기준소득월액', v: L.won(r.base) },
      { k: '월 연금보험료', v: L.won(r.monthly), cls: 'em' },
      { k: '추납 개월', v: r.months + '개월', cls: 'minor' },
      { k: '추납보험료 총액', v: L.won(r.total) },
      { k: split ? '60회 분할 시 월 납부액' : '납부 방식', v: split ? L.won(r.perInstallment) : '일시 납부' },
      { k: '예상 월연금 (추납 전 → 후)', v: L.won(r.gain.before) + ' → ' + L.won(r.gain.after) },
      { k: '월연금 증가', v: L.won(r.gain.gain), cls: 'total' }
    ];
    setText('r4-kv', kvRows(rows));

    var notes = [];
    if (r.cappedByA) {
      notes.push({ kind: 'risk', text: '임의가입·임의계속가입자는 월 추납보험료 상한(A값 × 보험료율)이 있어 기준소득월액 ' + L.won(L.RATES.npA) + '을 기준으로 계산했습니다.' });
    }
    if (r.gain.beforeMonths < 120 && r.gain.afterMonths >= 120) {
      notes.push({ kind: 'good', text: '추납으로 10년(120개월)을 채워 노령연금 수급 요건을 갖추게 됩니다.' });
    } else if (r.gain.afterMonths < 120) {
      notes.push({ kind: 'risk', text: '추납 후에도 ' + (120 - r.gain.afterMonths) + '개월이 모자라 노령연금 요건(10년)을 채우지 못합니다. 임의가입·임의계속가입으로 더 채울 수 있습니다.' });
    }
    if (split) {
      notes.push({ text: '분할 납부에는 1년 만기 정기예금 이자율을 기준으로 한 분할 이자가 붙습니다. 위 금액은 이자를 빼고 나눈 값입니다.' });
    }
    notes.push({ text: '추납 대상은 실직·사업중단 등 납부예외 기간, 무소득배우자·기초수급자 등 적용제외 기간, 1988년 이후 군복무기간입니다. 군복무를 포함해 최대 119개월입니다.' });
    notes.push({ text: '가입자 자격이 유지되는 동안에만 신청할 수 있고, 납부기한을 넘기면 가산이자가 붙습니다. 예상 연금액은 2026년 이후 가입기간 기준 추정치입니다.' });
    setText('r4-notes', adviceList(notes));
    show($('r4-actions'), true);
  }

  function render(tab) {
    if (tab === '1') { render1(); }
    else if (tab === '2') { render2(); }
    else if (tab === '3') { render3(); }
    else if (tab === '4') { render4(); }
  }

  var pending = null;
  function schedule() {
    save();
    if (pending) { clearTimeout(pending); }
    pending = setTimeout(function () { pending = null; render(TAB); }, 120);
  }

  /* ------------------------------------------------------------
     복사·요약 카드
     ------------------------------------------------------------ */
  function summaryText(tab) {
    tab = String(tab);
    var r = current[tab];
    if (!r) { return ''; }
    if (tab === '1') {
      return '퇴직 후 건강보험료 비교 (2026년 기준)\n' +
        '· 재직 중 본인부담: ' + L.won(r.employee.total) + '\n' +
        '· 임의계속가입: ' + L.won(r.continued.total) + '\n' +
        '· 지역가입자: ' + L.won(r.local.total) + '\n' +
        '· 월 차액: ' + L.won(r.diffMonth) + (r.diffMonth > 0 ? ' (임의계속이 유리)' : '') + '\n' +
        '· 36개월 차액: ' + L.won(r.saveTotal) + '\n' +
        (r.deadline ? '· 신청기한(예상): ' + L.fmtDate(r.deadline.deadline) + '\n' : '') +
        '계산: retire-insurance-lab (참고용)';
    }
    if (tab === '2') {
      return '지역가입자 건강보험료 (2026년 기준)\n' +
        '· 소득분: ' + L.won(r.incomePart) + '\n' +
        '· 재산분(' + r.grade + '등급 ' + r.score + '점): ' + L.won(r.propertyPart) + '\n' +
        '· 건강보험료: ' + L.won(r.health) + '\n' +
        '· 장기요양: ' + L.won(r.ltc) + '\n' +
        '· 월 합계: ' + L.won(r.total) + '\n' +
        '계산: retire-insurance-lab (참고용)';
    }
    if (tab === '3') {
      return '국민연금 임의계속가입 (2026년 기준)\n' +
        '· 기준소득월액: ' + L.won(r.base) + '\n' +
        '· 월 보험료: ' + L.won(r.monthly) + '\n' +
        '· ' + r.months + '개월 총 납부: ' + L.won(r.total) + '\n' +
        '· 예상 월연금: ' + L.won(r.gain.before) + ' → ' + L.won(r.gain.after) + ' (+' + L.won(r.gain.gain) + ')\n' +
        '계산: retire-insurance-lab (참고용)';
    }
    return '국민연금 추납 (2026년 기준)\n' +
      '· 기준소득월액: ' + L.won(r.base) + '\n' +
      '· 월 보험료: ' + L.won(r.monthly) + '\n' +
      '· ' + r.months + '개월 추납보험료: ' + L.won(r.total) + '\n' +
      '· 예상 월연금 증가: ' + L.won(r.gain.gain) + '\n' +
      '계산: retire-insurance-lab (참고용)';
  }

  function copyResult(tab) {
    var text = summaryText(tab);
    if (!text) { toast('먼저 값을 넣어 주세요'); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('결과를 복사했습니다'); },
        function () { fallbackCopy(text); });
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('결과를 복사했습니다'); }
    catch (e) { toast('복사가 막혔습니다. 화면에서 직접 선택해 주세요'); }
    document.body.removeChild(ta);
  }

  function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
    var words = String(text).split(' ');
    var line = '';
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, y);
        line = words[i];
        y += lineHeight;
      } else {
        line = test;
      }
    }
    if (line) { ctx.fillText(line, x, y); }
    return y;
  }

  function cardTitle(tab) {
    return {
      1: ['퇴직 후 건강보험료', '임의계속가입 vs 지역가입자'],
      2: ['지역가입자 건강보험료', '소득·재산 60등급 계산'],
      3: ['국민연금 임의계속가입', '60~65세 가입 시뮬레이션'],
      4: ['국민연금 추납', '못 낸 기간 채우기']
    }[tab];
  }

  function saveCard(tab) {
    tab = String(tab);
    var r = current[tab];
    if (!r) { toast('먼저 값을 넣어 주세요'); return; }
    var canvas = $('canvas-' + tab);
    if (!canvas) { return; }
    var W = 1080, H = 1350;
    var ctx = canvas.getContext('2d');
    var grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#f9f4e8');
    grad.addColorStop(1, '#f5efe1');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#a83f2c';
    ctx.fillRect(0, 0, W, 18);
    ctx.fillStyle = '#1e2434';
    ctx.fillRect(0, 18, W, 10);
    ctx.fillStyle = '#c1913a';
    ctx.fillRect(0, 28, W, 4);

    ctx.fillStyle = '#c1913a';
    ctx.fillRect(72, 96, 16, 16);
    ctx.font = '700 26px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    ctx.fillText('RETIRE INSURANCE LAB · 2026', 106, 112);

    var t = cardTitle(tab);
    ctx.fillStyle = '#1e2434';
    ctx.font = '800 58px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    ctx.fillText(t[0], 72, 206);
    ctx.fillStyle = '#a83f2c';
    ctx.font = '700 38px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    ctx.fillText(t[1], 72, 262);

    var head = '';
    var big = '';
    var lines = [];
    if (tab === '1') {
      head = r.continuedUsable && r.diffMonth > 0 ? '임의계속가입이 유리합니다' : '지역가입자가 유리합니다';
      big = '월 ' + L.won(Math.abs(r.diffMonth)) + ' 차이';
      lines = [
        ['재직 중 본인부담', L.won(r.employee.total)],
        ['임의계속가입 (36개월)', L.won(r.continued.total)],
        ['지역가입자', L.won(r.local.total)],
        ['36개월 누적 차액', L.won(r.saveTotal)],
        ['신청기한(예상)', r.deadline ? L.fmtDate(r.deadline.deadline) : '—']
      ];
    } else if (tab === '2') {
      head = '지역가입자 월 보험료';
      big = L.won(r.total);
      lines = [
        ['소득분', L.won(r.incomePart)],
        ['재산분 (' + r.grade + '등급 ' + L.comma(r.score) + '점)', L.won(r.propertyPart)],
        ['건강보험료', L.won(r.health)],
        ['장기요양보험료', L.won(r.ltc)],
        ['재산 1억원 공제 후', L.won(r.deducted)]
      ];
    } else if (tab === '3') {
      head = '월 연금보험료 (전액 본인)';
      big = L.won(r.monthly);
      lines = [
        ['기준소득월액', L.won(r.base)],
        [r.months + '개월 총 납부액', L.won(r.total)],
        ['가입 후 가입기간', Math.floor(r.gain.afterMonths / 12) + '년 ' + (r.gain.afterMonths % 12) + '개월'],
        ['예상 월연금', L.won(r.gain.after)],
        ['월연금 증가', '+' + L.won(r.gain.gain)]
      ];
    } else {
      head = '추납보험료 총액';
      big = L.won(r.total);
      lines = [
        ['기준소득월액', L.won(r.base)],
        ['월 보험료', L.won(r.monthly)],
        [r.months + '개월 추납', L.won(r.monthly) + ' × ' + r.months],
        ['예상 월연금 증가', '+' + L.won(r.gain.gain)],
        ['보험료율', (r.rate * 100) + '%']
      ];
    }

    ctx.fillStyle = '#4d566c';
    ctx.font = '700 28px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    ctx.fillText(head, 72, 336);

    ctx.fillStyle = '#8a3021';
    ctx.font = '800 82px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    var bigW = ctx.measureText(big).width;
    var bigSize = 82;
    while (bigW > W - 144 && bigSize > 44) {
      bigSize -= 4;
      ctx.font = '800 ' + bigSize + 'px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
      bigW = ctx.measureText(big).width;
    }
    ctx.fillText(big, 72, 428);

    ctx.strokeStyle = 'rgba(30,36,52,.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(72, 480);
    ctx.lineTo(W - 72, 480);
    ctx.stroke();

    var y = 540;
    lines.forEach(function (row, i) {
      ctx.fillStyle = i === lines.length - 1 ? '#1e2434' : '#4d566c';
      ctx.font = '600 30px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
      ctx.fillText(row[0], 72, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = i === lines.length - 1 ? '#a83f2c' : '#1e2434';
      ctx.font = '800 32px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
      ctx.fillText(row[1], W - 72, y);
      ctx.textAlign = 'left';
      ctx.strokeStyle = 'rgba(30,36,52,.08)';
      ctx.beginPath();
      ctx.moveTo(72, y + 24);
      ctx.lineTo(W - 72, y + 24);
      ctx.stroke();
      y += 92;
    });

    ctx.fillStyle = '#fdf4e2';
    ctx.fillRect(72, y + 16, W - 144, 150);
    ctx.strokeStyle = 'rgba(193,145,58,.4)';
    ctx.lineWidth = 2;
    ctx.strokeRect(72, y + 16, W - 144, 150);
    ctx.fillStyle = '#6a4d1c';
    ctx.font = '600 24px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    wrapText(ctx, '2026년 12월 기준 참고용 시뮬레이션입니다. 실제 고지서·연금액은 공단 산정과 가입 연도별 상수에 따라 달라질 수 있습니다.', 96, y + 64, W - 192, 34);

    ctx.fillStyle = '#4d566c';
    ctx.font = '600 24px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    ctx.fillText('ydnhayla.github.io/retire-insurance-lab', 72, H - 96);
    ctx.textAlign = 'right';
    ctx.fillText('무료 · 서버 전송 0건', W - 72, H - 96);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6f7789';
    ctx.font = '500 21px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    ctx.fillText('입력값은 브라우저 밖으로 나가지 않습니다.', 72, H - 54);

    try {
      var url = canvas.toDataURL('image/png');
      var a = document.createElement('a');
      a.href = url;
      a.download = 'retire-insurance-' + tab + '.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast('요약 카드를 저장했습니다');
    } catch (e) {
      toast('이미지를 저장하지 못했습니다');
    }
  }

  /* ------------------------------------------------------------
     초기화·예시
     ------------------------------------------------------------ */
  var DEFAULTS = {
    1: { 'f1-pay': '', 'f1-retire': '', 'f1-months18': '18', 'f1-extra': '', 'f1-business': '',
         'f1-wage': '', 'f1-property': '', 'f1-deposit': '', 'f1-rent': '' },
    2: { 'f2-business': '', 'f2-wage': '', 'f2-pension': '', 'f2-property': '',
         'f2-deposit': '', 'f2-rent': '', 'f2-rural': false },
    3: { 'f3-noincome': false, 'f3-base': '', 'f3-months': '60', 'f3-start': '2026',
         'f3-prior-y': '', 'f3-prior-m': '' },
    4: { 'f4-base': '', 'f4-months': '', 'f4-voluntary': true, 'f4-split': false,
         'f4-prior-y': '', 'f4-prior-m': '' }
  };

  var DEMO = {
    1: { 'f1-pay': 3500000, 'f1-retire': '2026-12-31', 'f1-months18': '18', 'f1-extra': 0,
         'f1-business': 12000000, 'f1-wage': 0, 'f1-property': 180000000,
         'f1-deposit': 0, 'f1-rent': 0 },
    2: { 'f2-business': 30000000, 'f2-wage': 0, 'f2-pension': 12000000,
         'f2-property': 300000000, 'f2-deposit': 100000000, 'f2-rent': 500000, 'f2-rural': false },
    3: { 'f3-noincome': false, 'f3-base': 2000000, 'f3-months': '60', 'f3-start': '2026',
         'f3-prior-y': '10', 'f3-prior-m': '0' },
    4: { 'f4-base': 3000000, 'f4-months': '24', 'f4-voluntary': true, 'f4-split': false,
         'f4-prior-y': '8', 'f4-prior-m': '0' }
  };

  function applyValues(map) {
    Object.keys(map).forEach(function (id) {
      var el = $(id);
      if (!el) { return; }
      var v = map[id];
      if (el.type === 'checkbox') { el.checked = !!v; return; }
      el.value = (v === '' || v === null || v === undefined) ? '' : (typeof v === 'number' ? L.comma(v) : v);
    });
    schedule();
  }

  function bindActions() {
    ['1', '2', '3', '4'].forEach(function (n) {
      var demoBtn = $('demo-' + n), resetBtn = $('reset-' + n), printBtn = $('print-' + n);
      var copyBtn = $('copy-' + n), cardBtn = $('card-' + n);
      if (demoBtn) { demoBtn.addEventListener('click', function () { applyValues(DEMO[n]); toast('예시 값을 넣었습니다'); }); }
      if (resetBtn) {
        resetBtn.addEventListener('click', function () {
          applyValues(DEFAULTS[n]);
          current[n] = null;
          render(n);
          toast('입력값을 지웠습니다');
        });
      }
      if (printBtn) { printBtn.addEventListener('click', function () { window.print(); }); }
      if (copyBtn) { copyBtn.addEventListener('click', function () { copyResult(n); }); }
      if (cardBtn) { cardBtn.addEventListener('click', function () { saveCard(n); }); }
    });
  }

  /* ------------------------------------------------------------
     시작
     ------------------------------------------------------------ */
  function init() {
    if (!L) { return; }
    var had = restore();
    bindTabs();
    bindMoneyInputs(document);
    bindActions();
    Array.prototype.forEach.call(['f1-months18', 'f1-retire', 'f3-start', 'f3-noincome',
      'f2-rural', 'f4-split', 'f4-voluntary'], function (id) {
      var el = $(id);
      if (!el) { return; }
      el.addEventListener('change', schedule);
      el.addEventListener('input', schedule);
    });
    if (!had) {
      applyValues(DEFAULTS[1]);
      applyValues(DEFAULTS[2]);
      applyValues(DEFAULTS[3]);
      applyValues(DEFAULTS[4]);
    }
    showTab(TAB, false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
