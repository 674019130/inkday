import { useRecords } from '../../app/records';
import { shelves } from '../../core/journalIndex';
import { states } from '../../core/records';
import { openRecords } from './Records';
import { useLayoutEffect, useRef, useState } from 'react';
import type { St, WorkKind } from '../../core/model';
import { placeItems, shopItems, tagLists } from '../../core/derive';
import { fmtShort } from '../../core/dates';
import { S, L, emit, useApp } from '../../app/store';
import { addWork, go, setPlaceSt, setStatus, setWorkSt } from '../../app/actions';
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

function Works({works,observed}: ReturnType<typeof shelves>) {
  const kind:WorkKind = S.ui.workKind==='film'?'book':S.ui.workKind;
  const kinds: WorkKind[] = ['book', 'music', 'game'];
  const group = (k:WorkKind)=>works.filter(w=>w.kind===k||(k==='book'&&w.kind==='film'));
  const items = group(kind);
  const status=(title:string,st:St)=>{
    const row=observed.get(title);
    if(!row)return ST_NAME(kind)[st];
    if(row.phase==='later')return ST_NAME(kind)[0];
    const pair=states[row.phase];return L(pair[0],pair[1]);
  };
  const stage = useRef<HTMLDivElement>(null);
  const seg = useRef<HTMLDivElement>(null);
  const [adding, setAdding] = useState(false);
  useLayoutEffect(() => {
    const on = seg.current?.querySelector<HTMLElement>('.is-on'), th = seg.current?.querySelector<HTMLElement>('.thumb');
    if (!on || !th) return;
    th.style.setProperty('--tw', on.offsetWidth + 'px');
    th.style.translate = `${on.offsetLeft}px 0`;
  });
  const setKind = (k: WorkKind) => {
    if (k === kind) return;
    stage.current?.classList.add('w-out');
    setTimeout(() => { S.ui.workKind = k; emit(); const el = stage.current; if (el) { el.classList.remove('w-out'); el.classList.add('w-in'); setTimeout(() => el.classList.remove('w-in'), 700); } }, 160);
  };
  const reading = items.find(w => w.st === 1 && observed.get(w.title)?.phase!=='paused');
  const art = kind === 'book' || kind === 'game' ? (
    <div className="shelf">{items.slice(0, 7).map((b, i) => <span key={b.title} className={cx('cover', kind === 'game' && 'game')} style={vars({ '--h': hue(b.title), '--i': i })}><cite>{b.title}</cite></span>)}</div>
  ) : (
    <div className="vinyl-wrap"><span className="vinyl"><i /></span></div>
  );
  return (
    <section className="l-works" data-enter="" id="l-works">
      <div className="l-h">
        <h2>{L('作品', 'Works')}</h2><span className="num">{works.length}</span>
        <div className="seg text" data-seg="work" ref={seg}>
          {kinds.map(k => <button key={k} className={cx(k === kind && 'is-on')} onClick={() => setKind(k)}>{KIND_NAME(k)}<span className="num">{group(k).length}</span></button>)}
          <i className="thumb" />
        </div>
      </div>
      <div className="w-stage" data-kind={kind} ref={stage}>
        {items.length ? art : <div className="shelf empty-shelf" />}
        {kind === 'book' && reading && <div className="reading"><span className="rd"><cite>{reading.title}</cite><small>{L('在看', 'In progress')}{reading.by ? ' / ' + reading.by : ''}</small></span></div>}
        <ul className="w-legend">
          {items.map(x => (
            <li key={x.title} className={`st-${x.st}`} data-tip={observed.has(x.title)?L('查看记录','View records'):L('点按切换状态', 'Click to change')} onClick={() => observed.has(x.title)?openRecords(observed.get(x.title)):setWorkSt(x.title, ((x.st + 1) % 3) as St)}>
              <b>{x.title}</b><small>{status(x.title,x.st)}</small>
            </li>
          ))}
          {adding ? (
            <li className="w-add"><input autoFocus placeholder={L('名字，回车加入', 'Title, ↵ to add')} spellCheck={false}
              onKeyDown={e => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') { const t = e.currentTarget.value.trim().replace(/^《|》$/g, ''); if (t) addWork(t, kind); e.currentTarget.value = ''; } if (e.key === 'Escape') { e.currentTarget.value = ''; setAdding(false); } }}
              onBlur={e => { const t = e.currentTarget.value.trim().replace(/^《|》$/g, ''); if (t) addWork(t, kind); setAdding(false); }} /></li>
          ) : <li className="w-add ph" onClick={() => setAdding(true)}><b>+ {L('加一个', 'Add one')}</b></li>}
        </ul>
      </div>
    </section>
  );
}

export function ListsPage() {
  const s = useApp();
  const library=shelves(s.vault,useRecords().rows);
  const shop = shopItems(s.vault), place = placeItems(s.vault), tags = tagLists(s.vault);
  const automatic=new Map(library.places);
  for(const p of place)automatic.delete(p.name);
  for(const [name,row] of automatic)place.push({name,date:row.date,st:row.phase==='visit'?2:0});
  const want = shop.filter(x => x.st !== 2), got = shop.filter(x => x.st === 2);
  const sum = (xs: typeof shop) => xs.reduce((a, x) => a + x.price, 0);
  const money = (n: number) => '¥' + (Math.round(n * 100) / 100).toLocaleString();
  const month = s.today.slice(0, 7);
  const gotMonth = got.filter(x => x.date.slice(0, 7) === month);
  const pins = [[24, 64], [58, 38], [80, 70], [40, 30], [68, 22], [16, 34]];
  const shopRow = (x: (typeof shop)[number]) => (
    <li key={x.id} className={`sh-row st-${x.st}`} data-id={x.id} onClick={e => { if (!(e.target as HTMLElement).closest('.box')) go('today', { day: x.date }); }}>
      <Box onToggle={() => setStatus(x.id, x.st === 2 ? 0 : 2)} />
      <span className="sh-n">{x.name}</span><span className="num sh-p">{money(x.price)}</span>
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
            <ul className="sh-list">{want.length ? want.map(shopRow) : <li className="l-empty">{L('在日记里写「买 xx ¥价格」就会出现在这', 'Write “buy x ¥price” in a day and it shows up here')}</li>}</ul>
            <div className="sh-sum"><span>{L('还要', 'To spend')}</span><b className="num">{money(sum(want))}</b><span className="sp" /><span>{L('本月已花', 'This month')}</span><b className="num soft">{money(sum(gotMonth))}</b></div>
            {got.length > 0 && <details className="sh-got"><summary>{L(`已买 ${got.length}`, `Bought ${got.length}`)}</summary><ul className="sh-list">{got.map(shopRow)}</ul></details>}
          </section>
          <section className="l-place" data-enter="" id="l-place">
            <div className="l-h"><h2>{L('想去', 'Places')}</h2><span className="num">{place.filter(p => p.st !== 2).length}</span></div>
            <div className="map">{place.map((p, i) => <i key={p.name} className={cx('pin', p.st === 2 ? 'been' : i === 0 && 'hot')} style={vars({ '--x': `${pins[i % pins.length][0]}%`, '--y': `${pins[i % pins.length][1]}%` })} />)}</div>
            <ul className="pl-list">
              {place.map(p => (
                <li key={p.name} className={cx(p.st === 2 && 'been')} data-tip={automatic.has(p.name)?L('查看记录','View records'):p.st === 2 ? L('标为还想去', 'Mark as want to go') : L('标为去过', 'Mark as visited')} onClick={() => automatic.has(p.name)?openRecords(automatic.get(p.name)):setPlaceSt(p.name, p.st === 2 ? 0 : 2)}>
                  <Icon n="place" solid /><b>{p.name}</b><small>{p.st === 2 ? L('去过', 'Been') : p.date ? L(`来自 ${fmtShort(p.date)}`, `from ${fmtShort(p.date)}`) : ''}</small>
                </li>
              ))}
              {!place.length && <li className="l-empty">{L('把想去的地方写进 lists/places.md', 'Add places to lists/places.md')}</li>}
            </ul>
          </section>
        </div>
        <section className="l-tags" data-enter="" id="l-tags">
          <div className="l-h"><h2>{L('我的标签', 'My tags')}</h2><span className="hint">{L('写 ', 'Write ')}<b>#{L('任意词', 'anything')}</b>{L('，就多一个清单', ' to start a list')}</span></div>
          <ul className="tg-list">
            {tags.map(t => {
              const last = t.items[t.items.length - 1];
              return <li key={t.name} style={vars({ '--h': tagHue(t.name) })} onClick={() => go('today', { day: last.date })}><span className="tg-n"><b>#</b>{t.name}</span><span className="tg-last">{last.plain}</span><span className="num">{t.items.length}</span></li>;
            })}
          </ul>
        </section>
      </div>
    </>
  );
}
