# AGENTS.md — dsh-token-stats

面向 AI agent 与协作者的开发指南。**读这里再动手**，尤其"关键机制"和"重要注意事项"，记录了本项目踩过的大量坑。

## 项目是什么

一个 **DeepSeek Harness（DSH）双面（Host + Client）插件**：在 DSH Web UI 的**设置**面板里展示 Token 消耗统计。

- 设置面板新增 **Token 统计** 页（`settings.section`，order 25，位于"模型/插件/智能体预设"之后）。
- **近 7 天 / 近 30 天** 两个 Tab（均包含今天）：堆叠柱状图（每天 × 每个模型）+ 饼图（每个模型区间总消耗）。图例与悬停显示「模型 · provider」（v1.12.0，issue #4；provider 为空回退纯模型名）。**柱顶标注当天总量 + 悬停整日聚合浮窗**（v1.13.0，issue #6）：浮窗一次给出当日总量、当天每个模型的明细与当天命中率。
- **汇总卡含缓存命中率**（v1.12.0，issue #2）：`cacheRead / (input + cacheRead)`，柱状图悬停追加当天命中率。
- **GitHub 风格热力图**：近一年每日活跃，天数随容器宽度自适应（最多 365 天）。
- **套餐余额读数**：composer 工具行内联显示当前 provider 的余额/用量（参考 dsh-musage，MIT），跟随当前模型自动切换；**可按 provider 开关**（v1.12.0，issue #3，设置页卡片开关 + host 持久化）。
- 数据来自 DSH **会话日志**（`assistant/message` 的 `usage`），按本地日 × 模型（`provider::model`）聚合，历史自动回填；**fork 继承前缀不重复计数**（v1.12.0，issue #1）。

## 目录结构

```
dsh-token-stats/
├── package.json          # ESM 双面包：dsh.client: {platform:"web"} + exports(., /client, /typert, /package.json)
├── index.js              # Host 半：TokenStatsService（TypertRemoteService 子类，类插件）
├── bailian-quota.js      # 百炼 Token Plan 纯函数层（ACS3 签名/网关信封/窗口解析，零 DSH 依赖，node:crypto）
├── client.js             # Client 半：window.__ModuleLoader__.load bundle（设置页 Slot UI + Remote 调用）
├── typert.host.js        # Typert Host manifest：tokenStats Remote 服务的 schema/调用描述
├── cordis.patch.yml      # dsh bundle patch（挂载行）
├── .github/workflows/release.yml  # 打 v* 标签时构建并发布 GitHub Release
├── scripts/smoke-store.mjs   # store 持久化冒烟（TOKEN_STATS_PLUGIN 指定被测 index.js；缺省测本包 index.js）
├── scripts/smoke-seed-dedup.mjs # fork 继承前缀去重回归（issue #1：inheritedEventCount 切点/标记回退/全继承/live 防御/旧 store 重扫自愈）
├── scripts/smoke-quota-toggle.mjs # 套餐开关点击链路行为回归（issue #5：vm 渲染真实组件+模拟点击，钉住 nextOn→nextHidden 极性）
├── scripts/smoke-bar-tooltip.mjs # 柱状图悬停/标注回归（issue #6：无原生 title、柱顶总量标注、整列命中区、整日聚合浮窗、无消耗/命中率边界）
├── scripts/smoke-quota.mjs   # quota 路径冒烟（stub _httpGet/_quotaApiKey 驱动各 provider fixture）
├── scripts/smoke-bailian.mjs # 百炼纯逻辑冒烟（ACS3 金标准向量/请求形状/信封/窗口/display，66 断言）
├── scripts/smoke-robust-host.mjs    # 0.1.7 容错回归：host init 在恶劣 seam 下不抛
├── scripts/smoke-robust-client.mjs  # 0.1.7 容错回归：client apply 在恶劣 seam 下不 reject
├── scripts/smoke-settings-nav-icon.mjs # 设置导航图标回归：settings.section.icon 槽 + 两种外壳形状下不双图标
├── scripts/smoke-typert.mjs         # 用部署侧 dsh-typert-loader 真校验器跑 TYPERT manifest
├── scripts/smoke-compat.mjs         # 用部署侧 dsh-app-boot 的 evaluatePluginCompatibility 预检本包 manifest
├── scripts/repro-client-mount.mjs   # 用部署侧真 client 网关跑 $mount，验证 client 描述符能挂上
├── scripts/repro-strict-dispatch.mjs # 用部署侧真 TypertRegistry+Gateway 跑 invokeRpc（0.2.0 strict dispatch 回归；v1.12.0 起驱动全部 7 个 Remote 方法 + credentials stub + 密钥不回显断言）
├── scripts/repro-all-manifests.mjs  # 全组合 typert manifest 注册冲突排查（手动诊断用）
├── scripts/repro-profile-boot.mjs   # 启动预演：真实 loadProfileDirectory+composeEntries 跑本机 profile，断言本 bundle 不被静默跳过
├── scripts/probe-mimo.mjs           # MiMo 端点探针：按凭据 ref 扫各区域主机的候选配额路径（不打印 key）
├── scripts/probe-mimo-nocookie.mjs  # MiMo 免 Cookie 探针：5 种鉴权形态 + key 换 token 的 POST 探测（不打印 key）
├── scripts/probe-mimo-session.mjs   # MiMo 会话机制探针：401 是否带 Set-Cookie + 扒 SPA bundle 找账户 API 面
├── scripts/probe-bailian.mjs        # 百炼 AK/SK 全链路只读探针（ACS3 换 token→loginInfo→usage/subscription/addon；不打印密钥；无凭据时打印 RAM 配置指引 exit 0）
├── scripts/bailian-workspace-init.mjs # 修 BailianGateway.Team.NotAuthorised：官方 workspace init 的步 0-5 授权子集（CreateUser→ListWorkspaces→ChangeUserPermissions），**跳过步 6-8 后付费开通（计费副作用）**
├── AGENTS.md             # 本文件
├── README.md
└── LICENSE               # MIT
```

## 关键机制

### 1. DSH 正式插件 = 三件套（Host / Client / Typert）

一个"正式"（非动态运行时）DSH 插件需要**三个文件协作**，缺一不可：

| 文件 | 作用 | 被谁加载 |
|---|---|---|
| `index.js` | Host 半：Cordis **类插件**（导出 Service 类），注册 `tokenStats` 服务 | cordis loader（composition `insert` 行） |
| `client.js` | Client 半：浏览器 UI bundle | `client-modules`（扫描 `dsh.client` 声明 → 注入 `window.__DSH_BOOT__`） |
| `typert.host.js` | 描述 `tokenStats` 服务的 Remote 方法（wire schema / invocation） | `typert-loader`（扫描包的 `./typert` 导出） |

三者的**关键名字必须一致**：
- `index.js` 导出的类名 → `TokenStatsService`
- `typert.host.js` 的 `model.services[].key` / `exportName` → `tokenStats` / `TokenStatsService`
- `client.js` 的 `CLIENT_REMOTE` 描述符 id → `dsh-token-stats#tokenStats/getStats`，调用走 `ctx.get("remote.tokenStats").getStats()`
- `package.json` 的 `exports`：`"."`、`"./client"`、`"./typert"`、`"./package.json"`（**必须**有 `./package.json`，否则 `require.resolve("<pkg>/package.json")` 失败）

### 2. Host 半：类插件 + Remote 方法

```js
export class TokenStatsService extends TypertRemoteService {
  static inject = [];
  constructor(ctx, config) {
    super(ctx, "tokenStats");   // 必须传精确服务键，否则 validateName 抛错
  }
  [Service.init]() {
    markRemoteMethod(this, "getStats", "getStats");
    // 在这里初始化采集（事件监听、回填）
  }
  async getStats() { ... }
}
```

- `TypertRemoteService` 来自 `@deepseek-ai/dsh-typert-protocol`，构造函数 `ctx.reflect.provide(name, this)` 注册服务。
- **不要导出插件对象 `{apply}`**；导出 Service 类即可（`isConstructor` 为真时 `new Callback(ctx, config)` 实例化）。

### 3. Remote 标记不能直接用装饰器语法

Node ESM 不支持 Stage 3 装饰器（`@Remote("x")` 直接写会 `SyntaxError`）。用与 `dsh-archive-manager` 相同的 `markRemoteMethod(instance, method, exportName)` 手动驱动 `Remote()` 装饰器，并在 `[Service.init]()`（构造后、发布前）调用。

