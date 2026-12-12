/* 계산 엔진 테스트 — quickjs에서 실행됩니다. */
var assert = require('assert');
var C = require('../assets/js/calc.js');

/* ---------- 숫자·표기 ---------- */
t('만원 단위 콤마', function () {
  assert.strictEqual(C.comma(1234567), '1,234,567');
  assert.strictEqual(C.won(20160), '20,160원');
  assert.strictEqual(C.eok(250000000), '2억 5,000만');
  assert.strictEqual(C.manwon(36000000), '3,600만원');
});

t('날짜 계산', function () {
  var d = C.parseDate('2026-12-31');
  assert.ok(d !== null, 'parse');
  assert.strictEqual(d.y, 2026);
  assert.strictEqual(C.parseDate('2026-02-30'), null);
});

/* ---------- 재산등급·전월세 ---------- */
t('재산 0원은 점수 0', function () {
  var g = C.propertyGrade(0);
  assert.strictEqual(g.grade, 0);
  assert.strictEqual(g.score, 0);
});

t('재산 2,000만원은 5등급 122점', function () {
  var g = C.propertyGrade(20000000);
  assert.strictEqual(g.grade, 5);
  assert.strictEqual(g.score, 122);
});

t('재산 1억원은 18등급 439점', function () {
  var g = C.propertyGrade(100000000);
  assert.strictEqual(g.grade, 18);
  assert.strictEqual(g.score, 439);
});

t('재산 2억원은 24등급 586점', function () {
  var g = C.propertyGrade(200000000);
  assert.strictEqual(g.grade, 24);
  assert.strictEqual(g.score, 586);
});

t('재산 상한 초과는 60등급 2,341점', function () {
  assert.strictEqual(C.propertyGrade(8000000000).grade, 60);
  assert.strictEqual(C.propertyGrade(8000000000).score, 2341);
  assert.strictEqual(C.propertyGrade(7781240000).grade, 59);
  assert.strictEqual(C.propertyGrade(7782000000).grade, 60);
});

t('전월세 평가: (보증금 + 월세×40) × 30%', function () {
  assert.strictEqual(C.jeonseValue(100000000, 500000), 36000000);
  assert.strictEqual(C.jeonseValue(0, 0), 0);
});

/* ---------- 직장가입자 본인부담 ---------- */
t('직장 보수 300만원: 본인 107,850 + 14,170', function () {
  var r = C.employeePremium(3000000);
  assert.strictEqual(r.healthAll, 215700);
  assert.strictEqual(r.health, 107850);
  assert.strictEqual(r.ltc, 14170);
  assert.strictEqual(r.total, 122020);
});

t('직장 보수 500만원: 본인 179,750 + 23,610', function () {
  var r = C.employeePremium(5000000);
  assert.strictEqual(r.health, 179750);
  assert.strictEqual(r.ltc, 23610);
  assert.strictEqual(r.total, 203360);
});

t('직장 보수월액 0원은 0원', function () {
  var r = C.employeePremium(0);
  assert.strictEqual(r.total, 0);
});

/* ---------- 임의계속가입 ---------- */
t('임의계속 300만원: 경감 후 107,850 + 14,170', function () {
  var r = C.continuedPremium(3000000, 0);
  assert.strictEqual(r.health, 107850);
  assert.strictEqual(r.ltc, 14170);
  assert.strictEqual(r.total, 122020);
});

t('임의계속은 재직 본인부담과 같은 수준', function () {
  var a = C.employeePremium(4200000);
  var b = C.continuedPremium(4200000, 0);
  assert.strictEqual(a.total, b.total);
});

t('임의계속 보수 외 소득 2,000만원 이하는 붙지 않음', function () {
  var r = C.continuedPremium(3000000, 20000000);
  assert.strictEqual(r.extraHealth, 0);
  assert.strictEqual(r.total, 122020);
});

t('임의계속 보수 외 소득 3,000만원: 초과 1,000만원의 1/12', function () {
  var r = C.continuedPremium(3000000, 30000000);
  assert.strictEqual(r.extraHealth, 59910);
  assert.strictEqual(r.ltc, 22040);
  assert.strictEqual(r.total, 189800);
});

