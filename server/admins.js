import bcrypt from 'bcryptjs'
import { supabase } from './supabase.js'

const SALT_ROUNDS = 10
const MASTER_USERNAME = 'admin'
// 없는 아이디에도 bcrypt 비교를 해서, 응답 시간으로 계정 존재 여부를 알아내지 못하게 한다.
const DUMMY_HASH = bcrypt.hashSync('dummy-password', SALT_ROUNDS)

export async function createAdmin(username, password) {
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS)
  const { data, error } = await supabase
    .from('admins')
    .insert({ username, password_hash: passwordHash })
    .select('id, username, is_super')
    .single()
  if (error) throw error
  return { id: data.id, username: data.username, isSuper: data.is_super }
}

export async function findAdminByUsername(username) {
  const { data, error } = await supabase
    .from('admins')
    .select('id, username, password_hash, is_super')
    .eq('username', username)
    .single()
  if (error) return null
  return data
}

export async function verifyAdminPassword(username, password) {
  const admin = await findAdminByUsername(username)
  if (!admin) {
    await bcrypt.compare(password, DUMMY_HASH)
    return null
  }
  const valid = await bcrypt.compare(password, admin.password_hash)
  if (!valid) return null
  return { id: admin.id, username: admin.username, isSuper: admin.is_super }
}

// MASTER_ADMIN_PASSWORD가 있을 때만, admin 계정이 없으면 한 번 만든다. 비밀번호를 코드에 두지 않는다.
export async function seedMasterAdmin({ password = process.env.MASTER_ADMIN_PASSWORD } = {}) {
  if (!password) return
  const existing = await findAdminByUsername(MASTER_USERNAME)
  if (existing) return
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS)
  const { error } = await supabase
    .from('admins')
    .insert({ username: MASTER_USERNAME, password_hash: passwordHash, is_super: true })
  if (error) throw error
}

export async function updateAdminPassword(adminId, newPassword) {
  const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS)
  const { error } = await supabase
    .from('admins')
    .update({ password_hash: passwordHash })
    .eq('id', adminId)
  if (error) throw error
}
