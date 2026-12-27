/**
 * dsh-token-stats — Client half (web bundle).
 *
 * Rendered by the DSH web shell via `window.__ModuleLoader__.load`. Registers
 * a "Token 统计" page in the Settings panel (`settings.section`) with:
 *   - two tabs (近 7 天 / 近 30 天, both include today),
 *   - a stacked bar chart (per-model daily consumption over the range),
 *   - a donut + legend (per-model total share over the range),
 *   - a GitHub-contributions-style heatmap whose day range adapts to the
 *     container width (capped at one year / 365 days).
 *
 * It also registers a compact 套餐余额/用量 readout in the composer tool row
 * (`conversation.input.right`, immediately left of the model select — the
 * same seat dsh-musage uses), following the session's active provider and
 * polling `tokenStats.getQuota` (click forces a cache-bypassing refresh).
 *
 * Host communication goes through the `tokenStats` Remote namespace
 * (`ctx.remote.tokenStats.getStats()/getQuota()`), published by the Host half
 * in `index.js`.
 */
/**
 * This package's client-module id. It is both the `__ModuleLoader__.load` id and
 * the HMR style owner (`data-plugin`) — client-modules keys style ownership off the
 * registered id, so the two must stay the same string. See the `claimStyles` note
 * where the stylesheet is created.
 */
const CLIENT_BUNDLE_ID = "@duke-dsh-plugins/dsh-token-stats";

