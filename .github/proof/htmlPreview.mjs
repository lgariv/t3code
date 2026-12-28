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
const phase=process.argv[2];
assert(["main","merge"].includes(phase));
const local=chart.slice(start,end).replace(/^it\(".*?", async/, 'it("verify HTML hit testing in a local chat", async');
const base=phase==="main";
let output=chart;
const measure="  const button = cite.element();\n  const inspect = (e) => {\n    const b=e.getBoundingClientRect(),s=getComputedStyle(e);\n    return [e.tagName, String(e.className).slice(0,85), [b.x,b.y,b.width,b.height].map(Math.round),s.position,s.zIndex,s.overflow,s.transform,String(e.textContent).trim().slice(0,60)];\n  };\n  const measure = (when) => {\n    const r=button.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;\n    const top=document.elementFromPoint(x,y);\n    const ancestors=(el)=>{const result=[];for(let e=el;e&&result.length<14;e=e.parentElement)result.push(inspect(e));return result;};\n    console.log(\"MEASURE\", tag, when, JSON.stringify({clickable:button.contains(top),button:inspect(button),top:top&&inspect(top),frame:inspect(chart.element())}));\n    if(!button.contains(top)) {\n      console.log(\"HIT\", tag, when, JSON.stringify(ancestors(top)));\n      console.log(\"STACK\", tag, when, JSON.stringify(ancestors(button)));\n    }\n    return button.contains(top);\n  };\n  measure(\"first\");\n  await vi.waitFor(()=>expect(document.getAnimations().filter(a=>a.playState===\"running\" && a.effect?.getTiming().iterations!==Infinity)).toHaveLength(0),{timeout:5000,interval:45});\n  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));\n  await page.screenshot({path:\"diag-\"+tag+\".png\"});\n  const accessible=measure(\"settled\");\n  if(!accessible)return;\n  await userEvent.click(cite,{timeout:4000});\n  console.log(\"CLICK\", tag, \"success\");";
for(const layout of ["local","child","padded"]){
  const action=layout==="local"||base?"Cite selection in composer":"Cite in parent chat";
  let test=layout==="local"?local:child.replace('a subagent HTML preview quotes the selection only in its parent draft','verify HTML hit testing in a '+layout+' panel');
  if(layout==="padded")test=test.replace("margin:0;font:20px","margin:0;min-height:180px;font:20px");
  test=test.replaceAll('"cite-preview"','"cite-preview-'+layout+'"').replaceAll('"cite-preview-render"','"cite-preview-render-'+layout+'"').replaceAll('"cite-preview.html"','"cite-preview-'+layout+'.html"');
  output+="\n"+test+'  const tag = "' +phase+'-'+layout+'";\n  const cite=page.getByRole("button",{name:"'+action+'"});\n  await expect.element(cite).toBeVisible();\n'+measure+'\n});\n';
}
writeFileSync(view,output);