t('임의계속 자격: 18개월 중 12개월 이상', function () {
  assert.strictEqual(C.continuedEligible(12), true);
  assert.strictEqual(C.continuedEligible(18), true);
  assert.strictEqual(C.continuedEligible(11), false);
});

t('신청기한: 최초 고지 납부기한 + 2개월', function () {
  var d = C.applyDeadline('2026-12-31');
  assert.strictEqual(C.fmtDate(d.firstDue), '2027년 2월 10일');
  assert.strictEqual(C.fmtDate(d.deadline), '2027년 4월 10일');
});

/* ---------- 지역가입자 ---------- */
t('지역 소득·재산 없음: 최저 20,160 + 2,640', function () {
  var r = C.localPremium({});
  assert.strictEqual(r.health, 20160);
  assert.strictEqual(r.ltc, 2640);
  assert.strictEqual(r.total, 22800);
  assert.strictEqual(r.bound, 'min');
});

t('지역 사업소득 3,000만원: 소득분 179,750', function () {
  var r = C.localPremium({ business: 30000000 });
  assert.strictEqual(r.incomeMonth, 2500000);
  assert.strictEqual(r.incomePart, 179750);
  assert.strictEqual(r.health, 179750);
  assert.strictEqual(r.total, 203360);
});

t('지역 근로·연금소득은 50%만 반영', function () {
  var r = C.localPremium({ wage: 40000000 });
  assert.strictEqual(r.incomeYear, 20000000);
  assert.strictEqual(r.incomePart, 119830);
});

t('지역 소득월액 28만원 이하는 최저보험료', function () {
  var r = C.localPremium({ business: 3360000 });
  assert.strictEqual(r.incomeMonth, 280000);
  assert.strictEqual(r.incomePart, 20160);
  assert.strictEqual(r.belowLowIncome, true);
});

t('지역 재산 3억·소득 없음: 144,090 + 18,930', function () {
  var r = C.localPremium({ property: 300000000 });
  assert.strictEqual(r.deducted, 200000000);
  assert.strictEqual(r.grade, 24);
  assert.strictEqual(r.score, 586);
  assert.strictEqual(r.propertyPart, 123930);
  assert.strictEqual(r.health, 144090);
  assert.strictEqual(r.ltc, 18930);
  assert.strictEqual(r.total, 163020);
});

t('지역 사업소득 3,000만 + 재산 3억: 343,580', function () {
  var r = C.localPremium({ business: 30000000, property: 300000000 });
  assert.strictEqual(r.health, 303680);
  assert.strictEqual(r.ltc, 39900);
  assert.strictEqual(r.total, 343580);
});

t('지역 전월세 보증금 1억·월세 50만은 재산 3,600만으로 평가', function () {
  var r = C.localPremium({ deposit: 100000000, rent: 500000 });
  assert.strictEqual(r.jeonse, 36000000);
  assert.strictEqual(r.deducted, 0);
  assert.strictEqual(r.propertyPart, 0);
  assert.strictEqual(r.health, 20160);
});

t('지역 보험료 상한 4,591,740원', function () {
  var r = C.localPremium({ business: 10000000000 });
  assert.strictEqual(r.health, 4591740);
  assert.strictEqual(r.bound, 'max');
});

t('지역 농어촌 경감 22%', function () {
  var r = C.localPremium({ business: 30000000, rural: true });
  assert.strictEqual(r.ruralCut, 39540);
  assert.strictEqual(r.health, 140210);
});

/* ---------- 퇴직 후 비교 ---------- */
t('퇴직 후 비교: 임의계속이 유리', function () {
  var r = C.compareAfterRetirement({
    avgPay: 3000000, business: 30000000, property: 300000000, months18: 18
  });
  assert.strictEqual(r.continued.total, 122020);
  assert.strictEqual(r.local.total, 343580);
  assert.strictEqual(r.diffMonth, 221560);
  assert.strictEqual(r.saveTotal, 7976160);
  assert.strictEqual(r.better, 'continued');
});

t('퇴직 후 비교: 자격 미달이면 임의계속 사용 불가', function () {
  var r = C.compareAfterRetirement({ avgPay: 3000000, months18: 6 });
  assert.strictEqual(r.eligible, false);
  assert.strictEqual(r.continuedUsable, false);
  assert.strictEqual(r.diffMonth, 0);
});

