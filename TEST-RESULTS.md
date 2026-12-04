# 实际测试记录

生成时间：2026-11-20 16:19:57 Asia/Shanghai（UTC+8）。环境 Linux / Node v24.22.1。

## 最终运行

- `npm test`：**82 tests / 82 pass / 0 fail / 0 cancelled / 0 skipped**，Node 内置 node:test，无第三方依赖。
- `npm run check`：`PASS: 19 JavaScript modules syntax; 30 relative imports; manifest assets and 4 named hooks`
- DOM 冒烟（包外 linkedom，两个独立 Node 进程）：

```text
PASS DOM legacy: settings/draft/key/blacklist/toolbar/lifecycle/cleanup; external requests=0; observers=1
PASS DOM managed: settings/draft/key/blacklist/toolbar/lifecycle/cleanup; external requests=0; observers=0
```

DOM 命令：

```sh
IVL_DOM_MODULE=/workspace/iphonie-extraction-20261120/test-tools/node_modules/linkedom/esm/index.js node tests/dom-smoke.mjs legacy
IVL_DOM_MODULE=/workspace/iphonie-extraction-20261120/test-tools/node_modules/linkedom/esm/index.js node tests/dom-smoke.mjs managed
```

该绝对工具路径只在本次开发环境存在；工具不进入交付 ZIP。

## 覆盖的真实断言

1. 真实上游 parser + 包装：普通无标签消息不读、代码块/行内/HTML code 排除、实体/转义、旧属性协议、全角分隔、混合 Talk-Emo、边界长度。
2. 统一门禁：单句/整条/只生成/预取、别名 NFKC、明确黑名单、重复别名保守拒绝、无默认音色、参考音频无法绕过、无 Key 不发请求。
3. Fish 字段形状、完整 URL 与协议分离、中文情绪映射/S1、指纹含 endpoint/model/voice/text/emotion/speed/format，不含 Key。
4. 同请求去重、缓存复用、缓存 get/put 失败及 put 挂起时仍能生成/播放；真实 AudioCache 打开失败降级。
5. 失败不自动重发、下一句预取失败不重生、未知结果保护跨 engine 保留、手动解除不触发请求、同步异常清理 inflight；旧队列迟到异常不能停止新代际，单个资源 close 失败不阻断其他资源清理。
6. 停止 AbortSignal、聊天/编辑代际失效、迟到响应不播放/不缓存、播放失败取消预取、fetch/body 超时、下载大小上限、非音频拒绝、401 固定错误不回显 body。
7. HTTPS/loopback HTTP 白名单、带凭据/query/hash URL 拒绝；重定向/credentials/referrer 配置。
8. Key 会话与显式持久化、清理/存储异常、仅读本扩展槽位、不进入普通设置。
9. **抽取的 BrowserAudio 类**实际调用路径在模拟 AudioContext 下验证：解码缓存、unlock、正常完成、停止、Signal 取消、解码错误、关闭 context/释放缓存、不创建 Blob URL。
10. DOM 仿真验证设置草稿不影响运行态、Key 草稿/保存不泄漏、黑名单按钮和整条入口、保存不重复工具栏、生命周期/清理；托管 ChatSurface 模式没有 observer，传统模式没有 observer 递归。

## 没有测到 / 不能据此保证

- **所有 fetch、WebAudio 设备/解码器均为模拟**；MP3 测试字节只是识别头，不代表真实编码/音质验证。
- linkedom 是 DOM 仿真，不是真实无头 Chromium、CSS 布局或手机 WebView。未安装重型浏览器依赖。
- 未调用 Fish 或任何 LLM 付费服务；不证明模型可用性、CORS/CSP、账户授权或扣费结果。
- 未启动 SillyTavern/TauriTavern 本体、未实机安卓加载/播放、未操作用户电脑/VPS/手机。
- 没有进行插件商店、Git 远端或服务器发布。安装路径来自固定 SHA 的宿主源码，仍需用户实际文件访问与安装验收。

原始最终日志留在交付目录的父目录：test-final.log、check-final.log、dom-legacy-final.log、dom-managed-final.log。
