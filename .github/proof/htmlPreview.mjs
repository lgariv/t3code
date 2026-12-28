import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
const dir = "apps/web/src/components/";
const view = dir + "ChatView.browser.test.tsx";
const frame = dir + "files/BrowserDocumentFrame.browser.test.tsx";
const chart = readFileSync(view, "utf8");
const frames = readFileSync(frame, "utf8");
const start = chart.indexOf('it("the Cite shortcut quotes HTML preview text');
const end = chart.indexOf('  await expect\n    .element(page.getByRole("button", { name: "Cite selection in composer" }))', start);
assert(start > 0 && end > start);
const child = chart.slice(start, end)
  .replace(/^it\(".*?", async/, 'it("a subagent HTML preview quotes the selection only in its parent draft", async')
  .replace('const thread = threadWithHistory("cite-preview", 1);', [
    'const parent = threadWithHistory("parent-quote", 1);',
    '  const parentRef = scopeThreadRef(ENVIRONMENT_ID, parent.id);',
    '  const thread = { ...threadWithHistory("cite-preview", 1), providerSubagentOf: parent.id };',
  ].join("\n"))
  .replace('installFakeEnvironment(\n    [\n      {', 'installFakeEnvironment(\n    [parent,\n      {')
  .replace(/^  await using _app = .*$/m, [
    '  useComposerDraftStore.getState().setPrompt(parentRef, "Parent notes");',
    '  await using _app = await openApp(`/${ENVIRONMENT_ID}/${parent.id}`);',
    '  await expect.element(page.getByTestId("composer-editor")).toHaveTextContent("Parent notes");',
    '  act(() => useRightPanelStore.getState().openThread(parentRef, thread.id));',
  ].join("\n"))
  .replace('  await userEvent.click(page.getByText("ran the tests"));\n', '');
assert(child.includes("[parent,") && child.includes("openThread(parentRef") && child.includes("dblClick(chart"));
// Keep the short 80px inline preview. Its toolbar is absolutely positioned by T3's stylesheet.
writeFileSync(view, 'import "~/index.css";\n' + chart + "\n" + child + [
  '  const cite = page.getByRole("button", { name: "Cite in parent chat" });',
  '  await expect.element(cite).toBeVisible();',
  '  await expect.element(page.getByRole("button", { name: "Cite selection in composer" })).not.toBeInTheDocument();',
  "  const button = cite.element();",
  "  const menu = button.closest(\"[data-assistant-selection-menu]\")!;",
  "  expect(getComputedStyle(menu).position).toBe(\"absolute\");",
  "  await vi.waitFor(() => {",
  "    const box = button.getBoundingClientRect();",
  "    const target = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);",
  "    expect(button.contains(target), \"Cite receives the pointer\").toBe(true);",
  "  });",
  "  console.log(\"HTML preview uses the app stylesheet and the parent action receives pointer events.\");",
  "  await userEvent.click(cite);",
  '  await vi.waitFor(() => {',
  '    const prompt = readComposerDraftPrompt(parentRef)!;',
  '    expect(prompt.startsWith("Parent notes ")).toBe(true);',
  '    const quotes = collectAssistantCitations(prompt).map(({ citation }) => citation);',
  '    expect(quotes).toMatchObject([{threadId: thread.id, text: "Revenue"}]);',
  '    expect(quotes[0]?.messageId).toBeTruthy();',
  '  });',
  '  await expect.element(page.getByPlaceholder("Add an optional comment...")).not.toBeInTheDocument();',
  '  expect(dispatchedCommands().map((command) => command.type)).not.toContain("message.dispatch");',
  '});',
  '',
].join("\n"));
const header = 'describe("HtmlRenderDocument", () => {';
assert(frames.includes(header));
writeFileSync(frame, frames.replace(header, header + "\n" + [
  '  it("keeps an HTML selection after a blocked parent action until a retry succeeds", async () => {',
  '    const html = injectHtmlRenderBootstrap("<!doctype html><html><body><span>Revenue</span></body></html>");',
  '    const src = URL.createObjectURL(new Blob([html, HTML_RENDER_SELECTION_SCRIPT], { type: "text/html" }));',
  '    using _url = { [Symbol.dispose]: () => URL.revokeObjectURL(src) };',
  '    const parent = vi.fn(() => true).mockReturnValueOnce(false);',
  '    const handled = vi.fn();',
  '    const local = vi.fn(() => true);',
  '    const side = vi.fn(() => true);',
  '    await using screen = await render(',
  '      <HtmlRenderDocument src={src} title="Chart" onCite={local} onCiteInParent={parent} onSelectionHandled={handled} onAskInSideChat={side} />,',
  '    );',
  '    await page.frameLocator(screen.getByTitle("Chart")).getByText("Revenue").dblClick();',
  '    const action = screen.getByRole("button", { name: "Cite in parent chat" });',
  '    await expect.element(action).toBeVisible();',
  '    await action.click();',
  '    expect(parent).toHaveBeenCalledWith("Revenue");',
  '    expect(handled).not.toHaveBeenCalled();',
  '    await expect.element(action).toBeVisible();',
  '    await action.click();',
  '    expect(parent).toHaveBeenCalledTimes(2);',
  '    expect(handled).toHaveBeenCalledTimes(1);',
  '    expect(local).not.toHaveBeenCalled();',
  '    expect(side).not.toHaveBeenCalled();',
  '    await expect.element(action).not.toBeInTheDocument();',
  '  });',
].join("\n")));
