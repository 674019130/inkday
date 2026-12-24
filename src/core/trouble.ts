/* What went wrong between this Mac and the remote, read off what Git said, and the address itself. */

export type TroubleKind = 'offline' | 'auth' | 'denied' | 'missing' | 'hostkey' | 'rejected' | 'busy' | 'other';
export interface Trouble { kind: TroubleKind; text: string }

const SIGNS: [TroubleKind, RegExp][] = [
  ['hostkey', /host key verification failed|authenticity of host/i],
  ['denied', /permission to .+ denied|returned error: 403|write access to repository not granted|not allowed to push|protected branch|deploy key.*read.?only|read-only/i],
  ['auth', /could not read (username|password)|authentication failed|terminal prompts disabled|permission denied \(|invalid (username|credentials)|returned error: 401/i],
  ['missing', /repository not found|does not appear to be a git repository|does not exist|returned error: 404|repository '.+' not found|project you were looking for could not be found/i],
  ['busy', /index\.lock|another git process/i],
  ['rejected', /\[rejected\]|non-fast-forward|fetch first|failed to push some refs|cannot lock ref/i],
];

export function troubleOf(text: string, offline = false): Trouble {
  const clean = text.replace(/^Error:\s*/, '').trim();
  return { kind: offline ? 'offline' : SIGNS.find(([, re]) => re.test(clean))?.[0] ?? 'other', text: clean };
}

/** People paste what their browser or a readme shows them. Returns the address Git can use. */
export function tidyUrl(raw: string): string {
  let s = raw.trim().replace(/^git\s+(clone|remote\s+(add|set-url)\s+\S+)\s+/, '').replace(/^["'<]|["'>]$/g, '').trim();
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?\/\S+$/.test(s) && !s.startsWith('.')) s = 'https://' + s;
  // a page inside a repository, on the hosts whose repositories are always two names deep
  const page = /^(https?:\/\/(?:www\.)?(?:github\.com|gitee\.com|bitbucket\.org|codeberg\.org)\/[^/\s]+\/[^/\s?#]+)(?:[/?#].*)?$/.exec(s);
  return page ? page[1] : s;
}

const HOSTS: Record<string, string> = { 'github.com': 'GitHub', 'gitlab.com': 'GitLab', 'gitee.com': 'Gitee', 'bitbucket.org': 'Bitbucket', 'codeberg.org': 'Codeberg' };

/** Where an address leads, in words: the host by its own name and the repository without its ending. */
export function placeOf(url: string): { host: string; repo: string; ssh: boolean; web: string | null } {
  const s = url.trim();
  const m = /^(?:(https?|ssh):\/\/)?(?:[^@/\s]+@)?([^/:\s]+)(?::(\d+)(?=\/))?[:/]+(.+)$/.exec(s);
  const local = /^(\.{0,2}\/|~|file:)/.test(s);
  if (!m || local) {
    const name = s.replace(/\/+$/, '').split('/').pop() ?? s;
    return { host: name, repo: '', ssh: false, web: null };
  }
  const host = m[2].replace(/^www\./, '').toLowerCase();
  const repo = m[4].replace(/\/+$/, '').replace(/\.git$/, '');
  const http = m[1] === 'http' || m[1] === 'https';
  return { host: HOSTS[host] ?? host, repo, ssh: !http, web: `${m[1] === 'http' ? 'http' : 'https'}://${host}${http && m[3] ? ':' + m[3] : ''}/${repo}` };
}
