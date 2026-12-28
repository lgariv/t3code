import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
// Exercise the callbacks at each revision, with controllable platform dialogs and stores.
// In "reproduce" mode assert the three silent failures on the unpatched revision.
const take = (filename, from, to) => {
  const src = readFileSync(filename, "utf8");
  const start = src.indexOf(from);
  const end = src.indexOf(to, start + from.length);
  assert(start > 0 && end > start, filename);
  return src.slice(start, end);
};
const nitro = "apps/mobile-nitro/src/features/thread/";
const insertion = take(
  nitro + "Composer.tsx",
  "export async function insertComposerCitation(",
  "function insertLocalCitation(",
).replace("export ", "");
const html = take(
  nitro + "HtmlRender.tsx",
  "async (text) => {\n                  const inserted",
  "\n              : undefined",
);
const fn = (src, context) =>
  runInNewContext(stripTypeScriptTypes("(" + src + ")"), context, { timeout: 500 });
const reproduce = process.argv[2] === "reproduce";
const retry = ["Could not add quote", "Try again in a moment."];
const tooLong = [
  "Could not add quote",
  "This quote would make the message too long to send. Shorten the draft or select less text.",
];
function pressCallback(source) {
  const guard = source.indexOf("if (selected.length");
  const opening = source.lastIndexOf("onPress={", guard);
  const closing = source.indexOf("}}", source.indexOf("setSelected(", guard));
  assert(guard > opening && opening > 0 && closing > guard);
  return source.slice(opening + 9, closing + 1);
}
const nitroPress = pressCallback(readFileSync(nitro + "HtmlRender.tsx", "utf8"));
const nitroCases = [
  ["cancel", 0, ""],
  ["not-ready", 1, ""],
  ["over-limit", 1, ""],
  ["local", 2, "child"],
  ["parent", 1, "parent"],
  ["dictation", 2, ""],
  ["permission-lost", 1, ""],
  ["parent-locked", 1, ""],
  ["parent-dictation", 1, ""],
  ["parent-recording", 1, ""],
  ["new-selection", 1, "parent"],
  ["new-screen", 1, "parent"],
];
const tick = () => new Promise((resolve) => setImmediate(resolve));
for (const [mode, choice, expectWrite] of nitroCases) {
  let menu = Promise.withResolvers();
  const writes = [],
    alerts = [];
  let changed = false,
    back = 0,
    current = "passage",
    last,
    cleared = 0,
    menus = 0;
  const api = {
    mNow: (s) => s,
    msg: (s) => s,
    showAlert: (...args) => {
      if (args.length === 3) {
        menus++;
        return menu.promise;
      }
      alerts.push(args);
      return Promise.resolve(0);
    },
    draftKeyOf: (ref) => ref.key,
    composerDraftKey: (ref) => ref.key,
    isQueuedRunEditSaving: () => false,
    hasQueuedDictationSend: (k) =>
      changed &&
      ((mode === "dictation" && k === "child") || (mode === "parent-dictation" && k === "parent")),
    environmentThreadShells: { quietThreadShellAtom: (v) => v },
    appAtomRegistry: { get: (v) => v },
    subagentCitationParent: () => ({ key: "parent" }),
    isProviderNativeSubagentThread: () => false,
    readEnvironmentScope: () => !changed || mode !== "permission-lost",
    AuthOrchestrationOperateScope: "write",
    canReceiveParentCitation: () => !changed || mode !== "parent-locked",
    composerDraftsReadyAtom: mode !== "not-ready",
    globalVoiceSession: {
      getSnapshot: () => ({ ownerKey: changed && mode === "parent-recording" ? "parent" : undefined }),
    },
    readComposerDraft: () => ({ text: "draft" }),
    appendAssistantCitation: () => (mode === "over-limit" ? null : "draft with quote"),
    queueComposerDraft: (ref) => writes.push(ref.key),
    insertLocalCitation: (k) => {
      writes.push(k);
      return true;
    },
  };
  const insertComposerCitation = fn(insertion, api);
  const handle = fn(html, {
    insertComposerCitation,
    params: { key: "child", citeItemId: "item" },
    htmlRenderCitation: (_ref, _item, text) => {
      assert.equal(text, "passage");
      return { text };
    },
    navigation: { isFocused: () => mode !== "new-screen", goBack: () => back++ },
  });
  const click = fn(nitroPress, {
    selected: current,
    ASSISTANT_CITATION_MAX_TEXT_LENGTH: 1000,
    props: { onCite: (text) => (last = handle(text)) },
    setSelected: (f) => {
      current = f(current);
      if (!current) cleared++;
    },
  });
  click();
  await tick();
  assert.equal(menus, 1);
  assert.equal(back, 0);
  assert.equal(current, "passage");
  assert.deepEqual(writes, []);
  assert.deepEqual(alerts, []);
  if (mode === "new-selection") current = "another passage";
  changed = true;
  menu.resolve(choice);
  assert.equal(await last, Boolean(expectWrite), mode);
  await tick();
  assert.equal(back, expectWrite && mode !== "new-screen" ? 1 : 0);
  assert.deepEqual(writes, expectWrite ? [expectWrite] : [], mode);
  assert.equal(
    current,
    mode === "new-selection" ? "another passage" : expectWrite ? "" : "passage",
    mode,
  );
  assert.equal(cleared, expectWrite && mode !== "new-selection" ? 1 : 0, mode);
  const silent = reproduce && mode === "dictation";
  assert.deepEqual(
    alerts,
    expectWrite || mode === "cancel" || silent ? [] : [mode === "over-limit" ? tooLong : retry],
    mode,
  );
  if (silent)
    console.log(
      "Reproduced silent failure in Nitro when a dictation send is queued during the picker.",
    );
  if (mode === "dictation") {
    changed = false;
    menu = Promise.withResolvers();
    click();
    assert.equal(menus, 2);
    menu.resolve(2);
    assert.equal(await last, true);
    await tick();
    assert.equal(back, 1);
    assert.equal(current, "");
    assert.equal(cleared, 1);
    assert.deepEqual(writes, ["child"]);
    assert.deepEqual(alerts, silent ? [] : [retry]);
  }
}

