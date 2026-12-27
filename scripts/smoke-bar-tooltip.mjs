// 「每日消耗 · 按模型」柱状图行为回归（issue #6）。
//
// 背景：v1.12.x 的柱状图每个堆叠段里塞了一个原生 SVG <title>，悬停只能看到
// 当前那一个模型的数字（而且原生 title 样式不可控，AGENTS.md 明确要求自绘
// 浮窗）；柱子上也没有任何数值标注。
//
// 本脚本不碰 host，只做 client 侧行为回归：
//   1. 用 vm 加载真实 client.js；
//   2. 跑真实 apply(ctx)，捕获 settings.section 注册的 TokenStatsPage；
//   3. 用 mini-hooks React stub 渲染真实统计页 → 找到真实 BarChart 元素；
//   4. 渲染 BarChart，断言：
//      · 柱子里不再有原生 <title>；
//      · 柱顶有「当日总量」数值标注（7 天 = 7 个，30 天抽样且含最后一天）；
//      · 每一天有一个覆盖整列高度的透明命中 rect；
//      · 悬停某列 → 浮窗出现，一次性含当天总量 + 当天每一个模型 + 当天命中率；
//      · 离开 → 浮窗消失；
//      · 当天 total === 0 → 浮窗显示「当日无消耗」。
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const CLIENT_JS = process.env.BAR_TIP_CLIENT || join(root, "client.js");
const source = readFileSync(CLIENT_JS, "utf8");

let passed = 0;
const failures = [];
function check(label, cond, detail) {
  if (cond) {
    passed += 1;
    console.log("  ok   " + label);
  } else {
    failures.push(label);
    console.log("  FAIL " + label + (detail === undefined ? "" : "  → " + detail));
  }
  return !!cond;
}

