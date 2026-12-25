import type { GuestCard } from '@sehne/shared';
import { Link } from '@/i18n/navigation';
import { Picture } from '../ui/picture';
import { LinkPending } from './link-pending';

export function Portrait({ guest, sizes, className }: { guest: GuestCard; sizes: string; className: string }) {
  // Ad yanında yazılıb, ona görə şəklin öz təsviri yoxdursa, dekorativ sayılır.
  if (guest.photo) return <Picture image={guest.photo} alt={guest.photo.alt} sizes={sizes} className={`${className} object-cover`} />;
  return <span aria-hidden className={`${className} display grid place-items-center bg-surface text-4xl text-muted`}>{guest.name.split(/\s+/).slice(0, 2).map((word) => word[0]).join('')}</span>;
}

export function GuestList({ guests, level = 'h2' }: { guests: GuestCard[]; level?: 'h2' | 'h3' }) {
  const Heading = level;
  return (
    <ul className="grid gap-x-10 border-line sm:grid-cols-2 xl:grid-cols-3">
      {guests.map((guest) => (
        <li key={guest.slug} className="group relative flex items-center gap-5 border-t border-line py-4 hover:bg-surface">
          <Portrait guest={guest} sizes="6rem" className="size-24 shrink-0" />
          <div className="min-w-0"><Heading className="text-2xl break-words"><Link href={`/qonaqlar/${guest.slug}`} className="after:absolute after:inset-0 group-hover:underline">{guest.name}<LinkPending /></Link></Heading>{guest.role && <p className="mt-1 text-muted">{guest.role}</p>}</div>
        </li>
      ))}
    </ul>
  );
}