### 4. 数据采集：会话日志是唯一权威源

- **LIVE**：`this.ctx.on("session/event", handler)`。根组合挂载的插件 ctx 是 untagged，`dsh-scope` 的 `scopeTarget` 过滤器会放行（`tag === undefined → true`），所以**能收到所有会话**的追加事件。
- **只有 `assistant/message` 事件带 usage**：`event.data.usage`（TokenUsage）+ `event.data.message.source`（`{ kind: 'model', provider, model }`）给出模型归属。`total = input + output + cacheRead + cacheWrite`（不把 reasoningTokens 重复计入 total）。
- **HISTORY**：`this.ctx.get("sessionQuery")` → `listSessions()` + `readSession(id)` 一次性回填（并发 4）。只用 `ev.time < 插件启动时间` 之外的全部历史（实际上通过水位线去重，无需按时间切分）。
- **DEDUP 水位线**：`_watermark: Map<sessionId, maxSeq>`。实时监听和回填两条路径都做 `if (seq <= wm) skip; wm = seq; fold`（同步 check-and-set，单线程下无竞态），**任何一条先到谁计数，绝不重复**。
- **FORK 继承切点（v1.12.0，issue #1，勿回退）**：水位线只覆盖「同一份日志内部」；DSH fork / seeded subagent 会话会把父日志前缀**原样复制**进子会话（seq/time/message.id 全同），跨会话副本必须靠 DSH 的继承标记排除：
  - `sessionQuery.readSession(id)` 返回 `{ session: header克隆, inheritedEventCount, events }`——`header.isSeeded` 为真时 **`seq < inheritedEventCount` 的事件全是继承副本，跳过不 fold**（水位线照常推进）。`inheritedEventCount = 0`（显式空前缀）必须全部计数，别误判。
  - 宿主未返回 `inheritedEventCount` 时回退：扫描**最后一个** `session/end-seed { inherited: true }` 标记（`buildForkSeed` 把它放在 seq = boundary+1 = 切点；fork 的合成收尾事件在标记之后、不带 usage）；`isSeeded` 但无计数也无标记 → 整段日志视为继承（DSH Session 构造器不变量：seeded 快照要么有标记要么 `inheritedEventCount === log.length`）。
  - live 路径防御：`_onSessionEvent` 跳过 `event.seq < session.inheritedEventCount`（当前 DSH 构造期 seed 走 `log.push` **不 emit** live 事件，此检查兜底未来漂移）。
  - **`STORE_VERSION` 1→2**：版本不匹配触发全量重扫，已被副本污染的历史聚合**自愈**，无需手动删 stats.json。回归：`npm run smoke:seed`。
- **PERSIST 落盘**：聚合（`_byDay`）、水位线、`_folded`（已完整回填的会话集合）、`_modelMeta` 持久化到 `<DSH_HOME>/data/dsh-token-stats/stats.json`（`DSH_HOME` 读进程环境变量，缺省 `~/.dsh`；会话池是全局的，存储也放全局而非 profile 下）。变更后 1.5s 防抖写盘（tmp+rename 原子替换），`ctx.effect` 的 disposer 里同步 flush。**冷启动跳过 `_folded` 里的会话（不读 `readSession`），只扫新会话**；文件缺失/损坏/version 不匹配时退化为全量扫描。删除该文件可强制全量重扫。
- 实时监听从插件激活起累计；回填处理插件激活前的历史；两者通过水位线无缝合并。

### 5. Client 半：bundle 格式

Client 半必须是 `window.__ModuleLoader__.load({ id, factory })` 格式（否则报 "loaded without registering via __ModuleLoader__.load"）：

```js
window.__ModuleLoader__.load({
  id: "dsh-token-stats",
  factory: (require) => {
    var module = { exports: {} }; var exports = module.exports;
    const React = require("react");
    async function apply(ctx) { ... }
    exports.apply = apply;
    exports.inject = ["slots", "remote"];
    return module.exports;
  }
});
```

要点：
- `exports.inject` 声明依赖。用 `ctx.slots` 必须声明 `"slots"`；`remote.tokenStats` 命名空间是**自挂载**的（见下），用 `ctx.get("remote.tokenStats")` 读取，不要把它写进 inject。**官方命名空间（如 `remote.credentials`）必须写进 inject**——cordis 取服务属性强制 inject 声明，缺了报 `cannot get property "remote.credentials" without inject`（v1.5.5 修复）。v1.8.0 起本插件不再用官方凭据命名空间，inject 就是 `["slots", "remote"]`；将来若再取 `remote.*` 官方服务，记得同步加回。
- **Remote 命名空间必须自挂载**：`await ctx.remote.$mount(CLIENT_REMOTE)`（`dsh-api-remotes` 只挂载官方命名空间）。描述符与 `typert.host.js` 的 invocation 一一对应；浏览器没有 zod，用 passthrough schema（`{ parse: (v) => v }`）——**且每个 strict codec 必须带 `create:` 工厂**（0.1.7 的客户端 typert remote store 与 typert-loader 同契约，缺 create 会让 `$mount` 抛 "has no create() factory" → 命名空间挂不上 → "Remote 未就绪"，v1.5.1 就栽在这里；离线复现见 `scripts/repro-client-mount.mjs`）。
- **CSS 注入**用 `document.createElement("style")` + `ctx.effect(() => () => styleTag.remove())` 清理（动态插件的 `styles.insert` 在这里不存在）。
- **轮询/延迟**用浏览器原生 `setInterval`/`setTimeout`，在 `React.useEffect` 里返回清理函数。
- **宽度自适应**用 `ResizeObserver` 监听页面容器，热力图天数由宽度计算（`weeks = min(floor((w - pads)/(cell+gap)), 53)`，`days = min(365, weeks*7)`）。
- **统计页显示口径（v1.12.0）**：① 缓存命中率 = `cacheRead / (input + cacheRead)`（input 是未缓存输入——DSH token-meter 把 `inputTokens` 映射为 `uncachedInputTokens`；cacheWrite 不计入分母），汇总卡第 4 张 + 柱状图悬停追加当天值，分母为 0 显「—」；② host 聚合键本就是 `provider::model`，client `buildRange` 必须携带 provider，图例/悬停经 `modelLabel()` 显示「模型 · provider」（provider 为空回退纯模型名，issue #4）。
- **柱状图悬停与标注（v1.13.0，issue #6）**：柱段里**不再放原生 `<title>`**（一次只能显示一个模型、样式不可控），改为「每天一个覆盖整列高度的透明命中 rect + 自绘 HTML 浮窗」——指向该列任意位置即弹出当天浮窗（同一天的多个模型共用一个浮窗），浮窗内一次给出：当天日期、**当日总量**、当天**每个模型**的明细（色点 + 「模型 · provider」+ token 数，按消耗降序）、当天缓存命中率；当天 `total === 0` 显示「当日无消耗」。柱顶另标当天总量（10px、`var(--dsw-alias-label-secondary)`），`plotTop` 抬到 22 留位；7 天全标，天数多时按真实 `step = plotW / n` 抽样（步长 `ceil(标注最小宽 / step)`），且**最后一天（今天）必标**。浮窗容器 `.ts-bar-wrap` 是 `position:relative`，浮窗 `position:absolute` 且左右贴边自动夹紧。回归：`npm run smoke:bartip`。
- 设置页注册：`ctx.slots.inject("settings.section", () => ctx.slots.register({ name: "settings.section", id: "token-stats", order: 25, label: () => SETTINGS_LABEL }, TokenStatsPage))`。
- **设置导航图标（两套外壳并存，v1.9.0 起）**：
  - **DSH 0.2.2-rc.1+（新路径）**：宿主新增 `settings.section.icon` 槽，插件按 **section id** 注册图标组件即可——`ctx.slots.inject("settings.section.icon", () => ctx.slots.register({ name: "settings.section.icon", id: SETTINGS_SECTION_ID, order: 25 }, TokenStatsNavIcon))`。id 必须与 `settings.section` 贡献的 id 完全一致（`token-stats`），不匹配的 id 永不渲染；组件收到 `size`（像素）与 `active`，**按钮、label、装饰性 `span.navIcon` 容器都由外壳拥有**，图标命中时外壳不再画通用齿轮。图标用 `currentColor` 描边（stroke-only、viewBox 24×24、stroke-width 2），随原生 hover/active 颜色变化。
  - **DSH 0.1.x–0.2.1（旧路径，保留兼容）**：没有该槽，外壳给每个外部 section 统一画通用齿轮，且齿轮是 nav button 的**直接 `svg` 子元素**。client.js 里 `registerSettingsNavIcon(SETTINGS_LABEL)` 用 MutationObserver 给 `[role="dialog"] nav button` 中文本等于 section label 的行打 `data-dsh-token-stats-settings-nav` 标记，CSS 再隐藏 `>svg:first-child` 齿轮、用 `currentColor` mask 画 chart-column Lucide 图标（16px）。换图标只需替换 CSS 里 data URI 的 SVG path（Lucide，24×24，stroke-width 2，stroke 用 black——mask 只取 alpha）。
  - **两条路必须互斥**：0.2.2-rc.1 起外壳把图标包进了 `span.navIcon`，`button > svg:first-child` **再也匹配不到核心齿轮**，若旧 CSS 回退继续生效，就会出现「自定义图标 + 核心齿轮」双图标。因此 `registerSettingsNavIcon` 现在先按 nav button 的**第一个元素子节点**判定外壳形状（`SVG` = 旧外壳直接画齿轮；`SPAN` = 0.2.2+ 的 `span.navIcon` 包装），**只有旧形状才打标记**；新形状下图标由槽贡献，标记必须缺席。回归用例见 `scripts/smoke-settings-nav-icon.mjs`（`npm run smoke:navicon`），它同时断言槽 id 与 section id 一致、SVG 形状、以及两种外壳形状下的标记行为。

