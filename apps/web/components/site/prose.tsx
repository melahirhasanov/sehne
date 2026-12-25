import { toBlocks } from '@/lib/prose';

export function Prose({ text }: { text: string }) {
  return (
    <div className="grid max-w-[65ch] gap-4 text-lg break-words">
      {toBlocks(text).map((block, index) => block.type === 'title' ? <h2 key={index} className="mt-4 text-3xl first:mt-0">{block.lines[0]}</h2> : block.type === 'list' ? <ul key={index} className="list-disc space-y-1 pl-6">{block.lines.map((line, at) => <li key={at}>{line}</li>)}</ul> : <p key={index} className="whitespace-pre-line">{block.lines.join('\n')}</p>)}
    </div>
  );
}
