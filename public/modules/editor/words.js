// How code is read for its colours, and how a new line begins.
const WORDS = new Set('break case catch const continue default do else finally for function if in instanceof let new of return switch throw try typeof var while null true false undefined'.split(' '));
const KNOWN = new Set('indicator strategy input ta plot fill mark line box label panel alert log price na isna nz each long short flat open high low close volume time hl2 hlc3 ohlc4 confirmed count last Math'.split(' '));
const TOKEN = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:\\.|[^'\\\n])*'?|"(?:\\.|[^"\\\n])*"?|`(?:\\.|[^`\\])*`?)|(\b\d[\d_.]*(?:e[+-]?\d+)?\b)|([\p{L}_$][\p{L}\p{N}_$]*)/gu;
export function pieces(text) {
  const out = []; let at = 0; const add = (kind, s) => { if (s) out.push([kind, s]); };
  for (const m of text.matchAll(TOKEN)) { const dot = text[m.index - 1] === '.', kind = m[1] ? 'note' : m[2] ? 'text' : m[3] ? 'number' : WORDS.has(m[4]) ? 'word' : KNOWN.has(m[4]) && !dot ? 'known' : ''; add('', text.slice(at, m.index)); add(kind, m[0]); at = m.index + m[0].length; }
  add('', text.slice(at)); return out;
}
// What Enter puts at the start of the next line.
export const indent = before => { const line = before.slice(before.lastIndexOf('\n') + 1), lead = /^\s*/.exec(line)[0]; return lead + (/[{([]\s*$/.test(line) ? '  ' : ''); };
