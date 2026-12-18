import { useRecords } from '../../app/records';
import { shelves } from '../../core/journalIndex';
import { states } from '../../core/records';
import { openRecords } from './Records';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { St, WorkKind } from '../../core/model';
import { formatShopLine, openShopGroups, placeItems, shopItems, tagLists, type ShopGroup } from '../../core/derive';
import { fmtShort } from '../../core/dates';
import { S, L, emit, useApp } from '../../app/store';
import { addPlace, addShopTask, addWork, go, removePlace, removeWork, setPlaceSt, setStatus, setWorkSt, toggleShopGroup } from '../../app/actions';
import { hue } from '../../core/files';
import { Box, cx, vars, Icon } from '../bits';
import { tagHue } from '../Tok';
import { Head } from './Today';

const KIND_NAME = (k: WorkKind) => ({ book: L('书影', 'Books & film'), film: L('影', 'Films'), music: L('歌', 'Music'), game: L('游戏', 'Games') })[k];
const ST_NAME = (k: WorkKind) => ({
  book: [L('想看', 'Want'), L('在看', 'In progress'), L('看过', 'Finished')],
  film: [L('想看', 'Want'), L('在看', 'Watching'), L('看过', 'Seen')],
  music: [L('想听', 'Want'), L('在听', 'Playing'), L('听过', 'Heard')],
  game: [L('想玩', 'Want'), L('在玩', 'Playing'), L('通关', 'Finished')],
})[k];

function Works({ works, observed }: ReturnType<typeof shelves>) {
  const kind: WorkKind = S.ui.workKind === 'film' ? 'book' : S.ui.workKind;
  const kinds: WorkKind[] = ['book', 'music', 'game'];
  const group = (k: WorkKind) => works.filter(w => w.kind === k || (k === 'book' && w.kind === 'film'));
  const items = group(kind);
  const status = (title: string, st: St, itemKind: WorkKind, manual: boolean) => {
    if (manual) return ST_NAME(itemKind)[st];
    const row = observed.get(title);
    if (!row) return ST_NAME(itemKind)[st];
    if (row.phase === 'later') return ST_NAME(itemKind)[0];
    const pair = states[row.phase]; return L(pair[0], pair[1]);
  };
  const stage = useRef<HTMLDivElement>(null);
  const seg = useRef<HTMLDivElement>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const pendingKind = useRef<WorkKind | null>(null);
  const [adding, setAdding] = useState(false);
  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => clearTimers, []);
  useLayoutEffect(() => {
    const sync = () => {
      const on = seg.current?.querySelector<HTMLElement>('.is-on'), th = seg.current?.querySelector<HTMLElement>('.thumb');
      if (!on || !th) return;
      th.style.setProperty('--tw', on.offsetWidth + 'px');
      th.style.translate = `${on.offsetLeft}px 0`;
    };
    sync();
    const host = seg.current;
    if (!host || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(sync);
    ro.observe(host);
    return () => ro.disconnect();
  });
  const setKind = (k: WorkKind) => {
    const active = pendingKind.current ?? kind;
    if (k === active) return;
    clearTimers();
    const el = stage.current;
    if (k === kind) {
      pendingKind.current = null;
      el?.classList.remove('w-out');
      return;
    }
    pendingKind.current = k;
    el?.classList.remove('w-in');
    el?.classList.add('w-out');
    timers.current.push(setTimeout(() => {
      pendingKind.current = null;
      S.ui.workKind = k;
      emit();
      const sEl = stage.current;
      if (sEl) {
        sEl.classList.remove('w-out');
        sEl.classList.add('w-in');
        timers.current.push(setTimeout(() => sEl.classList.remove('w-in'), 700));
      }
    }, 160));
  };
  const reading = items.find(w => w.st === 1 && observed.get(w.title)?.phase !== 'paused');
  const art = kind === 'book' || kind === 'game' ? (
    <div className="shelf">{items.slice(0, 7).map((b, i) => <span key={b.title} className={cx('cover', kind === 'game' && 'game')} style={vars({ '--h': hue(b.title), '--i': i })} data-tip={b.title}><cite>{b.title}</cite></span>)}</div>
  ) : (
    <div className="vinyl-wrap"><span className="vinyl"><i /></span></div>
  );
  return (
    <section className="l-works" data-enter="" id="l-works">
      <div className="l-h">
        <h2>{L('作品', 'Works')}</h2><span className="num">{works.length}</span>
        <div className="seg text" data-seg="work" ref={seg}>
          {kinds.map(k => <button key={k} type="button" aria-pressed={k === kind} className={cx(k === kind && 'is-on')} onClick={() => setKind(k)}>{KIND_NAME(k)}<span className="num">{group(k).length}</span></button>)}
          <i className="thumb" />
        </div>
      </div>
      <div className="w-stage" data-kind={kind} ref={stage}>
        {items.length ? art : <div className="shelf empty-shelf" />}
        {kind === 'book' && reading && <div className="reading"><span className="rd"><cite>{reading.title}</cite><small>{L('在看', 'In progress')}{reading.by ? ' / ' + reading.by : ''}</small></span></div>}
        <ul className="w-legend">
          {items.map(x => {
            const manual = S.vault.works.some(w => w.title === x.title);
            const rec = observed.get(x.title);
            const act = () => setWorkSt(x.title, ((x.st + 1) % 3) as St, x.kind);
            return (
              <li key={x.title} tabIndex={0} role="button" className={`st-${x.st}`} data-tip={L('点按切换状态', 'Click to cycle status')}
                onClick={e => { if (!(e.target as HTMLElement).closest('button')) act(); }}
                onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); act(); } }}>
                <b>{x.title}</b>
                <small>{status(x.title, x.st, x.kind, manual)}</small>
                {(rec || manual) && (
                  <span className="l-row-acts">
                    {rec && (
                      <button type="button" aria-label={L(`查看《${x.title}》记录`, `View records for ${x.title}`)} data-tip={L('查看记录', 'View records')} onClick={e => { e.stopPropagation(); openRecords(rec); }}>
                        <Icon n="bookmark" />
                      </button>
                    )}
                    {manual && (
                      <button type="button" aria-label={L(`移除《${x.title}》`, `Remove ${x.title}`)} data-tip={L('从清单移除', 'Remove from list')} onClick={e => { e.stopPropagation(); removeWork(x.title); }}>
                        <Icon n="trash" />
                      </button>
                    )}
                  </span>
                )}
              </li>
            );
          })}
          {adding ? (
            <li className="w-add w-add-li"><input autoFocus placeholder={L('名字，回车加入', 'Title, ↵ to add')} spellCheck={false}
              onKeyDown={e => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === 'Enter') { const t = e.currentTarget.value.trim().replace(/^《|》$/g, ''); if (t) addWork(t, kind); e.currentTarget.value = ''; }
                if (e.key === 'Escape') { e.currentTarget.value = ''; setAdding(false); }
              }}
              onBlur={e => { const t = e.currentTarget.value.trim().replace(/^《|》$/g, ''); if (t) addWork(t, kind); setAdding(false); }} /></li>
          ) : (
            <li className="w-add ph w-add-li" tabIndex={0} role="button" onClick={() => setAdding(true)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setAdding(true); } }}>
              <b>+ {L('加一个', 'Add one')}</b>
            </li>
          )}
        </ul>
      </div>
    </section>
  );
}