// Simulate the queue notification between opening the picker and making a choice.
// Use the real draft keys, view registration, local dispatch and HTML callbacks.
const state = "apps/mobile-nitro/src/state/";
const composerSource = readFileSync(nitro + "Composer.tsx", "utf8");
const stateSource = readFileSync(state + "threadRun.ts", "utf8");
const draftSource = readFileSync(state + "composerDrafts.ts", "utf8");
function functionSource(file, name) {
  const open = file.indexOf("function " + name + "(");
  const close = file.indexOf("\n}", open);
  assert(open >= 0 && close > open, name);
  return file.slice(open, close + 2);
}
function expression(file, name) {
  const line = file.split("\n").find((l) => l.startsWith("const " + name + " = "));
  assert(line?.endsWith(";"), name);
  return line.slice(("const " + name + " = ").length, -1);
}
const draftKeyOf = fn(expression(composerSource, "draftKeyOf"), {});
const threadKey = fn(expression(stateSource, "threadKey"), {});
const QUEUED_EDIT_MARKER = JSON.parse(expression(draftSource, "QUEUED_EDIT_MARKER"));
const queuedEditDraftKey = fn(functionSource(draftSource, "queuedEditDraftKey"), {
  QUEUED_EDIT_MARKER,
});
const registrationIndex = composerSource.indexOf("draftLoaders.set(composerKey,");
const refStart = composerSource.lastIndexOf("ref={", registrationIndex);
const refEnd = composerSource.indexOf("\n      }}", registrationIndex);
assert(refStart >= 0 && registrationIndex > refStart && refEnd > registrationIndex);
const registerRef = composerSource.slice(refStart + 5, refEnd + 8);
const mountedInsert = take(
  nitro + "Composer.tsx",
  "const insertCitation = (citation: AssistantCitation) => {",
  "const latestInsertCitation",
)
  .trim()
  .replace(/^const insertCitation = /, "")
  .replace(/;$/, "");
const ref = { environmentId: "env", threadId: "child", citeItemId: "item" };
const parentRef = { environmentId: "env", threadId: "parent" };
const key = draftKeyOf(ref),
  parentKey = draftKeyOf(parentRef);
const editA = queuedEditDraftKey(key, "first"),
  editB = queuedEditDraftKey(key, "next");
