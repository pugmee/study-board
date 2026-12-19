// この端末が使う「家族の合言葉」と、選んでいる子どもを覚えておく

const FAMILY_KEY = 'study-board/family';
const KID_KEY = 'study-board/kid';

export const loadFamily = () => localStorage.getItem(FAMILY_KEY);
export function saveFamily(fid: string | null) {
  if (fid) localStorage.setItem(FAMILY_KEY, fid);
  else localStorage.removeItem(FAMILY_KEY);
}

export const loadKid = () => localStorage.getItem(KID_KEY);
export const saveKid = (id: string) => localStorage.setItem(KID_KEY, id);

/** 家族の招待リンク */
export function familyLink(fid: string): string {
  return `${location.origin}${import.meta.env.BASE_URL}#f=${fid}`;
}

/** 貼られたリンクや文字から合言葉を取り出す */
export function parseFamilyId(text: string): string | null {
  const m = /(?:#f=)?([A-Za-z0-9]{20,64})\s*$/.exec(text.trim());
  return m ? m[1] : null;
}

/** 招待リンクで開かれたら合言葉を取り出し、アドレスからは消す */
export function takeFamilyIdFromUrl(): string | null {
  const m = /^#f=([A-Za-z0-9]{20,64})$/.exec(location.hash);
  if (!m) return null;
  history.replaceState(null, '', location.pathname + location.search);
  return m[1];
}
