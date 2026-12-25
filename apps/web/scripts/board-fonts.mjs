// Lövhənin şriftləri başqa saytdan yox, özümüzdən yüklənir.
import { cpSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const from = join(dirname(createRequire(import.meta.url).resolve('@excalidraw/excalidraw')), 'fonts');
const to = join(import.meta.dirname, '../public/excalidraw/fonts');
// Xiaolai yalnız Çin heroqlifləri üçündür və 13 MB-dır.
for (const name of ['Assistant', 'Cascadia', 'ComicShanns', 'Excalifont', 'Liberation', 'Lilita', 'Nunito', 'Virgil']) if (!existsSync(join(to, name))) cpSync(join(from, name), join(to, name), { recursive: true });
