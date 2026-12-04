# 真实提取 / 修改 / 舍弃映射

上游 main SHA：`e38c1b4d79f8b1a33cccd978aa31bc18c3823f17`。文件前缀均注明来源，机器可读的原始/交付文件 SHA256 见 PROVENANCE.json。

| 本包 | 实际上游 | 处理 |
|---|---|---|
| upstream/protocol.js | core/protocol.js | 原源码保留，前加来源；core/parse.js 包装其 parseDialogue/FREE_FORMAT/默认/旧协议，新增 Talk-Emo、HTML code 区域排除 |
| upstream/audio-bytes.js | core/audio-bytes.js | 原字节识别、MP3 帧修复/错误描述，前加来源 |
| upstream/hash.js | core/hash.js | 原 SHA256 与非 secure-context 兼容实现，前加来源 |
| upstream/compat.js | core/compat.js | 原安卓/旧 WebView polyfills，前加来源 |
| upstream/idb.js | core/idb.js 前半部分 | 保留连接丢失判断等；删除会探测手机/相册/音乐等无关数据库的诊断代码 |
| upstream/cache.js | core/cache.js | 真正复用 IndexedDB audio/meta/sums 与淘汰、断线重连逻辑；改独立数据库名，删除缺 endpoint 的旧 requestHash；增加打开超时；独立设置 100MiB 预算 |
| upstream/browser-audio.js | core/player.js 中 BrowserAudio（L38–220） | 真正提取播放器类、解码容错、PCM 缓存、解锁、停止/关闭；去 mouth 依赖和视觉小说/电话 DSP，补独立工具依赖 |
| upstream/fish-emotion.js | core/parameters.js L158–159/L177/L188–215 | 提取 S1 词汇、中文情绪词典、namedEmotion；emotionTag 缩减为 Fish 分支，支持带前缀模型 ID；不是自造中文情绪标签 |
| core/request.js | core/parameters.js L145–147、core/providers.js buildRequest L38–55；中转规范化参考上游 relayUrl / FISH_PATHS 与 fishBase | 独立重构请求构造，复用真实字段结构；保留 Fish 兼容/原生形状，移除参考音频/全局默认声线/多厂商路由与隐藏代理；显式「中转地址」按协议拼接官方路径，不移植探测、自动识别或酒馆 /proxy/ 转发 |
| core/engine.js | 上游 DialoguePlayer 的队列/预取理念，非整类复制 | 新实现统一角色门禁、端点完整指纹、去重、代际/取消、未知结果保护；预取结果同时记成功和失败，失败绝不变回一次 make |
| core/prepare.js | 上游 index.js processReceivedStoryReply / settledReply 与 player.prepare 的时机，非整文件复制 | 等回复正文稳定后再后台生成并缓存，不自动播放；MESSAGE_UPDATED 在正文未改时不中止；不移植小手机/绘图 |
| core/voice-plan.js、core/plan-host.js、core/plan-settings.js | 上游 core/voice-plan.js 与 host-pictures.js planReply / insertVoiced，去掉单独配图与正文范围 | 回复后单独配音：正文稳定后按所选规划模型再请求一次（默认酒馆当前模型，也可为自定义接口或连接配置），把台词标签写回该条消息与当前滑页；停止会中止进行中的规划请求，迟到结果不写入缓存或标签；默认仍是正文里顺手写；不移植手动给楼层配音或小手机工具 |
| core/plan-llm.js | 上游 core/llm.js 的 customRequest / tavernProfileRequest / apiBase / asMessages / answerRoom / replyText 与空闲/总时长超时，去掉引擎钱包、多预设和酒馆 /proxy/ | 规划模型：默认酒馆当前模型；自定义接口浏览器直连；宿主有 ConnectionManagerRequestService 时可选连接配置。规划请求带超时与 AbortSignal；密钥走独立 KeySession 槽位 |
| core/typography.js | core/protocol.js 的 renderDialogue / markDialogue / waveMarks，style.css「Chat waves」 | 按 parseLines（DEFAULT / LEGACY / FREE / Talk-Emo）重写显示 HTML；类名与 data 属性改为 ivl- 前缀，避免与 ST-iPhonie 同时加载冲突；视觉仍对齐原五条声波。不移植小手机面板 CSS |
| core/layers.js | core/layers.js | 提取分组列表 tidyGroups / layerTree / arrangeRows，去掉画风/卡片分区特有字段以外的逻辑 |
| core/roles.js、core/roles-panel.js、core/names.js | ui/roles.js、core/routes.js 的别名整理、core/auto-voice.js 的收藏夹形状、ui/swipe-list.js 的左滑操作 | 把原项目角色 App 的列表/搜索/筛选/分组/合并/收藏夹/编辑页搬到扩展抽屉外的近全屏面板；去掉小手机外壳、外貌/资料、多引擎页签、自动挑音色和音色列表探测。settings.js 在规范化时为旧角色补上稳定 id |
| index.js/style.css/core/settings.js/keys.js/transport.js/tests | 本地新增 | 小型设置、正文声波、设置抽屉里的整条播放与停止、ChatSurface 内容处理器与 messageFormatter 钩子、宿主生命周期；Key 独立会话/本机槽位；有界网络/缓存等待；无远程发布/安装脚本 |

明确没有携带/执行：`ui/phone.js`、`ui/phone.css`、`core/chats.js`、`core/moments.js`、`core/app-store.js`、`core/music.js`、`core/image-engines.js`、`core/paint-store.js`、相应 UI、vendor、tokenizers、原项目依赖安装脚本与 Git 历史。也没有拷贝独立 FISH-TTS-TT 或其他插件的代码。

上游关键源码固定链接：
- https://github.com/hey8v0/ST-iPhonie/blob/e38c1b4d79f8b1a33cccd978aa31bc18c3823f17/core/protocol.js#L19-L79
- https://github.com/hey8v0/ST-iPhonie/blob/e38c1b4d79f8b1a33cccd978aa31bc18c3823f17/core/player.js#L38-L220
- https://github.com/hey8v0/ST-iPhonie/blob/e38c1b4d79f8b1a33cccd978aa31bc18c3823f17/core/cache.js
- https://github.com/hey8v0/ST-iPhonie/blob/e38c1b4d79f8b1a33cccd978aa31bc18c3823f17/core/parameters.js#L145-L159
- https://github.com/hey8v0/ST-iPhonie/blob/e38c1b4d79f8b1a33cccd978aa31bc18c3823f17/core/parameters.js#L177-L215
- https://github.com/hey8v0/ST-iPhonie/blob/e38c1b4d79f8b1a33cccd978aa31bc18c3823f17/core/providers.js#L38-L55