// ---------------------------------------------------------------------------
// mini-hooks React stub（与 scripts/smoke-quota-toggle.mjs 同款，独立自包含）
// ---------------------------------------------------------------------------
function makeReactHarness() {
  const instances = new WeakMap(); // component fn -> instance
  const renderQueue = new Set(); // instances needing a re-render
  const pendingEffects = []; // { inst, index } in registration order
  let current = null; // instance being rendered
  let hookIndex = 0;
  let inFlush = false;
  let inRender = false;

  function depsEqual(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b)) return false;
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
    return true;
  }

  function slotOf(inst, index, init) {
    let slot = inst.hooks[index];
    if (!slot) slot = inst.hooks[index] = init;
    return slot;
  }

  function useState(init) {
    const inst = current;
    const index = hookIndex++;
    const slot = slotOf(inst, index, { value: undefined, initialized: false });
    if (!slot.initialized) {
      slot.value = typeof init === "function" ? init() : init;
      slot.initialized = true;
    }
    const setter = function (next) {
      const value = typeof next === "function" ? next(slot.value) : next;
      if (Object.is(value, slot.value)) return;
      slot.value = value;
      scheduleRender(inst);
    };
    return [slot.value, setter];
  }

  function useCallback(fn, deps) {
    const inst = current;
    const index = hookIndex++;
    const slot = slotOf(inst, index, { init: false, value: undefined, deps: undefined });
    if (!slot.init || !depsEqual(slot.deps, deps)) {
      slot.value = fn;
      slot.deps = Array.isArray(deps) ? deps.slice() : deps;
      slot.init = true;
    }
    return slot.value;
  }

  function useEffect(fn, deps) {
    const inst = current;
    const index = hookIndex++;
    const slot = slotOf(inst, index, {
      hasRun: false,
      deps: undefined,
      nextDeps: undefined,
      cleanup: undefined,
      pendingFn: null,
    });
    const changed = !slot.hasRun || !depsEqual(slot.deps, deps);
    if (changed) {
      slot.pendingFn = fn;
      slot.nextDeps = Array.isArray(deps) ? deps.slice() : deps;
      pendingEffects.push({ inst, index });
    }
  }

  function useRef(init) {
    const inst = current;
    const index = hookIndex++;
    const slot = slotOf(inst, index, { ref: { current: init } });
    return slot.ref;
  }

  function createElement(type, props, ...children) {
    // 真 React 会把 ref 绑到 DOM 节点上；这里给一个带 clientWidth 的假节点，
    // 好让统计页的宽度测量 effect 跑起来（否则图表宽度为 0，图表不渲染）。
    // ref 既可能是回调函数，也可能是 { current } 对象（useRef 就是后者）。
    if (props && props.ref) {
      const fakeNode = {
        clientWidth: 720,
        getBoundingClientRect: () => ({ width: 720, height: 400, left: 0, top: 0 }),
      };
      try {
        if (typeof props.ref === "function") props.ref(fakeNode);
        else if (typeof props.ref === "object") props.ref.current = fakeNode;
      } catch (e) {
        /* ref 绑定失败不影响断言 */
      }
    }
    return {
      type,
      props: Object.assign({}, props, { children: children.flat() }),
      key: props && props.key,
    };
  }

  const React = {
    createElement,
    memo: (f) => f,
    useState,
    useEffect,
    useCallback,
    useRef,
  };

  function instanceOf(fn) {
    let inst = instances.get(fn);
    if (!inst) {
      inst = { fn, hooks: [], props: undefined, lastTree: null, renders: 0 };
      instances.set(fn, inst);
    }
    return inst;
  }

  function renderInstance(inst) {
    const prev = current;
    const prevIndex = hookIndex;
    current = inst;
    hookIndex = 0;
    inRender = true;
    try {
      inst.lastTree = inst.fn(inst.props);
      inst.renders += 1;
    } finally {
      inRender = false;
      current = prev;
      hookIndex = prevIndex;
    }
    return inst.lastTree;
  }

  function drainRenders(limit) {
    let guard = 0;
    const cap = limit || 50;
    while (renderQueue.size && guard < cap) {
      const batch = Array.from(renderQueue);
      renderQueue.clear();
      for (const inst of batch) renderInstance(inst);
      guard += 1;
    }
    if (renderQueue.size) renderQueue.clear();
  }

  function scheduleRender(inst) {
    renderQueue.add(inst);
    if (!inFlush && !inRender) drainRenders();
  }

  function renderComponent(fn, props) {
    const inst = instanceOf(fn);
    inst.props = props;
    renderInstance(inst);
    if (!inFlush) drainRenders();
    return inst.lastTree;
  }

  function lastTree(fn) {
    const inst = instances.get(fn);
    return inst ? inst.lastTree : null;
  }

  function runEffect(inst, index) {
    const slot = inst.hooks[index];
    if (!slot || !slot.pendingFn) return false;
    const fn = slot.pendingFn;
    slot.pendingFn = null;
    slot.hasRun = true;
    slot.deps = slot.nextDeps;
    if (typeof slot.cleanup === "function") {
      try {
        slot.cleanup();
      } catch (e) {
        /* 清理失败不影响断言 */
      }
    }
    const cleanup = fn();
    slot.cleanup = typeof cleanup === "function" ? cleanup : undefined;
    return true;
  }

  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  async function flushAll(maxRounds) {
    const cap = maxRounds || 50;
    const prevFlush = inFlush;
    inFlush = true;
    let idle = 0;
    try {
      for (let round = 0; round < cap; round++) {
        let progressed = false;
        while (pendingEffects.length) {
          const job = pendingEffects.shift();
          if (runEffect(job.inst, job.index)) progressed = true;
        }
        await settle();
        if (renderQueue.size) {
          drainRenders();
          progressed = true;
        }
        if (pendingEffects.length) progressed = true;
        if (progressed) idle = 0;
        else idle += 1;
        if (idle >= 2) return;
      }
    } finally {
      inFlush = prevFlush;
    }
  }

  return { React, renderComponent, flushAll, lastTree };
}

// ---------------------------------------------------------------------------
// 元素树工具
// ---------------------------------------------------------------------------
function walk(node, visit) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit);
    return;
  }
  visit(node);
  const children = node.props && node.props.children;
  if (Array.isArray(children)) for (const child of children) walk(child, visit);
}

function findAll(node, componentName) {
  const out = [];
  walk(node, (el) => {
    if (typeof el.type === "function" && el.type.name === componentName) out.push(el);
  });
  return out;
}

function findByClass(node, cls) {
  const out = [];
  walk(node, (el) => {
    const cn = el.props && el.props.className;
    if (typeof cn === "string" && cn.split(/\s+/).indexOf(cls) >= 0) out.push(el);
  });
  return out;
}

function textOf(node) {
  let text = "";
  walk(node, (el) => {
    const children = el.props && el.props.children;
    if (!Array.isArray(children)) return;
    for (const child of children) if (typeof child === "string") text += child;
  });
  return text;
}

