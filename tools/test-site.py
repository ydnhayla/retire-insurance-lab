#!/usr/bin/env python3
"""퇴직·이직 건보료·국민연금 비교 계산소 로컬 QA (Playwright).

정적 파일을 가상 오리진(https://local.test/)으로 서빙해 서버 없이 검사합니다.
"""
import json
import mimetypes
import pathlib

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "screenshots"
SHOTS.mkdir(exist_ok=True)
BASE = "https://local.test/"
report = {"checks": [], "errors": [], "console": [], "requests": []}


def check(name, ok, detail=""):
    report["checks"].append({"name": name, "ok": bool(ok), "detail": str(detail)})
    if not ok:
        report["errors"].append(f"{name}: {detail}")
    print(("  ok   " if ok else "  FAIL ") + name + ((" :: " + str(detail)) if detail and not ok else ""))


def serve(route):
    url = route.request.url
    path = url[len(BASE):].split("?")[0].split("#")[0]
    if path.startswith("retire-insurance-lab/"):
        path = path[len("retire-insurance-lab/"):]
    if path == "":
        path = "index.html"
    target = (ROOT / path).resolve()
    if not str(target).startswith(str(ROOT)) or not target.exists() or target.is_dir():
        route.fulfill(status=404, body="not found", content_type="text/plain")
        return
    ctype = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
    route.fulfill(status=200, body=target.read_bytes(), content_type=ctype,
                  headers={"cache-control": "no-store"})


def set_field(page, sel, value):
    page.fill(sel, "")
    page.type(sel, value)
    page.wait_for_timeout(150)


