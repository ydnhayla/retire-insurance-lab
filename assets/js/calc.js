/*!
 * 퇴직·이직 건보료·국민연금 비교 계산소 — 계산 엔진
 * 기준: 2026년 12월. 순수 함수만 두고 화면과 분리했습니다.
 * 근거:
 *  - 국민건강보험법 제69조·제72조·제110조, 같은 법 시행령 제42조·제44조·제77조와 [별표 4]
 *  - 「월별 건강보험료액의 상한과 하한에 관한 고시」(보건복지부고시 제2025-222호, 2026.1.1. 시행)
 *  - 「보험료 경감 고시」(제2025-221호) 제9조 — 임의계속가입자 보수월액보험료 50% 경감
 *  - 2026년도 보험료율 안내(국민건강보험공단, 2025.12.26.): 건강보험료율 7.19%, 재산점수당 211.5원, 장기요양 0.9448%
 *  - 보건복지부 「건강보험 지역가입자 재산·자동차 보험료 개선방안」(2024.1.5.): 재산 기본공제 1억원, 자동차 보험료 폐지
 *  - 국민연금법 제13조·제51조·제63조·제92조, 2026년 100문 100답(국민연금공단)
 *  - 기준소득월액 상·하한 고시(2026.7.1.~2027.6.30.): 41만원~659만원, 2026년 A값 3,193,511원
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.RetireInsurance = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ASOF = '2026년 12월 기준';

  /* ============================================================
     2026년 기준값
     ============================================================ */
  var RATES = {
    hi: 0.0719,               // 건강보험료율 (시행령 제44조: 1만분의 719)
    ltc: 0.009448,            // 장기요양보험료율
    ltcFactor: 0.1314,        // 장기요양보험료율 ÷ 건강보험료율 (소수점 다섯째 자리 반올림)
    pointPrice: 211.5,        // 재산보험료부과점수당 금액
    minPremium: 20160,        // 지역가입자 월별 보험료 하한
    maxPremium: 4591740,      // 지역가입자·소득월액보험료 상한
    maxEmployeePremium: 9183480, // 직장가입자 보수월액보험료 상한(전체)
    propertyDeduct: 100000000,   // 재산 기본공제 1억원 (2024.2.~)
    lowIncomeMonth: 280000,      // 소득월액 28만원 이하 = 최저보험료
    jeonseRate: 0.3,             // 전월세 평가: (보증금 + 월세×40) × 30%
    jeonseMonthlyFactor: 40,
    extraIncomeThreshold: 20000000, // 직장가입자 보수 외 소득 연 2,000만원 초과분
    // 국민연금
    npA: 3193511,             // 2026년 A값
    npMin: 410000,            // 기준소득월액 하한 (2026.7~2027.6)
    npMax: 6590000,           // 기준소득월액 상한 (2026.7~2027.6)
    npMedian: 1013000,        // 기타임의계속가입자 중위수 기준소득월액 (2026.4~2027.3)
    npBackMax: 119,           // 추납 최대 119개월
    npInstallment: 60,        // 추납 분할 최대 60회
    npPensionMinMonths: 120,  // 노령연금 최소 가입기간 10년
    npBaseYear: 2026
  };

  // 재산등급별 점수 (시행령 [별표 4]) — 재산금액 상한(만원)과 점수
  var PROPERTY_UPPER = [450, 900, 1350, 1800, 2250, 2700, 3150, 3600, 4050, 4500,
    5020, 5590, 6220, 6930, 7710, 8590, 9570, 10700, 11900, 13300,
    14800, 16400, 18300, 20400, 22700, 25300, 28100, 31300, 34900, 38800,
    43200, 48100, 53600, 59700, 66500, 74000, 82400, 91800, 103000, 114000,
    127000, 142000, 158000, 176000, 196000, 218000, 242000, 270000, 300000, 330000,
    363000, 399300, 439230, 483153, 531468, 584615, 643077, 707385, 778124, Infinity];
  var PROPERTY_SCORE = [22, 44, 66, 97, 122, 146, 171, 195, 219, 244,
    268, 294, 320, 344, 365, 386, 412, 439, 465, 490,
    516, 535, 559, 586, 611, 637, 659, 681, 706, 731,
    757, 785, 812, 841, 881, 921, 961, 1001, 1041, 1091,
    1141, 1191, 1241, 1291, 1341, 1391, 1451, 1511, 1571, 1641,
    1711, 1781, 1851, 1921, 1991, 2061, 2131, 2201, 2271, 2341];

  /* ============================================================
     숫자 도구
     ============================================================ */
  function num(v) {
    if (typeof v === 'number') { return isFinite(v) ? v : 0; }
    if (v === null || v === undefined) { return 0; }
    var s = String(v).replace(/[^0-9.\-]/g, '');
    var n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, num(v))); }
  function round(n) { return Math.round(num(n)); }
  function floorTo(n, unit) { return Math.floor(num(n) / unit) * unit; }
  function floor10(n) { return floorTo(n, 10); }
  function floor1(n) { return Math.floor(num(n)); }
  function comma(n) {
    var v = floor1(n);
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function won(n) { return comma(n) + '원'; }
  function eok(n) {
    var v = round(num(n));
    var neg = v < 0;
    v = Math.abs(v);
    var e = Math.floor(v / 100000000);
    var man = Math.floor((v % 100000000) / 10000);
    var out = '';
    if (e) { out += e + '억'; }
    if (man) { out += (out ? ' ' : '') + comma(man) + '만'; }
    if (!out) { out = comma(v); }
    return (neg ? '-' : '') + out;
  }
  function manwon(n) {
    var v = round(num(n));
    if (Math.abs(v) >= 100000000) { return eok(v) + '원'; }
    return comma(Math.round(v / 10000)) + '만원';
  }
  function ratePct(x, digits) {
    var d = digits === undefined ? 2 : digits;
    var r = Math.round(num(x) * Math.pow(10, d)) / Math.pow(10, d);
    return String(r) + '%';
  }

  function parseDate(s) {
    if (!s) { return null; }
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s).trim());
    if (!m) { return null; }
    var y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) { return null; }
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) { return null; }
    return { y: y, m: mo, d: d, t: dt.getTime() };
  }
  function addMonths(dt, n) {
    if (!dt) { return null; }
    var y = dt.y, m = dt.m - 1 + n;
    y += Math.floor(m / 12);
    m = ((m % 12) + 12) % 12;
    return { y: y, m: m + 1, d: dt.d, t: Date.UTC(y, m, dt.d) };
  }
  function fmtDate(dt) {
    if (!dt) { return ''; }
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return dt.y + '년 ' + dt.m + '월 ' + dt.d + '일';
  }
  function isoToday() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  /* ============================================================
     건강보험 — 공통
     ============================================================ */
  function ltcPremium(health) {
    return floor10(num(health) * RATES.ltcFactor);
  }

  // 재산등급 → 점수
  function propertyGrade(value) {
    var man = num(value) / 10000; // 만원 단위
    if (man <= 0) { return { grade: 0, score: 0, man: 0 }; }
    for (var i = 0; i < PROPERTY_UPPER.length; i++) {
      if (man <= PROPERTY_UPPER[i]) { return { grade: i + 1, score: PROPERTY_SCORE[i], man: man }; }
    }
    return { grade: 60, score: PROPERTY_SCORE[59], man: man };
  }

  // 전월세 평가액: (보증금 + 월세×40) × 30%
  function jeonseValue(deposit, monthlyRent) {
    return floor1((num(deposit) + num(monthlyRent) * RATES.jeonseMonthlyFactor) * RATES.jeonseRate);
  }

  /* ============================================================
     ① 직장가입자 (재직 중) 본인부담
     ============================================================ */
  function employeePremium(pay) {
    var payMonth = Math.max(0, num(pay));
    var healthAll = floor10(payMonth * RATES.hi);
    if (healthAll > RATES.maxEmployeePremium) { healthAll = RATES.maxEmployeePremium; }
    var health = floor10(healthAll / 2);
    var ltc = ltcPremium(health);
    return {
      pay: payMonth,
      healthAll: healthAll,
      health: health,
      ltc: ltc,
      total: health + ltc,
      capped: healthAll >= RATES.maxEmployeePremium
    };
  }

  /* ============================================================
     ② 건강보험 임의계속가입
     ============================================================ */
  function continuedPremium(avgPay, extraIncome) {
    var payMonth = Math.max(0, num(avgPay));
    // 보수월액보험료 × 50% 경감 (경감고시 제9조)
    var raw = payMonth * RATES.hi;
    if (raw > RATES.maxEmployeePremium) { raw = RATES.maxEmployeePremium; }
    var health = floor10(raw * 0.5);
    if (health < floor10(RATES.minPremium * 0.5)) { health = floor10(RATES.minPremium * 0.5); }
    if (health > RATES.maxPremium) { health = RATES.maxPremium; }

    // 보수 외 소득월액보험료: 연 2,000만원 초과분의 1/12 × 7.19% (경감 없음)
    var extra = Math.max(0, num(extraIncome) - RATES.extraIncomeThreshold);
    var extraMonth = extra / 12;
    var extraHealth = floor10(extraMonth * RATES.hi);
    var ltc = ltcPremium(health + extraHealth);

    return {
      pay: payMonth,
      health: health,
      extraMonth: extraMonth,
      extraHealth: extraHealth,
      ltc: ltc,
      total: health + extraHealth + ltc,
      rawHealth: floor10(raw),
      eligiblePay: payMonth > 0
    };
  }

  // 임의계속가입 자격: 퇴직 전 18개월 중 직장가입 통산 12개월 이상
  function continuedEligible(months18) {
    return num(months18) >= 12;
  }

  // 신청기한: 최초 지역보험료 고지 납부기한 + 2개월
  // 퇴직일 다음 날 자격취득 → 취득 다음 달분부터 부과 → 그 다음 달 10일이 납부기한
  function applyDeadline(retireDate) {
    var d = parseDate(retireDate);
    if (!d) { return null; }
    var firstDue = addMonths({ y: d.y, m: d.m, d: 10 }, 2); // 취득월 + 2개월의 10일
    var deadline = addMonths(firstDue, 2);
    return { firstDue: firstDue, deadline: deadline };
  }

  /* ============================================================
     ③ 지역가입자 건강보험료
     ============================================================ */
  function localPremium(input) {
    var i = input || {};
    var business = Math.max(0, num(i.business));   // 사업·기타·이자·배당 (100% 반영)
    var wage = Math.max(0, num(i.wage));           // 근로소득 (50% 반영)
    var pension = Math.max(0, num(i.pension));     // 연금소득 (50% 반영)
    var incomeYear = business + wage * 0.5 + pension * 0.5;
    var incomeMonth = incomeYear / 12;

    var incomePart;
    if (incomeMonth <= RATES.lowIncomeMonth) {
      incomePart = RATES.minPremium;
    } else {
      incomePart = floor10(incomeMonth * RATES.hi);
    }

    var deposit = Math.max(0, num(i.deposit));
    var rent = Math.max(0, num(i.rent));
    var property = Math.max(0, num(i.property));
    var jeonse = jeonseValue(deposit, rent);
    var propertySum = property + jeonse;
    var deducted = Math.max(0, propertySum - RATES.propertyDeduct);
    var grade = propertyGrade(deducted);
    var propertyPart = floor10(grade.score * RATES.pointPrice);

    var health = incomePart + propertyPart;
    var rawHealth = health;
    var bound = 'none';
    if (health <= RATES.minPremium) { health = RATES.minPremium; bound = 'min'; }
    if (health > RATES.maxPremium) { health = RATES.maxPremium; bound = 'max'; }
    health = floor10(health);
    var ruralCut = 0;
    if (i.rural) {
      ruralCut = floor10(health * 0.22);
      health -= ruralCut;
    }
    var ltc = ltcPremium(health);

    return {
      incomeYear: incomeYear,
      incomeMonth: incomeMonth,
      incomePart: incomePart,
      property: property,
      jeonse: jeonse,
      propertySum: propertySum,
      deducted: deducted,
      grade: grade.grade,
      score: grade.score,
      propertyPart: propertyPart,
      healthBeforeBound: rawHealth,
      bound: bound,
      health: health,
      ruralCut: ruralCut,
      ltc: ltc,
      total: health + ltc,
      belowLowIncome: incomeMonth <= RATES.lowIncomeMonth
    };
  }

  /* ============================================================
     ④ 퇴직 후 비교 (직장가입자 시절 · 임의계속 · 지역가입자)
     ============================================================ */
  function compareAfterRetirement(input) {
    var i = input || {};
    var employee = employeePremium(i.avgPay);
    var continued = continuedPremium(i.avgPay, i.extraIncome);
    var local = localPremium({
      business: i.business, wage: i.wage, pension: i.pension,
      property: i.property, deposit: i.deposit, rent: i.rent
    });
    var eligible = continuedEligible(i.months18 === undefined ? 18 : i.months18);
    var continuedUsable = eligible && continued.eligiblePay;

    var diffMonth = local.total - continued.total; // 양수면 임의계속이 쌈
    var better = continuedUsable && diffMonth > 0 ? 'continued' : (continuedUsable ? 'local' : 'local');
    if (!continuedUsable) { diffMonth = 0; }

    var months = clamp(i.months === undefined ? 36 : i.months, 1, 36);
    var saveTotal = diffMonth > 0 ? diffMonth * months : 0;

    return {
      employee: employee,
      continued: continued,
      local: local,
      eligible: eligible,
      continuedUsable: continuedUsable,
      diffMonth: diffMonth,
      better: better,
      months: months,
      saveTotal: saveTotal,
      deadline: applyDeadline(i.retireDate)
    };
  }

  /* ============================================================
     ⑤ 국민연금 — 보험료율과 기준소득월액
     ============================================================ */
  // 2026년 9.5%에서 매년 0.5%p씩 올라 2033년 13%
  function npRate(year) {
    var y = num(year) || RATES.npBaseYear;
    if (y < 2026) { return 0.09; }
    if (y >= 2033) { return 0.13; }
    return Math.round((0.09 + 0.005 * (y - 2025)) * 10000) / 10000;
  }
  function npClampBase(base) {
    return clamp(base, RATES.npMin, RATES.npMax);
  }
  // 월 연금보험료 (기준소득월액 × 그 해 보험료율)
  function npMonthly(base, year) {
    return floor10(npClampBase(base) * npRate(year));
  }
  // 여러 해에 걸친 총 납부액 (매월 부과, 연 단위 요율)
  function npTotal(startYear, months, base) {
    var start = parseInt(num(startYear) || RATES.npBaseYear, 10);
    var m = Math.max(0, Math.floor(num(months)));
    var total = 0;
    var byYear = [];
    for (var k = 0; k < m; k++) {
      var idx = Math.floor(k / 12);
      var year = start + idx;
      var monthly = npMonthly(base, year);
      total += monthly;
      var found = null;
      for (var j = 0; j < byYear.length; j++) {
        if (byYear[j].year === year) { found = byYear[j]; break; }
      }
      if (!found) { byYear.push({ year: year, months: 0, monthly: monthly, rate: npRate(year) }); found = byYear[byYear.length - 1]; }
      found.months += 1;
    }
    return { total: total, byYear: byYear, months: m };
  }

  /* ============================================================
     ⑥ 국민연금 — 예상 연금액
     기본연금액(연) = 1.29 × (A + B) × (1 + 0.05 × 20년 초과 개월/12) × 지급률
     ※ 2026년 이후 가입기간의 비례상수 1.29(소득대체율 43%)를 적용한 추정입니다.
     ============================================================ */
  function pensionRate(months) {
    var m = num(months);
    if (m < RATES.npPensionMinMonths) { return 0; }
    if (m >= 240) { return 1; }
    return 0.5 + (m - 120) * (5 / 12) / 100;
  }
  function pensionMonthly(base, months, aValue) {
    var m = Math.floor(num(months));
    var rate = pensionRate(m);
    if (rate <= 0) { return 0; }
    var A = num(aValue) || RATES.npA;
    var B = npClampBase(base);
    var over = Math.max(0, m - 240);
    var annual = 1.29 * (A + B) * (1 + 0.05 * over / 12) * rate;
    return floor10(annual / 12);
  }
  function pensionGain(base, beforeMonths, addedMonths, aValue) {
    var before = Math.floor(num(beforeMonths));
    var after = before + Math.floor(num(addedMonths));
    var p0 = pensionMonthly(base, before, aValue);
    var p1 = pensionMonthly(base, after, aValue);
    return {
      beforeMonths: before,
      afterMonths: after,
      before: p0,
      after: p1,
      gain: p1 - p0,
      qualifiedBefore: before >= RATES.npPensionMinMonths,
      qualifiedAfter: after >= RATES.npPensionMinMonths
    };
  }

  /* ============================================================
     ⑦ 국민연금 임의계속가입 (60~65세)
     ============================================================ */
  function npContinued(input) {
    var i = input || {};
    var months = Math.floor(clamp(i.months === undefined ? 60 : i.months, 1, 60));
    var baseIn = num(i.base);
    var noIncome = !!i.noIncome;
    var base = npClampBase(noIncome ? Math.max(baseIn, RATES.npMedian) : baseIn);
    var startYear = parseInt(num(i.startYear) || RATES.npBaseYear, 10);
    if (startYear < 2026) { startYear = 2026; }
    if (startYear > 2032) { startYear = 2032; }
    var total = npTotal(startYear, months, base);
    var gain = pensionGain(base, i.priorMonths || 0, months, i.aValue);
    return {
      base: base,
      baseInput: baseIn,
      months: months,
      startYear: startYear,
      monthly: npMonthly(base, startYear),
      monthlyRate: npRate(startYear),
      total: total.total,
      byYear: total.byYear,
      gain: gain,
      minApplied: base === RATES.npMin,
      maxApplied: base === RATES.npMax,
      medianApplied: noIncome && base >= RATES.npMedian
    };
  }

  /* ============================================================
     ⑧ 국민연금 추납 (추후납부)
     ============================================================ */
  function npBackPay(input) {
    var i = input || {};
    var months = Math.floor(clamp(i.months === undefined ? 12 : i.months, 1, RATES.npBackMax));
    var base = npClampBase(i.base);
    var year = parseInt(num(i.year) || RATES.npBaseYear, 10);
    if (year < 2026) { year = 2026; }
    var rate = npRate(year);

    // 임의가입·임의계속가입자는 월 추납보험료 상한 = A값 × 보험료율
    var capBase = i.voluntary === false ? base : Math.min(base, RATES.npA);
    var monthly = floor10(capBase * rate);
    var totalAll = monthly * months;
    var installments = clamp(i.installments === undefined ? RATES.npInstallment : i.installments, 1, RATES.npInstallment);
    var gain = pensionGain(base, i.priorMonths || 0, months, i.aValue);
    return {
      base: base,
      rate: rate,
      year: year,
      capBase: capBase,
      cappedByA: i.voluntary !== false && base > RATES.npA,
      monthly: monthly,
      months: months,
      total: totalAll,
      installments: Math.floor(installments),
      perInstallment: Math.ceil(totalAll / Math.floor(installments) / 10) * 10,
      gain: gain
    };
  }

  /* ============================================================
     공개
     ============================================================ */
  return {
    ASOF: ASOF,
    RATES: RATES,
    PROPERTY_UPPER: PROPERTY_UPPER,
    PROPERTY_SCORE: PROPERTY_SCORE,
    num: num, round: round, floor10: floor10, comma: comma, won: won,
    eok: eok, manwon: manwon, ratePct: ratePct,
    parseDate: parseDate, fmtDate: fmtDate, isoToday: isoToday, addMonths: addMonths,
    propertyGrade: propertyGrade, jeonseValue: jeonseValue, ltcPremium: ltcPremium,
    employeePremium: employeePremium,
    continuedPremium: continuedPremium,
    continuedEligible: continuedEligible,
    applyDeadline: applyDeadline,
    localPremium: localPremium,
    compareAfterRetirement: compareAfterRetirement,
    npRate: npRate, npMonthly: npMonthly, npTotal: npTotal,
    pensionRate: pensionRate, pensionMonthly: pensionMonthly, pensionGain: pensionGain,
    npContinued: npContinued, npBackPay: npBackPay
  };
});