function textOfElement(el) {
  const children = el.props && el.props.children;
  if (typeof children === "string") return children;
  return textOf(el);
}

// ---------------------------------------------------------------------------
// sandbox（document / 观察者 / 定时器 / window）
// ---------------------------------------------------------------------------
function makeSandbox() {
  const styleTags = [];
  const listeners = {};
  const documentStub = {
    createElement(tag) {
      const el = {
        tagName: String(tag).toUpperCase(),
        style: {},
        textContent: "",
        attrs: {},
        setAttribute(name, value) {
          el.attrs[name] = value;
        },
        getAttribute(name) {
          return el.attrs[name];
        },
        removeAttribute(name) {
          delete el.attrs[name];
        },
        remove() {
          const i = styleTags.indexOf(el);
          if (i >= 0) styleTags.splice(i, 1);
        },
      };
      return el;
    },
    head: {
      appendChild(el) {
        styleTags.push(el);
      },
    },
    body: {},
    querySelectorAll() {
      return [];
    },
  };
  const sandbox = {
    console,
    document: documentStub,
    MutationObserver: class MutationObserver {
      observe() {}
      disconnect() {}
    },
    ResizeObserver: class ResizeObserver {
      observe() {}
      disconnect() {}
    },
    CustomEvent: class CustomEvent {
      constructor(type, init) {
        this.type = type;
        this.detail = init && init.detail;
      }
    },
    setInterval() {
      return { fn: null, ms: 0 };
    },
    clearInterval() {},
    setTimeout(fn, ms) {
      return globalThis.setTimeout(fn, Math.min(Number(ms) || 0, 5));
    },
    clearTimeout(id) {
      globalThis.clearTimeout(id);
    },
    window: {
      addEventListener(type, handler) {
        (listeners[type] = listeners[type] || []).push(handler);
      },
      removeEventListener(type, handler) {
        const list = listeners[type] || [];
        const i = list.indexOf(handler);
        if (i >= 0) list.splice(i, 1);
      },
      dispatchEvent(event) {
        const list = (listeners[event && event.type] || []).slice();
        for (const handler of list) handler(event);
        return true;
      },
    },
  };
  sandbox.window.window = sandbox.window;
  sandbox.window.document = documentStub;
  return { sandbox, styleTags };
}

// ---------------------------------------------------------------------------
// 有状态 host remote stub（只给统计页需要的部分）
// ---------------------------------------------------------------------------
function makeRemoteStub(days) {
  const statsOk = {
    ok: true,
    value: {
      ok: true,
      value: {
        ready: true,
        collecting: false,
        progress: { done: 0, total: 0 },
        error: null,
        days,
        models: [],
      },
    },
  };
  const remote = {
    async getStats() {
      return statsOk;
    },
    async getAllQuotas() {
      return { ok: true, value: { ok: true, value: { quotas: {} } } };
    },
    async getQuota() {
      return { ok: true, value: { ok: false, provider: "deepseek", kind: "unconfigured", message: "未配置" } };
    },
    async setQuotaHidden() {
      return { ok: true, value: { hidden: [] } };
    },
    async getBailianSetup() {
      return {
        ok: true,
        value: {
          ok: true,
          value: {
            modelConfigured: false,
            akConfigured: false,
            maskedAk: null,
            region: "cn-beijing",
            site: "domestic",
            routes: [],
          },
        },
      };
    },
    async saveBailianCredentials() {
      return { ok: true, value: { ok: true, value: { saved: false, message: "unused in this smoke" } } };
    },
    async clearBailianCredentials() {
      return { ok: true, value: { ok: true, value: { cleared: false, message: "unused in this smoke" } } };
    },
  };
  return remote;
}

// ---------------------------------------------------------------------------
// 加载真实 client.js + 跑真实 apply(ctx)
// ---------------------------------------------------------------------------
async function bootClient(days) {
  const H = makeReactHarness();
  const { sandbox, styleTags } = makeSandbox();
  const remote = makeRemoteStub(days);

  let captured = null;
  sandbox.window.__ModuleLoader__ = {
    load(entry) {
      captured = entry;
    },
  };

  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: CLIENT_JS });
  if (!captured) throw new Error("client bundle 没有通过 __ModuleLoader__.load 注册");

  const exports = captured.factory((name) => {
    if (name === "react") return H.React;
    throw new Error("unexpected require: " + name);
  });

  const registrations = new Map();
  const slots = {
    inject(slot, register) {
      return register();
    },
    register(spec, comp) {
      registrations.set(spec && spec.name, { spec, comp });
      return () => {};
    },
  };

  const ctx = {
    remote: {
      async $mount() {
        return async () => {};
      },
    },
    get(name) {
      if (name === "remote:tokenStats" || name === "remote.tokenStats") return remote;
      return undefined;
    },
    effect(fn) {
      return fn();
    },
    slots,
    inject(deps, cb) {
      cb({ slots, modelDirectories: {} });
    },
  };

  await exports.apply(ctx);

  return { H, registrations, styleTags };
}