window.__ModuleLoader__.load({
  id: CLIENT_BUNDLE_ID,
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
    const React = require("react");

    // ---- CSS (package-owned, mirrors DSH design tokens) --------------------
    const CSS = `
.ts-page{max-width:720px;width:100%;box-sizing:border-box;color:var(--dsw-alias-label-primary);display:flex;flex-direction:column;gap:14px}
.ts-head{display:flex;align-items:center;gap:10px}
.ts-head-title{font-size:16px;font-weight:500;line-height:24px;margin:0;flex:1}
.ts-refresh{box-sizing:border-box;height:28px;font:inherit;cursor:pointer;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:transparent;color:var(--dsw-alias-label-secondary);padding:0 12px;font-size:12px;line-height:26px}
.ts-refresh:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l1)}
.ts-status{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;min-height:18px}
.ts-tabs{display:inline-flex;gap:4px;padding:3px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);border-radius:10px;align-self:flex-start}
.ts-tab{box-sizing:border-box;height:26px;font:inherit;cursor:pointer;border:none;background:transparent;color:var(--dsw-alias-label-secondary);border-radius:7px;padding:0 14px;font-size:13px;line-height:26px}
.ts-tab-active{background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);box-shadow:0 1px 2px rgba(0,0,0,0.08)}
.ts-body{display:flex;flex-direction:column;gap:16px}
.ts-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}
.ts-card{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:4px}
.ts-card-label{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
.ts-card-value{font-size:18px;font-weight:600;line-height:26px}
.ts-block{display:flex;flex-direction:column;gap:8px}
.ts-block-title{color:var(--dsw-alias-label-secondary);font-size:13px;font-weight:500;line-height:20px}
.ts-bar-legend{display:flex;flex-wrap:wrap;gap:6px 14px}
.ts-legend-chip{display:inline-flex;align-items:center;gap:6px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
.ts-bar-legend .ts-legend-name{color:var(--dsw-alias-label-primary)}
.ts-legend-dot{width:10px;height:10px;border-radius:3px;flex:none;display:inline-block}
/* 柱状图容器 + 整日聚合悬停浮窗（issue #6）。浮窗是自绘的 HTML 面板，
   不使用原生 <title>（原生 title 一次只能显示单个模型，且样式不可控）。 */
.ts-bar-wrap{position:relative}
.ts-bar-tip{position:absolute;z-index:60;pointer-events:none;box-sizing:border-box;min-width:min(180px,100%);max-width:min(280px,100%);width:max-content;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l1);border-radius:10px;box-shadow:var(--dsw-elevation-soft,0 6px 24px rgba(0,0,0,0.18));padding:8px 10px;display:flex;flex-direction:column;gap:4px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-primary);animation:ts-pop-in .12s ease-out}
.ts-bar-tip-head{font-weight:600;font-size:12px;color:var(--dsw-alias-label-primary)}
.ts-bar-tip-row{display:flex;align-items:center;justify-content:space-between;gap:12px;color:var(--dsw-alias-label-secondary)}
.ts-bar-tip-row b{color:var(--dsw-alias-label-primary);font-weight:600;font-variant-numeric:tabular-nums}
.ts-bar-tip-model{display:inline-flex;align-items:center;gap:6px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ts-bar-tip-dot{width:8px;height:8px;border-radius:2px;flex:none;display:inline-block}
.ts-bar-tip-bar{height:3px;border-radius:2px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.ts-bar-tip-bar i{display:block;height:100%;border-radius:2px}
.ts-bar-tip-empty{color:var(--dsw-alias-label-secondary);font-size:12px}
.ts-pie-wrap{display:flex;flex-wrap:wrap;gap:20px;align-items:center}
.ts-legend{display:flex;flex-direction:column;gap:8px;min-width:180px;flex:1}
.ts-legend-row{display:flex;align-items:center;gap:8px;font-size:12px;line-height:18px}
.ts-legend-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ts-legend-val{color:var(--dsw-alias-label-secondary);white-space:nowrap}
.ts-heat{stroke:var(--dsw-alias-border-l1);stroke-width:0.5}
.ts-quota{position:relative;display:inline-flex}
.ts-quota-pop{position:absolute;bottom:calc(100% + 8px);right:0;min-width:230px;max-width:340px;width:max-content;box-sizing:border-box;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l1);border-radius:10px;box-shadow:var(--dsw-elevation-soft,0 6px 24px rgba(0,0,0,0.18));padding:10px 12px;display:flex;flex-direction:column;gap:6px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-primary);z-index:60;pointer-events:none;animation:ts-pop-in .12s ease-out}
.ts-quota-pop-head{display:flex;align-items:center;justify-content:space-between;gap:12px;font-weight:600;font-size:12px}
.ts-quota-pop-sub{color:var(--dsw-alias-label-secondary);font-size:11px}
.ts-quota-pop-row{display:flex;align-items:center;justify-content:space-between;gap:12px;color:var(--dsw-alias-label-secondary)}
.ts-quota-pop-row b{color:var(--dsw-alias-label-primary);font-weight:600;font-variant-numeric:tabular-nums}
.ts-quota-pop-bar{height:4px;border-radius:2px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.ts-quota-pop-bar i{display:block;height:100%;border-radius:2px;background:var(--dsw-alias-state-business-primary,var(--dsh-accent,#4D6BFE))}
.ts-quota-pop-err{color:var(--dsw-alias-state-error-primary,#e5534b);word-break:break-all}
@keyframes ts-pop-in{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}
.ts-quota-card{display:flex;flex-direction:column;gap:6px}
.ts-quota-list{display:flex;flex-direction:column;gap:10px}
.ts-quota-list .ts-card{width:100%;box-sizing:border-box}
.ts-quota-card-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.ts-quota-card-name{font-size:13px;font-weight:600;line-height:20px}
.ts-quota-card-status{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary)}
.ts-quota-card-status.ts-quota-err{color:var(--dsw-alias-state-error-primary,#e5534b)}
.ts-quota-card-value{font-size:18px;font-weight:600;line-height:26px;font-variant-numeric:tabular-nums}
.ts-quota-card-bar{height:4px;border-radius:2px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.ts-quota-card-bar i{display:block;height:100%;border-radius:2px;background:var(--dsw-alias-state-business-primary,var(--dsh-accent,#4D6BFE))}
.ts-quota-switch{position:relative;width:28px;height:16px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);cursor:pointer;padding:0;flex:none;transition:background .15s}
.ts-quota-switch i{position:absolute;top:1px;left:1px;width:12px;height:12px;border-radius:50%;background:var(--dsw-alias-label-secondary);transition:left .15s,background .15s}
.ts-quota-switch-on{background:var(--dsw-alias-info-fill,#3b82f6);border-color:transparent}
.ts-quota-switch-on i{left:13px;background:#fff}
.ts-bailian-setup{display:flex;flex-direction:column;gap:8px}
.ts-bailian-note{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
.ts-bailian-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;line-height:20px}
.ts-bailian-row b{font-weight:600;font-variant-numeric:tabular-nums}
.ts-bailian-region{color:var(--dsw-alias-label-secondary);font-size:11px}
.ts-bailian-form{display:flex;flex-direction:column;gap:6px}
.ts-bailian-input{box-sizing:border-box;height:30px;font:inherit;font-size:12px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);outline:none;width:100%}
.ts-bailian-input:focus{border-color:var(--dsw-alias-state-business-primary,var(--dsh-accent,#4D6BFE))}
.ts-bailian-actions{display:flex;gap:6px;align-items:center}
.ts-bailian-btn{box-sizing:border-box;height:28px;font:inherit;cursor:pointer;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:transparent;color:var(--dsw-alias-label-secondary);padding:0 12px;font-size:12px;line-height:26px}
.ts-bailian-btn:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l1)}
.ts-bailian-btn:disabled{opacity:.5;cursor:default}
.ts-bailian-primary{background:var(--dsw-alias-state-business-primary,var(--dsh-accent,#4D6BFE));border-color:transparent;color:var(--dsw-alias-label-on-color,#fff)}
.ts-bailian-primary:hover{color:var(--dsw-alias-label-on-color,#fff);opacity:.9}
.ts-bailian-danger{color:var(--dsw-alias-state-error-primary,#e5534b)}
.ts-bailian-ok{color:var(--dsw-alias-state-success-primary);font-size:12px;line-height:18px}
.ts-bailian-err{color:var(--dsw-alias-state-error-primary,#e5534b);font-size:12px;line-height:18px;word-break:break-all}
.ts-heat-0{fill:var(--dsw-alias-bg-layer-2);fill:color-mix(in srgb,var(--dsw-alias-border-l1) 45%,transparent);background:var(--dsw-alias-bg-layer-2);background:color-mix(in srgb,var(--dsw-alias-border-l1) 45%,transparent)}
.ts-heat-1{fill:var(--dsw-alias-state-success-primary);background:var(--dsw-alias-state-success-primary);opacity:0.3}
.ts-heat-2{fill:var(--dsw-alias-state-success-primary);background:var(--dsw-alias-state-success-primary);opacity:0.5}
.ts-heat-3{fill:var(--dsw-alias-state-success-primary);background:var(--dsw-alias-state-success-primary);opacity:0.75}
.ts-heat-4{fill:var(--dsw-alias-state-success-primary);background:var(--dsw-alias-state-success-primary);opacity:1}
.ts-heat-legend{display:flex;align-items:center;gap:3px}
.ts-heat-legend-cell{width:10px;height:10px;border-radius:2px}
.ts-heat-legend-label{color:var(--dsw-alias-label-secondary);font-size:11px;margin:0 6px}
.ts-empty{color:var(--dsw-alias-label-secondary);font-size:13px;padding:24px 0}
.ts-error{color:var(--dsw-alias-state-error-primary)}
.ts-loading{display:flex;align-items:center;gap:10px;color:var(--dsw-alias-label-secondary);font-size:13px;padding:24px 0}
.ts-spinner{width:16px;height:16px;border-radius:50%;border:2px solid var(--dsw-alias-border-l1);border-top-color:var(--dsw-alias-brand-primary);animation:ts-spin .8s linear infinite;flex:none}
@keyframes ts-spin{to{transform:rotate(360deg)}}

/* Settings nav icon.
   DSH 0.2.2-rc.1 added the "settings.section.icon" slot: a plugin contributes
   the nav glyph for its own section id, and the shell renders it inside its
   decorative "span.navIcon" wrapper instead of painting the generic gear.
   Older shells have no such slot — they paint a gear that is a DIRECT "svg"
   child of the nav button — so this plugin keeps the legacy hide-gear-and-mask
   fallback for them.
   The two paths are mutually exclusive at runtime: registerSettingsNavIcon
   only marks the row while the shell still uses the legacy shape, so the
   fallback can never paint a SECOND glyph beside the slot-rendered one. */
[data-dsh-token-stats-settings-nav]>svg:first-child{display:none}
[data-dsh-token-stats-settings-nav]::before{content:'';flex:none;width:16px;height:16px;background:currentColor;-webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 3v16a2 2 0 0 0 2 2h16'/%3E%3Cpath d='M18 17V9'/%3E%3Cpath d='M13 17V5'/%3E%3Cpath d='M8 17v-3'/%3E%3C/svg%3E") center/contain no-repeat;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 3v16a2 2 0 0 0 2 2h16'/%3E%3Cpath d='M18 17V9'/%3E%3Cpath d='M13 17V5'/%3E%3Cpath d='M8 17v-3'/%3E%3C/svg%3E") center/contain no-repeat}
`;

    // ---- Settings nav icon --------------------------------------------------
    // Two eras of the settings shell coexist here:
    //   * 0.2.2-rc.1+ exposes the "settings.section.icon" slot, so the glyph
    //     is contributed as a real SVG component and the shell never paints
    //     its fallback gear for our id.
    //   * older shells project only id/order/label from settings.section and
    //     paint a generic gear that is a direct svg child of the nav button.
    //     For those, mark only this plugin's localized nav row so the CSS
    //     above can replace the fallback gear; the disposer clears the
    //     marker for HMR / plugin disable.
    const SETTINGS_LABEL = "Token 统计";
    const SETTINGS_SECTION_ID = "token-stats";
    const SETTINGS_NAV_MARKER = "data-dsh-token-stats-settings-nav";

    // Settings nav glyph contributed through the `settings.section.icon` slot
    // (DSH 0.2.2-rc.1+). The shell owns the button, the label and the
    // decorative `span.navIcon` wrapper; it hands the component the requested
    // edge `size` in pixels plus whether the row is `active`, and falls back
    // to its own glyph when no contribution matches the section id. The glyph
    // is the same Lucide "chart-column" the legacy CSS mask drew, so the look
    // does not change: a 24x24 viewBox scaled to the requested size, stroked
    // in currentColor so it follows the nav row's own color.
    function TokenStatsNavIcon(props) {
      const size = props && typeof props.size === "number" && props.size > 0 ? props.size : 16;
      return React.createElement(
        "svg",
        {
          width: size,
          height: size,
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 2,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          xmlns: "http://www.w3.org/2000/svg",
          "aria-hidden": "true",
        },
        React.createElement("path", { key: "axis", d: "M3 3v16a2 2 0 0 0 2 2h16" }),
        React.createElement("path", { key: "bar3", d: "M18 17V9" }),
        React.createElement("path", { key: "bar2", d: "M13 17V5" }),
        React.createElement("path", { key: "bar1", d: "M8 17v-3" }),
      );
    }

    // Tell the two settings shells apart by the nav button's first element
    // child: the legacy shell paints the gear `<svg>` straight into the
    // button, while 0.2.2+ wraps the glyph in a `<span>` (the shell's
    // `span.navIcon`). Only the legacy shape may use the CSS fallback —
    // marking a 0.2.2+ row would paint a second glyph next to the one the
    // `settings.section.icon` slot already renders.
    function isLegacySettingsNav(button) {
      const first = button.firstElementChild;
      return !!first && first.tagName === "SVG";
    }

    function registerSettingsNavIcon(label) {
      let disposed = false;
      const sync = function () {
        if (disposed) return;
        const currentLabel = String(label).trim();
        const buttons = document.querySelectorAll('[role="dialog"] nav button');
        for (let i = 0; i < buttons.length; i++) {
          const button = buttons[i];
          const text = button.textContent ? button.textContent.trim() : "";
          if (currentLabel.length > 0 && text === currentLabel && isLegacySettingsNav(button)) {
            button.setAttribute(SETTINGS_NAV_MARKER, "");
          } else {
            button.removeAttribute(SETTINGS_NAV_MARKER);
          }
        }
      };
      sync();
      const observer = new MutationObserver(sync);
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
      return function () {
        disposed = true;
        observer.disconnect();
        const marked = document.querySelectorAll("[" + SETTINGS_NAV_MARKER + "]");
        for (let i = 0; i < marked.length; i++) marked[i].removeAttribute(SETTINGS_NAV_MARKER);
      };
    }

    // ---- Client Remote contribution ----------------------------------------
    // The browser-side `remote.tokenStats` service only exists after this
    // module mounts its namespace via ctx.remote.$mount(): dsh-api-remotes'
    // client assembly mounts only the five official namespaces, so a plugin
    // must mount its own. Mirrors the invocation in typert.host.js (id,
    // service/namespace/method). zod is not requirable in the browser module
    // loader, so codecs use passthrough schemas. 0.1.7's client-side typert
    // remote store REJECTS strict codecs without a create() factory (same
    // contract as typert-loader — v1.5.1 shipped without these and every
    // $mount failed with "has no create() factory", dead Remote namespace).
    const passthrough = () => ({ parse: (v) => v });
    const createPassthrough = () => passthrough();
    const CLIENT_REMOTE = {
      package: "dsh-token-stats",
      descriptors: [
        {
          id: "dsh-token-stats#tokenStats/getStats",
          service: "tokenStats",
          namespace: "tokenStats",
          method: "getStats",
          invocation: { kind: "direct" },
          parameters: [],
          result: {
            mode: "strict",
            typeSymbol: "dsh-token-stats#TokenStatsResult",
            schema: passthrough(),
            create: createPassthrough,
          },
        },
        {
          id: "dsh-token-stats#tokenStats/getQuota",
          service: "tokenStats",
          namespace: "tokenStats",
          method: "getQuota",
          invocation: { kind: "direct" },
          parameters: [
            {
              name: "provider",
              wire: "provider",
              source: "json",
              codec: { mode: "strict", typeSymbol: "dsh-token-stats#tokenStats/getQuota:provider", schema: passthrough(), create: createPassthrough },
            },
            {
              name: "force",
              wire: "force",
              source: "json",
              codec: { mode: "strict", typeSymbol: "dsh-token-stats#tokenStats/getQuota:force", schema: passthrough(), create: createPassthrough },
            },
          ],
          result: {
            mode: "strict",
            typeSymbol: "dsh-token-stats#TokenStatsQuotaResult",
            schema: passthrough(),
            create: createPassthrough,
          },
        },
        {
          id: "dsh-token-stats#tokenStats/getAllQuotas",
          service: "tokenStats",
          namespace: "tokenStats",
          method: "getAllQuotas",
          invocation: { kind: "direct" },
          parameters: [
            {
              name: "force",
              wire: "force",
              source: "json",
              codec: { mode: "strict", typeSymbol: "dsh-token-stats#tokenStats/getAllQuotas:force", schema: passthrough(), create: createPassthrough },
            },
          ],
          result: {
            mode: "strict",
            typeSymbol: "dsh-token-stats#TokenStatsAllQuotasResult",
            schema: passthrough(),
            create: createPassthrough,
          },
        },
        {
          id: "dsh-token-stats#tokenStats/getBailianSetup",
          service: "tokenStats",
          namespace: "tokenStats",
          method: "getBailianSetup",
          invocation: { kind: "direct" },
          parameters: [],
          result: {
            mode: "strict",
            typeSymbol: "dsh-token-stats#TokenStatsBailianSetupResult",
            schema: passthrough(),
            create: createPassthrough,
          },
        },
        {
          id: "dsh-token-stats#tokenStats/saveBailianCredentials",
          service: "tokenStats",
          namespace: "tokenStats",
          method: "saveBailianCredentials",
          invocation: { kind: "direct" },
          parameters: [
            {
              name: "input",
              wire: "input",
              source: "json",
              codec: { mode: "strict", typeSymbol: "dsh-token-stats#tokenStats/saveBailianCredentials:input", schema: passthrough(), create: createPassthrough },
            },
          ],
          result: {
            mode: "strict",
            typeSymbol: "dsh-token-stats#TokenStatsBailianSaveResult",
            schema: passthrough(),
            create: createPassthrough,
          },
        },
        {
          id: "dsh-token-stats#tokenStats/clearBailianCredentials",
          service: "tokenStats",
          namespace: "tokenStats",
          method: "clearBailianCredentials",
          invocation: { kind: "direct" },
          parameters: [],
          result: {
            mode: "strict",
            typeSymbol: "dsh-token-stats#TokenStatsBailianClearResult",
            schema: passthrough(),
            create: createPassthrough,
          },
        },
        {
          // 套餐读数开关（issue #3）：隐藏/恢复某 provider 的设置页+composer 读数。
          // 与 host 的 markRemoteMethod("setQuotaHidden") 一一对应。
          id: "dsh-token-stats#tokenStats/setQuotaHidden",
          service: "tokenStats",
          namespace: "tokenStats",
          method: "setQuotaHidden",
          invocation: { kind: "direct" },
          parameters: [
            {
              name: "provider",
              wire: "provider",
              source: "json",
              codec: { mode: "strict", typeSymbol: "dsh-token-stats#tokenStats/setQuotaHidden:provider", schema: passthrough(), create: createPassthrough },
            },
            {
              name: "hidden",
              wire: "hidden",
              source: "json",
              codec: { mode: "strict", typeSymbol: "dsh-token-stats#tokenStats/setQuotaHidden:hidden", schema: passthrough(), create: createPassthrough },
            },
          ],
          result: {
            mode: "strict",
            typeSymbol: "dsh-token-stats#TokenStatsQuotaPrefsResult",
            schema: passthrough(),
            create: createPassthrough,
          },
        },
      ],
    };

    async function apply(ctx) {
      // 0.1.7-rc.1 hardening: a client bundle that rejects can keep the whole
      // web app from reaching the conversation page. Every optional step below
      // degrades independently so this plugin never blocks DSH boot; the last
      // resort catch keeps apply() itself from rejecting.
      try {
        await applyInner(ctx);
      } catch (e) {
        // eslint-disable-next-line no-console
        (typeof console !== "undefined" && console.error ? console.error : () => {})(
          "[dsh-token-stats] client apply failed; plugin disabled for this session:",
          e,
        );
      }
    }

    async function applyInner(ctx) {
      // Mount the tokenStats namespace before anything touches it; the mount's
      // lifetime is bound to this plugin's context by $mount itself. A mount
      // failure (descriptor schema drift in a future dsh) downgrades the UI to
      // an error state instead of failing the whole bundle.
      let remote = null;
      try {
        await ctx.remote.$mount(CLIENT_REMOTE);
        // DSH 0.4 registers namespace services as `remote:<ns>`, 0.3 as `remote.<ns>`.
        remote = ctx.get("remote:tokenStats") || ctx.get("remote.tokenStats") || null;
      } catch (e) {
        // eslint-disable-next-line no-console
        (typeof console !== "undefined" && console.warn ? console.warn : () => {})(
          "[dsh-token-stats] remote.$mount failed; stats page will show an error state:",
          e,
        );
      }

      let styleTag = null;
      try {
        styleTag = document.createElement("style");
        styleTag.textContent = CSS;
        // dsh 0.2.0 client-modules runs `claimStyles(ownerId)` during
        // materialization, which claims every *untagged* <style> in the document
        // for the materializing package. `apply()` is async and appends this tag
        // after that sweep, so without an explicit owner it would stay untagged
        // and a later package could adopt it — and `removeOwnedStyles(thatId)`
        // would then strip our stylesheet on its HMR invalidation. Claim it now.
        styleTag.setAttribute("data-plugin", CLIENT_BUNDLE_ID);
        document.head.appendChild(styleTag);
        ctx.effect(() => () => styleTag && styleTag.remove());
      } catch (e) {
        /* cosmetic only */
      }

      // Legacy fallback only: mark our settings-nav row so the CSS above
      // replaces the shell's fallback gear on shells that predate the
      // `settings.section.icon` slot. On 0.2.2+ the slot contribution owns the
      // glyph and the row is deliberately left unmarked.
      try {
        ctx.effect(() => registerSettingsNavIcon(SETTINGS_LABEL));
      } catch (e) {
        /* cosmetic only */
      }

      const PALETTE = [
        "#5b8cff", "#f26d7a", "#3ecf8e", "#f5b942", "#a78bfa", "#38bdf8",
        "#fb923c", "#34d399", "#f472b6", "#60a5fa", "#fbbf24", "#c084fc",
        "#2dd4bf", "#f87171",
      ];
      const MONTHS = ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"];

      function fmtCompact(n) {
        if (n >= 1e9) {
          const v = n / 1e9;
          return (v >= 100 ? Math.round(v) : v.toFixed(1)) + "B";
        }
        if (n >= 1e6) {
          const v = n / 1e6;
          return (v >= 100 ? Math.round(v) : v.toFixed(1)) + "M";
        }
        if (n >= 1e3) {
          const v = n / 1e3;
          return (v >= 100 ? Math.round(v) : v.toFixed(1)) + "K";
        }
        return String(n);
      }

      function keyOf(d) {
        return (
          d.getFullYear() +
          "-" +
          String(d.getMonth() + 1).padStart(2, "0") +
          "-" +
          String(d.getDate()).padStart(2, "0")
        );
      }

      function dayOffset(offset) {
        const d = new Date();
        d.setDate(d.getDate() + offset);
        return keyOf(d);
      }

      function heatLevel(v, max) {
        if (!v || v <= 0 || !max || max <= 0) return 0;
        const r = v / max;
        if (r >= 0.75) return 4;
        if (r >= 0.5) return 3;
        if (r >= 0.25) return 2;
        return 1;
      }

      /** 图例/悬停里展示的模型名：provider 存在时 `模型 · provider`，否则只显示模型名。 */
      function modelLabel(m) {
        return m && m.provider ? m.name + " · " + m.provider : (m && m.name) || "";
      }

      function buildRange(data, rangeDays) {
        const byDate = {};
        for (const d of data.days) byDate[d.date] = d;
        const start = new Date(dayOffset(-(rangeDays - 1)) + "T00:00:00");
        const dayList = [];
        for (let i = 0; i < rangeDays; i++) {
          const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
          const k = keyOf(d);
          const entry = byDate[k];
          const models = entry && entry.models ? entry.models : [];
          // 当日 input / cacheRead 合计（汇总卡的「缓存命中率」与柱状图悬停行用）。
          let dayInput = 0;
          let dayCacheRead = 0;
          for (const m of models) {
            dayInput += m.input || 0;
            dayCacheRead += m.cacheRead || 0;
          }
          // 命中率口径：cacheRead / (input + cacheRead)。input 是未缓存输入
          // （DSH token-meter 语义），cacheWrite 不计入分母。
          const hitBase = dayInput + dayCacheRead;
          dayList.push({
            date: k,
            label: d.getMonth() + 1 + "/" + d.getDate(),
            total: entry ? entry.total : 0,
            models,
            input: dayInput,
            cacheRead: dayCacheRead,
            hitRate: hitBase > 0 ? dayCacheRead / hitBase : null,
          });
        }
        const totals = new Map();
        for (const day of dayList) {
          for (const m of day.models) {
            let agg = totals.get(m.key);
            if (!agg) {
              agg = { total: 0, name: m.name, provider: m.provider || "" };
              totals.set(m.key, agg);
            }
            agg.total += m.total;
          }
        }
        const rangeModels = [];
        for (const [key, agg] of totals) rangeModels.push({ key, total: agg.total, name: agg.name, provider: agg.provider });
        rangeModels.sort((a, b) => b.total - a.total);
        const sum = { total: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
        for (const day of dayList) {
          sum.total += day.total;
          for (const m of day.models) {
            sum.input += m.input;
            sum.output += m.output;
            sum.cacheRead += m.cacheRead;
            sum.cacheWrite += m.cacheWrite;
          }
        }
        return { dayList, rangeModels, sum };
      }

      function BarChart(props) {
        const dayList = props.dayList;
        const rangeModels = props.rangeModels;
        const width = props.width;
        const n = dayList.length;
        // 当前悬停的列索引（null = 没有悬停）。一次悬停看全「当天总量 +
        // 各模型拆分」，不再用原生 <title>（一次只能显示一个模型）。
        const [hoverIdx, setHoverIdx] = React.useState(null);
        const plotLeft = 44;
        const plotRight = 6;
        // 顶部留白：给柱顶的「当日总量」数值标注腾位置（issue #6）。
        const plotTop = 22;
        const plotBottom = 26;
        const plotW = Math.max(10, width - plotLeft - plotRight);
        const plotH = 176;
        const maxTotal = Math.max(1, ...dayList.map((d) => d.total));
        const step = plotW / n;
        const barW = Math.max(2, step * 0.66);
        const colorOf = {};
        rangeModels.forEach((m, i) => {
          colorOf[m.key] = PALETTE[i % PALETTE.length];
        });
        const els = [];
        const gridR = [1, 0.75, 0.5, 0.25, 0];
        gridR.forEach((r, gi) => {
          const y = plotTop + plotH - r * plotH;
          els.push(
            React.createElement("line", {
              key: "g" + gi,
              x1: plotLeft, y1: y, x2: plotLeft + plotW, y2: y,
              stroke: "var(--dsw-alias-border-l1)", strokeWidth: 1,
            }),
          );
          els.push(
            React.createElement("text", {
              key: "gt" + gi,
              x: plotLeft - 5, y: y + 3, textAnchor: "end", fontSize: 10,
              fill: "var(--dsw-alias-label-secondary)",
            }, fmtCompact(maxTotal * r)),
          );
        });
        // 堆叠柱身（不含原生 <title>：悬停改走整列命中区 + 自绘浮窗）。
        const barTopOf = [];
        dayList.forEach((day, i) => {
          const x = plotLeft + i * step + (step - barW) / 2;
          const byKey = {};
          for (const m of day.models) byKey[m.key] = m;
          let y = plotTop + plotH;
          for (const m of rangeModels) {
            const rec = byKey[m.key];
            if (!rec || rec.total <= 0) continue;
            const h = Math.max(1, (rec.total / maxTotal) * plotH);
            y -= h;
            els.push(
              React.createElement("rect", {
                key: "b" + i + "_" + m.key, x, y, width: barW, height: h, fill: colorOf[m.key],
              }),
            );
          }
          barTopOf[i] = y;
        });
        // ---- 柱顶数值标注（issue #6）--------------------------------------------
        // 每根柱顶标出当天消耗总量。7 天全部标注；列数多时按真实列宽抽样，
        // 步长 = ceil(标注最小间距 / step)，并保证最后一天（今天）一定标注。
        const valueText = dayList.map((d) => (d.total > 0 ? fmtCompact(d.total) : ""));
        const maxTextLen = valueText.reduce((a, t) => (t.length > a ? t.length : a), 0);
        const VALUE_FONT = 10;
        const charW = VALUE_FONT * 0.62; // 10px 字号下单字符的近似宽度
        const minGap = Math.max(12, maxTextLen * charW + 6);
        const stride = Math.max(1, Math.ceil(minGap / step));
        const labeled = [];
        for (let i = 0; i < n; i += stride) labeled.push(i);
        const lastIdx = n - 1;
        if (lastIdx >= 0 && labeled.indexOf(lastIdx) < 0) {
          // 最后一天（今天）必标：与它会重叠的标注让位。
          for (let k = labeled.length - 1; k >= 0; k--) {
            if ((lastIdx - labeled[k]) * step < minGap) labeled.splice(k, 1);
          }
          labeled.push(lastIdx);
        }
        for (const i of labeled) {
          if (!(dayList[i].total > 0)) continue;
          els.push(
            React.createElement("text", {
              key: "vt" + i,
              className: "ts-bar-value",
              "data-day": String(i),
              x: plotLeft + i * step + step / 2,
              y: barTopOf[i] - 5,
              textAnchor: "middle",
              fontSize: VALUE_FONT,
              fill: "var(--dsw-alias-label-secondary)",
            }, valueText[i]),
          );
        }
        // ---- 整列透明命中区（issue #6）------------------------------------------
        // 每天铺一个覆盖该列整列高度的透明 rect：指向该列任意位置（含柱子上方
        // 的空白）就弹出当天浮窗，不必精确指到某个模型色块；同一天的多个模型
        // 段共用同一个浮窗。
        for (let i = 0; i < n; i++) {
          els.push(
            React.createElement("rect", {
              key: "hit" + i,
              className: "ts-bar-hit",
              "data-day": String(i),
              x: plotLeft + i * step,
              y: plotTop,
              width: step,
              height: plotH,
              fill: "transparent",
              pointerEvents: "all",
              onMouseEnter: () => setHoverIdx(i),
              onMouseLeave: () => setHoverIdx((cur) => (cur === i ? null : cur)),
            }),
          );
        }
        const labelEvery = n > 12 ? Math.ceil(n / 8) : 1;
        dayList.forEach((day, i) => {
          if (i % labelEvery !== 0 && i !== n - 1) return;
          const x = plotLeft + i * step + step / 2;
          els.push(
            React.createElement("text", {
              key: "xl" + i, x, y: plotTop + plotH + 16, textAnchor: "middle", fontSize: 10,
              fill: "var(--dsw-alias-label-secondary)",
            }, day.label),
          );
        });
        // ---- 悬停浮窗（issue #6）：当天总量 + 当天每个模型的明细 ----------------
        let tip = null;
        if (hoverIdx !== null && hoverIdx >= 0 && hoverIdx < n) {
          const day = dayList[hoverIdx];
          const rows = [];
          rows.push(React.createElement("div", { key: "h", className: "ts-bar-tip-head" }, day.label));
          if (!(day.total > 0)) {
            rows.push(React.createElement("div", { key: "none", className: "ts-bar-tip-empty" }, "当日无消耗"));
          } else {
            rows.push(
              React.createElement(
                "div",
                { key: "sum", className: "ts-bar-tip-row" },
                React.createElement("span", null, "当日总量"),
                React.createElement("b", null, fmtCompact(day.total)),
              ),
            );
            const ms = day.models.slice().sort((a, b) => (b.total || 0) - (a.total || 0));
            for (const m of ms) {
              const color = colorOf[m.key] || PALETTE[0];
              const pct = day.total > 0 ? ((m.total || 0) / day.total) * 100 : 0;
              rows.push(
                React.createElement(
                  "div",
                  { key: "m" + m.key, className: "ts-bar-tip-row" },
                  React.createElement(
                    "span",
                    { className: "ts-bar-tip-model" },
                    React.createElement("i", { className: "ts-bar-tip-dot", style: { background: color } }),
                    modelLabel(m),
                  ),
                  React.createElement("b", null, fmtCompact(m.total || 0)),
                ),
              );
              rows.push(
                React.createElement(
                  "div",
                  { key: "mb" + m.key, className: "ts-bar-tip-bar" },
                  React.createElement("i", { style: { width: pct.toFixed(1) + "%", background: color } }),
                ),
              );
            }
            if (typeof day.hitRate === "number") {
              rows.push(
                React.createElement(
                  "div",
                  { key: "hit", className: "ts-bar-tip-row" },
                  React.createElement("span", null, "当日缓存命中率"),
                  React.createElement("b", null, (day.hitRate * 100).toFixed(1) + "%"),
                ),
              );
            }
          }
          // 水平定位：跟随列中心；贴边时夹紧，保证浮窗不被图表容器裁掉。
          // half 取浮窗最大宽度（280px）的一半，夹紧后浮窗始终落在图表盒内。
          const half = 140;
          let left = plotLeft + hoverIdx * step + step / 2;
          if (width <= half * 2) left = width / 2;
          else left = Math.max(half, Math.min(width - half, left));
          tip = React.createElement(
            "div",
            {
              className: "ts-bar-tip",
              style: { left: left + "px", top: "0px", transform: "translateX(-50%)" },
            },
            rows,
          );
        }
        const chartH = plotTop + plotH + plotBottom;
        return React.createElement(
          "div",
          { className: "ts-bar-wrap", style: { position: "relative", width: width + "px" } },
          React.createElement("svg", {
            width, height: chartH,
            viewBox: "0 0 " + width + " " + chartH,
          }, els),
          tip,
        );
      }

      function BarLegend(props) {
        const rows = props.rangeModels.map((m, i) =>
          React.createElement(
            "span", { key: m.key, className: "ts-legend-chip", title: m.key },
            React.createElement("span", { className: "ts-legend-dot", style: { background: PALETTE[i % PALETTE.length] } }),
            React.createElement("span", { className: "ts-legend-name" }, modelLabel(m)),
            React.createElement("span", { className: "ts-legend-val" }, fmtCompact(m.total)),
          ),
        );
        return React.createElement("div", { className: "ts-bar-legend" }, rows);
      }

      function PieChart(props) {
        const rangeModels = props.rangeModels;
        const sum = props.sum;
        const size = props.size;
        const total = sum.total || 0;
        const cx = size / 2;
        const cy = size / 2;
        const rOuter = size / 2 - 8;
        const rInner = rOuter * 0.58;
        const rMid = (rOuter + rInner) / 2;
        const strokeWidth = rOuter - rInner;
        const C = 2 * Math.PI * rMid;
        const els = [];
        if (total <= 0) {
          els.push(
            React.createElement("circle", {
              key: "e", cx, cy, r: rMid, fill: "none",
              stroke: "var(--dsw-alias-border-l1)", strokeWidth: 1,
            }),
          );
          els.push(
            React.createElement("text", {
              key: "et", x: cx, y: cy + 4, textAnchor: "middle", fontSize: 12,
              fill: "var(--dsw-alias-label-secondary)",
            }, "暂无数据"),
          );
        } else {
          els.push(
            React.createElement("circle", {
              key: "track", cx, cy, r: rMid, fill: "none",
              stroke: "var(--dsw-alias-bg-layer-2)", strokeWidth,
            }),
          );
          let offset = 0;
          rangeModels.forEach((m, i) => {
            if (m.total <= 0) return;
            const dash = (m.total / total) * C;
            els.push(
              React.createElement(
                "circle",
                {
                  key: "w" + i, cx, cy, r: rMid, fill: "none",
                  stroke: PALETTE[i % PALETTE.length],
                  strokeWidth,
                  strokeDasharray: dash + " " + (C - dash),
                  strokeDashoffset: -offset,
                  transform: "rotate(-90 " + cx + " " + cy + ")",
                },
                React.createElement("title", null, modelLabel(m) + ": " + fmtCompact(m.total) + " (" + ((m.total / total) * 100).toFixed(1) + "%)"),
              ),
            );
            offset += dash;
          });
          els.push(
            React.createElement("text", {
              key: "c", x: cx, y: cy - 2, textAnchor: "middle", fontSize: 18, fontWeight: 600,
              fill: "var(--dsw-alias-label-primary)",
            }, fmtCompact(total)),
          );
          els.push(
            React.createElement("text", {
              key: "cl", x: cx, y: cy + 14, textAnchor: "middle", fontSize: 10,
              fill: "var(--dsw-alias-label-secondary)",
            }, "Tokens"),
          );
        }
        return React.createElement("svg", { width: size, height: size, viewBox: "0 0 " + size + " " + size }, els);
      }

      function PieLegend(props) {
        const total = props.total;
        const rows = props.rangeModels.map((m, i) =>
          React.createElement(
            "div", { key: m.key, className: "ts-legend-row" },
            React.createElement("span", { className: "ts-legend-dot", style: { background: PALETTE[i % PALETTE.length] } }),
            React.createElement("span", { className: "ts-legend-name", title: m.key }, modelLabel(m)),
            React.createElement(
              "span", { className: "ts-legend-val" },
              fmtCompact(m.total) + " · " + (total > 0 ? ((m.total / total) * 100).toFixed(1) : "0") + "%",
            ),
          ),
        );
        return React.createElement("div", { className: "ts-legend" }, rows);
      }

      function Heatmap(props) {
        const daysMap = props.daysMap;
        const width = props.width;
        const cell = 10;
        const gap = 2;
        const padLeft = 34;
        const padTop = 22;
        const padRight = 10;
        const availWeeks = Math.max(1, Math.floor((width - padLeft - padRight) / (cell + gap)));
        const weeks = Math.min(availWeeks, 53);
        const totalDays = Math.min(365, weeks * 7);
        const today = new Date();
        const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (totalDays - 1));
        let max = 0;
        for (let i = 0; i < totalDays; i++) {
          const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
          const v = daysMap[keyOf(d)] || 0;
          if (v > max) max = v;
        }
        const els = [];
        let prevMonth = -1;
        let lastLabelX = -100;
        for (let i = 0; i < totalDays; i++) {
          const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
          const v = daysMap[keyOf(d)] || 0;
          const w = Math.floor(i / 7);
          const r = i % 7;
          const x = padLeft + w * (cell + gap);
          const y = padTop + r * (cell + gap);
          els.push(
            React.createElement(
              "rect",
              {
                key: "c" + i, x, y, width: cell, height: cell, rx: 2,
                className: "ts-heat ts-heat-" + heatLevel(v, max),
              },
              React.createElement("title", null, (d.getMonth() + 1) + "/" + d.getDate() + " · " + fmtCompact(v) + " tokens"),
            ),
          );
          const m = d.getMonth();
          if (m !== prevMonth && x - lastLabelX >= 22) {
            prevMonth = m;
            lastLabelX = x;
            els.push(
              React.createElement("text", {
                key: "ml" + i, x: x + 2, y: 12, fontSize: 10,
                fill: "var(--dsw-alias-label-secondary)",
              }, MONTHS[m]),
            );
          }
        }
        const weekdays = [["Mon", 1], ["Wed", 3], ["Fri", 5]];
        weekdays.forEach((wd) => {
          const y = padTop + wd[1] * (cell + gap) + cell / 2 + 3;
          els.push(
            React.createElement("text", {
              key: "wl" + wd[0], x: padLeft - 6, y, textAnchor: "end", fontSize: 9,
              fill: "var(--dsw-alias-label-secondary)",
            }, wd[0]),
          );
        });
        const gridH = padTop + 7 * (cell + gap) - gap + 6;
        const fullW = padLeft + weeks * (cell + gap) - gap + padRight;
        return React.createElement("svg", { width, height: gridH, viewBox: "0 0 " + fullW + " " + gridH }, els);
      }

      function HeatLegend() {
        const cells = [];
        for (let i = 0; i < 5; i++) {
          cells.push(React.createElement("span", { key: i, className: "ts-heat ts-heat-" + i + " ts-heat-legend-cell" }));
        }
        return React.createElement(
          "div", { className: "ts-heat-legend" },
          React.createElement("span", { className: "ts-heat-legend-label" }, "少"),
          cells,
          React.createElement("span", { className: "ts-heat-legend-label" }, "多"),
        );
      }

      function SummaryCards(props) {
        const sum = props.sum;
        // 缓存命中率口径（与 host token-meter 一致）：cacheRead / (input + cacheRead)，
        // input 是未缓存输入，cacheWrite 不进分母；无输入时显示「—」而不是 0%。
        const hitBase = sum.input + sum.cacheRead;
        const hitRate = hitBase > 0 ? ((sum.cacheRead / hitBase) * 100).toFixed(1) + "%" : "—";
        const items = [
          ["总 Tokens", fmtCompact(sum.total), null],
          ["输入(含缓存)", fmtCompact(sum.input + sum.cacheRead + sum.cacheWrite), null],
          ["输出", fmtCompact(sum.output), null],
          ["缓存命中率", hitRate, "缓存命中率 = 缓存读取 / (未缓存输入 + 缓存读取)"],
        ];
        return React.createElement(
          "div", { className: "ts-cards" },
          items.map((it, i) =>
            React.createElement(
              "div", { key: i, className: "ts-card" },
              React.createElement("div", { className: "ts-card-label", title: it[2] || undefined }, it[0]),
              React.createElement("div", { className: "ts-card-value" }, it[1]),
            ),
          ),
        );
      }

      // ---- Composer quota readout ------------------------------------------
      // 套餐余额/用量读数, 显示位置与 dsh-musage 一致: `conversation.input.right`
      // 槽位 (composer 卡内工具行, 紧贴 model select 左侧; margin-left:auto 在
      // .trailing flex 容器内把读数推到最右). 跟随当前会话的模型选择
      // (modelDirectories.directoryFor(sessionId).store), 切 provider 自动重取.
      const QUOTA_REFRESH_MS = 60000;

      // DSH provider route id → 内部 provider key (与 host 半 QUOTA_PROVIDERS 对应).
      const PROVIDER_ALIASES = {
        "minimax-cn": "minimax",
        "minimax-en": "minimax",
        "minimax": "minimax",
        "deepseek": "deepseek",
        "deepseek-official": "deepseek",
        "kimi-coding": "kimi",
        "kimi": "kimi",
        "openrouter": "openrouter",
        "zai-coding-cn": "zhipu",
        "zhipu": "zhipu",
        // Xiaomi MiMo：route id 由用户添加 provider 时命名，覆盖常见拼法。
        "xiaomi-mimo": "mimo",
        "xiaomimimo": "mimo",
        "xiaomi-token-plan-cn": "mimo",
        "mimo": "mimo",
        // OpenCode Go：DSH 目录里的 route id 是 opencode / opencode-go。
        "opencode-go": "opencode",
        "opencode": "opencode",
        // 阿里云百炼 Token Plan：DSH pi-ai 目录 route id（个人版 CN / 国际）。
        "qwen-token-plan-cn": "bailian",
        "qwen-token-plan": "bailian",
        "qwen-token-plan-individual": "bailian",
      };
      /** route id → 内部 key：精确查表未命中时对 mimo / opencode / bailian 做包含回退（route id 用户自由命名，如 xiaomi-token-plan-cn / bailian-tpp）。 */
      function providerKeyForRoute(route) {
        if (!route) return null;
        const exact = PROVIDER_ALIASES[route];
        if (exact !== undefined) return exact;
        const lower = String(route).toLowerCase();
        if (lower.includes("mimo") || lower.includes("xiaomi")) return "mimo";
        if (lower.includes("opencode")) return "opencode";
        // 注意：按量付费的普通 "bailian"/dashscope 路由不匹配（没有套餐配额），
        // 只认 qwen-token-plan / bailian-tpp / bailian-token 这类 Token Plan 命名。
        if (lower.includes("qwen-token-plan") || lower.includes("bailian-tpp") || lower.includes("bailian-token")) return "bailian";
        return null;
      }
      // v1.8.0 起不再有凭据输入行：其他 provider 的 key 在 DSH 模型设置里配，
      // mimo 的 Cookie（XIAOMI_MIMO_COOKIE）没有 UI 入口，只认环境变量（host 侧
      // 凭据库未命中也会回退 process.env）——没配就是 unconfigured，与大家同规则。
      const QUOTA_PROVIDER_ORDER = ["minimax", "deepseek", "kimi", "openrouter", "zhipu", "mimo", "opencode", "bailian"];

      function quotaProviderLabel(p) {
        if (p === "minimax") return "MiniMax";
        if (p === "deepseek") return "DeepSeek";
        if (p === "kimi") return "Kimi";
        if (p === "openrouter") return "OpenRouter";
        if (p === "zhipu") return "Zhipu";
        if (p === "mimo") return "MiMo";
        if (p === "opencode") return "OpenCode Go";
        if (p === "bailian") return "百炼 Token Plan";
        return p;
      }

      /** 双层信封解包: remote 网关返回 res.value = host 方法的 { ok, value }. */
      function unwrapRemote(res) {
        const v = res && res.value;
        if (v && typeof v === "object" && v.ok === true && v.value && typeof v.value === "object") return v.value;
        if (v && typeof v === "object" && v.ok === false && v.error) {
          return { ok: false, kind: "other", message: (v.error && (v.error.message || v.error.code)) || "获取失败" };
        }
        return v;
      }

      function quotaValueSpans(provider, d) {
        const strong = { fontWeight: 600, color: "var(--dsw-alias-label-primary, #eee)" };
        const labelEl = React.createElement("span", { key: "p", style: { fontWeight: 500 } }, quotaProviderLabel(provider));
        if (provider === "deepseek" || provider === "openrouter") {
          const txt = d.balanceText || (typeof d.balanceUsd === "number" ? "$" + d.balanceUsd.toFixed(2) : "—");
          return [labelEl, React.createElement("span", { key: "b", style: strong }, txt)];
        }
        if (provider === "mimo") {
          // MiMo：官方读数显示「剩余 X%」（balanceText），本地用量显示
          // 「今日 X · 7d Y」——行内位置窄，只取前半段，完整内容在悬停面板。
          const parts = [labelEl];
          if (typeof d.balanceText === "string" && d.balanceText) {
            const compact = d.balanceText.split(" · ")[0];
            parts.push(React.createElement("span", { key: "bal", style: strong }, compact));
            return parts;
          }
          if (typeof d.fiveHrPct === "number") {
            parts.push(React.createElement("span", { key: "plan", style: strong }, "套餐 " + d.fiveHrPct + "%"));
          }
          if (typeof d.weeklyPct === "number") {
            if (parts.length > 1) parts.push(React.createElement("span", { key: "sep", style: { opacity: 0.5, fontSize: 10 } }, "|"));
            parts.push(React.createElement("span", { key: "month", style: strong }, "本月 " + d.weeklyPct + "%"));
          }
          if (parts.length === 1) parts.push(React.createElement("span", { key: "na", style: strong }, "—"));
          return parts;
        }
        if (provider === "opencode") {
          // OpenCode Go：三个窗口（5h 滚动 / 7d / 30d）的**已用**百分比。
          const cell = (label, pct, key) =>
            React.createElement("span", { key: key, style: strong }, label + " " + (typeof pct === "number" ? pct + "%" : "—"));
          const sep = (key) => React.createElement("span", { key: key, style: { opacity: 0.5, fontSize: 10 } }, "|");
          return [
            labelEl,
            cell("5h", d.fiveHrPct, "5"),
            sep("sep1"),
            cell("7d", d.weeklyPct, "7"),
            sep("sep2"),
            cell("30d", d.monthlyPct, "30"),
          ];
        }
        if (provider === "bailian") {
          // 百炼个人版：订阅月窗口（官方 2026-08/09 先后取消 5h/周限额）；
          // balanceText 承载套餐/加购包信息，行内只取前半段。
          const parts = [labelEl];
          if (typeof d.monthlyPct === "number") {
            parts.push(React.createElement("span", { key: "m", style: strong }, "月 " + d.monthlyPct + "%"));
          } else if (typeof d.balanceText === "string" && d.balanceText) {
            parts.push(React.createElement("span", { key: "b", style: strong }, d.balanceText.split(" · ")[0]));
          } else {
            parts.push(React.createElement("span", { key: "na", style: strong }, "—"));
          }
          return parts;
        }
        // minimax / kimi / zhipu: 5h + 7d 双窗口套餐
        const five = typeof d.fiveHrPct === "number" ? d.fiveHrPct + "%" : "—";
        const week = typeof d.weeklyPct === "number" ? d.weeklyPct + "%" : "—";
        return [
          labelEl,
          React.createElement("span", { key: "5", style: strong }, "5h " + five),
          React.createElement("span", { key: "sep", style: { opacity: 0.5, fontSize: 10 } }, "|"),
          React.createElement("span", { key: "7", style: strong }, "7d " + week),
        ];
      }

      /** 悬浮窗标题行（QuotaHoverCard 与加载态共用）。 */
      function quotaPopHead(label) {
        return React.createElement(
          "div", { className: "ts-quota-pop-head" },
          React.createElement("span", null, label),
          React.createElement("span", { className: "ts-quota-pop-sub" }, "套餐余额"),
        );
      }

      /** 自定义悬停面板 (替代原生 title): 结构化展示余额/窗口用量 + 进度条. */
      function QuotaHoverCard(props) {
        const label = quotaProviderLabel(props.provider);
        const rows = [];
        if (props.ok && props.display) {
          const d = props.display;
          if (typeof d.balanceText === "string" && d.balanceText) {
            // mimo 的 balanceText 可能是「本地用量」（今日/7d 自带说明）也可能是官方「剩余 X%」。
            const cap =
              props.provider === "mimo"
                ? (typeof d.weeklyPct === "number" || typeof d.fiveHrPct === "number"
                  ? "官方剩余用量"
                  : "本地用量")
                : props.provider === "bailian"
                  ? (String(d.balanceText).indexOf("加购包") === 0 ? "加购包" : "套餐信息")
                  : "账户余额" + (d.currency ? " (" + d.currency + ")" : "");
            rows.push(
              React.createElement(
                "div", { key: "bal", className: "ts-quota-pop-row" },
                React.createElement("span", null, cap),
                React.createElement("b", null, d.balanceText),
              ),
            );
          }
          // mimo 窗口行：新端点 /api/v1/user/usage（percent=剩余，host 换算成已用%）
          // 把单一窗口放在 weeklyPct；旧端点 tokenPlan/usage 回退路径把套餐已用放在
          // fiveHrPct（套餐与月度同额度时 weeklyPct 被去重为 null）。两个都认，缺一
          // 不跳过——v1.7.0 只读 weeklyPct，导致旧端点形状下悬浮窗只剩标题（无进度条
          // 无重置时间，设置页却有）。两者都在且数值不同时显示两行（套餐 + 本月）。
          let windows;
          if (props.provider === "mimo") {
            windows = [];
            if (typeof d.fiveHrPct === "number") {
              windows.push(["Token Plan", d.fiveHrPct, d.fiveHrResetsIn]);
            }
            if (typeof d.weeklyPct === "number") {
              const dup = windows.length > 0 && Math.abs(d.weeklyPct - d.fiveHrPct) < 0.5;
              if (!dup) {
                windows.push([windows.length > 0 ? "本月" : "Token Plan", d.weeklyPct, d.weeklyResetsIn]);
              }
            }
          } else if (props.provider === "bailian") {
            // 百炼个人版当前只有订阅月窗口；legacy 5h/周字段若回归则自动恢复展示。
            windows = [];
            if (typeof d.fiveHrPct === "number") windows.push(["5h 窗口", d.fiveHrPct, d.fiveHrResetsIn]);
            if (typeof d.weeklyPct === "number") windows.push(["7d 窗口", d.weeklyPct, d.weeklyResetsIn]);
            if (typeof d.monthlyPct === "number") windows.push(["订阅月", d.monthlyPct, d.monthlyResetsIn]);
          } else {
            windows = [
              ["5h 窗口", d.fiveHrPct, d.fiveHrResetsIn],
              ["7d 窗口", d.weeklyPct, d.weeklyResetsIn],
            ];
            if (props.provider === "opencode") {
              // OpenCode Go 多一个 30d 窗口（Go 订阅的月度额度）。
              windows.push(["30d 窗口", d.monthlyPct, d.monthlyResetsIn]);
            }
          }
          for (const w of windows) {
            if (typeof w[1] !== "number") continue;
            rows.push(
              React.createElement(
                "div", { key: w[0], style: { display: "flex", flexDirection: "column", gap: 4 } },
                React.createElement(
                  "div", { className: "ts-quota-pop-row" },
                  React.createElement("span", null, w[0] + "已用"),
                  React.createElement("b", null, w[1] + "%" + (w[2] ? " · " + w[2] : "")),
                ),
                React.createElement(
                  "div", { className: "ts-quota-pop-bar" },
                  React.createElement("i", { style: { width: Math.max(0, Math.min(100, w[1])) + "%" } }),
                ),
              ),
            );
          }
          if (rows.length === 0) {
            // 兜底：display 在但没有任何可渲染字段时也给一行，悬浮窗不能只剩标题。
            rows.push(
              React.createElement(
                "div", { key: "empty", className: "ts-quota-pop-row" },
                React.createElement("span", null, "暂无配额数据"),
              ),
            );
          }
        } else {
          rows.push(React.createElement("div", { key: "err", className: "ts-quota-pop-err" }, props.message || "获取失败"));
        }
        return React.createElement("div", { className: "ts-quota-pop" }, quotaPopHead(label), ...rows);
      }

      function QuotaReadout(props) {
        const models = props.models;
        const sessionId = props.sessionId;
        const [provider, setProvider] = React.useState(null);
        const [state, setState] = React.useState({ loaded: false, ok: false });
        const [hover, setHover] = React.useState(false);
        const loadRef = React.useRef(null);

        // 订阅会话级 model directory, 提取 active provider route id.
        React.useEffect(() => {
          if (!models || !sessionId) {
            setProvider(null);
            return undefined;
          }
          let directory = null;
          try {
            directory = models.directoryFor(sessionId);
          } catch (e) {
            directory = null;
          }
          if (!directory || !directory.store) {
            setProvider(null);
            return undefined;
          }
          const update = () => {
            try {
              const snap = directory.store.getSnapshot();
              const route = snap && snap.current && snap.current.provider;
              setProvider(providerKeyForRoute(route));
            } catch (e) {
              setProvider(null);
            }
          };
          update();
          const stop = directory.store.subscribe(update);
          return () => {
            try {
              stop();
            } catch (e) { /* ignore */ }
          };
        }, [models, sessionId]);

        // provider 切换时重取; 60s 轮询; 点击 = 绕过缓存强制刷新.
        React.useEffect(() => {
          loadRef.current = null;
          if (!provider) {
            setState({ loaded: false, ok: false });
            return undefined;
          }
          let alive = true;
          const load = async (force) => {
            try {
              const payload = unwrapRemote(await remote.getQuota(provider, force === true));
              if (!alive) return;
              if (payload && typeof payload === "object" && typeof payload.ok === "boolean") {
                setState({ loaded: true, ...payload });
              } else {
                setState({ loaded: true, ok: false, kind: "other", message: "响应格式异常" });
              }
            } catch (e) {
              if (alive) setState({ loaded: true, ok: false, kind: "network", message: String((e && e.message) || e) });
            }
          };
          loadRef.current = load;
          load(false);
          const t = setInterval(() => load(false), QUOTA_REFRESH_MS);
          return () => {
            alive = false;
            clearInterval(t);
          };
        }, [provider]);

        // 当前路由不在支持列表 → 完全不占位.
        if (!provider) return null;
        // host 侧该 provider 的读数被用户隐藏 → 整行不占位（60s 轮询保留：
        // host 对隐藏 provider 第一行短路返回，不发 HTTP，开销可忽略）。
        if (state.loaded && state.ok === false && state.kind === "hidden") return null;

        const label = quotaProviderLabel(provider);
        const containerStyle = {
          display: "inline-flex",
          alignItems: "center",
          marginLeft: "auto",
          gap: 4,
          padding: "2px 8px",
          fontSize: 11,
          fontVariantNumeric: "tabular-nums",
          userSelect: "none",
          cursor: "pointer",
          color: "var(--dsw-alias-label-secondary, #888)",
        };
        const hoverProps = {
          onMouseEnter: () => setHover(true),
          onMouseLeave: () => setHover(false),
        };
        const onRefresh = () => {
          const fn = loadRef.current;
          if (fn) fn(true);
        };
        const card = hover
          ? React.createElement(QuotaHoverCard, {
              provider,
              ok: state.ok === true,
              display: state.display || null,
              message: state.message || null,
            })
          : null;

        if (!state.loaded) {
          // 加载态也渲染悬浮窗（此前只有一行 ···，悬停时面板完全不出）。
          return React.createElement(
            "div",
            Object.assign({ className: "ts-quota", style: containerStyle }, hoverProps),
            React.createElement("span", { style: { fontWeight: 500 } }, label),
            React.createElement("span", { style: { opacity: 0.6, fontSize: 10 } }, "···"),
            hover
              ? React.createElement(
                  "div", { className: "ts-quota-pop" },
                  quotaPopHead(label),
                  React.createElement(
                    "div", { className: "ts-quota-pop-row" },
                    React.createElement("span", null, "加载中…"),
                  ),
                )
              : null,
          );
        }

        if (!state.ok) {
          return React.createElement(
            "div",
            Object.assign(
              {
                className: "ts-quota",
                style: Object.assign({}, containerStyle, {
                  color: "var(--dsw-alias-state-warning-primary, var(--dsh-text-warning, #f5a623))",
                }),
                onClick: onRefresh,
              },
              hoverProps,
            ),
            React.createElement("span", { style: { fontWeight: 500 } }, label),
            React.createElement("span", { style: { fontWeight: 600 } }, "⚠"),
            card,
          );
        }

        const d = state.display || {};
        return React.createElement(
          "div",
          Object.assign({ className: "ts-quota", style: containerStyle, onClick: onRefresh }, hoverProps),
          ...quotaValueSpans(provider, d),
          card,
        );
      }

      // ---- Settings 页余额区块 ----------------------------------------------
      // 卡片 = 已配置的 provider；未配置凭据的 provider 什么都不显示（v1.7.2
      // 起连「凭据设置」粘贴行也不渲染，用户反馈太吵）——key 在 DSH 模型设置里
      // 配好后卡片自然出现。v1.8.0 起 mimo 同规则：没配 Cookie（XIAOMI_MIMO_COOKIE
      // 环境变量）就无卡片；「本地用量」形态只在配过 Cookie 且失效降级时出现。

      /** 套餐读数开关（issue #3）：props.on = 读数是否显示，props.onChange(nextOn)。
       *  ⚠️ onChange 发出的是下一个「显示」状态（nextOn = !on），不是 nextHidden——
       *  下游 QuotaCard.onToggle 负责反转成 nextHidden 再交给 QuotaSection（issue #5：
       *  v1.12.0 这里原样透传导致两个方向都是空操作，开关点不动）。
       *  点击只调 onChange，真正落库走 host 的 setQuotaHidden（由 QuotaSection 处理），
       *  失败时宿主状态不变、强刷后 UI 回到真实状态。stopPropagation 防止触发
       *  卡片/页面的其它点击行为。 */
      function QuotaToggle(props) {
        const on = props.on === true;
        return React.createElement(
          "button",
          {
            type: "button",
            role: "switch",
            "aria-checked": on,
            className: "ts-quota-switch" + (on ? " ts-quota-switch-on" : ""),
            title: on ? "隐藏该 provider 的套餐读数" : "显示该 provider 的套餐读数",
            onClick: (e) => {
              e.stopPropagation();
              if (props.onChange) props.onChange(!props.on);
            },
          },
          React.createElement("i", null),
        );
      }

      function QuotaCard(props) {
        const p = props.provider;
        const v = props.value;
        const label = quotaProviderLabel(p);
        // QuotaToggle.onChange 发 nextOn（下一个显示状态）；QuotaSection 的
        // onToggle/toggle 期望 nextHidden（下一个隐藏状态）——两者互为反义，
        // 必须在这里反转（issue #5：v1.12.0 漏了反转，开关两个方向都点不动）。
        const onToggle = (nextOn) => {
          if (props.onToggle) props.onToggle(!nextOn);
        };
        // 隐藏态：host 短路返回 { ok:false, kind:"hidden" }。卡片仍渲染（开关要能
        // 打开），但不走「获取失败」错误样式——隐藏是用户自己的选择，不是故障。
        if (props.hidden === true || (v && v.ok === false && v.kind === "hidden")) {
          return React.createElement(
            "div", { className: "ts-card ts-quota-card" },
            React.createElement(
              "div", { className: "ts-quota-card-head" },
              React.createElement("span", { className: "ts-quota-card-name" }, label),
              React.createElement(
                "span", { style: { display: "flex", alignItems: "center", gap: 8 } },
                React.createElement("span", { className: "ts-quota-card-status" }, "已隐藏"),
                React.createElement(QuotaToggle, { on: false, onChange: (next) => onToggle(next) }),
              ),
            ),
            React.createElement("div", { className: "ts-card-label" }, "套餐读数已隐藏，打开开关恢复"),
          );
        }
        // 其余变体（错误卡 / balanceText 卡 / 窗口卡）：右侧 status 与开关成组，
        // 保持 head 的 space-between 布局不变。
        const withToggle = (statusEl) =>
          React.createElement(
            "span", { style: { display: "flex", alignItems: "center", gap: 8 } },
            statusEl,
            React.createElement(QuotaToggle, { on: true, onChange: (next) => onToggle(next) }),
          );
        if (!v || v.ok !== true) {
          const msg = (v && v.message) || "获取失败";
          return React.createElement(
            "div", { className: "ts-card ts-quota-card" },
            React.createElement(
              "div", { className: "ts-quota-card-head" },
              React.createElement("span", { className: "ts-quota-card-name" }, label),
              withToggle(React.createElement("span", { className: "ts-quota-card-status ts-quota-err" }, "获取失败")),
            ),
            React.createElement("div", { className: "ts-card-label", title: msg }, msg),
          );
        }
        const d = v.display || {};
        if (typeof d.balanceText === "string" && d.balanceText) {
          // mimo 复用 balanceText 承载两种读数：本地用量（无窗口百分比）或
          // 官方「剩余 X%」（有 weeklyPct），所以标题不能写死「账户余额」。
          const head = p === "mimo"
            ? ((typeof d.weeklyPct === "number" || typeof d.fiveHrPct === "number") ? "Token Plan" : "本地用量")
            : p === "bailian"
              ? (String(d.balanceText).indexOf("加购包") === 0 ? "加购包" : "套餐信息")
              : "账户余额" + (d.currency ? " · " + d.currency : "");
          // 官方读数（新端点）把单一窗口放在 weeklyPct：数值下面补进度条 + 重置时间，
          // 与其它 provider 的窗口卡片及悬浮窗对齐。
          const planWindow = p === "mimo" && typeof d.weeklyPct === "number"
            ? React.createElement(
                "div", { style: { display: "flex", flexDirection: "column", gap: 4 } },
                React.createElement(
                  "div", { className: "ts-quota-pop-row" },
                  React.createElement("span", null, "Token Plan已用"),
                  React.createElement("b", null, d.weeklyPct + "%" + (d.weeklyResetsIn ? " · " + d.weeklyResetsIn : "")),
                ),
                React.createElement(
                  "div", { className: "ts-quota-card-bar" },
                  React.createElement("i", { style: { width: Math.max(0, Math.min(100, d.weeklyPct)) + "%" } }),
                ),
              )
            : p === "bailian" && typeof d.monthlyPct === "number"
              ? React.createElement(
                  "div", { style: { display: "flex", flexDirection: "column", gap: 4 } },
                  React.createElement(
                    "div", { className: "ts-quota-pop-row" },
                    React.createElement("span", null, "订阅月已用"),
                    React.createElement("b", null, d.monthlyPct + "%" + (d.monthlyResetsIn ? " · " + d.monthlyResetsIn : "")),
                  ),
                  React.createElement(
                    "div", { className: "ts-quota-card-bar" },
                    React.createElement("i", { style: { width: Math.max(0, Math.min(100, d.monthlyPct)) + "%" } }),
                  ),
                )
              : null;
          return React.createElement(
            "div", { className: "ts-card ts-quota-card" },
            React.createElement(
              "div", { className: "ts-quota-card-head" },
              React.createElement("span", { className: "ts-quota-card-name" }, label),
              withToggle(React.createElement("span", { className: "ts-quota-card-status" }, head)),
            ),
            React.createElement("div", { className: "ts-quota-card-value" }, d.balanceText),
            planWindow,
          );
        }
        const windows =
          p === "mimo"
            ? [
                ["套餐", d.fiveHrPct, d.fiveHrResetsIn],
                ["本月总额度", d.weeklyPct, d.weeklyResetsIn],
              ]
            : p === "bailian"
              ? [
                  ["订阅月", d.monthlyPct, d.monthlyResetsIn],
                  // legacy 窗口字段若回归则自动恢复展示（官方 2026-08/09 已取消）。
                  ...(typeof d.fiveHrPct === "number" ? [["5h 窗口", d.fiveHrPct, d.fiveHrResetsIn]] : []),
                  ...(typeof d.weeklyPct === "number" ? [["7d 窗口", d.weeklyPct, d.weeklyResetsIn]] : []),
                ]
              : [
                  ["5h 窗口", d.fiveHrPct, d.fiveHrResetsIn],
                  ["7d 窗口", d.weeklyPct, d.weeklyResetsIn],
                  // OpenCode Go 的月度额度窗口（其余 provider 为 null → 不渲染）。
                  ...(p === "opencode" ? [["30d 窗口", d.monthlyPct, d.monthlyResetsIn]] : []),
                ];
        return React.createElement(
          "div", { className: "ts-card ts-quota-card" },
          React.createElement(
            "div", { className: "ts-quota-card-head" },
            React.createElement("span", { className: "ts-quota-card-name" }, label),
            withToggle(React.createElement("span", { className: "ts-quota-card-status" }, "套餐用量")),
          ),
          windows.map((w) =>
            typeof w[1] !== "number"
              ? null
              : React.createElement(
                  "div", { key: w[0], style: { display: "flex", flexDirection: "column", gap: 4 } },
                  React.createElement(
                    "div", { className: "ts-quota-pop-row" },
                    React.createElement("span", null, w[0] + "已用"),
                    React.createElement("b", null, w[1] + "%" + (w[2] ? " · " + w[2] : "")),
                  ),
                  React.createElement(
                    "div", { className: "ts-quota-card-bar" },
                    React.createElement("i", { style: { width: Math.max(0, Math.min(100, w[1])) + "%" } }),
                  ),
                ),
          ),
        );
      }

      /** 百炼 Token Plan 凭据配置卡片。
       *  **门控：仅当配置了 qwen token plan 模型时显示**（host getBailianSetup
       *  的 modelConfigured = 任一 qwen token plan 模型 key 可解析）。
       *  AK/SK 经 saveBailianCredentials 写入 DSH 官方凭据库（host 侧绝不回显
       *  Secret）；保存/清除后广播事件让 QuotaSection 立即强刷。 */
      function BailianSetupCard() {
        const [setup, setSetup] = React.useState(null);
        const [editing, setEditing] = React.useState(false);
        const [ak, setAk] = React.useState("");
        const [sk, setSk] = React.useState("");
        const [busy, setBusy] = React.useState(false);
        const [msg, setMsg] = React.useState(null);
        const load = React.useCallback(async () => {
          try {
            const payload = unwrapRemote(await remote.getBailianSetup());
            if (payload && typeof payload === "object" && typeof payload.modelConfigured === "boolean") {
              setSetup(payload);
            }
          } catch (e) { /* 门控查询失败不占位 */ }
        }, []);
        React.useEffect(() => {
          load();
        }, [load]);
        // 门控：未配置 qwen token plan 模型 → 完全不渲染。
        if (!setup || !setup.modelConfigured) return null;

        const notifyQuotas = () => {
          try {
            window.dispatchEvent(new CustomEvent("ts-bailian-credentials-changed"));
          } catch (e) { /* 旧浏览器无 CustomEvent：60s 轮询兜底 */ }
        };
        const save = async () => {
          if (!ak.trim() || !sk.trim()) {
            setMsg({ kind: "err", text: "AccessKey ID 与 AccessKey Secret 都不能为空" });
            return;
          }
          setBusy(true);
          setMsg(null);
          try {
            const payload = unwrapRemote(await remote.saveBailianCredentials({ accessKeyId: ak.trim(), accessKeySecret: sk.trim() }));
            if (payload && payload.saved === true) {
              setMsg({ kind: "ok", text: "已保存（" + (payload.maskedAk || "****") + "），用量读数稍后自动刷新" });
              setAk("");
              setSk("");
              setEditing(false);
              await load();
              notifyQuotas();
            } else {
              setMsg({ kind: "err", text: (payload && payload.message) || "保存失败" });
            }
          } catch (e) {
            setMsg({ kind: "err", text: String((e && e.message) || e) });
          }
          setBusy(false);
        };
        const clear = async () => {
          setBusy(true);
          setMsg(null);
          try {
            const payload = unwrapRemote(await remote.clearBailianCredentials());
            if (payload && payload.cleared === true) {
              setMsg({ kind: "ok", text: "已清除凭据库中的 AK/SK（环境变量配置的不受影响）" });
              setEditing(false);
              await load();
              notifyQuotas();
            } else {
              setMsg({ kind: "err", text: (payload && payload.message) || "清除失败" });
            }
          } catch (e) {
            setMsg({ kind: "err", text: String((e && e.message) || e) });
          }
          setBusy(false);
        };

        const regionText = setup.region === "cn-beijing" ? "华北2（北京）· 国内站" : "新加坡 · 国际站";
        return React.createElement(
          "div", { className: "ts-block" },
          React.createElement("div", { className: "ts-block-title" }, "百炼 Token Plan 凭据"),
          React.createElement(
            "div", { className: "ts-card ts-bailian-setup" },
            React.createElement(
              "div", { className: "ts-bailian-note" },
              "套餐用量查询走百炼控制台网关，模型 API Key（sk-sp-）查不了配额。需要阿里云 RAM AccessKey：授权 modelstudio:GenerateCLIAccessToken + AliyunTokenPlanReadOnlyAccess，RAM 用户还需加入百炼业务空间。AK/SK 存入 DSH 官方凭据库，仅发往阿里云官方端点，自动续期免 Cookie。",
            ),
            setup.akConfigured && !editing
              ? React.createElement(
                  "div", { className: "ts-bailian-row" },
                  React.createElement("span", null, "已配置"),
                  React.createElement("b", null, setup.maskedAk || "****"),
                  React.createElement("span", { className: "ts-bailian-region" }, regionText),
                  React.createElement("button", { className: "ts-bailian-btn", onClick: () => { setEditing(true); setMsg(null); }, disabled: busy }, "更换"),
                  React.createElement("button", { className: "ts-bailian-btn ts-bailian-danger", onClick: clear, disabled: busy }, "清除"),
                )
              : null,
            !setup.akConfigured || editing
              ? React.createElement(
                  "div", { className: "ts-bailian-form" },
                  React.createElement("input", {
                    className: "ts-bailian-input",
                    type: "text",
                    placeholder: "AccessKey ID（LTAI…）",
                    value: ak,
                    onChange: (e) => setAk(e.target.value),
                    autoComplete: "off",
                    spellCheck: false,
                  }),
                  React.createElement("input", {
                    className: "ts-bailian-input",
                    type: "password",
                    placeholder: "AccessKey Secret",
                    value: sk,
                    onChange: (e) => setSk(e.target.value),
                    autoComplete: "new-password",
                  }),
                  React.createElement(
                    "div", { className: "ts-bailian-actions" },
                    React.createElement("button", { className: "ts-bailian-btn ts-bailian-primary", onClick: save, disabled: busy }, busy ? "保存中…" : "保存"),
                    editing
                      ? React.createElement("button", { className: "ts-bailian-btn", onClick: () => { setEditing(false); setAk(""); setSk(""); setMsg(null); }, disabled: busy }, "取消")
                      : null,
                  ),
                )
              : null,
            msg
              ? React.createElement("div", { className: msg.kind === "ok" ? "ts-bailian-ok" : "ts-bailian-err" }, msg.text)
              : null,
          ),
        );
      }

      function QuotaSection() {
        const [quotas, setQuotas] = React.useState(null);
        const load = React.useCallback(async (force) => {
          try {
            const payload = unwrapRemote(await remote.getAllQuotas(force === true));
            if (payload && typeof payload === "object" && payload.quotas && typeof payload.quotas === "object") {
              setQuotas(payload.quotas);
            }
          } catch (e) { /* 余额区块失败不影响统计页 */ }
        }, []);
        // 开关切换：调 host setQuotaHidden 落库后强刷。调用失败也强刷——宿主状态
        // 没变时刷新会让开关回到真实位置（不停在假位置）。
        const toggle = async (p, nextHidden) => {
          if (!remote) return;
          try {
            await remote.setQuotaHidden(p, nextHidden);
          } catch (e) { /* 失败也强刷，UI 回到真实状态 */ }
          load(true);
        };
        React.useEffect(() => {
          load(false);
          const t = setInterval(() => load(false), QUOTA_REFRESH_MS);
          // 百炼凭据保存/清除后立即强刷（不用等 60s 轮询）。
          const onChanged = () => load(true);
          window.addEventListener("ts-bailian-credentials-changed", onChanged);
          return () => {
            clearInterval(t);
            window.removeEventListener("ts-bailian-credentials-changed", onChanged);
          };
        }, [load]);

        if (!quotas) return null;
        const names = QUOTA_PROVIDER_ORDER.filter((p) => quotas[p]);
        // 卡片 = 非 unconfigured；未配置凭据的 provider 不再进入任何渲染
        // （v1.7.2；v1.8.0 起 mimo 也同规则——没配 Cookie 就是无卡片）。
        const configured = names.filter((p) => !(quotas[p] && quotas[p].ok === false && quotas[p].kind === "unconfigured"));
        if (configured.length === 0) return null;
        return React.createElement(
          "div", { className: "ts-block" },
          React.createElement(
            "div", { className: "ts-block-title" },
            "套餐余额",
            " ",
            React.createElement(
              "a",
              {
                href: "#",
                style: { color: "inherit", textDecoration: "none", cursor: "pointer" },
                onClick: (e) => {
                  e.preventDefault();
                  load(true);
                },
              },
              "(刷新)",
            ),
          ),
          configured.length > 0
            ? React.createElement(
                "div", { className: "ts-quota-list" },
                configured.map((p) =>
                  React.createElement(QuotaCard, {
                    key: p,
                    provider: p,
                    value: quotas[p],
                    // 隐藏 ≠ 未配置：隐藏卡仍渲染（开关要能打开）。
                    hidden: !!(quotas[p] && quotas[p].ok === false && quotas[p].kind === "hidden"),
                    onToggle: (next) => toggle(p, next),
                  }),
                ),
              )
            : null,
        );
      }

      function TokenStatsPage(props) {
        const [data, setData] = React.useState(null);
        const [tab, setTab] = React.useState(7);
        const [error, setError] = React.useState(null);
        const [width, setWidth] = React.useState(0);
        const rootRef = React.useRef(null);

        const load = React.useCallback(async () => {
          try {
            if (!remote) {
              setError("tokenStats Remote 未就绪（宿主插件可能加载失败）");
              return;
            }
            const res = await remote.getStats();
            if (res && res.ok) {
              // The Remote gateway returns `res.value` = the Host method's full
              // `{ ok, value }` envelope; unwrap it (tolerate both shapes).
              const v = res.value;
              const payload =
                v && typeof v === "object" && v.ok === true && v.value && typeof v.value === "object"
                  ? v.value
                  : v;
              if (payload && typeof payload === "object" && Array.isArray(payload.days)) {
                setData(payload);
                setError(null);
              } else {
                setError("统计数据格式异常");
              }
            } else {
              const err = res && res.error;
              setError((err && err.message) || (err && err.code) || "获取统计数据失败");
            }
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
          }
        }, []);

        React.useEffect(() => {
          load();
          const t = setInterval(() => load(), 30000);
          return () => clearInterval(t);
        }, [load]);

        React.useEffect(() => {
          if (data && !data.ready) {
            const t = setTimeout(() => load(), 2000);
            return () => clearTimeout(t);
          }
          return undefined;
        }, [data, load]);

        React.useEffect(() => {
          const el = rootRef.current;
          if (!el) return undefined;
          const measure = () => setWidth(el.clientWidth);
          measure();
          if (typeof ResizeObserver !== "undefined") {
            const ro = new ResizeObserver(measure);
            ro.observe(el);
            return () => ro.disconnect();
          }
          return undefined;
        }, []);

        const tabs = React.createElement(
          "div", { className: "ts-tabs" },
          React.createElement(
            "button", { className: "ts-tab" + (tab === 7 ? " ts-tab-active" : ""), onClick: () => setTab(7) },
            "近 7 天",
          ),
          React.createElement(
            "button", { className: "ts-tab" + (tab === 30 ? " ts-tab-active" : ""), onClick: () => setTab(30) },
            "近 30 天",
          ),
        );

        let body;
        if (error) {
          body = React.createElement("div", { className: "ts-empty ts-error" }, "加载失败：" + error);
        } else if (!data) {
          body = React.createElement(
            "div", { className: "ts-loading" },
            React.createElement("span", { className: "ts-spinner", "aria-hidden": true }),
            React.createElement("span", null, "正在加载统计数据…"),
          );
        } else {
          let range = null;
          const daysMap = {};
          let renderError = null;
          try {
            range = buildRange(data, tab);
            for (const d of data.days) daysMap[d.date] = d.total;
          } catch (e) {
            renderError = e instanceof Error ? e.message : String(e);
          }
          if (renderError || !range) {
            body = React.createElement(
              "div", { className: "ts-empty ts-error" },
              "数据渲染失败：" + (renderError || "未知错误"),
            );
          } else {
            const chartWidth = Math.min(width, 720);
            body = React.createElement(
              "div", { className: "ts-body" },
              React.createElement(SummaryCards, { sum: range.sum }),
              React.createElement(QuotaSection, null),
              React.createElement(BailianSetupCard, null),
              React.createElement(
                "div", { className: "ts-block" },
                React.createElement("div", { className: "ts-block-title" }, "每日消耗 · 按模型"),
                width > 0
                  ? React.createElement(BarChart, { dayList: range.dayList, rangeModels: range.rangeModels, width: chartWidth })
                  : null,
                React.createElement(BarLegend, { rangeModels: range.rangeModels }),
              ),
              React.createElement(
                "div", { className: "ts-block" },
                React.createElement("div", { className: "ts-block-title" }, "模型总消耗占比"),
                React.createElement(
                  "div", { className: "ts-pie-wrap" },
                  React.createElement(PieChart, { rangeModels: range.rangeModels, sum: range.sum, size: 190 }),
                  React.createElement(PieLegend, { rangeModels: range.rangeModels, total: range.sum.total }),
                ),
              ),
              React.createElement(
                "div", { className: "ts-block" },
                React.createElement("div", { className: "ts-block-title" }, "每日活跃 · 近一年（随宽度自适应）"),
                width > 0 ? React.createElement(Heatmap, { daysMap, width: chartWidth }) : null,
                React.createElement(HeatLegend, null),
              ),
            );
          }
        }

        const status =
          data && !data.ready
            ? "正在统计历史记录… (" + data.progress.done + "/" + data.progress.total + ")"
            : data && data.ready
              ? "统计范围：近 " + tab + " 天（含今天）"
              : "";

        return React.createElement(
          "div", { className: "ts-page", ref: rootRef },
          React.createElement(
            "div", { className: "ts-head" },
            React.createElement("div", { className: "ts-head-title" }, "Token 用量统计"),
            React.createElement("button", { className: "ts-refresh", onClick: () => load() }, "刷新"),
          ),
          React.createElement("div", { className: "ts-status" }, status),
          tabs,
          body,
        );
      }

      // Settings entry: a full page under the sidebar Settings panel.
      try {
        ctx.slots.inject("settings.section", () =>
          ctx.slots.register(
            { name: "settings.section", id: SETTINGS_SECTION_ID, order: 25, label: () => SETTINGS_LABEL },
            TokenStatsPage,
          ),
        );
      } catch (e) {
        // eslint-disable-next-line no-console
        (typeof console !== "undefined" && console.warn ? console.warn : () => {})(
          "[dsh-token-stats] settings.section registration failed:",
          e,
        );
      }

      // Settings nav glyph (DSH 0.2.2-rc.1+): the `settings.section.icon` slot
      // addresses an icon by the SAME id as its `settings.section`
      // contribution, so the shell renders this glyph instead of its fallback
      // gear. Ids that match nothing never render. On shells without the slot
      // the contribution simply stays unregistered and the legacy CSS
      // fallback (gated on the legacy nav shape) takes over.
      try {
        ctx.slots.inject("settings.section.icon", () =>
          ctx.slots.register(
            { name: "settings.section.icon", id: SETTINGS_SECTION_ID, order: 25 },
            TokenStatsNavIcon,
          ),
        );
      } catch (e) {
        // eslint-disable-next-line no-console
        (typeof console !== "undefined" && console.warn ? console.warn : () => {})(
          "[dsh-token-stats] settings.section.icon registration failed:",
          e,
        );
      }

      // Composer quota readout (余额/套餐用量), same seat as dsh-musage:
      // `conversation.input.right`, immediately left of the model select. Only
      // registered while the model-selection service is mounted (it owns the
      // per-session model directory the readout follows); scoped inject keeps
      // deployments without it completely unaffected.
      if (typeof ctx.inject === "function") {
        try {
          ctx.inject(["slots", "modelDirectories"], (scope) => {
            try {
              scope.slots.inject("conversation.input.right", () =>
                scope.slots.register(
                  { name: "conversation.input.right", id: "token-stats-quota", order: 0, label: "Token quota" },
                  (props) =>
                    React.createElement(QuotaReadout, {
                      sessionId: props && props.sessionId,
                      models: scope.modelDirectories,
                    }),
                ),
              );
            } catch (e) {
              // eslint-disable-next-line no-console
              (typeof console !== "undefined" && console.warn ? console.warn : () => {})(
                "[dsh-token-stats] conversation.input.right registration failed:",
                e,
              );
            }
          });
        } catch (e) {
          // eslint-disable-next-line no-console
          (typeof console !== "undefined" && console.warn ? console.warn : () => {})(
            "[dsh-token-stats] modelDirectories scoped inject failed:",
            e,
          );
        }
      }
    }

    exports.apply = apply;
    exports.inject = ["slots", "remote"];
    return module.exports;
  },
});