const reject = null;
const draftCases = [
  // name, queued edit before, queued edit after, editor, choice, expected write, prior wrong write
  ["run started", "first", null, "mounted", 2, reject, key],
  ["edit switched", "first", "next", "mounted", 2, reject, editB],
  ["edit began", null, "next", "mounted", 2, reject, editB],
  ["run started behind preview", "first", null, "hidden", 2, reject, key],
  ["run started before rerender", "first", null, "lagging", 2, reject, editA],
  ["same edit", "first", "first", "mounted", 2, editA],
  ["same edit behind preview", "first", "first", "hidden", 2, editA, key],
  ["ordinary draft behind preview", null, null, "hidden", 2, key],
  ["edit saving behind preview", "first", "first", "saving", 2, reject, key],
  ["parent after run started", "first", null, "mounted", 1, parentKey],
  ["cancel after run started", "first", null, "mounted", 0, null],
  ["edit remounted", "first", "first", "remount", 2, editA],
  ["ordinary draft was typed into", null, null, "typing", 2, key],
  ["direct hidden edit", "first", "first", "direct", null, editA, key],
];
const priorDraft = process.argv[2] === "prior-draft";
async function draftTrial([name, before, after, display, choice, expected, previous]) {
  const menu = Promise.withResolvers(),
    alerts = [],
    writes = [],
    draftLoaders = new Map(),
    citationInserters = new Map();
  const drafts = new Map([
    [key, "unsent"],
    [editA, "first queued"],
    [editB, "next queued"],
    [parentKey, "parent draft"],
  ]);
  let edit = before === null ? null : { runId: before },
    saving = {},
    selection = "passage",
    back = 0,
    clicked = 0,
    menus = 0,
    completion;
  const queuedRunEdits = { get: (k) => (k === key ? edit : null), savingAtom: {} };
  const appAtomRegistry = { get: (v) => (v === queuedRunEdits.savingAtom ? saving : v) };
  const composerDraftKey = fn(functionSource(stateSource, "composerDraftKey"), {
    threadKey,
    queuedRunEdits,
    queuedEditDraftKey,
  });
  const isQueuedRunEditSaving = fn(functionSource(stateSource, "isQueuedRunEditSaving"), {
    threadKey,
    queuedRunEdits,
    appAtomRegistry,
  });
  const setComposerDraftText = (k, text) => {
    assert(drafts.has(k));
    writes.push(k);
    drafts.set(k, text);
  };
  const readComposerDraft = (k) => ({ text: drafts.get(k) });
  const api = {
    draftKeyOf,
    composerDraftKey,
    isQueuedRunEditSaving,
    hasQueuedDictationSend: () => false,
    appAtomRegistry,
    environmentThreadShells: { quietThreadShellAtom: (r) => r },
    subagentCitationParent: () => (choice === null ? null : parentRef),
    isProviderNativeSubagentThread: () => false,
    readEnvironmentScope: () => true,
    AuthOrchestrationOperateScope: "write",
    canReceiveParentCitation: () => true,
    composerDraftsReadyAtom: true,
    globalVoiceSession: { getSnapshot: () => ({}) },
    draftLoaders,
    citationInserters,
    readComposerDraft,
    setComposerDraftText,
    appendAssistantCitation: (text, c) => text + " [" + c.text + "] ",
    queueComposerDraft: (r, text) => setComposerDraftText(draftKeyOf(r), text),
    mNow: (s) => s,
    msg: (s) => s,
    m: (s) => s,
    showAlert: (...args) => {
      if (args.length === 3) {
        assert.equal(args[2].length, 3);
        menus++;
        return menu.promise;
      }
      alerts.push(args);
      return Promise.resolve(0);
    },
  };
  function mount() {
    const draftKey = composerDraftKey(ref);
    const insert = fn(mountedInsert, {
      ...api,
      editable: true,
      draftRef: { current: drafts.get(draftKey) },
      selection: { current: null },
      leadingBoundary: () => " ",
      serializeAssistantCitation: (c) => "[" + c.text + "]",
      assistantCitationDraftWithinLimit: () => true,
      replaceDraft: (text) => setComposerDraftText(draftKey, text),
      editor: { current: null },
    });
    const attach = fn(registerRef, {
      draftLoaders,
      citationInserters,
      composerKey: key,
      draftKey,
      showDraft: () => assert.fail("unexpected replacement"),
      selection: {},
      editor: {},
      latestInsertCitation: { current: insert },
    });
    return attach({});
  }
  let detach = display === "direct" ? undefined : mount();
  const insertLocalCitation = fn(functionSource(composerSource, "insertLocalCitation"), api);
  const insertComposerCitation = fn(insertion, { ...api, insertLocalCitation });
  const submit = fn(html, {
    insertComposerCitation,
    params: ref,
    htmlRenderCitation: (_r, _i, text) => ({ text }),
    navigation: { isFocused: () => true, goBack: () => back++ },
  });
  const click = fn(nitroPress, {
    selected: selection,
    ASSISTANT_CITATION_MAX_TEXT_LENGTH: 1000,
    props: { onCite: (t) => (completion = submit(t)) },
    setSelected: (update) => {
      selection = update(selection);
      clicked++;
    },
  });
  click();
  if (choice !== null) {
    await tick();
    assert.equal(menus, 1, name);
    assert.deepEqual(writes, [], name);
    assert.equal(selection, "passage", name);
    assert.equal(back, 0);
    edit = after === null ? null : { runId: after };
    if (display === "typing") drafts.set(key, "edited while open");
    if (display === "saving") saving[key] = true;
    if (display !== "lagging") {
      detach();
      assert.equal(draftLoaders.size, 0);
      assert.equal(citationInserters.size, 0);
      detach = display === "hidden" || display === "saving" ? undefined : mount();
    }
    menu.resolve(choice);
  } else assert.equal(menus, 0);
  const actual = priorDraft && previous ? previous : expected;
  const ok = await completion;
  await tick();
  assert.deepEqual(writes, actual ? [actual] : [], name);
  assert.equal(ok, Boolean(actual), name);
  assert.equal(selection, actual ? "" : "passage", name);
  assert.equal(clicked, actual ? 1 : 0, name);
  assert.equal(back, actual ? 1 : 0, name);
  assert.deepEqual(alerts, !actual && choice !== 0 ? [retry] : [], name);
  const originals = new Map([
    [key, display === "typing" ? "edited while open" : "unsent"],
    [editA, "first queued"],
    [editB, "next queued"],
    [parentKey, "parent draft"],
  ]);
  for (const [k, text] of originals)
    assert.equal(drafts.get(k), text + (k === actual ? " [passage] " : ""), name + " " + k);
  if (priorDraft && previous) console.log("Reproduced wrong destination:", name, "wrote to", actual);
  detach?.();
  assert.equal(citationInserters.size, 0);
}
if (!reproduce) {
  for (const row of draftCases) await draftTrial(row);
  console.log(
    priorDraft ? "Baseline" : "Passed",
    draftCases.length,
    "Nitro draft-identity cases with real key resolution, editor registration and fallback.",
  );
}