// ---------------------------------------------------------------------------
// 数据 fixture（与 client 的 buildRange 口径一致）
// ---------------------------------------------------------------------------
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

const MODEL_DEFS = [
  { key: "deepseek::deepseek-chat", name: "deepseek-chat", provider: "deepseek" },
  { key: "minimax::abab6.5", name: "abab6.5", provider: "minimax" },
  { key: "openai::gpt-4o", name: "gpt-4o", provider: "openai" },
];

function modelLabel(m) {
  return m && m.provider ? m.name + " · " + m.provider : (m && m.name) || "";
}

/** 与 client.js 的 fmtCompact 保持一致（改了那边这里也要改）。 */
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

/** 最近 count 天（含今天）的 wire 数据：每天 1~3 个模型。 */
function makeWireDays(count) {
  const days = [];
  for (let i = 0; i < count; i++) {
    const date = dayOffset(-(count - 1) + i);
    const models = [];
    let total = 0;
    const cnt = 1 + (i % 3);
    for (let k = 0; k < cnt; k++) {
      const def = MODEL_DEFS[k];
      const t = 120000 + (i + 1) * (k + 1) * 34567;
      const input = 1000 + k * 100;
      const output = 500 + k * 50;
      const cacheRead = k === 0 ? 9000 : 0;
      models.push({
        key: def.key,
        name: def.name,
        provider: def.provider,
        input,
        output,
        cacheRead,
        cacheWrite: 0,
        total: t,
      });
      total += t;
    }
    days.push({ date, total, models });
  }
  return days;
}

/** 手工构造的 dayList（buildRange 的产物形状），用于边界场景。 */
function makeDayList(days) {
  return days.map((d, i) => {
    let input = 0;
    let cacheRead = 0;
    for (const m of d.models) {
      input += m.input || 0;
      cacheRead += m.cacheRead || 0;
    }
    const base = input + cacheRead;
    return {
      date: d.date,
      label: d.label || (i + 1) + "/1",
      total: d.total,
      models: d.models,
      input,
      cacheRead,
      hitRate: base > 0 ? cacheRead / base : null,
    };
  });
}