export function ListsPage() {
  const s = useApp();
  const library = shelves(s.vault, useRecords().rows);
  const shop = shopItems(s.vault), place = placeItems(s.vault), tags = tagLists(s.vault);
  const jumpedTag = s.ui.jump?.startsWith('tag:') ? s.ui.jump.slice(4) : null;
  const [openTag, setOpenTag] = useState<string | null>(jumpedTag);
  const [tagExpandedAll, setTagExpandedAll] = useState(false);
  useEffect(() => { if (jumpedTag) { setOpenTag(jumpedTag); setTagExpandedAll(false); } }, [jumpedTag]);
  const automatic = new Map(library.places);
  for (const p of place) automatic.delete(p.name);
  for (const [name, row] of automatic) place.push({ name, date: row.date, st: row.phase === 'visit' ? 2 : 0 });
  const [addingShop, setAddingShop] = useState(false);
  const [addingPlace, setAddingPlace] = useState(false);
  const want = openShopGroups(shop);
  const got = [...shop.filter(x => x.st === 2)].reverse();
  const sum = (xs: Array<{ price: number }>) => xs.reduce((a, x) => a + x.price, 0);
  const money = (n: number) => '¥' + (Math.round(n * 100) / 100).toLocaleString();
  const month = s.today.slice(0, 7);
  const gotMonth = got.filter(x => x.date.slice(0, 7) === month);
  const pins = [[24, 64], [58, 38], [80, 70], [40, 30], [68, 22], [16, 34]];
  const wantRow = (x: ShopGroup) => (
    <li key={x.id} tabIndex={0} role="button" className={`sh-row st-${x.st}`} data-id={x.id}
      onClick={e => { if (!(e.target as HTMLElement).closest('.box')) go('today', { day: x.date }); }}
      onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); go('today', { day: x.date }); } }}>
      <Box st={x.st} onToggle={alt => toggleShopGroup(x.ids, alt ? (x.st === 1 ? 0 : 1) : x.st === 2 ? 0 : 2)} />
      <span className="sh-n">{x.name}</span>
      <span className="sh-meta num">
        {x.ids.length > 1 && <em className="sh-dup" data-tip={L(`散落在 ${x.dates.join('、')}，勾选一次全部完成`, `Repeated on ${x.dates.join(', ')}; check once to complete all`)}>×{x.ids.length}</em>}
        <time>{x.date === s.today ? L('今天', 'Today') : fmtShort(x.date)}</time>
      </span>
      <span className="num sh-p">{money(x.price)}</span>
    </li>
  );
  const gotRow = (x: (typeof shop)[number]) => (
    <li key={x.id} tabIndex={0} role="button" className={`sh-row st-${x.st}`} data-id={x.id}
      onClick={e => { if (!(e.target as HTMLElement).closest('.box')) go('today', { day: x.date }); }}
      onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); go('today', { day: x.date }); } }}>
      <Box st={x.st} onToggle={() => setStatus(x.id, x.st === 2 ? 0 : 2)} />
      <span className="sh-n">{x.name}</span>
      <span className="sh-meta num"><time>{x.date === s.today ? L('今天', 'Today') : fmtShort(x.date)}</time></span>
      <span className="num sh-p">{money(x.price)}</span>
    </li>
  );
  return (
    <>
      <Head title={L('清单', 'Lists')} sub={L(`${library.works.length} 部作品 / ${want.length} 件要买 / ${tags.length} 个标签`, `${library.works.length} works / ${want.length} to buy / ${tags.length} tags`)} />
      <div className="lists2">
        <Works {...library} />
        <div className="l-pair">
          <section className="l-shop" data-enter="" id="l-shop">
            <div className="l-h"><h2>{L('购物', 'Shopping')}</h2><span className="num">{want.length}</span></div>
            <ul className="sh-list">
              {want.length ? want.map(wantRow) : !addingShop && <li className="l-empty">{L('在日记里写「买 xx ¥价格」就会出现在这', 'Write “buy x ¥price” in a day and it shows up here')}</li>}
              {addingShop ? (
                <li className="sh-row sh-add">
                  <span className="box ghost" aria-hidden="true"><svg viewBox="0 0 20 20"><circle className="ring" cx="10" cy="10" r="9.25" /></svg></span>
                  <input
                    autoFocus
                    placeholder={L('想买什么，如 买咖啡豆 98', 'Item & price, e.g. Coffee beans 98')}
                    spellCheck={false}
                    onKeyDown={e => {
                      if (e.nativeEvent.isComposing) return;
                      if (e.key === 'Enter') {
                        const v = e.currentTarget.value;
                        if (v.trim()) addShopTask(v, formatShopLine);
                        e.currentTarget.value = '';
                      }
                      if (e.key === 'Escape') {
                        e.currentTarget.value = '';
                        setAddingShop(false);
                      }
                    }}
                    onBlur={e => {
                      const v = e.currentTarget.value;
                      if (v.trim()) addShopTask(v, formatShopLine);
                      setAddingShop(false);
                    }}
                  />
                </li>
              ) : (
                <li className="w-add ph sh-add-btn" tabIndex={0} role="button" onClick={() => setAddingShop(true)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setAddingShop(true); } }}>
                  <b>+ {L('加一件', 'Add one')}</b>
                </li>
              )}
            </ul>
            <div className="sh-sum"><span>{L('还要', 'To spend')}</span><b className="num">{money(sum(want))}</b><span className="sp" /><span>{L('本月已花', 'This month')}</span><b className="num soft">{money(sum(gotMonth))}</b></div>
            {got.length > 0 && <details className="sh-got"><summary>{L(`已买 ${got.length}`, `Bought ${got.length}`)}</summary><ul className="sh-list">{got.map(gotRow)}</ul></details>}
          </section>
          <section className="l-place" data-enter="" id="l-place">
            <div className="l-h"><h2>{L('想去', 'Places')}</h2><span className="num">{place.filter(p => p.st !== 2).length}</span></div>
            <div className="map">{place.map((p, i) => <i key={p.name} className={cx('pin', p.st === 2 ? 'been' : i === 0 && 'hot')} style={vars({ '--x': `${pins[i % pins.length][0]}%`, '--y': `${pins[i % pins.length][1]}%` })} />)}</div>
            <ul className="pl-list">
              {place.map(p => {
                const manual = s.vault.places.some(x => x.name === p.name);
                const rec = library.places.get(p.name);
                const act = () => setPlaceSt(p.name, p.st === 2 ? 0 : 2);
                return (
                  <li key={p.name} tabIndex={0} role="button" className={cx(p.st === 2 && 'been')} data-tip={p.st === 2 ? L('标为还想去', 'Mark as want to go') : L('标为去过', 'Mark as visited')}
                    onClick={e => { if (!(e.target as HTMLElement).closest('button')) act(); }}
                    onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); act(); } }}>
                    <Icon n="place" solid />
                    <b>{p.name}</b>
                    <small>{p.st === 2 ? L('去过', 'Been') : p.date ? L(`来自 ${fmtShort(p.date)}`, `from ${fmtShort(p.date)}`) : L('想去', 'Want')}</small>
                    {(rec || manual) && (
                      <span className="l-row-acts">
                        {rec && (
                          <button type="button" aria-label={L(`查看 ${p.name} 记录`, `View records for ${p.name}`)} data-tip={L('查看记录', 'View records')} onClick={e => { e.stopPropagation(); openRecords(rec); }}>
                            <Icon n="bookmark" />
                          </button>
                        )}
                        {manual && (
                          <button type="button" aria-label={L(`移除 ${p.name}`, `Remove ${p.name}`)} data-tip={L('从清单移除', 'Remove from list')} onClick={e => { e.stopPropagation(); removePlace(p.name); }}>
                            <Icon n="trash" />
                          </button>
                        )}
                      </span>
                    )}
                  </li>
                );
              })}
              {!place.length && !addingPlace && <li className="l-empty">{L('点下方添加，或在日记里写「想去 xx」', 'Add below, or write “want to visit x” in a day')}</li>}
              {addingPlace ? (
                <li className="pl-add">
                  <Icon n="place" />
                  <input
                    autoFocus
                    placeholder={L('地方名，回车加入', 'Place name, ↵ to add')}
                    spellCheck={false}
                    onKeyDown={e => {
                      if (e.nativeEvent.isComposing) return;
                      if (e.key === 'Enter') {
                        const v = e.currentTarget.value.trim();
                        if (v) addPlace(v);
                        e.currentTarget.value = '';
                      }
                      if (e.key === 'Escape') {
                        e.currentTarget.value = '';
                        setAddingPlace(false);
                      }
                    }}
                    onBlur={e => {
                      const v = e.currentTarget.value.trim();
                      if (v) addPlace(v);
                      setAddingPlace(false);
                    }}
                  />
                </li>
              ) : (
                <li className="w-add ph pl-add-btn" tabIndex={0} role="button" onClick={() => setAddingPlace(true)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setAddingPlace(true); } }}>
                  <b>+ {L('加一个地方', 'Add a place')}</b>
                </li>
              )}
            </ul>
          </section>
        </div>
        <section className="l-tags" data-enter="" id="l-tags">
          <div className="l-h"><h2>{L('我的标签', 'My tags')}</h2><span className="hint">{L('写 ', 'Write ')}<b>#{L('任意词', 'anything')}</b>{L('，就多一个清单', ' to start a list')}</span></div>
          <ul className="tg-list">
            {tags.map(t => {
              const last = t.items[t.items.length - 1];
              const isOpen = openTag === t.name;
              const rev = isOpen ? [...t.items].reverse() : [];
              const shown = isOpen && !tagExpandedAll ? rev.slice(0, 10) : rev;
              const rest = rev.length - shown.length;
              return (
                <li key={t.name} id={`tag:${t.name}`} className={cx('tg-item', isOpen && 'is-open')} style={vars({ '--h': tagHue(t.name) })}>
                  <button type="button" className="tg-btn" aria-expanded={isOpen} onClick={() => { setOpenTag(isOpen ? null : t.name); setTagExpandedAll(false); }}>
                    <span className="tg-n"><b>#</b>{t.name}</span>
                    <span className="tg-last">{last.plain}</span>
                    <span className="num">{t.items.length}</span>
                  </button>
                  {isOpen && (
                    <div className="tg-entries">
                      {shown.map((it, idx) => (
                        <button key={idx} type="button" className={cx('tg-entry', it.st != null && `st-${it.st}`)} onClick={() => go('today', { day: it.date })}>
                          <time>{fmtShort(it.date)}</time>
                          <span>{it.plain}</span>
                        </button>
                      ))}
                      {rest > 0 && (
                        <button type="button" className="tg-more" onClick={() => setTagExpandedAll(true)}>
                          {L(`展开其余 ${rest} 条`, `Show ${rest} more`)}
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </>
  );
}
