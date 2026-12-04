declare const module: { exports: unknown } | undefined;

const TempoCore = (() => {
  const MAX_SLIDES = 24;
  const MAX_TARGET_SECONDS = 3600;
  const MAX_DURATION = Math.floor(Number.MAX_SAFE_INTEGER / MAX_SLIDES);

  type Slide = Readonly<{ title: string; target: number; script: string }>;
  type Checkpoint = Readonly<{
    phase: 'paused' | 'finished';
    index: number;
    spent: readonly number[];
  }>;
  type Run = Readonly<{
    phase: 'running' | Checkpoint['phase'];
    index: number;
    spent: readonly number[];
    anchor: number;
  }>;
  type Event = { type: 'pause' | 'resume' | 'finish' } | { type: 'move'; index: number };
  type Saved = { slides: Slide[]; run: Checkpoint | null };

  function record(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('Simpanan memiliki format yang tidak dikenal.');
    }
    return value as Record<string, unknown>;
  }

  function validateSlide(value: unknown): Slide {
    const { title, target, script } = record(value);
    if (typeof title !== 'string' || !title.trim() || title.trim().length > 75 || /[\u0000-\u001f]/.test(title)) {
      throw new Error('Judul wajib berisi 1–75 karakter pada satu baris.');
    }
    if (typeof target !== 'number' || !Number.isInteger(target) || target < 1 || target > MAX_TARGET_SECONDS) {
      throw new Error('Target harus bilangan bulat 1–3.600 detik.');
    }
    if (typeof script !== 'string' || script.length > 6000 || /\u0000/.test(script)) {
      throw new Error('Naskah harus berisi paling banyak 6.000 karakter.');
    }
    return { title: title.trim(), target, script: script.trim() };
  }

  function validateCheckpoint(value: unknown, count: number): Checkpoint {
    const { phase, index, spent } = record(value);
    if ((phase !== 'paused' && phase !== 'finished') ||
        typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= count ||
        !Array.isArray(spent) || spent.length !== count ||
        spent.some(t => !Number.isSafeInteger(t) || t < 0 || t > MAX_DURATION)) {
      throw new Error('Waktu latihan tersimpan tidak cocok dengan daftar slide.');
    }
    return { phase, index, spent: spent.slice() };
  }

  function readSaved(value: unknown): Saved {
    const { version, slides, run } = record(value);
    if (version !== 1 || !Array.isArray(slides) || slides.length > MAX_SLIDES) {
      throw new Error('Versi simpanan atau jumlah slide tidak sesuai.');
    }
    const validated = slides.map(validateSlide);
    return { slides: validated, run: run === null ? null : validateCheckpoint(run, validated.length) };
  }

  function stamp(raw: number): number {
    const now = Math.floor(raw);
    if (!Number.isSafeInteger(now) || now < 0 || now > MAX_DURATION) {
      throw new Error('Pembacaan jam latihan tidak valid.');
    }
    return now;
  }

  function begin(count: number, now: number): Run {
    if (!Number.isInteger(count) || count < 1 || count > MAX_SLIDES) {
      throw new Error('Untuk mulai, siapkan 1–24 slide.');
    }
    return { index: 0, phase: 'running', spent: Array<number>(count).fill(0), anchor: stamp(now) };
  }

  function recover(checkpoint: Checkpoint, now: number): Run {
    return { ...validateCheckpoint(checkpoint, checkpoint.spent.length), anchor: stamp(now) };
  }

  function measure(run: Run, raw: number): number[] {
    const result = run.spent.slice();
    if (run.phase === 'running') {
      result[run.index] += Math.max(0, stamp(raw) - run.anchor);
    }
    return result;
  }

  function checkpoint(run: Run, now: number): Checkpoint {
    return {
      phase: run.phase === 'finished' ? 'finished' : 'paused',
      index: run.index,
      spent: measure(run, now)
    };
  }

  function advance(run: Run, event: Event, raw: number): Run {
    if (run.phase === 'finished') return run;
    const now = Math.max(run.anchor, stamp(raw));
    if (event.type === 'resume') {
      return run.phase === 'paused' ? { ...run, phase: 'running', anchor: now } : run;
    }
    if (event.type === 'pause') {
      return run.phase === 'running' ? { ...checkpoint(run, now), anchor: now } : run;
    }
    if (event.type === 'finish') {
      return { ...checkpoint(run, now), phase: 'finished', anchor: now };
    }
    if (event.type === 'move' && Number.isInteger(event.index) &&
        event.index >= 0 && event.index < run.spent.length && event.index !== run.index) {
      return { ...run, index: event.index, spent: measure(run, now), anchor: now };
    }
    return run;
  }

  const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);

  function stateText(actual: number, target: number): string {
    if (actual === 0) return 'Belum tercatat';
    if (actual > target * 1000) return 'Lewat target';
    if (actual === target * 1000) return 'Tepat target';
    return 'Di bawah target';
  }

  function csvField(value: string): string {
    const safe = /^[\s\uFEFF]*[=+@-]/u.test(value) ? "'" + value : value;
    return /[",\n\r]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe;
  }

  function csv(slides: readonly Slide[], checkpoint: Checkpoint): string {
    const report = validateCheckpoint(checkpoint, slides.length);
    const rows = ['Slide,Judul,Target_detik,Aktual_ms,Selisih_ms,Status'];
    for (const [i, slide] of slides.entries()) {
      const actual = report.spent[i];
      rows.push([i + 1, csvField(slide.title), slide.target, actual,
        actual === 0 ? '' : actual - slide.target * 1000, stateText(actual, slide.target)].join(','));
    }
    return rows.join('\r\n') + '\r\n';
  }

  return Object.freeze({ MAX_SLIDES, validateSlide, readSaved, begin, recover, measure, checkpoint, advance, sum, stateText, csv });
})();

if (typeof module !== 'undefined') module.exports = TempoCore;