### 6. 标准安装 = dsh bundle（package.json 声明 + 包内 cordis.patch.yml）

本插件是**标准 DSH bundle**：`package.json` 的 `dsh.bundle.patch` 指向包内 `cordis.patch.yml`。用官方 `dsh plugin` 命令安装：

1. `dsh plugin --profile web add <本地路径或包>`：pnpm 把插件装成 profile 的 npm 依赖（本地路径走 `link:` 软链，改代码即生效），并把包名追加到 profile `package.json` 的 `dsh.profile.bundles`。
2. 启动时 DSH 应用包内 `cordis.patch.yml` 的 `- insert:` 行挂载插件（**不要**再在 profile 的 `cordis.patch.yml` 里手工插一行，否则同一 id 重复挂载）：

```yaml
# cordis.patch.yml（随包分发）
- insert:
  - id: token-stats
    name: '@duke-dsh-plugins/dsh-token-stats'
```

3. 重启 DSH。**必须重启**，Host 加载、typert 注册、client bundle 注入都在启动时发生。
4. 卸载：`dsh plugin --profile web remove dsh-token-stats`（自动从 bundles 列表移除）。

### 7. 套餐余额（getQuota，参考 dsh-musage MIT 实现）

`tokenStats.getQuota(provider, force)` 给 composer 工具行的内联读数供数；`tokenStats.getAllQuotas(force)` 并行拉全部 8 个 provider（设置页「套餐余额」区块用，返回 `{ quotas: Record<provider, QuotaValue> }`）：

- **凭据**：`ctx.get("credentials").resolve(ref)`；ref 候选遵循设置页派生规则 `<ROUTE>_API_KEY`（`provider.toUpperCase().replace(/[^A-Z0-9]+/g,"_")+"_API_KEY"`，见 `dsh-client-ui-settings-models` 的 `deriveKeyRef`）+ 各 provider 的内置默认 `apiKeyEnv`（deepseek-official 路由实际用 `DEEPSEEK_API_KEY`，见 `dsh-base/cordis.patch.yml`）。无 credentials 服务时回退 `process.env[ref]`。**不要**自己存 keys。`_quotaApiKey(provider)` 返回 `{ apiKey, apiKeyRef, cookie, cookieRef }`；`_quotaActiveRef[provider + ":api" | ":cookie"]` 缓存上次命中的 ref 保持粘性。**v1.6.0 引入的 mimo `apiKeyRefs` 双通道已在 v1.7.0 移除**——其余 6 个 provider 是单 `refs` 数组，mimo 只剩 `cookieRefs`。
- **HTTP**：宿主全局 `fetch` 优先（Electron/Node 18+ 必有），`AbortSignal.timeout(15s)`；`typeof fetch !== "function"` 时回退 `ctx.get("subprocess")` spawn curl（musage 的形态）。zhipu 的 `Authorization` **不加** `Bearer ` 前缀（`authStyle: "raw"`）。`_httpGet/_curlGet(url, cred, authStyle, extraHeaders)` 的第 4 参是 provider 专属请求头（仅 mimo dashboard 用 `accept-language: en`），fetch 与 curl 两条路径都要带上。
- **mimo（小米 MiMo Token Plan，v1.8.0 起与其他 provider 同规则）**：⚠️ **MiMo 没有开放任何 API Key 配额接口**，v1.6.0 的 Bearer 探测链是错的（详见下方「MiMo 401 事故」）。现在的形态：
  1. **没配 Cookie = `unconfigured`**（v1.8.0，用户反馈：mimo 不能强制显示，要和其他 provider 一样）——composer ⚠「未配置」、设置页无卡片。`_mimoLocalUsage()`（从会话日志聚合 `_byDay` 里筛 MiMo 模型，provider 含 `xiaomi`/`mimo`，或 provider 为空时模型名含 `mimo`；与 client `PROVIDER_ALIASES` 同一套包含回退）**不再作为默认读数**，只在第 4 条的 auth_failed 降级路径出现。
  2. **配了 Cookie = 官方读数**：`_fetchMimoOfficial(cookie)` 打 `platform.xiaomimimo.com/api/v1/user/usage`（带 `accept-language: en`），这是 **MiMo 桌面端 IPC `mimo:getUserUsage` 的同一条链路**，返回 `{ percent, resetDate }`——**`percent` 是「剩余」百分比**（账户菜单「剩余用量 78%」），所以 `weeklyPct = 100 - percent`，`balanceText = "剩余 78%"`。⚠️ 语义别搞反：旧 `/api/v1/tokenPlan/usage` 的 `items[].percent` 是**已用**比例。
  3. 端点 404/不可用时退到旧版 `/api/v1/tokenPlan/detail` + `/api/v1/tokenPlan/usage`（已用比例 + `currentPeriodEnd` 重置；`expired:true` → `plan_expired`；**detail 必须先 fetch**）。业务 `code:401`、HTTP 401/403、缺必需 Cookie 名 → `auth_failed`。
  4. **`auth_failed` 静默降级回本地用量**（不向用户报错，Cookie 过期不该变成刺眼的错误卡）；`plan_expired` / `parse` / `rate_limited` / 5xx 如实上报。Cookie 必含 `api-platform_serviceToken` + `userId`（CodexBar docs/mimo.md）。
  5. **最小 cookie jar（`_absorbMimoCookie`）**：每个 dashboard 响应后把 `Set-Cookie` 里属于 MiMo 的条目（`_httpGet` 用 `res.headers.getSetCookie()` 回传，curl 回退路径拿不到）吸收进 cookie 串，**并用宿主 `ctx.get("credentials").set(cookieRef, next)` 写回官方凭据库**——这样服务端续发的会话能跨轮询、跨重启生效，语义等价于浏览器 cookie jar。**服务端大多数响应根本不下发 `Set-Cookie`**（不依赖它：空/缺 `setCookie` 时原样返回 null，cookie 不动、读数照常、凭据库零写盘），所以下面几条边界都要守住：
     - 只吸收 jar 里已存在的 cookie 名 + 已知四个（`api-platform_serviceToken`/`userId`/`api-platform_ph`/`api-platform_slh`），服务端塞别的 cookie 不污染用户粘贴的内容。
     - **删除语义**：空值或 `Max-Age=0` 表示删除该 cookie（浏览器行为），不能置空——置空会发出 `api-platform_serviceToken=`，等于带着坏 cookie 去请求。
     - 全部会话 cookie 被清空 → `credentials.unset(cookieRef)` 删掉凭据，而不是写一个空串（下一轮自然退回本地用量，而不是带着空 cookie 反复 401）。
     - 值没变不写盘；解析只取第一段 `name=value`，`Path/HttpOnly/Max-Age` 是属性。
     - 吸收后**同一轮内后续请求立刻用新 token**（`jar()` 包装器在每次请求后重绑 `cookie` 变量）。
     - 对应冒烟用例：`mimo J/K`（轮换）、`L`（不下发）、`M`（删除）、`N`（全清空）。⚠️ 这只是"服务端在响应里续发"这一层；**MiMo 没有任何 refresh 接口**（平台 API 只有 `genLoginUrl`/`logout`/`admin/embed`，见 `/static/main.*.chunk.js`），会话彻底失效后只能靠 `/sts?sign=…` 的 SSO 重签，而那条链需要 `account.xiaomi.com` 的账号会话——无状态 HTTP 客户端拿不到，401 响应实测也不带 `Set-Cookie`。

  凭据 ref 只剩 `cookieRefs: [XIAOMI_MIMO_COOKIE, XIAOMI_TOKEN_PLAN_CN_COOKIE, MIMO_COOKIE]`（**不再有 `apiKeyRefs`**，填 API Key 对配额毫无作用）。**v1.8.0 起 Cookie 没有 UI 入口**（设置页的「MiMo 官方剩余用量」输入行已随卡片常驻逻辑一起删除），唯一配置途径是环境变量——为此 `resolveOne` 改成 credentials 凭据库未命中也回退 `process.env[ref]`（此前只有 headless 无 credentials 服务才看 env；对其他 provider 只是多一条宽松路径，credentials 仍优先）。
