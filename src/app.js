'use strict';

(() => {
  const {
    MAX_SLIDES, validateSlide, readSaved, begin, recover, measure,
    checkpoint, advance, stateText, sum, csv
  } = TempoCore;
  const byId = id => document.getElementById(id);
  const time = () => performance.now();
  const storageKey = 'temposlide.session.v1';
  const eg = [
    {
      title: 'Pembukaan dan konteks',
      target: 35,
      script: 'Bayangkan kita akan menguji aplikasi perpustakaan kampus. Dua anggota tim bisa membaca skenario yang sama dan melakukan langkah yang berbeda.\n\nHari ini saya akan menjelaskan cara kami menyamakan langkah uji supaya hasilnya bisa dibandingkan.'
    },
    {
      title: 'Satu skenario uji',
      target: 50,
      script: 'Ambil contoh fitur peminjaman. Kami mengawali dari kondisi yang jelas: buku tersedia, akun sudah masuk, dan belum mencapai batas pinjam.\n\nSetelah peminjaman berhasil, status buku dan daftar pinjaman harus berubah. Kami mencatat keduanya agar hasil dapat diperiksa ulang.'
    },
    {
      title: 'Temuan dan penutup',
      target: 35,
      script: 'Dari latihan ini, kami menemukan bahwa kondisi awal sama pentingnya dengan langkah pengujian. Langkah tertulis saja masih bisa menghasilkan pengujian yang berbeda.\n\nSelanjutnya kami akan menambahkan skenario ketika buku sudah dipinjam.'
    }
  ];

  let slides = [];
  let run = null;
  let selected = 0;
  let editorIndex = null;
  let lastStorage = null;
  let storageBlocked = false;
  let saveAfter = 0;
  let lastReport = null;
  let reportUrl = '';

  function msg(text = '', kind = '') {
    const notice = byId('notice');
    notice.textContent = text;
    notice.dataset.kind = kind;
  }

  function warnStorage(text = '') {
    const note = byId('save-note');
    note.textContent = text;
    note.hidden = !text;
  }

  function persist(now = time()) {
    saveAfter = now + 1000;
    if (storageBlocked) return;
    try {
      const value = JSON.stringify({ version: 1, slides, run: run ? checkpoint(run, now) : null });
      if (localStorage.getItem(storageKey) !== lastStorage) {
        storageBlocked = true;
        warnStorage('Simpanan berubah di tab lain. Latihan ini masih bisa diteruskan dan diunduh, tetapi tidak akan menimpa simpanan tab lain.');
        return;
      }
      if (value !== lastStorage) localStorage.setItem(storageKey, value);
      lastStorage = value;
      warnStorage();
    } catch {
      warnStorage('Browser gagal menyimpan sesi. Halaman ini masih bisa dipakai. Unduh rekap sebelum menutupnya.');
    }
  }

  function duration(milliseconds) {
    const seconds = Math.floor(milliseconds / 1000);
    const minutes = Math.floor(seconds / 60);
    return String(minutes).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
  }

  function detail(milliseconds) {
    return new Intl.NumberFormat('id-ID', { minimumFractionDigits: 3, maximumFractionDigits: 3 })
      .format(milliseconds / 1000) + ' dtk';
  }

  function el(tag, value, className = '') {
    const node = document.createElement(tag);
    if (value !== undefined) node.textContent = value;
    if (className) node.className = className;
    return node;
  }

  function draftSelection(index) {
    selected = index;
    renderDraft();
    byId('plan-list').children[index].querySelector('.plan-item').focus();
  }

  function movePlan(index, offset) {
    const other = index + offset;
    if (run || other < 0 || other >= slides.length) return;
    [slides[index], slides[other]] = [slides[other], slides[index]];
    selected = other;
    persist();
    draftSelection(other);
    msg('Urutan slide diubah.');
  }

  function renderDraft() {
    const list = byId('plan-list');
    const nodes = slides.map((slide, index) => {
      const row = el('li');
      const button = el('button', undefined, 'plan-item');
      button.type = 'button';
      button.setAttribute('aria-current', String(index === selected));
      button.append(el('span', (index + 1) + '. ' + slide.title), el('span', duration(slide.target * 1000)));
      button.addEventListener('click', () => draftSelection(index));
      const controls = el('div', undefined, 'move');
      for (const [offset, symbol, name] of [[-1, '↑', 'Naikkan'], [1, '↓', 'Turunkan']]) {
        const move = el('button', symbol);
        move.type = 'button';
        move.setAttribute('aria-label', name + ' slide ' + (index + 1));
        move.disabled = index + offset < 0 || index + offset >= slides.length;
        move.addEventListener('click', () => movePlan(index, offset));
        controls.append(move);
      }
      row.append(button, controls);
      return row;
    });
    list.replaceChildren(...nodes);
    const slide = slides[selected];
    byId('plan-empty').hidden = slides.length > 0;
    byId('plan-meta').textContent = slides.length > 0
      ? slides.length + ' slide · target ' + duration(sum(slides.map(s => s.target)) * 1000)
      : 'Belum ada slide';
    byId('add').disabled = slides.length === MAX_SLIDES;
    byId('edit').hidden = !slide;
    byId('start').disabled = !slide;
    byId('preview-target').textContent = slide ? 'Target ' + duration(slide.target * 1000) : '—';
    byId('preview-title').textContent = slide?.title || 'Belum ada naskah';
    byId('preview-script').textContent = slide ? slide.script || 'Slide ini tidak memiliki naskah.' :
      'Naskah slide yang dipilih akan tampil di sini.';
  }

  function openEditor(index = null) {
    if (run || (index === null && slides.length >= MAX_SLIDES)) return;
    editorIndex = index;
    const slide = slides[index];
    byId('editor-title').textContent = slide ? 'Ubah slide ' + (index + 1) : 'Tambah slide';
    byId('title').value = slide?.title ?? '';
    byId('seconds').value = slide?.target ?? 45;
    byId('script').value = slide?.script ?? '';
    byId('form-error').hidden = true;
    byId('delete').hidden = !slide;
    byId('editor').showModal();
    byId('title').focus();
  }

  let liveButtons = [];

  function drawLive(now = time()) {
    const list = byId('live-list');
    liveButtons = slides.map((slide, index) => {
      const item = el('li');
      const button = el('button', undefined, 'live-item');
      button.type = 'button';
      button.setAttribute('aria-current', index === run.index ? 'step' : 'false');
      button.append(el('span', (index + 1) + '. ' + slide.title), el('span', '00:00'));
      button.addEventListener('click', () => {
        act({ type: 'move', index });
        liveButtons[index].focus();
      });
      item.append(button);
      return button;
    });
    list.replaceChildren(...liveButtons.map(button => button.parentElement));
    const slide = slides[run.index];
    byId('run-meta').textContent = slides.length + ' slide · target ' +
      duration(sum(slides.map(s => s.target)) * 1000);
    byId('slide-position').textContent = 'Slide ' + (run.index + 1) + ' dari ' + slides.length;
    byId('stage-title').textContent = slide.title;
    byId('stage-script').textContent = slide.script || 'Slide ini tidak memiliki naskah.';
    byId('script-pane').scrollTop = 0;
    byId('timer-state').textContent = run.phase === 'running' ? 'Berjalan' : 'Dijeda';
    byId('toggle').textContent = run.phase === 'running' ? 'Jeda' : 'Lanjutkan';
    byId('previous').disabled = run.index === 0;
    byId('next').disabled = run.index === slides.length - 1;
    refresh(now);
  }

  function refresh(now) {
    const elapsed = measure(run, now);
    const actual = elapsed[run.index];
    const target = slides[run.index].target * 1000;
    byId('slide-clock').textContent = duration(actual);
    byId('total-clock').textContent = duration(sum(elapsed));
    const progress = byId('budget-progress');
    progress.max = target;
    progress.value = Math.min(actual, target);
    progress.parentElement.dataset.over = String(actual > target);
    const left = target - actual;
    byId('budget-label').textContent = actual > target
      ? 'Lewat target ' + duration(-left) + (left > -1000 ? ' (<1 dtk)' : '')
      : (left === 0 ? 'Tepat target ' : 'Target ') + duration(target) +
        (left === 0 ? '' : ' · sisa ' + duration(Math.ceil(left / 1000) * 1000));
    for (const [index, value] of elapsed.entries()) {
      liveButtons[index].lastElementChild.textContent = duration(value);
    }
  }

  function renderReport() {
    const report = checkpoint(run, time());
    const total = sum(report.spent);
    const target = sum(slides.map(s => s.target)) * 1000;
    const over = report.spent.filter((ms, i) => ms > slides[i].target * 1000).length;
    const unmeasured = report.spent.filter(ms => ms === 0).length;
    lastReport = report;
    byId('report-caption').textContent = over + ' slide lewat target · ' + unmeasured + ' slide belum punya waktu tercatat';
    byId('actual-total').textContent = 'Total aktif ' + detail(total);
    byId('target-total').textContent = 'Target sesi ' + duration(target);
    const rows = slides.map((slide, index) => {
      const actual = report.spent[index];
      const row = el('tr');
      if (actual > slide.target * 1000) row.className = 'over';
      const name = el('th', (index + 1) + '. ' + slide.title);
      name.scope = 'row';
      row.append(name, el('td', duration(slide.target * 1000)), el('td', detail(actual)),
                 el('td', stateText(actual, slide.target)));
      return row;
    });
    byId('report-rows').replaceChildren(...rows);
  }

  function show(now = time()) {
    byId('draft').hidden = !!run;
    byId('live').hidden = !run || run.phase === 'finished';
    byId('report').hidden = !run || run.phase !== 'finished';
    if (!run) renderDraft();
    else if (run.phase === 'finished') renderReport();
    else drawLive(now);
  }

  function launch() {
    if (!slides.length) return;
    if (run && !window.confirm('Mulai latihan baru dan ganti rekap yang sedang tampil?')) return;
    const now = time();
    run = begin(slides.length, now);
    lastReport = null;
    persist(now);
    show(now);
    msg();
    byId('toggle').focus();
  }

  function act(event, reason = '') {
    if (!run) return;
    const now = time();
    const after = advance(run, event, now);
    if (after === run) return;
    const changedSlide = run.index !== after.index;
    run = after;
    persist(now);
    if (changedSlide || run.phase === 'finished') {
      show(now);
    } else {
      byId('timer-state').textContent = run.phase === 'running' ? 'Berjalan' : 'Dijeda';
      byId('toggle').textContent = run.phase === 'running' ? 'Jeda' : 'Lanjutkan';
      refresh(now);
    }
    msg(reason);
    if (run.phase === 'finished') byId('download').focus();
  }

  byId('add').addEventListener('click', () => openEditor());
  byId('edit').addEventListener('click', () => openEditor(selected));
  byId('cancel').addEventListener('click', () => byId('editor').close());
  byId('slide-form').addEventListener('submit', event => {
    event.preventDefault();
    const error = byId('form-error');
    try {
      const slide = validateSlide({
        title: byId('title').value, target: byId('seconds').valueAsNumber, script: byId('script').value
      });
      if (editorIndex === null) {
        if (slides.length >= MAX_SLIDES) throw new Error('Jumlah slide sudah mencapai 24.');
        slides.push(slide);
        selected = slides.length - 1;
      } else {
        slides[editorIndex] = slide;
      }
      byId('editor').close();
      persist();
      renderDraft();
      msg('Slide disimpan.');
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
    }
  });

  byId('delete').addEventListener('click', () => {
    if (editorIndex === null || !window.confirm('Hapus slide yang sedang disunting?')) return;
    slides.splice(editorIndex, 1);
    selected = Math.max(0, Math.min(editorIndex, slides.length - 1));
    byId('editor').close();
    persist();
    renderDraft();
    msg('Slide dihapus.');
    byId(slides.length ? 'edit' : 'add').focus();
  });

  byId('demo').addEventListener('click', () => {
    if (run || (slides.length && !window.confirm('Ganti susunan slide dengan contoh fiktif?'))) return;
    slides = eg.map(slide => ({ ...slide }));
    selected = 0;
    persist();
    renderDraft();
    msg('Contoh fiktif dimuat.');
  });
  byId('start').addEventListener('click', launch);
  byId('repeat').addEventListener('click', launch);
  byId('toggle').addEventListener('click', () => {
    if (!run) return;
    act({ type: run.phase === 'running' ? 'pause' : 'resume' });
  });
  for (const [id, offset] of [['previous', -1], ['next', 1]]) {
    byId(id).addEventListener('click', () => {
      if (!run) return;
      act({ type: 'move', index: run.index + offset });
      if (byId(id).disabled) byId('toggle').focus();
    });
  }
  byId('finish').addEventListener('click', () => act({ type: 'finish' }));
  byId('edit-plan').addEventListener('click', () => {
    if (!window.confirm('Kembali mengedit naskah dan hapus rekap ini?')) return;
    run = null;
    lastReport = null;
    persist();
    show();
    msg('Naskah bisa diedit lagi.');
    byId('edit').focus();
  });

  byId('download').addEventListener('click', () => {
    if (!lastReport) return;
    try {
      if (reportUrl) URL.revokeObjectURL(reportUrl);
      reportUrl = URL.createObjectURL(new Blob(['\uFEFF', csv(slides, lastReport)], { type: 'text/csv;charset=utf-8' }));
      const a = el('a');
      a.href = reportUrl;
      a.download = 'temposlide-rekap.csv';
      a.click();
      msg('CSV rekap siap diunduh.');
    } catch {
      msg('CSV gagal dibuat. Coba unduh ulang.', 'warning');
    }
  });

  function pauseOnHide() {
    if (run?.phase === 'running') {
      act({ type: 'pause' }, 'Latihan dijeda ketika halaman disembunyikan. Klik Lanjutkan saat siap.');
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') pauseOnHide();
  });
  window.addEventListener('pagehide', pauseOnHide);
  window.setInterval(() => {
    if (run?.phase !== 'running') return;
    const now = time();
    if (document.visibilityState === 'hidden') {
      pauseOnHide();
      return;
    }
    refresh(now);
    if (now >= saveAfter) persist(now);
  }, 125);

  try {
    lastStorage = localStorage.getItem(storageKey);
    if (lastStorage) {
      const restored = readSaved(JSON.parse(lastStorage));
      slides = restored.slides;
      if (restored.run) {
        run = recover(restored.run, time());
        if (run.phase === 'paused') msg('Latihan dipulihkan dalam keadaan dijeda. Klik Lanjutkan saat siap.');
      }
    }
  } catch {
    msg('Simpanan browser tidak dapat dibaca. Buat slide atau muat contoh untuk memulai.', 'warning');
  }
  show();
})();