// The earlier attachment bug cleared the selection as soon as the picker opened.
const prior = process.env.PICKER_BASE;
if (prior && !reproduce && !priorDraft) {
  const { execFileSync } = await import("node:child_process");
  const incoming = (f) =>
    execFileSync("git", ["show", prior + ":apps/mobile/src/features/" + f], { encoding: "utf8" });
  const old = incoming("files/AttachmentFileScreen.tsx");
  const open = old.indexOf("(text) => {", old.indexOf("onCite={"));
  const onCite = old.slice(open, old.indexOf("\n            : undefined", open));
  const frame = incoming("threads/HtmlRenderWebView.tsx");
  const guard = frame.indexOf("if (selected.length");
  const button = frame.slice(
    frame.lastIndexOf("onPress={", guard) + 9,
    frame.indexOf("}}", frame.indexOf("setSelected(", guard)) + 1,
  );
  assert.match(button, /props\.onCite/);
  let offered = false,
    selection = "passage",
    writes = 0;
  const oldCite = fn(onCite, {
    environmentId: "env",
    threadId: "child",
    params: { citeItemId: "item" },
    citeDraft: "child",
    htmlRenderCitation: () => ({}),
    readOnly: false,
    saving: false,
    pendingSendOwnerKey: null,
    chooseCitation: () => {
      offered = true;
    },
    insertComposerCitation: () => {
      writes++;
      return true;
    },
  });
  const press = fn(button, {
    selected: selection,
    ASSISTANT_CITATION_MAX_TEXT_LENGTH: 1000,
    props: { onCite: oldCite },
    setSelected: (v) => (selection = v),
  });
  press();
  assert.equal(offered, true);
  assert.equal(writes, 0);
  assert.equal(selection, "");
  console.log(
    "Reproduced on",
    prior,
    "the old attachment cleared the selection before a choice with zero writes.",
  );
}
const mobile = "apps/mobile/src/features/";
const source = (file) => readFileSync(mobile + file, "utf8");
const hook = source("threads/useParentCitation.ts").split("export function useParentCitation")[1];
const entry = source("files/AttachmentFileScreen.tsx");
const start = entry.indexOf("(text, onInserted) => {", entry.indexOf("onCite={"));
const finish = entry.indexOf("\n            : undefined", start);
assert(start >= 0 && finish > start);
const attached = entry.slice(start, finish);
const web = source("threads/HtmlRenderWebView.tsx");
const press = pressCallback(web);
assert.match(press, /^[(][)] => \{/);
assert.match(source("files/AttachmentDocumentBody.tsx"), /onCite=\{props.onCite\}/);
const feed = source("threads/ThreadFeed.tsx");
const detail = source("threads/ThreadDetailScreen.tsx");
const through = feed.slice(
  feed.indexOf("((text, onInserted)", feed.indexOf("<ThreadHtmlRender")),
  feed.indexOf("\n        }", feed.indexOf("<ThreadHtmlRender")),
);
const directAction = detail
  .split("const citeHere = useStableCallback(")[1]
  .split("const handleCiteAssistantText")[0]
  .trim()
  .replace(/,?\s*\);$/, "");