- **MiMo 401 事故（v1.6.0，勿回退）**：症状是 composer 读数长期显示 401。根因**不是** key 失效——用户的 `tp-…` key 在 `token-plan-cn.xiaomimimo.com/v1/models` 返回 200 完全有效；v1.6.0 把 Bearer 探测链打到了 `platform.xiaomimimo.com/api/v1/tokenPlan/usage`（只认小米账号会话的 dashboard 接口），而 token-plan 主机上那些路径全是 404、dashboard 上一律 401，于是链子走完只剩最后一个 401。实测结论：token-plan-{cn,sgp,ams} 与 api. 主机**只有 OpenAI 兼容 `/v1` 推理 API**；**key 与区域强绑定**（CN key 在 sgp/ams/api 一律 401 `invalid_key`）；`api-platform`/`account`/`open.xiaomimimo.com` 域名不解析；没有 key→token 交换接口。复现/复查用 `npm run probe:mimo`（按 ref 扫各主机候选路径）与 `npm run probe:mimo:nocookie`（5 种免 Cookie 鉴权形态 + key 换 token 的 POST 探测），两者都只打真实凭据、**不打印 key**。
- **opencode-go（OpenCode Zen "Go" 订阅，v1.10.0 起预埋）**：官方有**正式 JSON 接口**，不用扒 HTML。
  1. **端点**：`GET https://opencode.ai/zen/go/v1/usage`（与 Go 仪表页同源），鉴权 `Authorization: Bearer <Go API key>`（无凭据上游返 401 `{"type":"error","error":{"type":"AuthError"}}`）。`/zen/go/v1/usage` 是社区通用路径；同族 `/inference/go/v1/usage` 也返 401，`/zen/go/v1/{usages,limits,balance,…}` 全 404。
  2. **响应**：`{ "usage": { "rolling": {status, percent, resetsAt}, "weekly": {...}, "monthly": {...} } }`。窗口语义 = **rolling 5 小时滚动 / weekly 7 天 / monthly 30 天**。
  3. ⚠️ **`percent` 是「已用」百分比**（剩余 = 100 - percent），语义别搞反——两个独立来源一致：一个第三方 DSH 插件按 `remainingOf(percent) = 100 - percent` 渲染，另一个按 `usedUsd = limit_usd * percent / 100` 推导已用金额；且与 Go 仪表页 SSR 的 `usagePercent` 同义。与 mimo 的 `percent`（=**剩余**）正好相反。
  4. **`status`**：只观测到 `"ok"`，取值集合上游闭源未公开。非 `"ok"` 的窗口**整体跳过**（不给 0% 假读数），其余窗口照常；三个窗口全非 ok → `schema_unknown`，且消息里带上每个窗口的 `status/percent` 便于诊断（典型症状：key 只有 Zen 权限没有 Go 订阅）。
  5. **`resetsAt`** 三种格式都见过（ISO-8601 / epoch 秒 / epoch 毫秒），`parseIsoMillis` 三种都认；字段本身可缺省（窗口照常显示，只是没有倒计时）。`percent` 越界按 0..100 clamp，缺失/非数字则跳过该窗口。
  6. **凭据 ref 四个都试**（顺序 = 命中优先级，命中后粘在 `_quotaActiveRef["opencode:api"]`）：`OPENCODE_GO_API_KEY`（**DSH 官方**：模型设置页 `deriveKeyRef("opencode-go")` 派生并写入的就是它）→ `OPENCODE_API_KEY`（pi-ai 目录里 opencode / opencode-go 的 nativeAuth env；⚠️ 它同时是 **opencode（Zen）** 路由的 ref）→ `OPENCODE_GO_KEY`（社区约定）→ `OPENCODE_ZERO_API_KEY`（另一插件的私有命名）。四者是**同一个 Go key 的不同变量名**，不需要单独的 "zen" key。
  7. **只有百分比，没有金额**：`/zen/go/v1/usage` 不给 limit/balance（社区插件里的 `usedUsd` 是拿硬编码 `{12,30,60}` 自己算的）。绝对金额要按官方规则「5h = 月额度的 20%、weekly = 50%、monthly = 100%」从**当前模型**的月度限额推导（限额随模型变，$15–$100），且绝对金额在 `opencode.ai/_server` 那个 cookie 鉴权的 server-function 端点上才有——**需要 dashboard 会话 Cookie + wrk_ workspace id，API key 拿不到**，所以本插件只渲染百分比。插件内部 key 是 `opencode`，route id `opencode-go` → 内部 key 的映射只发生在 client 的 `PROVIDER_ALIASES`。
- **bailian（阿里云百炼 Token Plan 个人版，v1.11.0 起）**：详见下方「百炼 Token Plan」专节。AK/SK 纯 HTTP 通道（官方 CLI 契约），凭据 ref `ALIBABA_CLOUD_ACCESS_KEY_ID` / `ALIBABA_CLOUD_ACCESS_KEY_SECRET`（+可选 `ALIBABA_CLOUD_SECURITY_TOKEN`），设置页卡片配置（门控：配置了 qwen token plan 模型才显示）。
- **缓存**：每 provider 成功 30s TTL；失败指数退避 5s→30min（`streak` 递增）；`force=true` 先清缓存再拉（客户端点击读数时传）。
- **按 provider 开关（v1.12.0，issue #3）**：设置页每张配额卡头部有 `role="switch"` 开关（`QuotaToggle`）。host 侧 `_quotaHidden: Set` 持久化到 **`<DSH_HOME>/data/dsh-token-stats/quota-prefs.json`**（`{version:1, hidden:[...]}`，与 stats store 完全分离，init 时 `_loadQuotaPrefs` 恢复，`setQuotaHidden` 时原子写）。隐藏的 provider 在 `_getQuotaCached` **第一行短路**返回 `{ok:false, kind:"hidden"}`——不发任何 HTTP、不进缓存/退避 streak；composer 遇 `kind==="hidden"` 整行不渲染，设置页渲染「已隐藏」紧凑卡（开关仍在）。`setQuotaHidden(provider, hidden)` 切换时清该 provider 的 `_quotaCache`（bailian 连 `_bailianAuxCache`），重新显示立即拉新读数；未知 provider 返回外层 `{ok:false, error:{code:"unknown_provider"}}`。凭据完全不动。⚠️ **开关极性坑（v1.12.1，issue #5，勿回退）**：`QuotaToggle.onChange` 发的是 **nextOn（下一个显示状态 = !on）**，`QuotaSection.toggle` 期望 **nextHidden**——两者互为反义，必须在 `QuotaCard.onToggle` 包装器里反转（`props.onToggle(!nextOn)`）。v1.12.0 原样透传导致两个方向都是空操作（开关点不动）；host API 本身正确，纯 client 接线 bug。点击链路行为回归：`npm run smoke:toggle`（vm 渲染真实组件 + 模拟点击，断言 setQuotaHidden 布尔方向与状态翻转；对修复前代码必须红）。
- **wire 形状**：`{ ok:true, value }` 信封内 `value` 是判别联合——成功 `{ ok:true, provider, display:{fiveHrPct,weeklyPct,monthlyPct,fiveHrResetsIn,weeklyResetsIn,monthlyResetsIn,balanceText,balanceUsd,currency} }`（**9 个字段恒在，缺省为 null**），失败 `{ ok:false, provider, kind, message }`。typert.host.js 的 zod schema 与此**逐字段对应**，改返回值必须同步改 schema（网关 strict 校验）。`monthlyPct`/`monthlyResetsIn` 是 v1.10.0 为 opencode-go 的 30d 窗口加的，v1.11.0 起 bailian 的订阅月窗口也用；**其余 provider 恒为 null**（`quotaWireValue` 统一补齐，老解析器不用改）。
- **不落盘**：quota **读数状态**纯内存（`_quotaCache`/`_quotaActiveRef`），与 stats store 完全无关，STORE_VERSION 不需要动。唯一落盘的是用户显示偏好 `quota-prefs.json`（见上条「按 provider 开关」），独立文件、独立 version。
- **解析器**是模块级纯函数（minimax 双 schema / deepseek balance_infos / kimi limits+usage / openrouter credits / zhipu unit=3|6 / opencode usage 三窗口），改动后跑 `npm run smoke:quota`（脚本 stub `_httpGet`/`_quotaApiKey` 驱动各 provider fixture）。