// ---------------------------------------------------------------------------
// 断言主体
// ---------------------------------------------------------------------------
async function main() {
  console.log("smoke-bar-tooltip: 被测文件 = " + CLIENT_JS);

  // ---- 1. 真实统计页里拿到真实 BarChart ---------------------------------------
  const { H, registrations, styleTags } = await bootClient(makeWireDays(7));
  check("样式表注入成功（document.head 收到带 data-plugin 的 style）",
    styleTags.length === 1 && styleTags[0].attrs["data-plugin"] !== undefined,
    "styleTags=" + styleTags.length);

  const sectionReg = registrations.get("settings.section");
  check("client 注册了 settings.section 槽", !!sectionReg);
  if (!sectionReg) throw new Error("没有 settings.section 注册，无法继续");
  const TokenStatsPage = sectionReg.comp;

  H.renderComponent(TokenStatsPage, {});
  await H.flushAll();
  const pageTree = H.lastTree(TokenStatsPage);
  const pageText = textOf(pageTree);
  check("统计页没有落到「加载失败」错误态", pageText.indexOf("加载失败") < 0, pageText.slice(0, 120));

  const barEls = findAll(pageTree, "BarChart");
  check("统计页树里找到 BarChart 元素", barEls.length === 1, "found=" + barEls.length);
  if (barEls.length !== 1) throw new Error("BarChart 缺失，无法继续");
  const BarChart = barEls[0].type;
  const barProps = barEls[0].props;
  const dayList = barProps.dayList;
  check("BarChart 收到 7 天的 dayList", dayList.length === 7, "days=" + dayList.length);

  // 每次用一个新的包装函数渲染，拿到独立的 hook 实例（避免场景之间串状态）。
  function freshChart() {
    return function Chart(props) {
      return BarChart(props);
    };
  }

  // ---- 2. 7 天 Tab：没有原生 <title>、有 7 个总量标注、有 7 个整列命中区 ------
  const Chart7 = freshChart();
  H.renderComponent(Chart7, barProps);
  const tree7 = H.lastTree(Chart7);

  const titles = [];
  walk(tree7, (el) => {
    if (el.type === "title") titles.push(el);
  });
  check("柱状图里不再有原生 <title>（悬停改走自绘浮窗）", titles.length === 0, "titles=" + titles.length);

  const values = findByClass(tree7, "ts-bar-value");
  check("7 天 Tab 有 7 个柱顶总量标注", values.length === 7, "values=" + values.length);
  const valueDays = values.map((el) => el.props["data-day"]);
  check("7 个总量标注分别对应 7 天", valueDays.join(",") === "0,1,2,3,4,5,6", valueDays.join(","));
  const valueTextsOk = values.every((el, idx) => textOfElement(el) === fmtCompact(dayList[idx].total));
  check("总量标注的文本与 fmtCompact(day.total) 一致", valueTextsOk,
    values.map((el) => textOfElement(el)).join("|") + " vs " + dayList.map((d) => fmtCompact(d.total)).join("|"));

  const hits = findByClass(tree7, "ts-bar-hit");
  check("每一天有一个透明命中 rect（数量 = 天数）", hits.length === 7, "hits=" + hits.length);
  const hitFull = hits.every((el) => {
    const p = el.props;
    return p.fill === "transparent" && p.height > 100 && p.width > 0;
  });
  check("命中 rect 覆盖整列高度（透明填充）", hitFull,
    JSON.stringify(hits.map((el) => ({ f: el.props.fill, h: el.props.height, w: el.props.width }))));
  check("命中 rect 铺在最上层（后于柱身渲染，键序 hit* 在 b* 之后）",
    hits.length > 0 && String(hits[0].props.key).indexOf("hit") === 0,
    hits.length ? hits[0].props.key : "-");

  const wrap = findByClass(tree7, "ts-bar-wrap");
  check("BarChart 外层有 position:relative 的包裹容器（浮窗定位用）",
    wrap.length === 1 && wrap[0].props.style && wrap[0].props.style.position === "relative",
    JSON.stringify(wrap.length ? wrap[0].props.style : null));

  // ---- 3. 悬停某一天 → 浮窗一次看全当天总量 + 各模型明细 ----------------------
  const hoverIdx = 3;
  const hoverDay = dayList[hoverIdx];
  if (!hits[hoverIdx]) {
    check("存在可悬停的命中 rect（后续悬停断言依赖它）", false, "hits=" + hits.length);
    console.log("");
    console.log(failures.length + " FAILURES (" + passed + " passed)");
    process.exitCode = 1;
    return;
  }
  hits[hoverIdx].props.onMouseEnter({});
  const hovered = H.lastTree(Chart7);
  const tips = findByClass(hovered, "ts-bar-tip");
  check("悬停后浮窗出现", tips.length === 1, "tips=" + tips.length);
  if (tips.length !== 1) throw new Error("浮窗未出现，无法继续");
  const tip = tips[0];
  const tipText = textOf(tip);

  check("浮窗标题是当天日期标签", tipText.indexOf(hoverDay.label) >= 0, tipText.slice(0, 80));
  check("浮窗含「当日总量」", tipText.indexOf("当日总量") >= 0, tipText.slice(0, 120));
  check("浮窗含当天消耗总量数值", tipText.indexOf(fmtCompact(hoverDay.total)) >= 0, tipText.slice(0, 120));

  const modelRows = findByClass(tip, "ts-bar-tip-model");
  check("浮窗含当天每一个模型的明细行（数量 = 当天模型数）",
    modelRows.length === hoverDay.models.length,
    "rows=" + modelRows.length + " models=" + hoverDay.models.length);
  const perModelOk = hoverDay.models.every((m) =>
    tipText.indexOf(modelLabel(m)) >= 0 && tipText.indexOf(fmtCompact(m.total)) >= 0);
  check("浮窗里每个模型都有「模型 · provider」与对应 token 数", perModelOk, tipText.slice(0, 240));

  // 同一个浮窗里同时出现总量与所有模型（issue 的核心诉求）。
  check("总量与模型明细在同一个浮窗面板里",
    tipText.indexOf("当日总量") >= 0 && modelRows.length === hoverDay.models.length,
    tipText.slice(0, 240));

  if (typeof hoverDay.hitRate === "number") {
    check("浮窗含当天缓存命中率",
      tipText.indexOf("当日缓存命中率") >= 0 &&
        tipText.indexOf((hoverDay.hitRate * 100).toFixed(1) + "%") >= 0,
      tipText.slice(0, 240));
  }

  // ---- 4. 离开 → 浮窗消失 ----------------------------------------------------
  hits[hoverIdx].props.onMouseLeave({});
  const afterLeave = H.lastTree(Chart7);
  check("onMouseLeave 后浮窗消失", findByClass(afterLeave, "ts-bar-tip").length === 0);

  // ---- 5. 30 天 Tab：抽样标注，但必须包含最后一天（今天） ---------------------
  const Chart30 = freshChart();
  const days30 = makeWireDays(30);
  const dayList30 = makeDayList(
    days30.map((d, i) => ({
      date: d.date,
      label: (i % 28) + 1 + "/" + (((i * 3) % 28) + 1),
      total: d.total,
      models: d.models,
    })),
  );
  const rangeModels30 = [];
  for (const d of days30) {
    for (const m of d.models) {
      if (!rangeModels30.some((r) => r.key === m.key)) {
        rangeModels30.push({ key: m.key, total: 0, name: m.name, provider: m.provider });
      }
    }
  }
  for (const d of days30) {
    for (const m of d.models) {
      rangeModels30.find((r) => r.key === m.key).total += m.total;
    }
  }
  H.renderComponent(Chart30, { dayList: dayList30, rangeModels: rangeModels30, width: 720 });
  const tree30 = H.lastTree(Chart30);
  const values30 = findByClass(tree30, "ts-bar-value");
  const hits30 = findByClass(tree30, "ts-bar-hit");
  check("30 天 Tab 有 30 个整列命中 rect", hits30.length === 30, "hits=" + hits30.length);
  check("30 天 Tab 的总量标注做了抽样（少于 30 个）", values30.length > 0 && values30.length < 30,
    "values=" + values30.length);
  const idx30 = values30.map((el) => Number(el.props["data-day"])).sort((a, b) => a - b);
  check("30 天 Tab 的抽样包含最后一天（今天）", idx30.indexOf(29) >= 0, idx30.join(","));
  // 抽样步长必须让相邻标注不重叠：间距(px) ≥ 标注最小宽度。
  const step30 = (720 - 44 - 6) / 30;
  const maxLen30 = dayList30.reduce((a, d) => Math.max(a, fmtCompact(d.total).length), 0);
  const minGap30 = maxLen30 * (10 * 0.62) + 6;
  let overlap = null;
  for (let k = 1; k < idx30.length; k++) {
    if ((idx30[k] - idx30[k - 1]) * step30 < minGap30 - 1) {
      overlap = idx30[k - 1] + "→" + idx30[k];
      break;
    }
  }
  check("30 天 Tab 相邻标注不重叠（间距按真实列宽计算）", overlap === null, "overlap=" + overlap);

  // ---- 6. 边界：当天无消耗 / 命中率缺失 ---------------------------------------
  const edgeModels = {
    m1: { key: "m1", name: "m1", provider: "p1", total: 400000, input: 1000, output: 500, cacheRead: 9000, cacheWrite: 0 },
    m2: { key: "m2", name: "m2", provider: "p2", total: 100000, input: 2000, output: 700, cacheRead: 0, cacheWrite: 0 },
    m3: { key: "m3", name: "m3", provider: "p3", total: 3000, input: 0, output: 3000, cacheRead: 0, cacheWrite: 0 },
  };
  const edgeDays = [
    { date: "2026-01-01", label: "1/1", total: 0, models: [] },
    { date: "2026-01-02", label: "1/2", total: 500000, models: [edgeModels.m1, edgeModels.m2] },
    { date: "2026-01-03", label: "1/3", total: 3000, models: [edgeModels.m3] },
  ];
  const edgeDayList = makeDayList(edgeDays);
  const edgeRangeModels = [
    { key: "m1", name: "m1", provider: "p1", total: 400000 },
    { key: "m2", name: "m2", provider: "p2", total: 100000 },
    { key: "m3", name: "m3", provider: "p3", total: 3000 },
  ];
  check("边界 fixture：当天无消耗那天的 hitRate 是 null", edgeDayList[0].hitRate === null);
  check("边界 fixture：输出型那天的 hitRate 是 null", edgeDayList[2].hitRate === null);
  check("边界 fixture：有缓存读取那天的 hitRate 是数字", typeof edgeDayList[1].hitRate === "number");

  const ChartEdge = freshChart();
  H.renderComponent(ChartEdge, { dayList: edgeDayList, rangeModels: edgeRangeModels, width: 720 });
  const edgeTree = H.lastTree(ChartEdge);
  const edgeHits = findByClass(edgeTree, "ts-bar-hit");
  check("边界场景也有 3 个整列命中 rect", edgeHits.length === 3, "hits=" + edgeHits.length);

  const edgeValues = findByClass(edgeTree, "ts-bar-value");
  check("total === 0 的那天不标数值", edgeValues.length === 2, "values=" + edgeValues.length);
  check("总量标注只落在有消耗的两天上",
    edgeValues.map((el) => el.props["data-day"]).sort().join(",") === "1,2",
    edgeValues.map((el) => el.props["data-day"]).join(","));

  // 6a. 无消耗的那天
  edgeHits[0].props.onMouseEnter({});
  let edgeTip = findByClass(H.lastTree(ChartEdge), "ts-bar-tip");
  check("total === 0 悬停出现浮窗", edgeTip.length === 1);
  const emptyText = edgeTip.length ? textOf(edgeTip[0]) : "";
  check("total === 0 的浮窗显示「当日无消耗」", emptyText.indexOf("当日无消耗") >= 0, emptyText.slice(0, 80));
  check("total === 0 的浮窗不显示「当日总量」", emptyText.indexOf("当日总量") < 0, emptyText.slice(0, 80));
  edgeHits[0].props.onMouseLeave({});

  // 6b. 有消耗 + 有命中率的那天
  edgeHits[1].props.onMouseEnter({});
  edgeTip = findByClass(H.lastTree(ChartEdge), "ts-bar-tip");
  const hitText = edgeTip.length ? textOf(edgeTip[0]) : "";
  check("浮窗含「当日总量」与总量数值", hitText.indexOf("当日总量") >= 0 && hitText.indexOf(fmtCompact(500000)) >= 0,
    hitText.slice(0, 160));
  const edgeModelRows = edgeTip.length ? findByClass(edgeTip[0], "ts-bar-tip-model") : [];
  check("浮窗含当天每一个模型（2 个）", edgeModelRows.length === 2, "rows=" + edgeModelRows.length);
  check("浮窗含每个模型的名字与数值",
    hitText.indexOf("m1 · p1") >= 0 && hitText.indexOf("m2 · p2") >= 0 &&
      hitText.indexOf(fmtCompact(400000)) >= 0 && hitText.indexOf(fmtCompact(100000)) >= 0,
    hitText.slice(0, 240));
  check("浮窗含当天缓存命中率", hitText.indexOf("当日缓存命中率") >= 0, hitText.slice(0, 240));
  edgeHits[1].props.onMouseLeave({});

  // 6c. hitRate 为 null 的那天
  edgeHits[2].props.onMouseEnter({});
  edgeTip = findByClass(H.lastTree(ChartEdge), "ts-bar-tip");
  const nullHitText = edgeTip.length ? textOf(edgeTip[0]) : "";
  check("hitRate 为 null 时浮窗不含命中率行", nullHitText.indexOf("命中率") < 0, nullHitText.slice(0, 160));
  check("hitRate 为 null 的那天仍显示总量与模型", nullHitText.indexOf("当日总量") >= 0 &&
    nullHitText.indexOf("m3 · p3") >= 0, nullHitText.slice(0, 160));
  edgeHits[2].props.onMouseLeave({});
  check("离开后浮窗再次消失", findByClass(H.lastTree(ChartEdge), "ts-bar-tip").length === 0);

  // ---- 7. 汇总 ----------------------------------------------------------------
  console.log("");
  if (failures.length === 0) {
    console.log("ALL PASS (" + passed + " checks)");
  } else {
    console.log(failures.length + " FAILURES (" + passed + " passed)");
  }
  process.exitCode = failures.length === 0 ? 0 : 1;
}

try {
  await main();
} catch (e) {
  console.log("");
  console.log("HARNESS ERROR: " + ((e && e.stack) || e));
  console.log(failures.length + " FAILURES (" + passed + " passed)");
  process.exitCode = 1;
}
