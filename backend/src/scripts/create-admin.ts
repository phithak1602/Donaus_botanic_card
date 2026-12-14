// Creates (or resets the password of) a back-office account.
//   npm run create-admin -w backend          (asks questions)
//   node dist/server.js --create-admin      (same, on a server without npm)
//   non-interactive: --login=admin --name="ผู้ดูแล" --password=... [--role=admin|staff]
import { createInterface } from 'node:readline/promises';
import bcrypt from 'bcryptjs';
import { exec, getPool, one } from '../db';

function arg(name: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit?.slice(name.length + 3);
}

export async function createAdmin() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const login = arg('login') ?? (await rl.question('ชื่อเข้าระบบ (login): ')).trim();
    const name = arg('name') ?? ((await rl.question('ชื่อที่แสดง: ')).trim() || login);
    const role = (arg('role') ?? 'admin') === 'staff' ? 'staff' : 'admin';
    let password = arg('password');
    if (!password) {
      password = (await rl.question('รหัสผ่าน (อย่างน้อย 10 ตัว): ')).trim();
    }
    if (!/^[a-zA-Z0-9._-]{3,60}$/.test(login)) throw new Error('login ต้องเป็น a-z 0-9 . _ - ยาว 3–60 ตัว');
    if (password.length < 10) throw new Error('รหัสผ่านสั้นเกินไป (อย่างน้อย 10 ตัว)');
    const hash = await bcrypt.hash(password, 12);
    const db = getPool();
    const existing = await one(db, 'SELECT id FROM staff_users WHERE login = ?', [login]);
    if (existing) {
      await exec(db, 'UPDATE staff_users SET password_hash = ?, display_name = ?, role = ?, active = 1 WHERE id = ?', [
        hash,
        name,
        role,
        existing.id,
      ]);
      console.log(`อัปเดตบัญชี ${login} (${role}) แล้ว`);
    } else {
      await exec(db, 'INSERT INTO staff_users (display_name, login, password_hash, role) VALUES (?, ?, ?, ?)', [
        name,
        login,
        hash,
        role,
      ]);
      console.log(`สร้างบัญชี ${login} (${role}) แล้ว`);
    }
    await exec(db, "INSERT INTO audit_log (actor_type, action, target) VALUES ('system', 'create_admin', ?)", [`staff:${login}`]);
  } finally {
    rl.close();
  }
}