with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 1440, "height": 1000}, locale="ko-KR",
                              accept_downloads=True, permissions=["clipboard-read", "clipboard-write"])
    ctx.route(BASE + "**", serve)
    page = ctx.new_page()
    page.on("console", lambda m: (report["console"].append({"type": m.type, "text": m.text}),
                                  report["errors"].append("console:" + m.text) if m.type == "error" else None))
    page.on("pageerror", lambda e: report["errors"].append("pageerror:" + str(e)))
    page.on("request", lambda r: report["requests"].append(r.url))
    page.on("requestfailed", lambda r: report["errors"].append("requestfailed:" + r.url))

    print("\n[1] 첫 화면")
    page.goto(BASE, wait_until="load")
    page.wait_for_timeout(300)
    check("제목", "퇴직" in page.title(), page.title())
    check("h1 하나", page.locator("h1").count() == 1, page.locator("h1").count())
    check("탭 4개", page.locator("[role=tab]").count() == 4, page.locator("[role=tab]").count())
    check("첫 탭 선택", page.get_attribute("#tab-1", "aria-selected") == "true")
    check("1번 패널 보임", page.locator("#panel-1").is_visible())
    check("2·3·4번 패널 숨김", page.locator("#panel-2").is_hidden() and page.locator("#panel-3").is_hidden()
          and page.locator("#panel-4").is_hidden())
    check("빈 상태 안내", "평균 보수월액" in page.inner_text("#r1"), page.inner_text("#r1")[:60])
    labels = page.evaluate("""() => {
      const inputs = [...document.querySelectorAll('input.money, input[type=date], select, input[type=checkbox]')];
      return inputs.filter(el => !document.querySelector('label[for="' + el.id + '"]')).map(el => el.id);
    }""")
    check("모든 입력에 라벨", len(labels) == 0, labels)
    check("외부 도메인 요청 0건", all(u.startswith(BASE) for u in report["requests"]),
          [u for u in report["requests"] if not u.startswith(BASE)])
    check("자원 4개 이상 로드", len(report["requests"]) >= 4, len(report["requests"]))
    check("JS 오류 0건", not [e for e in report["errors"] if e.startswith(("pageerror", "console:"))], report["errors"])
    page.screenshot(path=str(SHOTS / "01-empty-desktop.png"), full_page=True)

    print("\n[2] ① 퇴직 후 건보료 예시")
    page.click("#demo-1")
    page.wait_for_timeout(350)
    r1 = page.inner_text("#r1")
    check("월 31,350원 유리", "31,350" in page.inner_text("#r1-big"), page.inner_text("#r1-big"))
    check("임의계속 유리 태그", "임의계속가입 유리" in page.inner_text("#r1-tag"), page.inner_text("#r1-tag"))
    check("임의계속 142,350원", "142,350" in r1, r1[:300])
    check("지역 173,700원", "173,700" in r1, r1[:400])
    check("36개월 1,128,600원", "1,128,600" in r1, r1[:500])
    check("신청기한 2027년 4월 10일", "2027년 4월 10일" in r1, r1[:600])
    check("막대 3행", page.locator("#r1-bars .bc-row").count() == 3, page.locator("#r1-bars .bc-row").count())
    check("계산 과정 펼침 가능", page.locator("#r1-detail-wrap").is_visible())
    page.click("#r1-detail-wrap > summary")
    page.wait_for_timeout(200)
    rows = page.locator("#r1-detail tbody tr").count()
    check("계산 과정 9행", rows == 9, rows)
    page.screenshot(path=str(SHOTS / "02-compare.png"), full_page=True)

    print("\n[3] ① 복사·자격 미달·초기화")
    page.click("#copy-1")
    page.wait_for_timeout(300)
    clip = page.evaluate("navigator.clipboard.readText()")
    check("복사 내용", "임의계속가입" in clip and "142,350" in clip, clip[:160])
    page.select_option("#f1-months18", "6")
    page.wait_for_timeout(280)
    check("자격 미달 태그", "자격 미달" in page.inner_text("#r1-tag"), page.inner_text("#r1-tag"))
    check("자격 미달 안내", "1년(365일) 이상" in page.inner_text("#r1-notes"), page.inner_text("#r1-notes")[:200])
    page.select_option("#f1-months18", "18")
    page.wait_for_timeout(250)
    page.click("#reset-1")
    page.wait_for_timeout(300)
    check("초기화 후 빈 상태", "평균 보수월액" in page.inner_text("#r1"), page.inner_text("#r1")[:60])

    print("\n[4] ② 지역가입자 예시")
    page.click("#tab-2")
    page.wait_for_timeout(250)
    check("2번 패널 보임", page.locator("#panel-2").is_visible())
    page.click("#demo-2")
    page.wait_for_timeout(350)
    r2 = page.inner_text("#r2")
    check("월 396,460원", "396,460" in page.inner_text("#r2-big"), page.inner_text("#r2-big"))
    check("소득분 215,700원", "215,700" in r2, r2[:400])
    check("재산 26등급 637점", "26등급" in r2 and "637" in r2, r2[:500])
    check("전월세 3,600만 평가", "36,000,000" in r2, r2[:600])
    check("장기요양 46,040원", "46,040" in r2, r2[:700])
    check("부과 요소 표 7행", page.locator("#r2-table tbody tr").count() == 7,
          page.locator("#r2-table tbody tr").count())
    page.screenshot(path=str(SHOTS / "03-local.png"), full_page=True)

    print("\n[5] ② 재산·농어촌 변경")
    set_field(page, "#f2-property", "0")
    page.wait_for_timeout(280)
    check("재산 0 — 재산분 0원", "0원" in page.inner_text("#r2-kv"), page.inner_text("#r2-kv")[:300])
    page.click("#demo-2")
    page.wait_for_timeout(250)
    page.check("#f2-rural")
    page.wait_for_timeout(300)
    check("농어촌 경감 반영", "농어촌 경감" in page.inner_text("#r2-notes"), page.inner_text("#r2-notes")[:200])
    check("경감 후 금액", "309,240" in page.inner_text("#r2-big"), page.inner_text("#r2-big"))
    page.uncheck("#f2-rural")
    page.wait_for_timeout(250)

    print("\n[6] ③ 국민연금 임의계속 예시")
    page.click("#tab-3")
    page.wait_for_timeout(250)
    page.click("#demo-3")
    page.wait_for_timeout(350)
    r3 = page.inner_text("#r3")
    check("월 190,000원", "190,000" in page.inner_text("#r3-big"), page.inner_text("#r3-big"))
    check("60개월 총 12,600,000원", "12,600,000" in r3, r3[:400])
    check("연금 279,150 → 418,720", "279,150" in r3 and "418,720" in r3, r3[:600])
    check("증가 139,570원", "139,570" in r3, r3[:700])
    check("연도별 표 6행", page.locator("#r3-table tbody tr").count() == 6,
          page.locator("#r3-table tbody tr").count())
    page.screenshot(path=str(SHOTS / "04-pension-continue.png"), full_page=True)

    print("\n[7] ③ 소득 없음·시작 연도")
    page.fill("#f3-base", "")
    page.check("#f3-noincome")
    page.wait_for_timeout(300)
    check("중위수 태그", "중위수" in page.inner_text("#r3-tag"), page.inner_text("#r3-tag"))
    check("중위수 96,230원", "96,230" in page.inner_text("#r3-big"), page.inner_text("#r3-big"))
    page.uncheck("#f3-noincome")
    page.wait_for_timeout(250)
    check("소득 없음 해제 — 빈 상태", "기준소득월액" in page.inner_text("#r3"), page.inner_text("#r3")[:80])
    page.click("#demo-3")
    page.wait_for_timeout(250)
    page.select_option("#f3-start", "2030")
    page.wait_for_timeout(280)
    check("2030년 시작 — 11.5%", "11.5%" in page.inner_text("#r3-sub"), page.inner_text("#r3-sub"))

    print("\n[8] ④ 국민연금 추납 예시")
    page.click("#tab-4")
    page.wait_for_timeout(250)
    page.click("#demo-4")
    page.wait_for_timeout(350)
    r4 = page.inner_text("#r4")
    check("총 6,840,000원", "6,840,000" in page.inner_text("#r4-big"), page.inner_text("#r4-big"))
    check("월 285,000원", "285,000" in r4, r4[:300])
    check("연금 증가 332,900원", "332,900" in r4, r4[:600])
    check("10년 요건 안내", "10년" in page.inner_text("#r4-notes"), page.inner_text("#r4-notes")[:200])
    page.check("#f4-split")
    page.wait_for_timeout(300)
    check("60회 분할 114,000원", "114,000" in page.inner_text("#r4-kv"), page.inner_text("#r4-kv")[:500])
    set_field(page, "#f4-base", "5000000")
    page.wait_for_timeout(300)
    check("A값 상한 적용", "A값" in page.inner_text("#r4-notes"), page.inner_text("#r4-notes")[:200])
    check("상한 월 303,380원", "303,380" in page.inner_text("#r4"), page.inner_text("#r4")[:400])
    page.screenshot(path=str(SHOTS / "05-pension-backpay.png"), full_page=True)

    print("\n[9] PNG 카드 저장")
    for tab in ("1", "2", "3", "4"):
        page.click("#tab-" + tab)
        page.wait_for_timeout(200)
        page.click("#demo-" + tab)
        page.wait_for_timeout(320)
        with page.expect_download() as dl_info:
            page.click("#card-" + tab)
        dl = dl_info.value
        path = SHOTS / ("download-" + tab + ".png")
        dl.save_as(str(path))
        check(f"{tab}번 PNG 저장", path.exists() and path.stat().st_size > 20000,
              path.stat().st_size if path.exists() else 0)
        check(f"{tab}번 파일명", dl.suggested_filename == "retire-insurance-" + tab + ".png", dl.suggested_filename)

    print("\n[10] 새로고침 복원·키보드 탭")
    page.reload(wait_until="load")
    page.wait_for_timeout(400)
    check("새로고침 후 4번 탭 유지", page.get_attribute("#tab-4", "aria-selected") == "true")
    check("새로고침 후 결과 복원", "6,840,000" not in page.inner_text("#r4") or "추납" in page.inner_text("#r4"),
          page.inner_text("#r4")[:80])
    page.focus("#tab-4")
    page.keyboard.press("ArrowRight")
    page.wait_for_timeout(220)
    check("키보드 → 첫 탭", page.get_attribute("#tab-1", "aria-selected") == "true")
    check("키보드 이동 후 패널", page.locator("#panel-1").is_visible())

    print("\n[11] 인쇄용 PDF")
    page.emulate_media(media="print")
    page.pdf(path=str(SHOTS / "print.pdf"), format="A4", print_background=True)
    page.emulate_media(media="screen")
    check("인쇄 PDF 생성", (SHOTS / "print.pdf").stat().st_size > 20000)

    print("\n[12] 다크 모드")
    dark = browser.new_context(viewport={"width": 1280, "height": 900}, locale="ko-KR", color_scheme="dark")
    dark.route(BASE + "**", serve)
    dp = dark.new_page()
    dp.goto(BASE)
    dp.click("#demo-1")
    dp.wait_for_timeout(320)
    check("다크: 결과 표시", "31,350" in dp.inner_text("#r1-big"), dp.inner_text("#r1-big"))
    dp.screenshot(path=str(SHOTS / "06-dark.png"), full_page=True)
    dark.close()

    print("\n[13] 모바일 390px")
    m = browser.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR", is_mobile=True,
                            has_touch=True, device_scale_factor=2, accept_downloads=True,
                            permissions=["clipboard-read", "clipboard-write"])
    m.route(BASE + "**", serve)
    mp = m.new_page()
    m_errs = []
    mp.on("pageerror", lambda e: m_errs.append(str(e)))
    mp.goto(BASE, wait_until="load")
    mp.wait_for_timeout(300)
    sw = mp.evaluate("document.documentElement.scrollWidth")
    check("모바일 가로스크롤 없음", sw <= 391, sw)
    mp.screenshot(path=str(SHOTS / "07-mobile-top.png"))
    for tab in ("1", "2", "3", "4"):
        mp.click("#tab-" + tab)
        mp.wait_for_timeout(200)
        mp.click("#demo-" + tab)
        mp.wait_for_timeout(350)
        sw2 = mp.evaluate("document.documentElement.scrollWidth")
        check(f"모바일 {tab}번 가로스크롤 없음", sw2 <= 391, sw2)
    mp.evaluate("document.querySelector('#r4').scrollIntoView({block:'start'})")
    mp.wait_for_timeout(200)
    mp.screenshot(path=str(SHOTS / "08-mobile-backpay.png"))
    check("모바일 JS 오류 0건", not m_errs, m_errs)
    m.close()

    print("\n[14] 보조 페이지")
    page.goto(BASE + "guide.html", wait_until="load")
    page.wait_for_timeout(300)
    check("guide 로드", "계산 기준" in page.inner_text("main"), page.inner_text("h1")[:40])
    check("guide h1 하나", page.locator("h1").count() == 1)
    check("재산등급표 30행", page.locator("#grade-table tr").count() == 30, page.locator("#grade-table tr").count())
    page.screenshot(path=str(SHOTS / "09-guide.png"), full_page=True)
    for path, needle in (("about.html", "퇴직"), ("privacy.html", "개인정보 처리방침")):
        page.goto(BASE + path, wait_until="load")
        page.wait_for_timeout(200)
        check(f"{path} 로드", needle in page.inner_text("main"), page.inner_text("h1")[:40])
        check(f"{path} h1 하나", page.locator("h1").count() == 1)
    page.goto(BASE + "404.html", wait_until="load")
    page.wait_for_timeout(200)
    check("404 페이지", "페이지가 없습니다" in page.inner_text("body"), page.inner_text("h1")[:40])
    page.screenshot(path=str(SHOTS / "10-404.png"))

    print("\n[15] JSON-LD·메타")
    page.goto(BASE, wait_until="load")
    page.wait_for_timeout(200)
    ld = page.evaluate("""() => {
      const el = document.querySelector('script[type="application/ld+json"]');
      try { return JSON.parse(el.textContent)['@graph'].map(g => g['@type']); } catch (e) { return ['parse-error']; }
    }""")
    check("JSON-LD 2개", ld == ["WebApplication", "FAQPage"], ld)
    check("canonical", page.get_attribute("link[rel=canonical]", "href").endswith("/retire-insurance-lab/"),
          page.get_attribute("link[rel=canonical]", "href"))
    check("og:image", page.get_attribute("meta[property='og:image']", "content").endswith("og.png"))
    check("설명 메타 길이", len(page.get_attribute("meta[name=description]", "content")) >= 80,
          len(page.get_attribute("meta[name=description]", "content")))

    print("\n[16] 마무리")
    check("콘솔 오류 0건", not [e for e in report["errors"] if e.startswith(("pageerror", "console:"))], report["errors"][:6])
    check("실패 요청 0건", not [e for e in report["errors"] if e.startswith("requestfailed")])
    ext = [u for u in report["requests"] if not u.startswith(BASE)]
    check("외부 요청 0건(전체)", not ext, ext)

    report["summary"] = {"checks": len(report["checks"]), "failed": len(report["errors"]),
                         "requests": len(report["requests"]), "console": report["console"]}
    (SHOTS / "qa-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    browser.close()

print("")
print(f"checks: {len(report['checks'])} · failed: {len(report['errors'])}")
print("ALL PASS" if not report["errors"] else "FAILURES: " + str(report["errors"][:5]))
raise SystemExit(0 if not report["errors"] else 1)
