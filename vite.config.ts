import { defineConfig } from 'vite';

// Vite 配置文件
// 使用 defineConfig 以获得更好的类型提示和自动补全
export default defineConfig({
  // 开发服务器配置
  server: {
    // 设置开发服务器端口为 3000
    port: 3000,
    // 启动开发服务器时自动在浏览器中打开
    open: true,
  },
});