/* Things to do inside a note. A line told to the sorter is taken to be about things to do; a note is taken to be a note,
   so here a phrase has to ask for it. Pure. */
import type { OrganizedItem } from './organize';

const SURE = /记得|别忘|不要忘|待办|提醒我|\b(?:remember to|remind me|don['’]?t forget|need to|have to|has to|must|gotta|got to|to-?do)\b/i;
const CUE = /得(?:先|去|赶|找|把|给|跟|和|买|写|改|交|问|再)|需要|(?:^|我|还|也|就|都|先|明天|后天|今晚|下周.?|周.)(?:要|该)(?!是|不|么|求|好)|应该(?:去|把|给|找)|打算|准备(?:去|把|给|买|写|做)|\bshould\b/i;
const START = /^(?:(?:还有|还|也|再|先|顺便|然后|另外|接着|明天|后天|今晚|今天|下周.?|周.|早上|上午|中午|下午|晚上)[，,\s]*)*(?:去)?(?:(?:给|跟|和|约|帮|找|陪).{1,8}?(?:打|发|送|回|说|聊|吃|看|买|带|见|订|寄|拿|过|开|确认|对)|买|订|约|预约|交|还(?=[^是有没好行不能会在挺算])|寄|取|领|退|缴|付|报名|联系|回复|回电|打电话|发(?=[^现生烧呆愁觉])|提交|写完|写(?=[^到着了得])|整理|收拾|打扫|洗(?=[^了完])|修(?=[^了好])|续签|续费|检查|确认|准备|开会|体检|复诊|跑步)/;
const START_EN = /^(?:(?:and|also|then|maybe|tomorrow|tonight|today)[,\s]+)*(?:call|buy|book|email|text|send|pay|return|pick up|drop off|submit|renew|schedule|fix|clean|finish|write|reply|order|cancel|check|ask|meet|prepare|print|register|sign up)\b(?!\s+(?:was|is|went))/i;
/** Over and done with, or never happened. */
const PAST = /(?<![为除])了(?![解结])|到(?:很|半夜|深夜|凌晨|现在|一半)|没|已经|刚才|刚刚|昨天|昨晚|\b(?:did|was|were|went|had|yesterday|didn['’]?t)\b/i;
/** Somebody else's words. */
const TOLD = /说|听说|据说|觉得|推荐|\b(?:said|says|told|thinks)\b/i;

/** `raw` is how it was written, times and all. */
export function asked(raw: string, it: Pick<OrganizedItem, 'bucket' | 'targetDate' | 'alarm' | 'repeat'>): boolean {
  const s = raw.trim();
  if (it.bucket === 'note' || !s) return false;
  if (SURE.test(s)) return true;
  if (PAST.test(s) || TOLD.test(s)) return false;
  if (START.test(s) || START_EN.test(s) || CUE.test(s)) return true;
  return !!(it.alarm || it.repeat || (it.targetDate && !/今天|今日|\btoday\b/i.test(s))) && !/(?<![开聚晚年宴机])会(?!议|员|客|诊)|改到|推到|延到|推迟|是/.test(s);
}

const SOFT = /[，,、；;\s]+$/, STOP = /[。.！!？?\n]\s*$/, AFTER = /^[，,、；;。.！!？?\s]+/;

/** What has to go so `spans` are out of `text` with no stray comma left behind; every other letter stays as it was. */
export function cuts(text: string, spans: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else if (last && !text.slice(last[1], a).replace(AFTER, '')) last[1] = b;
    else out.push([a, b]);
  }
  return out.map(([a, b], i) => {
    const before = text.slice(i ? out[i - 1][1] : 0, a);
    if (!before.trim() || STOP.test(before)) return [a, b + (AFTER.exec(text.slice(b))?.[0].length ?? 0)];
    return [a - (SOFT.exec(before)?.[0].length ?? 0), b];
  });
}