**Client 侧显示位置**（与 dsh-musage 相同）：`conversation.input.right` 槽位——composer 卡内 `.trailing` 工具行，**紧贴 model select 左侧**；容器 `inline-flex + margin-left:auto + gap:4 + fontSize:11 + tabular-nums`。要点：

- 该槽位 `kind:"list", scope:"session"`，**standardProps 自带 `sessionId`**（ownerProps 为空 `{}`；`renderSlot("conversation.input.right", {})` 不传业务 props）。
- 当前 provider 从 `modelDirectories.directoryFor(sessionId).store` 订阅（`getSnapshot().current.provider` 是 DSH **route id**，经 `PROVIDER_ALIASES` 映射成内部 key，如 `deepseek-official→deepseek`、`zai-coding-cn→zhipu`）。route 不在映射表 → 返回 `null` 完全不占位。
- 注册用 **`ctx.inject(["slots", "modelDirectories"], scope => scope.slots.inject(...))`** 包裹：该服务由 `dsh-client-ui-model-selection` 提供，缺它的部署里读数不注册、其余功能不受影响。**不要**写进 `exports.inject` 硬依赖（会拖住整个 client 插件）；scope 里用到的每个服务（含 `slots`）都要写进这个 inject 列表（对照 `dsh-client-ui-model-selection` 的写法）。
- 60s `setInterval` 轮询 + 点击 `loadRef.current(true)` 强制刷新；provider 切换即重取。
- **悬停面板是自绘的**（`.ts-quota` 容器 `position:relative` + `.ts-quota-pop` 绝对定位卡片，DSW 设计 token + 进度条），**不要退回原生 `title`**（用户嫌丑）。
- 设置页余额区块 `QuotaSection` 走 `getAllQuotas`：卡片 = 非 `unconfigured` 的 provider；**v1.7.2 起未配置 key 的 provider 在设置页什么都不显示**（用户反馈：没配 key 的别摆出来——原来那批「凭据设置」粘贴行整个删掉了；key 在 DSH 模型设置里配好后卡片自然出现）。**v1.8.0 起 mimo 同规则**：没配 Cookie（`XIAOMI_MIMO_COOKIE` 环境变量）就无卡片，不再有「零凭据本地用量卡片常驻」的例外，`mimoLocalMode`/Cookie 输入行/`saveCred`/`QUOTA_CRED_REFS` 已全部删除（`remote.credentials` 也随之从 exports.inject 移除）。`auth_failed` 的 provider 只剩「获取失败」卡片，站内不提供改 key/Cookie 入口。全部 provider 都为 `other` 类错误时整块仍渲染错误卡片。
- **mimo 的显示文本复用 `balanceText`**（官方读数时是 `"剩余 78%"`，auth_failed 降级时是本地用量 `"今日 3.2M · 7d 9.2M"`——v1.8.0 起后者只在配过 Cookie 且失效的场景出现），所以 client 侧按 `display.weeklyPct` 是否为数字区分标题（`Token Plan` / `本地用量`）与悬停面板说明；composer 行内位置窄，mimo 分支只取 ` · ` 前半段，完整内容在悬停面板。
- **mimo 窗口行必须 fiveHrPct 与 weeklyPct 都认（v1.7.1 修复，勿回退）**：新端点 `/api/v1/user/usage` 把单一窗口放在 `weeklyPct`；旧端点 `tokenPlan/usage` 回退路径把套餐已用放在 `fiveHrPct`，且套餐=月度同一额度时 `weeklyPct` 被去重为 `null`、`balanceText` 也是 `null`——v1.7.0 悬浮窗只读 `weeklyPct`，这个形状下窗口整行被跳过，悬浮窗只剩标题（无进度条无重置时间），而设置页卡片走双窗口分支所以正常，症状就是"悬浮窗没内容"。设置页窗口行标签是「套餐」/「本月总额度」（行内会拼「已用」后缀，别写成「套餐已用」造成叠字）。
- **`.ts-quota-pop` 宽度是 `min-width:230px + width:max-content + max-width:340px`**（v1.7.1 起）：短内容保持 230 的原观感，mimo 本地用量「本地用量 + 今日 X · 7d Y」这类长行自动放宽到一行放下，超 340 封顶换行。
- **opencode-go 是三窗口 provider（v1.10.0 起）**：它比别的 provider 多一个 30 天窗口，所以 `quotaValueSpans`（composer 行内）、`QuotaHoverCard`（悬停）、`QuotaCard`（设置页）三处都有 `provider === "opencode"` 分支——行内是 `5h X% | 7d Y% | 30d Z%`，窗口标签分别是「5h 窗口」「7d 窗口」「30d 窗口」。⚠️ **host 侧 `QUOTA_PROVIDERS` 的 key 决定"拉哪些"，client 侧 `QUOTA_PROVIDER_ORDER` 决定"渲染哪些"，两张表互相独立**——只加一边就会出现「每 60s 拉一次但看不见卡片」或「有卡片但没有数据」。`PROVIDER_ALIASES` 漏了 `opencode-go → opencode` 则 composer 读数**整行不渲染**（`providerKeyForRoute` 返回 null）。
- **bailian 是单窗口 provider（v1.11.0 起）**：三处渲染同样各有 `provider === "bailian"` 分支——行内 `月 X%`（monthlyPct 缺省时取 balanceText 前半段），窗口标签「订阅月」；balanceText 承载「套餐 specCode · 剩 N 天」或「加购包剩余 X Credits」，悬停/卡片标题按前缀区分「套餐信息」/「加购包」（别落到通用的「账户余额」）。legacy 5h/周字段若回归自动恢复展示。**设置页另有 `BailianSetupCard` 凭据配置卡片**：门控 = `getBailianSetup().modelConfigured`（host 侧任一 qwen token plan 模型 key ref 可解析），未配置模型完全不渲染；保存/清除成功后 `window.dispatchEvent("ts-bailian-credentials-changed")` 让 QuotaSection 立即强刷（不用等 60s）。route 别名 `qwen-token-plan-cn / qwen-token-plan / qwen-token-plan-individual`，包含回退只认 `qwen-token-plan / bailian-tpp / bailian-token`——**按量付费的普通 `bailian`/dashscope 路由不匹配**（没有套餐配额，匹配了只会显示 unconfigured 错误读数）。
- 本地没有 node_modules 时，把 DSH 部署的 `@deepseek-ai`/`zod` junction 进 `node_modules/` 即可跑 smoke 脚本（已 gitignore；`smoke:typert` 也吃这套 junction，或用 `DSH_NODE_MODULES` 指向部署 node_modules）。

## 开发 / 验证

