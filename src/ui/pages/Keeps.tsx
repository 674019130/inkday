import { useLayoutEffect, useRef, useState } from 'react';
import type { Keep, St } from '../../core/model';
import { S, L, emit, useApp } from '../../app/store';
import { go, plainOf, setFocus } from '../../app/actions';
import { addKeep, editKeep, keepId, nudgeKeep, removeKeep, setKeepSt, todayTouch } from '../../app/keeps';
import { slotOf, threadOf, tracesOf, windowStart, WINDOW, type Thread } from '../../core/keeps';
import { fmtMonthDay } from '../../core/dates';
import { Box, cx, Icon, vars } from '../bits';
import { pop } from '../cheer';
import { $, afterPaint, growIn, leaveTask, reduced, restart, shake } from '../fx';
import { Head } from './Today';

/* A finished row lingers long enough for its tick to land before it slides into the shelf. */
const settling = new Set<Keep>();
const SETTLE_MS = 720;

const rowOf = (k: Keep) => $(`#page [data-id="${keepId(k)}"]`);

function toggle(k: Keep, alt: boolean) {
  const st: St = alt ? (k.st === 1 ? 0 : 1) : k.st === 2 ? 0 : 2;
  const id = keepId(k);
  if (st === 2) {
    if (reduced()) { setKeepSt(k, 2); return; }
    settling.add(k);
    setKeepSt(k, 2);
    afterPaint(() => pop(rowOf(k)?.querySelector('.box')));
    setTimeout(() => {
      if (!settling.delete(k)) return;
      if (k.st === 2) leaveTask(id, emit);
      else emit();
    }, SETTLE_MS);
    return;
  }
  if (k.st === 2) {
    setKeepSt(k, st, () => leaveTask(id, emit));
    afterPaint(() => growIn(id));
    return;
  }
  setKeepSt(k, st);
}

function Strand({ k, th, today }: { k: Keep; th: Thread; today: string }) {
  const from = windowStart(today);
  const a = Math.max(0, slotOf(th.start, today));
  const b = Math.min(WINDOW - 1, slotOf(th.end, today));
  const lang = S.settings.lang;
  const touchedToday = th.last === today;
  const open = (date: string, id?: string) => {
    go('today', { day: date });
    if (id) afterPaint(() => { setFocus(id); restart($(`#page [data-id="${id}"]`), 'flash', 1400); });
  };
  return (
    <div className={cx('kp-strand', th.stale && 'stale')} style={vars({ '--n': WINDOW })} aria-hidden={th.traces.length ? undefined : true}>
      <i className={cx('kp-line', th.start < from && 'from-past')} style={{ gridColumn: `${a + 1} / ${b + 2}` }} />
      {th.start >= from && <i className="kp-knot" style={{ gridColumn: a + 1 }} />}
      {th.traces.filter(t => t.date >= from).map(t => {
        const i = slotOf(t.date, today);
        const what = t.kind === 'note' ? t.text.slice(0, 48) : plainOf(t.text);
        return (
          <button key={t.date} type="button" className={cx('kp-dot', t.kind, (t.date < th.start || t.date > th.end) && 'echo')}
            style={vars({ gridColumn: String(i + 1), '--j': i })}
            data-tip={`${fmtMonthDay(t.date, lang)} · ${what}`}
            aria-label={`${fmtMonthDay(t.date, lang)} · ${what}`}
            onClick={() => open(t.date, t.id)} />
        );
      })}
      {k.st === 2
        ? <i className="kp-end" style={{ gridColumn: b + 1 }} />
        : <i className={cx('kp-now', touchedToday && 'tied')} style={{ gridColumn: WINDOW }}
            data-tip={th.stale ? L(`${th.quiet} 天没碰它了`, `Untouched for ${th.quiet} days`) : touchedToday ? L('今天碰过了', 'Touched today') : L('今天', 'Today')} />}
    </div>
  );
}

