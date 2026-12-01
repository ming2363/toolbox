import { loadEnvFile } from "node:process";
// 测试统一读取 .env.test（指向 toolbox_test 库）
loadEnvFile(".env.test");
