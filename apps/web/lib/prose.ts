export type Block = { type: 'text' | 'list' | 'title'; lines: string[] };

/** Boş sətir abzası bitirir, "- " ilə başlayan sətir siyahı, "## " ilə başlayan sətir ara başlıqdır. HTML yoxdur, ona görə mətn təhlükəsizdir. */
export function toBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let open = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      open = false;
      continue;
    }
    if (line.startsWith('## ')) {
      blocks.push({ type: 'title', lines: [line.slice(3).trim()] });
      open = false;
      continue;
    }
    const type = /^[-•] /.test(line) ? 'list' : 'text';
    const last = blocks.at(-1);
    const value = type === 'list' ? line.slice(2).trim() : line;
    if (open && last?.type === type) last.lines.push(value);
    else blocks.push({ type, lines: [value] });
    open = true;
  }
  return blocks;
}
