export type MessagePart = { text: string; href?: string };

// Tokenize plain text, never HTML. URL() is a second protocol/host check before
// any token becomes an anchor; unrecognized or dangerous schemes stay text.
export function messageLinks(text: string): MessagePart[] {
  const parts: MessagePart[] = [];
  const pattern = /(?:https?:\/\/|www\.)[^\s<>"'\u0000-\u001f\u007f]+/giu;
  let offset = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index;
    if (index > 0 && /[\p{L}\p{N}_@/:]/u.test(text[index - 1])) continue;
    let token = match[0].replace(/[.,!?:;]+$/u, "");
    let previous: string;
    do {
      previous = token;
      for (const [open, close] of [["(", ")"], ["[", "]"], ["{", "}"]]) {
        while (token.endsWith(close) && token.split(close).length > token.split(open).length) token = token.slice(0, -1);
      }
      token = token.replace(/[.,!?:;]+$/u, "");
    } while (token !== previous);
    try {
      const href = /^www\./i.test(token) ? `https://${token}` : token;
      const url = new URL(href);
      if (!["http:", "https:"].includes(url.protocol) || !url.hostname || /^www\.?$/i.test(url.hostname)) continue;
      if (index > offset) parts.push({ text: text.slice(offset, index) });
      parts.push({ text: token, href });
      offset = index + token.length;
    } catch { /* Keep malformed URLs as plain text. */ }
  }
  if (offset < text.length) parts.push({ text: text.slice(offset) });
  return parts.length ? parts : [{ text }];
}