function Row({ k, th, today, i }: { k: Keep; th: Thread; today: string; i: number }) {
  const [editing, setEditing] = useState(false);
  const there = k.st !== 2 && todayTouch(k);
  const nudge = (e: React.MouseEvent) => {
    if (there) { const id = there.id; go('today', { day: S.today }); afterPaint(() => { setFocus(id); restart($(`#page [data-id="${id}"]`), 'flash', 1400); }); return; }
    nudgeKeep(k);
    afterPaint(() => restart(rowOf(k)?.querySelector('.kp-now'), 'pop', 700));
    restart(e.currentTarget, 'pop', 500);
  };
  const save = (el: HTMLInputElement) => {
    if (editKeep(k, el.value)) setEditing(false);
    else { shake(el); el.select(); }
  };
  return (
    <li className={cx('kp', `st-${k.st}`, th.stale && 'stale', editing && 'editing')} data-id={keepId(k)} style={vars({ '--i': i })}>
      <Box st={k.st} onToggle={alt => toggle(k, alt)} />
      <div className="kp-main">
        <div className="kp-top">
          {editing ? (
            <input className="kp-edit" autoFocus spellCheck={false} defaultValue={k.note ? `${k.name} · ${k.note}` : k.name}
              aria-label={L('改写', 'Edit')}
              onFocus={e => e.currentTarget.select()}
              onKeyDown={e => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === 'Enter') { e.preventDefault(); save(e.currentTarget); }
                if (e.key === 'Escape') { e.preventDefault(); setEditing(false); }
              }}
              onBlur={e => { if (!editKeep(k, e.currentTarget.value)) shake(rowOf(k)); setEditing(false); }} />
          ) : (
            <>
              <button type="button" className="kp-name" onClick={() => setEditing(true)} data-tip={L('点一下改写', 'Click to reword')}>{k.name}</button>
              {k.note && <span className="kp-note">{k.note}</span>}
            </>
          )}
          <span className="kp-side">
            <span className="kp-age num">{k.st === 2 ? L(`${th.age} 天`, `${th.age} d`) : L(`第 ${th.age} 天`, `Day ${th.age}`)}</span>
            <span className="kp-acts">
              {k.st !== 2 && (
                <button type="button" className={cx('kp-go', there && 'there')} onClick={nudge}
                  aria-label={there ? L('去今天看看', 'See it on today') : L('今天推进一点', 'Do a bit today')}
                  data-tip={there ? L('今天已经有它了，去看看', 'Already on today, take a look') : L('今天推进一点', 'Do a bit today')}>
                  <Icon n={there ? 'arrow-right' : 'add'} />
                </button>
              )}
              <button type="button" onClick={() => removeKeep(k, () => leaveTask(keepId(k), emit))} aria-label={L(`放下「${k.name}」`, `Let go of “${k.name}”`)} data-tip={L('放下', 'Let go')}>
                <Icon n="trash" />
              </button>
            </span>
          </span>
        </div>
        <Strand k={k} th={th} today={today} />
      </div>
    </li>
  );
}

function Adder({ empty }: { empty: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const add = () => {
    const el = ref.current;
    if (!el || !el.value.trim()) return;
    const k = addKeep(el.value);
    if (!k) { shake(el.closest('.kp-add')); return; }
    el.value = '';
    afterPaint(() => growIn(keepId(k)));
  };
  return (
    <li className="kp-add">
      <span className="box ghost" aria-hidden="true"><svg viewBox="0 0 20 20"><circle className="ring" cx="10" cy="10" r="9.25" /></svg></span>
      <input ref={ref} spellCheck={false} autoFocus={empty}
        aria-label={L('惦记一件事', 'Keep something in mind')}
        placeholder={empty ? L('有什么一天做不完、又放不下的事？', 'Something that takes longer than a day?') : L('心里还惦记着什么？', 'What else is on your mind?')}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Enter') { e.preventDefault(); add(); }
          if (e.key === 'Escape') { e.currentTarget.value = ''; e.currentTarget.blur(); }
        }} />
    </li>
  );
}

export function KeepsPage() {
  const { vault, today } = useApp();
  const keeps = (vault.keeps ?? []).filter(k => k.name);
  const rows = keeps.map(k => ({ k, th: threadOf(k, tracesOf(k, vault.days), today) }));
  const open = rows.filter(r => r.k.st !== 2 || settling.has(r.k));
  const done = rows.filter(r => r.k.st === 2 && !settling.has(r.k)).sort((x, y) => y.th.end.localeCompare(x.th.end));
  const shelf = useRef<HTMLDetailsElement>(null);
  useLayoutEffect(() => () => settling.clear(), []);
  return (
    <>
      <Head title={L('惦记', 'On my mind')} sub={open.length ? L(`${open.length} 件在心上`, `${open.length} on your mind`) : undefined} />
      <section className="kp-page" data-enter="">
        {!keeps.length && (
          <div className="kp-hello" aria-hidden="true">
            <div className="kp-strand" style={vars({ '--n': WINDOW })}>
              <i className="kp-line from-past" style={{ gridColumn: `1 / ${WINDOW + 1}` }} />
              <i className="kp-now" style={{ gridColumn: WINDOW }} />
            </div>
            <p>{L('一天做不完的事，放这儿慢慢来。', 'For things that take longer than a day.')}</p>
          </div>
        )}
        <ul className="kp-list">
          {open.map(({ k, th }, i) => <Row key={keepId(k)} k={k} th={th} today={today} i={i} />)}
          <Adder empty={!keeps.length} />
        </ul>
        {done.length > 0 && (
          <details className="kp-done" ref={shelf}>
            <summary><Icon n="check" />{L(`做到了 ${done.length}`, `Made it · ${done.length}`)}</summary>
            <ul className="kp-list">{done.map(({ k, th }, i) => <Row key={keepId(k)} k={k} th={th} today={today} i={i} />)}</ul>
          </details>
        )}
      </section>
    </>
  );
}
