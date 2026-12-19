// Peran akun CRM & aturan dasarnya. Aman dipakai di browser (tanpa akses database).

/** superadmin = pemegang kendali penuh (akun id 1); admin = SPV / koordinator; cs = tim CS/CRM. */
export type Role = 'superadmin' | 'admin' | 'cs';

export const ROLE_LABEL: Record<Role, string> = { superadmin: 'Super Admin', admin: 'Admin', cs: 'CS' };
export const ROLE_TONE: Record<Role, string> = { superadmin: 'tone-purple', admin: 'tone-info', cs: '' };

/** Super Admin & Admin sama-sama boleh membuka menu admin. */
export const isAdminRole = (role: Role | null | undefined): boolean => role === 'superadmin' || role === 'admin';

/** Akun Super Admin hanya boleh diubah / direset / dinonaktifkan oleh Super Admin. */
export const canManageUser = (me: Role, target: Role): boolean => target !== 'superadmin' || me === 'superadmin';