/* ---------- 국민연금 ---------- */
t('국민연금 보험료율 2026~2033', function () {
  assert.strictEqual(C.npRate(2025), 0.09);
  assert.strictEqual(C.npRate(2026), 0.095);
  assert.strictEqual(C.npRate(2027), 0.1);
  assert.strictEqual(C.npRate(2032), 0.125);
  assert.strictEqual(C.npRate(2033), 0.13);
  assert.strictEqual(C.npRate(2040), 0.13);
});

t('국민연금 월 보험료: 300만원 × 9.5%', function () {
  assert.strictEqual(C.npMonthly(3000000, 2026), 285000);
  assert.strictEqual(C.npMonthly(3000000, 2027), 300000);
});

t('기준소득월액 상·하한 적용', function () {
  assert.strictEqual(C.npMonthly(100000, 2026), 38950);   // 41만원 × 9.5%
  assert.strictEqual(C.npMonthly(10000000, 2026), 626050); // 659만원 × 9.5%
});

t('임의계속 60개월 총 납부액(요율 인상 반영)', function () {
  var r = C.npTotal(2026, 60, 3000000);
  assert.strictEqual(r.total, 18900000);
  assert.strictEqual(r.byYear.length, 5);
  assert.strictEqual(r.byYear[0].year, 2026);
  assert.strictEqual(r.byYear[0].monthly, 285000);
  assert.strictEqual(r.byYear[4].year, 2030);
});

t('연금 지급률: 10년 50%, 20년 100%, 20년 초과 5%', function () {
  assert.strictEqual(C.pensionRate(60), 0);
  assert.strictEqual(C.pensionRate(120), 0.5);
  assert.strictEqual(C.pensionRate(240), 1);
  assert.strictEqual(C.pensionRate(480), 1);
});

t('예상 연금월액: B 420만원 20년 794,800원', function () {
  assert.strictEqual(C.pensionMonthly(4200000, 240), 794800);
});

t('예상 연금월액: B 420만원 40년 1,589,600원', function () {
  assert.strictEqual(C.pensionMonthly(4200000, 480), 1589600);
});

t('예상 연금월액: B 41만원 10년 193,680원', function () {
  assert.strictEqual(C.pensionMonthly(410000, 120), 193680);
});

t('10년 미만은 노령연금 0원', function () {
  assert.strictEqual(C.pensionMonthly(3000000, 119), 0);
});

t('추가 60개월의 연금 증가액', function () {
  var g = C.pensionGain(3000000, 120, 60);
  assert.strictEqual(g.before, 332900);
  assert.strictEqual(g.after, 499350);
  assert.strictEqual(g.gain, 166450);
  assert.strictEqual(g.qualifiedAfter, true);
});

t('임의계속가입: 소득 없으면 중위수 101.3만원', function () {
  var r = C.npContinued({ noIncome: true, base: 0, months: 60, priorMonths: 120 });
  assert.strictEqual(r.base, 1013000);
  assert.strictEqual(r.monthly, 96230);
  assert.strictEqual(r.total, 6381720);
  assert.strictEqual(r.gain.gain, 113050);
});

t('임의계속가입: 60개월·시작연도 제한', function () {
  var r = C.npContinued({ base: 3000000, months: 72, startYear: 2035 });
  assert.strictEqual(r.months, 60);
  assert.strictEqual(r.startYear, 2032);
});

t('추납: 12개월·월 303,380원(임의가입 상한)', function () {
  var r = C.npBackPay({ base: 4000000, months: 12, priorMonths: 120 });
  assert.strictEqual(r.capBase, 3193511);
  assert.strictEqual(r.monthly, 303380);
  assert.strictEqual(r.total, 3640560);
  assert.strictEqual(r.perInstallment, 60680);
  assert.strictEqual(r.cappedByA, true);
});

t('추납: 119개월 상한', function () {
  var r = C.npBackPay({ base: 2000000, months: 200 });
  assert.strictEqual(r.months, 119);
});

t('추납: 사업장가입자는 A값 상한 없음', function () {
  var r = C.npBackPay({ base: 4000000, months: 1, voluntary: false });
  assert.strictEqual(r.monthly, 380000);
  assert.strictEqual(r.cappedByA, false);
});
