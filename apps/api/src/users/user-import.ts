import type { Role, UserImportResult } from '@sehne/shared';
import { fold } from '@sehne/shared';
import { readSheet } from 'read-excel-file/node';
import writeExcelFile from 'write-excel-file/node';
import { z } from 'zod';
import { fail } from '../common/fail.js';

const MAX = 500;
const HEAD = ['Ad və soyad', 'E-poçt', 'Rol', 'Valideynin e-poçtu'];
/** Fayldan yalnız bu rollar yaranır: işçi hesabı bir-bir, əl ilə açılır. */
const ROLES: Record<string, Role> = { sagird: 'STUDENT', muellim: 'TEACHER', valideyn: 'PARENT' };
export type ImportedUser = { row: number; name: string; email: string; role: Role; parent: string | null };
const email = z.email().max(254);

export async function readUsers(file: Buffer): Promise<{ users: ImportedUser[]; errors: UserImportResult['errors'] }> {
  const rows = file.subarray(0, 4).toString('latin1') === 'PK\x03\x04' ? await readSheet(file).catch(() => null) : null;
  if (!rows) throw fail(400, 'BAD_FILE', 'Excel faylı (.xlsx) seç');
  const body = rows.slice(1).map((cells, index) => ({ row: index + 2, cells: [0, 1, 2, 3].map((column) => String(cells[column] ?? '').trim()) })).filter(({ cells }) => cells.some(Boolean));
  if (!body.length) throw fail(400, 'EMPTY_FILE', 'Faylda sətir yoxdur. Nümunə faylına bax');
  if (body.length > MAX) throw fail(400, 'TOO_MANY_ROWS', `Bir faylda ən çox ${MAX} sətir ola bilər`);
  const errors: UserImportResult['errors'] = [];
  const seen = new Map<string, number>();
  const users = body.map(({ row, cells }): ImportedUser => {
    const [name, mail, role, parent] = [cells[0]!, cells[1]!.toLowerCase(), ROLES[fold(cells[2]!)], cells[3]!.toLowerCase()];
    const error = (message: string) => errors.push({ row, message });
    if (name.length < 2 || name.length > 100) error('Ad və soyadı yaz');
    if (!email.safeParse(mail).success) error('E-poçtu tam yaz');
    else if (seen.has(mail)) error(`Bu e-poçt ${seen.get(mail)}. sətirdə də var`);
    else seen.set(mail, row);
    if (!role) error('Rol Şagird, Müəllim və ya Valideyn olmalıdır');
    if (parent && role && role !== 'STUDENT') error('Valideynin e-poçtu yalnız şagirdə yazılır');
    else if (parent && !email.safeParse(parent).success) error('Valideynin e-poçtunu tam yaz');
    return { row, name, email: mail, role: role ?? 'STUDENT', parent: parent || null };
  });
  return { users, errors };
}

export const userTemplate = (): Promise<Buffer> =>
  writeExcelFile([HEAD.map((value) => ({ value, type: String, fontWeight: 'bold' as const })), ...[['Aysel Məmmədova', 'aysel@example.com', 'Şagird', 'valideyn@example.com'], ['Rəna Məmmədova', 'valideyn@example.com', 'Valideyn', '']].map((row) => row.map((value) => ({ value, type: String })))], { columns: [{ width: 28 }, { width: 32 }, { width: 14 }, { width: 32 }], stickyRowsCount: 1 }).toBuffer();