```bash
npm run e2e              # 全链路：check + 全部 smoke + 3 个 repro（含启动预演；最终验收命令）
npm run check            # node --check index.js bailian-quota.js client.js typert.host.js
npm run smoke:seed       # fork 继承前缀去重回归（issue #1：切点/标记回退/全继承/live 防御/旧 store 自愈，无需 DSH）
npm run smoke:toggle     # 套餐开关点击链路行为回归（issue #5：vm 渲染真实组件+模拟点击，钉住极性；无需 DSH）
npm run smoke:bartip     # 柱状图悬停/标注回归（issue #6：无原生 title、柱顶总量标注、整列命中区、整日聚合浮窗；无需 DSH）
npm run smoke:quota      # quota 解析/缓存/信封冒烟（无需 DSH）
npm run smoke:bailian    # 百炼纯逻辑冒烟：ACS3 金标准向量/请求形状/信封/窗口/display（无需 DSH）
npm run smoke:robust     # 0.1.7 容错回归：host init / client apply 在恶劣 seam 下不抛（无需 DSH）
npm run smoke:navicon    # 设置导航图标回归：settings.section.icon 槽 + 新旧两种外壳形状下不双图标（无需 DSH）
npm run smoke:typert     # 用部署侧 dsh-typert-loader 的 validateTypertManifest 真校验 TYPERT（需 junction，见下）
npm run smoke:compat     # 用部署侧 dsh-app-boot 真兼容门预检 manifest（防"静默跳过"，见 0.2.0 小节）
npm run probe:bailian    # 百炼 AK/SK 全链路只读探针（无凭据时打印 RAM 配置指引；不打印密钥）
npm run fix:bailian-workspace  # RAM 子账号 NotAuthorised 修复（业务空间授权三步，无计费操作）
node scripts/repro-client-mount.mjs     # 用部署侧真 client 网关跑 $mount，验证 client 描述符能挂上（需 junction）
node scripts/repro-strict-dispatch.mjs  # 用部署侧真 TypertRegistry+Gateway invokeRpc 驱动本包全部 7 个 Remote 方法（需 junction）
node scripts/repro-profile-boot.mjs     # 启动预演：真实 loadProfileDirectory+composeEntries 跑 DSH_PROFILE_DIR，断言 bundle 不被跳过
dsh plugin --profile web add /path/to/dsh-token-stats   # 安装/重装到本机 DSH profile
```

### 0.1.7-rc.1 兼容（v1.5.0 起）

0.1.7-rc.1 的行为变化与本插件的应对（排查结论，改代码前必读）：

