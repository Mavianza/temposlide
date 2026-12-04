"""Alur pengguna TempoSlide pada Chromium offline dengan jam terkendali."""
import csv
from datetime import datetime, timedelta, timezone
from io import StringIO
import os
from pathlib import Path
import unittest

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ENTRY = Path(os.environ.get("TEMPOSLIDE_HTML", ROOT / "TempoSlide.html")).resolve()
SHOTS = os.environ.get("TEMPOSLIDE_SCREENSHOTS")
START = datetime(2026, 12, 5, tzinfo=timezone.utc)
STORAGE_KEY = "temposlide.session.v1"


class BrowserFlow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        playwright = sync_playwright().start()
        cls.addClassCleanup(playwright.stop)
        cls.browser = playwright.chromium.launch(
            executable_path=os.environ.get("TEMPOSLIDE_CHROMIUM") or None,
            args=["--no-sandbox"],
        )
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.ctx = self.browser.new_context(
            offline=True, accept_downloads=True, locale="id-ID",
            viewport={"width": 1366, "height": 768},
        )
        self.addCleanup(self.ctx.close)
        self.page = self.ctx.new_page()
        self.remote = []
        self.errors = []
        self.page.on("request", lambda req: self.remote.append(req.url)
                     if req.url.startswith(("http:", "https:")) else None)
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.page.clock.install(time=START)
        self.page.clock.pause_at(START + timedelta(seconds=20))
        self.page.goto(ENTRY.as_uri())

    def tearDown(self):
        self.assertEqual(self.remote, [])
        self.assertEqual(self.errors, [])

    def button(self, label):
        return self.page.get_by_role("button", name=label, exact=True)

    def shot(self, name):
        if SHOTS:
            self.page.screenshot(path=Path(SHOTS) / name, quality=66, full_page=True)

    def stored(self):
        return self.page.evaluate("(key) => JSON.parse(localStorage.getItem(key))", STORAGE_KEY)

    def read_csv(self):
        with self.page.expect_download() as event:
            self.button("Unduh CSV").click()
        self.assertEqual(event.value.suggested_filename, "temposlide-rekap.csv")
        content = event.value.path().read_bytes()
        return list(csv.reader(StringIO(content.decode("utf-8-sig"))))

    def test_demo_timing_backtracking_and_exact_csv(self):
        p = self.page
        expect(self.button("Mulai latihan")).to_be_disabled()
        self.shot("awal.jpg")
        self.button("Muat contoh fiktif").focus()
        p.keyboard.press("Enter")
        expect(p.locator("#plan-meta")).to_have_text("3 slide · target 02:00")
        self.button("Mulai latihan").click()
        p.clock.run_for(36750)
        expect(p.locator("#budget-label")).to_contain_text("Lewat target")
        self.shot("berjalan.jpg")
        self.button("Berikutnya").click()
        p.clock.run_for(1500)
        self.button("Jeda").click()
        self.assertEqual(self.stored()["run"]["spent"], [36750, 1500, 0])
        p.clock.run_for(30000)
        self.button("Sebelumnya").click()
        self.button("Lanjutkan").click()
        p.clock.run_for(800)
        self.button("Akhiri latihan").click()
        self.assertEqual(self.stored()["run"]["spent"], [37550, 1500, 0])
        expect(p.locator("#report-caption")).to_have_text("1 slide lewat target · 1 slide belum punya waktu tercatat")
        self.shot("rekap.jpg")
        self.assertEqual(self.read_csv()[1:], [
            ["1", "Pembukaan dan konteks", "35", "37550", "2550", "Lewat target"],
            ["2", "Satu skenario uji", "50", "1500", "-48500", "Di bawah target"],
            ["3", "Temuan dan penutup", "35", "0", "", "Belum tercatat"],
        ])

    def test_hidden_pause_restore_and_continue(self):
        p = self.page
        self.button("Muat contoh fiktif").click()
        self.button("Mulai latihan").click()
        p.clock.run_for(2000)
        p.evaluate("""() => {
            Object.defineProperty(document, 'visibilityState', {configurable:true, get: () => 'hidden'});
            document.dispatchEvent(new Event('visibilitychange'));
        }""")
        expect(self.button("Lanjutkan")).to_be_visible()
        expect(p.locator("#notice")).to_contain_text("halaman disembunyikan")
        p.clock.run_for(60000)
        expect(p.locator("#slide-clock")).to_have_text("00:02")
        self.assertEqual(self.stored()["run"]["spent"], [2000, 0, 0])
        p.reload()
        expect(self.button("Lanjutkan")).to_be_visible()
        expect(p.locator("#notice")).to_contain_text("dipulihkan dalam keadaan dijeda")
        p.clock.run_for(30000)
        self.button("Lanjutkan").click()
        p.clock.run_for(1000)
        self.button("Akhiri latihan").click()
        self.assertEqual(self.stored()["run"]["spent"], [3000, 0, 0])
        self.assertEqual(self.read_csv()[1][3], "3000")

    def test_editor_validation_reorder_and_mobile(self):
        p = self.page
        p.set_viewport_size({"width": 390, "height": 844})
        self.button("Tambah slide").click()
        p.locator("#seconds").fill("0")
        self.button("Simpan slide").click()
        expect(p.locator("#form-error")).to_contain_text("Judul wajib")
        p.locator("#title").fill("Pembuka")
        self.button("Simpan slide").click()
        expect(p.locator("#form-error")).to_contain_text("Target harus")
        self.shot("validasi.jpg")
        p.locator("#seconds").fill("18")
        p.locator("#script").fill("Ucapan pembuka.\n\nTunjukkan hasil.")
        self.button("Simpan slide").click()
        self.button("Tambah slide").click()
        p.locator("#title").fill("Kesimpulan")
        self.button("Simpan slide").click()
        self.button("Naikkan slide 2").click()
        self.assertEqual([item["title"] for item in self.stored()["slides"]], ["Kesimpulan", "Pembuka"])
        p.reload()
        expect(p.locator("#preview-title")).to_have_text("Kesimpulan")
        self.button("Ubah slide").click()
        p.once("dialog", lambda dialog: dialog.accept())
        self.button("Hapus slide").click()
        expect(p.locator("#preview-title")).to_have_text("Pembuka")
        self.button("Mulai latihan").click()
        p.clock.run_for(1250)
        for width in (390, 320):
            p.set_viewport_size({"width": width, "height": 844})
            self.assertLessEqual(p.evaluate("document.documentElement.scrollWidth"), width)
        p.set_viewport_size({"width": 390, "height": 844})
        self.shot("ponsel.jpg")

    def test_storage_write_failure_keeps_timing_and_csv_available(self):
        p = self.page
        self.button("Muat contoh fiktif").click()
        p.evaluate("""() => {
            Storage.prototype.setItem = () => {throw new DOMException('Penuh', 'QuotaExceededError');};
        }""")
        self.button("Mulai latihan").click()
        expect(p.locator("#save-note")).to_contain_text("Browser gagal menyimpan sesi")
        p.clock.run_for(4000)
        self.button("Akhiri latihan").click()
        self.assertEqual(self.read_csv()[1][3], "4000")
        self.assertIsNone(self.stored()["run"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
