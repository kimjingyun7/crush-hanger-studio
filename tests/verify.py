"""CRUSH 행거 스튜디오 동작 검증 (Playwright, 로컬 Chromium).

사용법:
    pip install playwright && playwright install chromium
    python3 tests/verify.py

정적 서버를 띄워 index.html 을 열고, 두 탭의 실제 흐름을 돌려 본 뒤
스크린샷을 browser/ 에 저장하고 콘솔 오류가 없는지 확인한다.
"""
import http.server, socketserver, threading, functools, json, os, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.environ.get("SHOT_DIR", os.path.join(ROOT, "browser"))
PORT = int(os.environ.get("PORT", "8899"))
PHOTO = os.environ.get("PHOTO", "")
os.makedirs(OUT, exist_ok=True)


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", PORT), functools.partial(Handler, directory=ROOT))
    httpd.daemon_threads = True
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def run():
    httpd = serve()
    base = f"http://127.0.0.1:{PORT}/index.html"
    errors, report = [], {}

    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox"])
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                            is_mobile=True, has_touch=True, accept_downloads=True, locale="ko-KR")
        pg = ctx.new_page()
        pg.on("console", lambda m: errors.append(f"{m.type}: {m.text}") if m.type == "error" else None)
        pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        pg.goto(base, wait_until="load")
        pg.wait_for_timeout(800)
        pg.screenshot(path=os.path.join(OUT, "crush-hanger-01-mobile-ai-empty.png"), full_page=True)

        # 매니페스트 아이콘 실물 검증
        report["manifest"] = pg.evaluate("""async () => {
          const j = await (await fetch('manifest.json')).json();
          const icons = [];
          for (const ic of j.icons) {
            const r = await fetch(ic.src); const blob = await r.blob();
            const bmp = await createImageBitmap(blob);
            icons.push(ic.src + ' ' + bmp.width + 'x' + bmp.height + ' ' + ic.purpose);
          }
          return {name: j.name, display: j.display, icons};
        }""")
        pg.wait_for_timeout(1200)
        report["serviceWorker"] = pg.evaluate("""async () => {
          const r = await navigator.serviceWorker.getRegistration();
          return r ? (r.active && r.active.state) : null;
        }""")

        # AI 탭 (가짜 응답으로 결과 화면까지)
        if PHOTO:
            with pg.expect_file_chooser() as fc:
                pg.click("#aiDrop")
            fc.value.set_files(PHOTO)
            pg.wait_for_timeout(600)
            pg.screenshot(path=os.path.join(OUT, "crush-hanger-02-mobile-ai-options.png"), full_page=True)
            pg.evaluate("() => window.Gemini.setKey('TEST_KEY')")
            pg.evaluate("""() => {
              window.Gemini.generate = async () => {
                const c = document.createElement('canvas'); c.width = 1600; c.height = 2000;
                const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0,0,1600,2000);
                x.fillStyle = '#889'; x.fillRect(500,500,600,1200);
                return await new Promise(r => c.toBlob(b => r({blob:b, url:URL.createObjectURL(b), model:'gemini-3.1-flash-image'}), 'image/png'));
              };
            }""")
            pg.click("#aiConvert")
            pg.wait_for_selector("#aiResult", state="visible", timeout=60000)
            pg.wait_for_timeout(600)
            pg.screenshot(path=os.path.join(OUT, "crush-hanger-03-mobile-ai-result.png"), full_page=True)

            # 누끼 탭 실제 동작
            pg.click("#tab-cut")
            with pg.expect_file_chooser() as fc:
                pg.click("#cutDrop")
            fc.value.set_files(PHOTO)
            t0 = time.time()
            pg.wait_for_selector("#cutTools", state="visible", timeout=300000)
            pg.wait_for_timeout(1000)
            report["cutoutSeconds"] = round(time.time() - t0, 1)
            pg.screenshot(path=os.path.join(OUT, "crush-hanger-04-mobile-cut-editor.png"), full_page=True)

            with pg.expect_download() as dl:
                pg.click("#cutSave")
            report["download"] = dl.value.suggested_filename
            dl.value.save_as(os.path.join(OUT, "crush-hanger-05-result.png"))

            pg.click("#cutCompare")
            pg.wait_for_timeout(800)
            pg.screenshot(path=os.path.join(OUT, "crush-hanger-06-mobile-compare.png"), full_page=False)
            pg.click("#compareClose")

        # 데스크톱 레이아웃
        dctx = b.new_context(viewport={"width": 1440, "height": 900}, locale="ko-KR")
        dpg = dctx.new_page()
        dpg.on("pageerror", lambda e: errors.append("desktop pageerror: " + str(e)))
        dpg.goto(base, wait_until="load")
        dpg.wait_for_timeout(700)
        dpg.screenshot(path=os.path.join(OUT, "crush-hanger-07-desktop.png"), full_page=True)
        report["desktopOverflow"] = dpg.evaluate("() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2")
        b.close()

    httpd.shutdown()
    report["consoleErrors"] = errors
    print(json.dumps(report, ensure_ascii=False, indent=1))
    return 0 if not errors else 1


if __name__ == "__main__":
    sys.exit(run())