- **必需插件失败即退出**：0.1.7 起宿主插件激活 reject 会让整个 profile 起不来（启动诊断页点名失败插件，进不了对话页）。→ Host 半 `[Service.init]()` 必须先初始化全部内存状态，再**逐步 try/catch**：`markRemoteMethod`×3、store 恢复、`ctx.effect` 刷新钩子、`session/event` 监听、回填启动，任何一步失败只把原因写进 `_backfill.error`，服务照常注册应答。
- **client bundle apply() reject 会卡住 web 启动**：→ `apply()` 整体 try/catch 永不 reject；`remote.$mount`、样式注入、settings.section、conversation.input.right、scoped inject 各自独立降级（remote 挂载失败 → 设置页显示错误态，其余功能不受影响）。
- **版本兼容预检**：0.1.7 安装/启动时用 `semver.satisfies(runtime, peer范围, {includePrerelease:true})` 检查所有 `@deepseek-ai/dsh*` peer。`^0.1.0-rc.7` 在 includePrerelease 下**能**命中 `0.1.7-rc.1`（已核对 `plugin-compatibility.ts` 源码），不会误伤；显式声明 `@deepseek-ai/dsh` peer（与 `engines.dsh` 同串）作为运行时契约文档。
- **共享 peer fallback writer 退役**：0.1.7 主进程改用内存路由表 + ESM/CJS 拦截（`profile-resolution/resolver.ts`），link 插件按"祖先目录 manifest 的 peerDependencies 声明"路由到安装副本——所以**插件的 peer 声明必须真实**，改名/删 peer 会破坏解析。
- `markRemoteMethod` 手动驱动 `Remote()` 的方式在 0.1.7 协议（`REMOTE_METHOD_DESCRIPTOR` v1 + `addInitializer`）下**仍然兼容**，已核对；仍保留 try/catch 防未来漂移。
- **dsh-market 兼容显示（v1.5.0 起）**：市场从已发布 npm manifest 读取 `engines.dsh`（顶层，优先）或 `dsh.engines.dsh`，加上所有 `@deepseek-ai/dsh*` peer（`discovery-compatibility.js`：engine 严格 semver、peer 方向性策略，全部声明取交集），在插件卡片显示"宿主要求 {range}"并驱动"适配本机 DSH"筛选与安装阻断。本插件声明（v1.6.0 起）`engines.dsh: ">=0.1.4-rc.2 <0.3.0"`（与 `@deepseek-ai/dsh` peer 同串，展示去重）+ `dsh-typert-protocol "^0.1.0-rc.7 || ^0.2.0-rc.1"`；改支持版本时**三处同步改**。注意：市场按 `${registry}/${name}/latest` 拉 manifest，**必须发新版 npm 才生效**（成功结果缓存 24h）。
- **typert manifest 的 strict codec 必须带 `create()` 工厂（host + client 两侧都强制）**：typert-loader 的 `requireStrictCodec` 对每个 `mode:"strict"` 的 codec 强制 `typeSymbol` 非空 + `typeof create === "function"`，缺一个**整个 manifest 拒载**——v1.5.0 因此从未注册成功（事故一，v1.5.1 修复 host 侧）；**client.js 的 `$mount` 描述符同样被 0.1.7 客户端 remote store 拒载**（`typert: ... strict codec has no create() factory`）→ 命名空间挂不上 → 统计页/余额全灭（事故二，v1.5.2 补齐 client 侧）。新增/修改 codec 后**必须**跑 `npm run smoke:typert` + `node scripts/repro-client-mount.mjs`（都 import 部署侧真代码；`npm run check` 只查语法，抓不住这类 schema 形态错误）。正确形态参照 `dsh-archive-manager/typert.host.js`（`schema: factory()` + `create: factory` 双字段）或官方生成物（仅 `create`，schema 由工厂产出）。
- 参考：[0.1.7-rc.1 release notes](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.1.7-rc.1)、[#7635 讨论](https://github.com/deepseek-ai/deepseek-harness/discussions/7635)（子进程 peer 解析回归，与本插件无关但同源）。

### 0.2.0-rc.1 兼容（v1.6.0 起）

在 0.2.0-rc.1 上"插件无法加载"的完整根因链与应对（已全部修复，`npm run e2e` 全绿）：

- **根因是兼容门把整个 bundle 静默跳过，不是运行时崩溃**：0.2.0 的 `dsh-app-boot.loadProfileDirectory` 对每个 profile bundle 跑 `evaluatePluginCompatibility`（检查 **engines.dsh + 全部 `@deepseek-ai/dsh*` peer**），不命中就 `throw` 进 `skippedBundles`——挂载行不进组合、`index.js` 不加载、client bundle 不注入、UI **无任何报错**。当时的 `dsh-typert-protocol: "^0.1.0-rc.7"` 命不中 0.2.0-rc.1，整个插件就这样消失。陷阱：`semver.satisfies(0.2.0-rc.1, "… <0.2.0", {includePrerelease:true})` 是**真**（prerelease 排在自己版本号之前），所以 `<0.2.0` 的 dsh 范围对 rc 阶段"看起来没问题"，却挡不住别的 peer 出事；**判断"会不会被跳过"只能信真兼容门**——`npm run smoke:compat` 就是直接调部署侧 `evaluatePluginCompatibility` 预检本包 manifest。
- **版本范围（v1.13.1）**：`engines.dsh` 与 `@deepseek-ai/dsh` peer 同串 `">=0.1.4-rc.2 <0.5"`；`@deepseek-ai/dsh-typert-protocol: ">=0.1.0-rc.7 <0.5"`。改支持版本时**三处同步改**（engines、dsh peer、typert-protocol peer），并跑 `npm run smoke:compat` + `node scripts/repro-profile-boot.mjs` 验证。`<0.5` 归一为 `<0.5.0-0`：放行 0.2.x/0.3.x 与 0.4.0-alpha/rc/0.4.0/0.4.9，拒 0.5.0-alpha.1/0.5.0；旧的多段写法（`>=0.1.4-rc.2 <0.3.0 || ^0.2.1-rc.0` / `^0.1.0-rc.7 || ^0.2.0-rc.1`）已按「单一区间」约定换掉。`client.js` 取 remote 服务改 `ctx.get("remote:tokenStats") || ctx.get("remote.tokenStats")`（DSH 0.4 键名 `remote:<ns>`，0.3 原样点号），smoke 桩（`smoke-quota-toggle` / `smoke-bar-tooltip` / `smoke-robust-client` / `repro-client-mount`）同步接受两个键。
- **client-modules 的样式归属改为 claim 制（0.2.0 行为，回溯兼容）**：materialize 包时跑 `claimStyles(ownerId)`，把文档里所有**无 `data-plugin` 属性的 `<style>`** 认领给正在物化的包；`removeOwnedStyles(id)`（HMR invalidate/重载）会移除 `data-plugin=<id>` 的全部样式表。`apply()` 是异步的，插件样式表在 sweep 之后才插入——不预打标就会被后续包认领、被别人的卸载连带删掉。→ client.js 建 style tag 时立即 `styleTag.setAttribute("data-plugin", CLIENT_BUNDLE_ID)`（0.1.x 忽略该属性，无害）。**`CLIENT_BUNDLE_ID` 必须与 `__ModuleLoader__.load` 的 id、即包名完全一致**。
- **typert strict dispatch 在 0.2.0 下无回归**：用部署侧真 `Context + TypertRegistry + TypertGatewayService.invokeRpc` 驱动本包三个 Remote 方法全通过（`scripts/repro-strict-dispatch.mjs`）；typert manifest 校验（6 strict codec × create 工厂）同样通过。`markRemoteMethod` 手动驱动方式、`TypertRemoteService` 契约、`session/event`/`sessionQuery`/`credentials`/`modelDirectories` seam 名均未变（已对部署源码逐一核对）。
- **组合只在启动时应用，装完必须重启**：0.2.0 的 host-runner 不 watch profile（`loadProfileDirectory` 无任何 reload 路径），`plugin_manager` 安装成功（`application: applied`）只表示 profile package.json/链接就位，运行中的宿主不会热挂载。装好后**重启 DSH**，然后 `node scripts/repro-profile-boot.mjs` 可在重启前预演真实 boot 组合（真实 `loadProfileDirectory`+`composeEntries` 跑本机 profile，断言本 bundle 不进 skippedBundles、挂载行进组合、Host 半能从 profile 链接 import）。
- **smoke-store 的被测文件缺省改为本包 `index.js`**（原硬编码 profile 路径在插件未装/装成 scoped 目录名时直接 `ERR_MODULE_NOT_FOUND`）；`TOKEN_STATS_PLUGIN` 仍可覆盖。

### 0.2.2-rc.1 兼容（v1.9.0 起）

0.2.2-rc.1 只动了设置外壳的导航图标，但**足以让本插件的旧图标方案画成双图标**：

- **外壳改了两处**（对照部署侧 `dsh-client-ui-settings-general/lib/client.js` 的 `SettingsPanel`）：① 新增 `settings.section.icon` 槽，插件可按 section id 贡献自己的图标；② 导航图标被包进装饰性容器 `span.navIcon`（`aria-hidden="true"`），渲染是 `renderSlot("settings.section.icon", { size: 16, active }, { only: row.id, fallback: navIcon(row.id) })`——**命中 id 时外壳不再画通用齿轮**，不命中才 fallback 到齿轮。
- **症状**：本插件旧方案靠 CSS 隐藏齿轮（`button > svg:first-child`）再用 `::before` mask 画 chart-column。0.2.2 起齿轮不再是 button 的直接 `svg` 子元素，隐藏规则**匹配不到**，于是自定义图标与核心齿轮**同时显示**。
- **修复（v1.9.0）**：走官方新槽——`ctx.slots.inject("settings.section.icon", ...)` 注册 id 与 `settings.section` 一致的图标组件（`TokenStatsNavIcon`，stroke-only、`currentColor`、viewBox 24×24），外壳负责按钮/label/`span.navIcon` 容器。同时把旧 CSS 回退**按外壳形状互斥化**：`isLegacySettingsNav(button)` 看 nav button 的第一个元素子节点（`SVG` = 旧外壳直接画齿轮；`SPAN` = 0.2.2+ 包装），**只有旧形状才打 `data-dsh-token-stats-settings-nav` 标记**，标记在时旧 CSS 生效（隐藏齿轮 + mask 图标），标记缺席时新槽负责图标，两条路永不同时生效。
- **不靠版本号嗅探**：判据是真实 DOM 形状，宿主升级/回退都不会画错；`registerSettingsNavIcon` 的 MutationObserver 每次 DOM 变动都重新判定，重渲染后标记会跟着变。
- **版本范围**：现为单一区间 `>=0.1.4-rc.2 <0.5`（见上一节），同样覆盖 0.2.2-rc.1 与 0.4 线；本插件**同时**支持新旧外壳与两代 remote 键，不需要抬下限。


### 百炼 Token Plan（v1.11.0 起）

阿里云百炼 Token Plan **个人版**配额通道（内部 provider key `bailian`）。调研定稿见记忆 `aliyun-token-plan-quota-api-reality`；参考实现：官方开源 CLI [modelstudioai/cli](https://github.com/modelstudioai/cli)（gateway.ts / refresh-token.ts / usage/token-plan.ts）、[KS-OTO/tracking-llm-plan-usage](https://github.com/KS-OTO/tracking-llm-plan-usage)（server/aliyun-console.ts + 实测研究文档）、[AliyunTokenBar](https://github.com/1020645823-dev/AliyunTokenBar)（DTO/窗口变迁史）。

- **为什么不是 API Key**：模型 key（`sk-sp-`）只授权推理。实测推理网关 `/compatible-mode/v1/*` 除 models 外全是 catch-all 400 "model missing"，`/api/v1/*` 404，chat 响应头无配额字段；浏览器控制台网关 `/data/api.json` 只认 Cookie（Bearer 一律 `BailianGateway.Login.NotLogined`）。官方文档里的数据面 Bearer 路由 `dashscope.aliyuncs.com/api/v1/tokenplan/*` **截至 2026-11-16 仍 404 空体未开放**（真实路由错 key 是 401 JSON，可区分）——若未来开放，在 `_fetchBailianQuota` 里留了切换位（优先直查，免签名）。
- **通道 A（已实现）：AK/SK 纯 HTTP，免 Cookie 自动续期**：
  1. `buildTokenRequest`：ACS3-HMAC-SHA256 签名（node:crypto，`bailian-quota.js`）→ `POST https://modelstudio.<region>.aliyuncs.com/modelstudio/cli/generateAccessToken`（x-acs-action `GenerateCLIAccessToken`、x-acs-version `2026-02-10`、空 body）→ 响应递归找 `cliAccessToken`。签名有 KS-OTO 实测金标准向量锁定（`smoke:bailian`），已被真实网关接受（缺权限返 403 NoPermission+AuthAction，而非 SignatureDoesNotMatch）。
  2. `buildGatewayRequest`：`POST https://<csGateway>/cli/api.json?action=<action>&product=sfm_bailian&api=<enc>`，`Authorization: Bearer <cliAccessToken>`，form 只有 `params`（{Api,V:"1.0",Data:{…,cornerstoneParam}}）+ `region`。区域矩阵在 `BAILIAN_REGIONS`（cn-beijing/ap-southeast-1 × domestic/international 四主机）。
  3. 业务 RPC：`zeldaHttp.apikeyMgr./tokenplan/personal/api/v2/usage`（必需）+ `subscription` / `addon/summary`（辅助：**subscription 解析成功才 24h 长缓存，缺失只短缓存 5min 自愈；force 刷新整体丢弃**——见下方缓存坑）。`reset-card/list`（重置卡，数组负载）暂未接。
- **凭据**：ref `ALIBABA_CLOUD_ACCESS_KEY_ID` / `ALIBABA_CLOUD_ACCESS_KEY_SECRET`（+可选 STS `ALIBABA_CLOUD_SECURITY_TOKEN`），credentials 优先 env 回退（`_resolveCredRefValue`）。**配置入口 = 设置页 BailianSetupCard**（`saveBailianCredentials` 经 `credentials.set` 写官方凭据库，绝不回显 Secret；`clearBailianCredentials` unset）。RAM 用户需要：自定义策略 `modelstudio:GenerateCLIAccessToken`（Resource *）+ `AliyunTokenPlanReadOnlyAccess` + **加入百炼业务空间**（否则 `BailianGateway.Team.NotAuthorised`）。
- **NotAuthorised 修复（2026-11-17 实测）**：RAM 策略齐全后仍报 `BailianGateway.Team.NotAuthorised` = RAM 子账号没进百炼**业务空间**（RAM 权限与业务空间权限是两套独立体系）。修复 = 官方 `bl workspace init` 的**授权子集**，`npm run fix:bailian-workspace`（scripts/bailian-workspace-init.mjs，用 RAM 用户**自己的** AK/SK 即可）：
  1. 换 token + loginInfo 取 `aliyun.uid`（spaceInited=false 才调 `zeldaEasy.bailian-dash-workspace.space.initSpace`）；
  2. **BailianControl OpenAPI**（ROA，host `bailiancontrol.<region>.aliyuncs.com`，version **2024-08-16**，ACS3 签名同 bailian-quota.js）：`CreateUser` POST `/bailianControl/User/createUser` body `{data:JSON.stringify({reqDTO:{outerKey:uid,nickName:uid,userName:uid}})}`（幂等，already exists 忽略）→ `ListWorkspaces` GET `/bailianControl/workspaces?data=<enc({reqDTO:{},cornerstoneParam:{}})>` 取默认空间 `tenantId` 作 agentId → `ChangeUserPermissions` POST `/bailianControl/serviserAuthorityPolicy/resetPolicies4Agent` body `{data:JSON.stringify({cornerstoneParam:{},outerKey:uid,policyIndexList:[1],agentId})}`；
  3. **刻意跳过官方 init 步 6-8（queryBuyPostpaidResult/buyPostpaidCommodity 后付费开通）——计费副作用，Token Plan 用户不需要**。
  实测：三步完成后 usage/subscription/addon 立即全通（essential/VALID/剩29天/月已用3.6%）。query 的 canonical string 需 RFC3986 编码+键排序（encodeURIComponent 再补 `!'()*`）。
- **aux 缓存坑（v1.11.0 实测修复，勿回退）**：策略生效有**分钟级逐 RPC 传播窗口**——usage 已通但 subscription 仍 NotAuthorised 时，若把「半成功」辅助数据长缓存 24h，会把 balanceText（套餐信息行）锁缺一天。现规则：subscription 解析成功才 24h，否则 5min；`force=true` 连 `_bailianAuxCache` 一起丢。排查 live 宿主读数用网关 RPC（记忆 dsh-gateway-rpc-self-service；信封是**三层** result.value.value）。
- **门控**：`getBailianSetup().modelConfigured` = 任一模型 key ref（`QWEN_TOKEN_PLAN_CN_API_KEY` / `QWEN_TOKEN_PLAN_API_KEY` + llm 路由 nativeAuth.env）可解析。llm 服务扫描（`listConfigurableProviders` + `listProviders`）只用于派生 region/site 与收集自定义 ref，**只认 declared/已注册路由**；按量付费 bailian/dashscope 路由不匹配。llm 不可用时退化为纯 key ref 探测。
- **响应契约（勿回退）**：
  - 信封四层 `root.data.DataV2.data.data`，逐层容忍回退（`unwrapPayload`）。
  - **失败 = HTTP 200 + `data.success:false` + errorCode**，不能按状态码判 ok。⚠️ 真实失败体同时带 `successResponse:true`（传输层成功）——**越内层越具体，任一层显式 false 即业务拒绝**（probe 子代理实测踩过的真 bug）。
  - 窗口字段通名正则 `/^per(\d+)(Hour|Day|Week|Month)(Percentage|ResetTime)$/`。**Percentage 是 0-1 比值**（实测 0.2750906925 ⇒ 控制台 27.51%；官方 quota-box.ts 注释 "[0,1]" + renderGauge(×100)）；>1 防御式视为已是百分数；钳制 0-100、0.1 精度。**官方 2026-08-15 取消 5h、2026-09 取消周限额 → 当前个人版只回 per1Month***；两字段全缺 → 隐藏窗口不显 0。
  - `NotLogined` → 用 AK/SK 强制重换 token 重试**一次**（官方 refresh-token.ts 同款，不循环）；token 内存缓存 TTL 10min 削峰（按 AK+region 键，token 本身数日有效）。
  - subscription 三必填 specCode/status/remainingDays；addon 全可选缺省 0。balanceText：addon.totalCredits>0 → 「加购包剩余 X Credits」，否则 subscription → 「套餐 specCode · 剩 N 天」。
- **Credits ≠ token**：不做 token→Credits 换算（官方明示统计口径差异 + 夜间折扣/预览期折扣漂移）。统计页 token 聚合与配额读数是两个独立维度。
- **验证**：`npm run smoke:bailian`（66 断言纯逻辑）；`npm run probe:bailian`（真实 AK/SK 全链路只读探针，无凭据打印指引 exit 0）；`repro-strict-dispatch` 驱动全部 7 个 Remote 方法（credentials stub + 密钥不回显断言）。**真实账号全链路已实测通过（2026-11-17）**：RAM AK/SK → token → loginInfo(ALIYUN_LOGINED) → workspace 授权三步 → usage/subscription/addon 全通；live 宿主经网关 RPC force 刷新确认 monthlyPct/reset/balanceText 正确。
- **Remote 方法 ×7**：getStats / getQuota / getAllQuotas / getBailianSetup / saveBailianCredentials / clearBailianCredentials / setQuotaHidden（v1.12.0，issue #3）。新增方法三处同步：index.js markRemoteMethod + typert.host.js invocation/schema（strict codec 必须带 create 工厂）+ client.js CLIENT_REMOTE 描述符（passthrough + createPassthrough）。

改插件后**必须重启 DSH 进程**才生效（动态 HMR 不适用于正式安装的插件）。验证：
1. 设置 → 侧栏导航出现 **Token 统计**。
2. 打开页面：汇总卡片、柱状图、饼图、热力图渲染正常。
3. 切 7/30 天 Tab，数据随区间变化；等历史回填完成后 `ready: true`。
4. 有新对话产生后，刷新按钮/30s 自动刷新能看到当天数据增长。
5. 会话输入框工具行（model 选择器左侧）出现当前 provider 的余额读数；切换模型跟随变化；点击读数强制刷新。

## 发布

打 `v1.0.0` 标签推送到 GitHub，`.github/workflows/release.yml` 会自动构建 `npm pack` 产物并发布为 GitHub Release。凭证优先取 secret `GH_TOKEN`（PAT，`contents:write`），缺省回退内置 `GITHUB_TOKEN`（workflow 已声明 `permissions: contents: write`）。**仓库没有 lockfile，setup-node 不可开 `cache: npm`**（找不到锁文件会直接失败）。

- **npm 发布走 OIDC Trusted Publishing**（`publish-npm` job，id-token: write），需要在 npmjs.com 给这个包配好 trusted publisher（repo + workflow 路径），打 v* 标签即自动发 npm，无需静态 token。
- **scoped 包的 npm pack 产物名带 scope 前缀**：`duke-dsh-plugins-dsh-token-stats-<ver>.tgz`。Release 说明里的安装 URL 必须用这个名字——历史 release body 写成 `dsh-token-stats-<ver>.tgz` 或带 `v` 前缀（`...-v1.5.0.tgz`）都会 404（npm pack 产物名用 package.json 版本号、**不带 v**；`${{ github.ref_name }}` 带 v）。v1.5.0 之后的模板用 `${GITHUB_REF_NAME#v}` 剥 v 拼正确名；**v1.4.0 / v1.5.0 的正文要在 GitHub 网页上手工把 `-vX.Y.Z.tgz` 改成 `-X.Y.Z.tgz`**。

## 常规注意事项

- **不要直接编辑 `~/.dsh/profiles/web/cordis.yml`**（那是生成的文件，patch 覆盖在 `cordis.patch.yml`）。
- `cordis.patch.yml` 顶层是一个 patch 数组：`- insert:` 用于新增行，`- id:` 用于覆盖已有行。
- `client.js` 用 `require("react")`（bundle 的模块表提供），**不要** `import` 或动态插件的 `styles`/`host` 全局。
- `typert.host.js` 的 result schema 是 **strict**：`getStats()` 的返回值必须与 schema 完全匹配（字段不缺席、类型正确），否则网关校验失败。
- 误删/重复计数风险：任何新增的采集路径都必须走 `_watermark` 水位线，否则同一事件会被计数两次；**涉及 fork/seeded 会话的还必须过继承切点**（见机制 4「FORK 继承切点」），否则父会话历史被副本重复累加。
- 时间以**本地时区**的日历日聚合（`dayKeyOf` 用本地 getFullYear/getMonth/getDate）。
