// 用法：pnpm create-admin <用户名> <密码> <昵称>
import { createUser, findUserByUsername } from "../lib/server/users";
import { database } from "../lib/server/db";

const [username, password, nickname] = process.argv.slice(2);
if (!username || !password || !nickname) {
  console.error("用法：pnpm create-admin <用户名> <密码> <昵称>");
  process.exit(1);
}
if (await findUserByUsername(username)) {
  await database().query("UPDATE users SET role = 'admin' WHERE username = ?", [username]);
  console.log(`已把 ${username} 设为管理员`);
} else {
  await createUser({ username, password, nickname, role: "admin" });
  console.log(`已创建管理员 ${username}`);
}
await database().end();
