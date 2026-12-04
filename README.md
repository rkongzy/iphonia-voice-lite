# iPhonia Voice Lite 0.1.16

这是 [ST-iPhonie](https://github.com/hey8v0/ST-iPhonie) 的公开 fork，在保留完整上游历史的 `main` 分支之外，默认分支 `voice-lite` 只保留普通聊天正文的分角色配音，不含模拟手机等功能。从上游真实语音源码中提取并重构，无需 Python manager、Node 后端、Extras 插件、MCP 或酒馆助手。

**这不是上游官方版本，尚未在真实安卓 TauriTavern 或 Fish 付费 API 上验收。** 上游与本仓库都没有项目级许可证，见 NOTICE。本仓库也不授予 MIT 或其他再分发许可。

## 1. 已完成 / 刻意没做

- 保留 `<tts>角色|情绪|文字</tts>`；兼容旧属性式 tts，并支持 `<Talk-Emo>角色|语言|"[happy] 文字"</Talk-Emo>` 迁移。
- 正文里每句台词旁边有原项目同款的五条声波按钮，点击该句即可生成并播放。整条播放最近一条助手消息、以及停止，都在扩展设置抽屉里，不会出现在每条气泡下面。
- 角色独立音色 ID、别名、明确黑名单；中文情绪映射复用上游，普通 Fish 方括号 / S1 圆括号。情绪的听感仍取决于模型，不保证任意描述都生效。
- 主回复提示注入可选，默认关。配音方式默认为「正文里顺手写」，也可改为「回复后单独配音」：正文模型不带配音规则，回复稳定后再按「规划模型」请求一次，把 `<tts>` 标签写回该条消息及其当前滑页。规划模型默认是酒馆当前模型（`generateRaw`），也可改为自定义 OpenAI 兼容接口，或在宿主提供 Connection Manager 时选用已保存的连接配置；自定义为浏览器直连，规则与中转地址相同（HTTPS/CORS，不要填 `/proxy/`），密钥单独存放。自定义接口和连接配置的规划请求有超时，点「停止」会中止进行中的请求。新回复提前生成、播放时预取下一句都默认关；打开并保存「新回复提前生成」后，会在回复内容稳定（单独配音还要等标签写回）后再后台生成并缓存，**从不自动播放，但确实可能花费 TTS 额度**。需要同时开启本机语音缓存。
- IndexedDB 音频缓存（本扩展独立数据库，默认约 100 MiB，最旧优先淘汰）；缓存错误/有界等待超时不阻止播放。PCM 引用缓存沿用上游 24 条 / 32 MiB 限制。
- 请求去重、网络/下载超时、取消、大小限制、代际检查和结果未知保护；没有付费请求自动重试或自动换接口。
- 触屏按钮、窄屏设置；角色设置改为打开独立的角色面板（紧凑列表、搜索、筛选、分组、别名合并、音色收藏夹、点进编辑），不再在抽屉里展开每个角色的整张表单；对照 TauriTavern 真实 ChatSurface v1 ABI 实现托管生命周期（内容处理器重写显示 HTML，participant 绑定点击）；传统 ST 保留受限 DOM observer。

**延期/不包含：** 「手动给楼层配音」、小手机「引擎」钱包与多套自定义预设、Fish 订阅/OAuth、参考音频克隆、默认音色回退、其他 TTS 引擎的专用功能、电话 DSP、嘴型、后台续播/锁屏播放、暂停续读、模拟手机/社交/绘画/音乐。不会在未选择「回复后单独配音」时悄悄另发文字模型请求。

## 2. 安装

仓库根目录直接包含 `manifest.json`、`index.js`、`style.css`、`core/`、`upstream/`。不需要 npm install / build；`package.json` 仅方便运行开发测试。

在 TauriTavern / SillyTavern 的扩展安装入口填入 Git 地址：

```text
https://github.com/rkongzy/iphonia-voice-lite
```

默认分支是 `voice-lite`，一般不必再填分支名。不要把 ZIP 或本地路径填进 Git 安装框，也不要走角色卡、聊天记录或技能包的 ZIP 导入。

已核实当前 TauriTavern `2.5.1`（`9e19cdfae3044ec95ca99b84e220abb5d3ca37d7`）仍只接受 HTTP/HTTPS Git 地址安装第三方扩展，没有扩展 ZIP 一键导入。

如果需要手工放置，把本分支内容放到：

```text
<实际data_root>/default-user/extensions/iphonia-voice-lite/
  manifest.json
  index.js
  style.css
  core/...
  upstream/...
```

不能多嵌一层文件夹。放置后重启宿主并启用。标准 SillyTavern 常见路径为 `data/<用户>/extensions/iphonia-voice-lite/`，仍以宿主实际数据目录为准。安卓数据目录可能受系统访问限制，优先用上面的 Git 地址安装。

路径与入口证据（固定 SHA）：
- [TT DataDirectory：default-user / global extensions](https://github.com/Darkatse/TauriTavern/blob/85dc99089e3fcc9d3a0aafc085564bd642895261/src-tauri/crates/tt-adapter-storage-core/src/file_system.rs#L28-L40)
- [用户 extensions 目录注入](https://github.com/Darkatse/TauriTavern/blob/85dc99089e3fcc9d3a0aafc085564bd642895261/src-tauri/crates/tauritavern/src/app/composition/repositories.rs#L244-L249)
- [discovery 检查目录与 manifest，无 .git 前置](https://github.com/Darkatse/TauriTavern/blob/85dc99089e3fcc9d3a0aafc085564bd642895261/src-tauri/crates/tt-adapter-extension/src/repositories/file_extension_repository/discovery.rs#L38-L76)
- [Git URL 安装 UI](https://github.com/Darkatse/TauriTavern/blob/85dc99089e3fcc9d3a0aafc085564bd642895261/src/scripts/extensions.js#L2488-L2530)

## 3. 第一次使用

打开“扩展设置 → iPhonia Voice Lite”。原版 ST-iPhonie 的设置/音色/Key 不会被读取或自动迁移。设置里可点“检查更新”；若文件确有更新，会提示“更新成功，准备刷新页面以生效...”，约 3 秒后自动刷新页面。已是最新或更新失败则不刷新。在“管理扩展”里更新本扩展且文件有变化时，同样自动刷新；更新其他扩展不受影响。

1. 默认完整端点为 `https://api.fish.audio/compat/v1/audio/speech`，协议选“Fish 兼容”。如果使用代理、反代或公益站，在「中转地址」填写其根地址（例如 `https://fish.example.com`），留空则直连上方端点。模型自由填写，初始示例 `s2.1-pro` **不代表已确认你的账号/端点可用**，不提供猜测的可用模型列表，也不自动发请求探测。
2. 填自己的 **Fish API Key**。Fish 官网订阅权益/积分不等于此处 API 额度，不支持订阅登录。密钥默认仅本次页面会话；勾选“保存到本机”才写本扩展专用 localStorage 槽位。输入框留空是保留现有 Key；清除用“清除密钥”。
3. “新增角色”，填写**标签中的实际角色名**和 Fish 音色 ID；不同写法填“别名”，逗号/顿号分隔。也可“从当前聊天收集角色”，它只建草稿，不选音色、不请求语音。**点击保存设置才生效**。
4. 要禁止某角色：该角色勾选 **“禁止此角色生成与播放语音” → 保存设置**。保存会停止当前请求/播放，未来任何入口都先拦截；已经送达 Fish 的请求不保证撤销计费。
5. 新模型回复需要带协议标签。默认配音方式是「正文里顺手写」：可选择开启“向主回复注入 `<tts>` 台词规则”，也可沿用角色卡已有协议。若改为「回复后单独配音」并保存，主回复不再注入这些规则；插件在回复写完后按「规划模型」再请求一次，把标签写进该条存盘正文（只替换匹配到的台词）。失败时可在设置里点「给最新回复配音」。没有标记的旧消息不会乱读。默认的「酒馆当前模型」需要宿主提供 `generateRaw`（SillyTavern 1.13.2+ / TauriTavern）；自定义接口和「酒馆连接配置」都不依赖它。规划请求有空闲和总时长超时；点「停止」会中止进行中的自定义接口和连接配置请求，迟到的结果不会写入缓存或标签。酒馆当前模型能否真正取消后台生成，取决于宿主的 `generateRaw` 是否接受中止信号；即使宿主不取消，本扩展也会丢弃迟到结果。规划会消耗所选文字模型的额度，不是 Fish TTS 额度。
6. 点台词旁边的声波即可生成并播放该句，或到扩展设置里点“整条播放”。安卓首次声音需用户点击解锁；被系统暂停后回到前台再点。没有实测后台/锁屏能力。

示例（保留正常可见对白，标签为朗读原文）：

```text
“你好呀。”<tts>阿青|开心|你好呀。</tts>
“暂时不要读我。”<tts>小白|calm|暂时不要读我。</tts>
<Talk-Emo>阿青|zh|"[happy] 这是迁移示例。"</Talk-Emo>
```

设置阿青的音色，给小白勾禁止。则整条播放也只会为阿青请求。旁白没有特殊默认音色：未配置的“旁白”不会生成；如果你主动给旁白绑定音色，它与其他角色一样受黑名单控制。

**正文呈现：** 显示用 HTML 会把 `<tts>` / `<i-tts>` / `<Talk-Emo>` 换成可见译文和声波，并隐藏原始标签。「正文里顺手写」时存盘的 `mes` 原文不会被本扩展改写；「回复后单独配音」会把配上的标签写进该条 `mes` 和当前 `swipes` 项，保存失败会回滚。TauriTavern 通过 ChatSurface 的 `registerContentProcessor`（`prepare` + `renderBase()`）重写显示 HTML，`prepareContent` 也可同步改写尚未挂上的 `.mes_text`，`didCommitContent` 绑定点击。若宿主提供 `messageFormatter.addHook`，会像原项目一样在 BEFORE_REGEX 打标记、AFTER_MARKDOWN 再画声波，避免正则和 Markdown 拆坏按钮。没有托管 API 的传统 SillyTavern 仍走消息扫描，必要时用 `messageFormatting` 回退。

若角色卡正则或其它格式化钩子在本扩展之前就把配音标签从显示 HTML 里剥掉，声波可能对不上位置；这时仍可从存盘原文用设置里的“整条播放”。代码块里的示例标签不会变成声波。

## 4. 黑名单与费用边界

- 单句、整条、手动只生成、自动提前生成、下一句预取，统一经过同一个请求前过滤函数。**不是生成后静音**；被屏蔽者连缓存播放也禁止。
- 角色/别名做 NFKC、首尾/重复空格、大小写归一化。UI 不接受重复别名；损坏设置若出现多个匹配，也保守拒绝，任何匹配黑名单优先。
- 没绑定音色 ≠ 黑名单，但本版本两者都不会请求；明确不存在默认音色/参考音频绕过路径。没有 Key 不发网络请求（已有本机缓存可以播放）。
- 自动功能默认全关。没有自动播放；“只生成并缓存”也会消耗额度，即使你之后没听。
- 相同进行中请求按完整指纹去重；指纹含实际请求 URL（填写中转时为拼接后的地址）、协议、模型、音色、文字、情绪、速度、格式，不含 Key。
- 网络中断、超时、取消已发送请求、5xx、无效音频等“结果未知”会锁住这句，防止后续预取/点击悄悄再扣费。只记录哈希，不存 Key 或台词；同源存储可用时跨刷新保留最近 500 个。先自行查 Fish 记录，再手动“解除失败保护”。解除只解除保护，不会自动请求。
- 任何 HTTP 错误均不自动重试。停止本地 fetch 不能保证上游停算/退款。缓存不可用时，**下次手动再次播放可能重新付费**，状态栏会提示。

## 5. 端点、Key 与网络

完整端点和协议是两项独立设置。留空「中转地址」时，请求发往上方填写的完整端点，不自动改路径、不猜模型可用性、不偷偷回退到别的服务。填写中转后，插件按所选端点协议补上官方路径（粘贴完整 URL 时会先去掉这些路径），仍然不会探测，也不会在失败时改用其他地址：

| 协议 | 请求结构（精简） |
|---|---|
| Fish 兼容 | `{model:"fish-audio/…", input, voice, response_format, provider:{options:{"fish-audio":{prosody:{speed}}}}}` |
| Fish 原生 | `{text, reference_id, format, prosody:{speed}}`，`model` 请求头；端点需自行完整填写 |
| 标准 OpenAI 兼容 | `{model, input, voice, response_format, speed}`；这里只是可自定义格式，不代表承诺支持其他厂商全部特性 |

字段依据 [上游 parameters.js L145–147](https://github.com/hey8v0/ST-iPhonie/blob/e38c1b4d79f8b1a33cccd978aa31bc18c3823f17/core/parameters.js#L145-L147) 与上游 Fish 「中转地址」的路径拼接方式。默认只发到你保存的完整端点；只有填写了「中转地址」才会改走该中转，不会在背后改用其他地址。无遥测、无 ST CORS proxy / 本地文件引用 / 第三方存储依赖。Android TauriTavern 没有酒馆 `/proxy/` 转发，请填写 `https://` 开头的中转，不要填 `/proxy/https://…`。服务端或中转会收到台词、音色情绪和 API Key；自定义远程端点和中转必须自己信任。中转必须允许 CORS；应用为 HTTPS 时中转也必须是 HTTPS。

只允许 HTTPS；可明确开启精确 loopback（localhost、127.0.0.1、[::1]）HTTP。拒绝其他远程 HTTP、账号密码 URL、query/hash 和重定向。安卓 loopback 指**手机自己**，不是电脑或 VPS。Fish 原生接口若受 CORS、WebView 或 CSP 限制，本版明确报错，不自动绕过；兼容端点和自行填写的中转也仍需真机验证。

Key 不进普通扩展设置、导出文件、缓存指纹或日志；不会从酒馆原有凭据或其他扩展取 Key。“本机保存”是**明文**，不是安全保险箱。任何同源恶意扩展/角色卡脚本都可能接触聊天、设置和 Key；这类脚本不是安全沙箱，不要安装不信任的脚本。

默认请求超时 120 秒；单份下载上限 32 MiB，响应必须识别为音频。切聊天、编辑、换 swipe、删消息、停用、移除、页面离开均停止本扩展已知任务。网络用 AbortController；WebAudio source 停止且销毁时关闭 context，不创建 Blob URL。原生解码过程不能保证被浏览器立即中断，但已失效结果不会开始播放。

## 6. 提取来源与兼容性

上游仓库：[hey8v0/ST-iPhonie](https://github.com/hey8v0/ST-iPhonie)，main 固定 **`e38c1b4d79f8b1a33cccd978aa31bc18c3823f17`**（原 manifest 1.0.3）。具体文件/修改/舍弃和哈希见 SOURCE-MAP.md、PROVENANCE.json。

这不是把另一个新插件冒充提取：协议解析、字节识别、WebAudio 播放、IndexedDB 缓存、连接丢失判断、SHA-256、安卓兼容补丁、Fish 情绪映射来自上述真实源码；原 providers/DialoguePlayer 的大体积耦合由新的独立门禁/请求/队列替换。修复了“预取失败吞掉后轮到该句又生成”的路径，不保留上游整套手机框架。

适配依据：[TT ChatSurface API](https://github.com/Darkatse/TauriTavern/blob/85dc99089e3fcc9d3a0aafc085564bd642895261/docs/API/ChatSurface.md)。声明 `hooks.chatSurface` 命名导出；托管模式注册 `registerContentProcessor` 与 participant，在 `prepare` / `prepareContent` 重写显示 HTML，在 `didCommitContent` 绑定声波点击，响应 signal/disposer，**不创建聊天 DOM observer**；非托管/标准 ST 才使用 observer。启停/删除沿用真实 manifest hooks。最低 ST 版本声明沿用上游 1.13.2，不代表本包实测过该版本。

**未验证：** 真实安卓 TT 加载、触屏布局/声音、真实 CORS/CSP、Fish 模型授权/音质/扣费、不同 ST/旧 TT 版本和长时间后台行为。测试报告不能替代这些验收。

## 7. 可复现测试（不连接任何付费服务）

Node 24.22.1 已运行：

```sh
npm test         # 内置 node:test，无第三方依赖
npm run check    # 全部 JS 语法、相对 import、manifest 资源及命名 hooks
```

可选 DOM 冒烟使用**包外** linkedom，未包含 node_modules，未依赖真实浏览器：

```sh
IVL_DOM_MODULE=/绝对路径/linkedom/esm/index.js node tests/dom-smoke.mjs legacy
IVL_DOM_MODULE=/绝对路径/linkedom/esm/index.js node tests/dom-smoke.mjs managed
```

结果和测试性质见 TEST-RESULTS.md。运行扩展本身不需要这些测试工具。