const detailAction = detail
  .split("const handleCiteAssistantText = useStableCallback(")[1]
  .split("const handleUseArtifactTemplate")[0]
  .trim()
  .replace(/,?\s*\);$/, "");
const cases = [
  ["local", "local"],
  ["local-failed", ""],
  ["cancel", ""],
  ["parent", "parent"],
  ["parent-readonly", "parent"],
  ["here", "child"],
  ["busy", ""],
  ["over-limit", ""],
  ["permission-lost", ""],
  ["full-local", ""],
  ["new-selection", "parent"],
  ["parent-locked", ""],
  ["not-ready", ""],
  ["parent-pending", ""],
];
let tested = 0;
for (const surface of ["attachment", "inline"]) {
  for (const [mode, expectWrite] of cases.concat(
    surface === "attachment"
      ? [
          ["prior-edit", ""],
          ["pending", ""],
          ["saving", ""],
        ]
      : [
          ["changed-inline-draft", ""],
          ["blocked-inline", ""],
        ],
  )) {
    let cleared = 0,
      back = 0,
      menu,
      writes = [],
      current = "selected";
    const direct = mode === "local" || mode === "local-failed";
    const allowLocal = mode !== "parent-readonly";
    const voiceInputAtom = {},
      composerDraftsLoadedAtom = {};
    const liveVoice = {};
    const gt = (s) => s[0];
    const alerts = [];
    const Dialog = {
      alert: (...args) => alerts.push(args),
      choose: (_title, choices) => {
        menu = choices;
        return Promise.resolve();
      },
    };
    const api = {
      voiceInputAtom,
      composerDraftsLoadedAtom,
      gt,
      Dialog,
      useGT: () => gt,
      useStableCallback: (f) => f,
      subagentCitationParent: () => (direct ? null : { environmentId: "env", threadId: "parent" }),
      useQuietThreadShellSelector: () => !direct,
      useEnvironmentScope: () => true,
      scopedThreadKey: () => "parent",
      AuthOrchestrationOperateScope: "operate",
      readEnvironmentScope: () => mode !== "permission-lost",
      canReceiveParentCitation: () => mode !== "parent-locked",
      environmentThreadShells: { quietThreadShellAtom: (x) => x },
      appAtomRegistry: {
        get: (x) =>
          x === voiceInputAtom ? { session: { getSnapshot: () => liveVoice } } : mode !== "not-ready",
      },
      getComposerDraftSnapshot: () => ({ text: "old draft" }),
      appendAssistantCitation: () => (mode === "over-limit" ? null : "appended"),
      setComposerDraftText: (key) => writes.push(key),
      htmlRenderCitation: (_ref, _id, text) => ({ text }),
    };
    const { cite } = fn("function useParentCitation" + hook, api)({});
    const insert = () => {
      if (mode === "local-failed" || mode === "full-local") return false;
      writes.push(direct ? "local" : "child");
      return true;
    };
    let ended = false;
    const props = { composerDraftKey: "edit" };
    const localState = {
      ...api,
      props,
      canCiteAssistantText: allowLocal,
      insertComposerCitation: insert,
      composerEditorRef: { current: null },
    };
    const citeHere = fn(directAction, localState);
    const onCite =
      surface === "attachment"
        ? fn(attached, {
            ...api,
            edit: { runId: "run" },
            threadKey: "child",
            citeDraft: "edit",
            environmentId: "env",
            threadId: "child",
            params: { citeItemId: "quote" },
            getQueuedRunEdit: () => (ended ? undefined : { runId: "run" }),
            isQueuedRunEditSaving: () => mode === "saving",
            handleBack: () => back++,
            canCiteHere: allowLocal,
            cite,
            insertComposerCitation: insert,
          })
        : fn(through, {
            props: {
              onCiteAssistantText: fn(detailAction, {
                props,
                cite,
                canCiteAssistantText: allowLocal,
                citeHere,
              }),
            },
            entry: { itemId: "quote" },
            htmlRenderCitation: api.htmlRenderCitation,
          });
    const click = fn(press, {
      selected: current,
      ASSISTANT_CITATION_MAX_TEXT_LENGTH: 1000,
      props: { onCite },
      setSelected: (value) => {
        current = typeof value === "function" ? value(current) : value;
        if (current === "") cleared++;
      },
    });
    click();
    await new Promise((resolve) => setImmediate(resolve));
    if (!direct) {
      assert.equal(current, "selected", mode);
      assert.equal(cleared, 0);
      assert.equal(back, 0);
      assert.deepEqual(writes, []);
      assert.equal(menu.length, allowLocal ? 2 : 1);
      assert.deepEqual(alerts, []);
      if (mode === "new-selection") current = "more recent selection";
      if (mode === "busy") liveVoice.ownerKey = "parent";
      if (mode === "parent-pending") liveVoice.pendingSendOwnerKey = "parent";
      if (mode === "blocked-inline") localState.canCiteAssistantText = false;
      if (mode === "pending") liveVoice.pendingSendOwnerKey = "edit";
      if (mode === "prior-edit") ended = true;
      if (mode === "changed-inline-draft") props.composerDraftKey = "replacement";
      if (mode !== "cancel")
        menu
          .find(
            (x) =>
              x.text ===
              ([
                "here",
                "prior-edit",
                "pending",
                "saving",
                "full-local",
                "changed-inline-draft",
                "blocked-inline",
              ].includes(mode)
                ? "Cite in this chat"
                : "Cite in parent chat"),
          )
          .onPress();
    }
    const title = surface + " " + mode;
    assert.deepEqual(writes, expectWrite ? [expectWrite] : [], title);
    assert.equal(
      back,
      surface === "attachment" && ["child", "local"].includes(expectWrite) ? 1 : 0,
      title,
    );
    assert.equal(
      current,
      mode === "new-selection" ? "more recent selection" : expectWrite ? "" : "selected",
      title,
    );
    assert.equal(cleared, expectWrite && mode !== "new-selection" ? 1 : 0, title);
    const blocked = mode === "changed-inline-draft" || mode === "blocked-inline";
    const silent = reproduce && blocked;
    const limit = ["local-failed", "full-local", "over-limit"].includes(mode);
    assert.deepEqual(
      alerts,
      expectWrite || mode === "cancel" || silent ? [] : [limit ? tooLong : retry],
      title,
    );
    if (silent)
      console.log("Reproduced silent failure in", title, "with the selection retained and no writes.");
    if (blocked) {
      localState.canCiteAssistantText = true;
      props.composerDraftKey = "edit";
      const before = menu;
      click();
      assert.notEqual(menu, before);
      menu.find((x) => x.text === "Cite in this chat").onPress();
      assert.deepEqual(writes, ["child"], title);
      assert.equal(current, "");
      assert.equal(cleared, 1);
      assert.deepEqual(alerts, silent ? [] : [retry]);
    }
    tested++;
  }
}
console.log(
  reproduce ? "Baseline" : "Passed",
  tested,
  "attachment and inline HTML cases plus",
  nitroCases.length,
  "Nitro cases with the actual callbacks and mocked platform controls.",
);
