import "~/index.css";
import "~/components/ChatView";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { openApp } from "../../test/openApp";
import { act } from "../../test/render";
import { installFakeEnvironment, threadWithHistory, ENVIRONMENT_ID, dispatchedCommands } from "../../test/fakeEnvironment";
import { useRightPanelStore } from "~/rightPanelStore";
import { useComposerDraftStore, readComposerDraftPrompt } from "~/composerDraftStore";
import { collectAssistantCitations } from "@t3tools/shared/assistantCitations";
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([importOriginal(), import("../../test/fakeEnvironment"), import("effect/Layer")]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});
it("collects parent citations", async () => {
  const make = (id,title,question,reply) => {
    const thread = threadWithHistory(id,1);
    return {...thread,title,items: thread.items.map((item,i)=>({...item,text:i?reply:question}))};
  };
  const parent = make("release","Release review · Fixture","Check the release before we deploy.","I split the review between two agents. One checked the migration and the other reviewed the rollback plan.");
  const a = {...make("migration","Migration review","Check the schema change.","The migration adds a nullable column. Existing rows stay valid. No backfill is required."),providerSubagentOf:parent.id};
  const b = {...make("rollback","Rollback review","Verify the rollback plan.","The previous build ignores the new column. Roll back the app first. Keep the database unchanged."),providerSubagentOf:parent.id};
  const ref=scopeThreadRef(ENVIRONMENT_ID,parent.id);
  const draft="Turn these findings into a release checklist.";
  using _env=installFakeEnvironment([parent,a,b]);
  await page.viewport(1440,850);
  useComposerDraftStore.getState().setPrompt(ref,draft);
  await using app=await openApp('/'+ENVIRONMENT_ID+'/'+parent.id);
  await expect.element(page.getByTestId("composer-editor")).toHaveTextContent(draft);
  const show = async (child,quote)=>{
    await act(()=>useRightPanelStore.getState().openThread(ref,child.id));
    const passage=page.getByText(child.items[1].text,{exact:true}).first();
    await expect.element(passage).toBeVisible();
    const node=passage.element().firstChild;
    const start=node.textContent.indexOf(quote);
    window.getSelection().setBaseAndExtent(node,start,node,start+quote.length);
    await expect.element(page.getByRole("toolbar",{name:"Selection actions"})).toBeVisible();
  };
  const shot=async(name)=>{await page.screenshot({path:"proof-"+name+".png"});};
  await show(a,"Existing rows stay valid.");
  const cite=page.getByRole("button",{name:"Cite in parent chat"});
  const chips=()=>document.querySelectorAll("[data-assistant-citation-chip]");
  if ("PROOF_PHASE" === "before") {
    expect(cite.query()).toBeNull();
    await shot("01-before");
    await userEvent.click(page.getByRole("button",{name:"Cite selection in composer"}));
    await expect.element(page.getByText("The composer is not ready",{exact:true}).first()).toBeVisible();
    expect(readComposerDraftPrompt(ref)).toBe(draft);
    expect(dispatchedCommands().map(c=>c.type)).not.toContain("message.dispatch");
    console.log("Baseline Cite showed The composer is not ready and left the parent draft untouched.");
    await vi.waitFor(()=>expect(document.getAnimations().filter(a=>a.playState==="running" && a.effect?.getTiming().iterations!==Infinity)).toHaveLength(0));
    await shot("03-original-click");
    return;
  }
  await expect.element(cite).toBeVisible();
  expect(page.getByRole("button",{name:"Cite selection in composer"}).query()).toBeNull();
  await shot("02-after");
  await userEvent.click(cite);
  await vi.waitFor(()=>expect(chips().length).toBe(1));
  await show(b,"Roll back the app first.");
  await expect.element(cite).toBeVisible();
  await shot("04-walkthrough-first-quote");
  await userEvent.click(cite);
  await vi.waitFor(()=>expect(chips().length).toBe(2));
  const saved=readComposerDraftPrompt(ref);
  expect(saved.startsWith(draft+" ")).toBe(true);
  const entries=collectAssistantCitations(saved);
  expect(entries.map(({citation:c})=>[c.environmentId,c.threadId,c.messageId,c.text])).toEqual([[ENVIRONMENT_ID,a.id,a.items[1].id,"Existing rows stay valid."],[ENVIRONMENT_ID,b.id,b.items[1].id,"Roll back the app first."]]);
  await shot("05-walkthrough-both-quotes");
  await userEvent.click(chips()[0].querySelector("a"));
  await vi.waitFor(()=>expect([...CSS.highlights.get("t3-assistant-citation")][0].toString()).toBe("Existing rows stay valid."));
  expect(app.router.state.location.pathname).toBe('/'+ENVIRONMENT_ID+'/'+parent.id);
  await expect.element(page.getByText(a.items[1].text,{exact:true}).first()).toBeVisible();
  await vi.waitFor(()=>expect(document.getAnimations().some(anim=>anim.id==="t3-assistant-citation-pulse" && anim.currentTime>=980)).toBe(true),{timeout:5500,interval:25});
  await shot("06-walkthrough-source");
  await userEvent.click(chips()[1].querySelector("a"));
  await vi.waitFor(()=>expect([...CSS.highlights.get("t3-assistant-citation")][0].toString()).toBe("Roll back the app first."));
  expect(app.router.state.location.pathname).toBe('/'+ENVIRONMENT_ID+'/'+parent.id);
  expect(readComposerDraftPrompt(ref)).toBe(saved);
  expect(dispatchedCommands().map(c=>c.type)).not.toContain("message.dispatch");
  for (const [i, name, quote] of [[0,a.title,"Existing rows stay valid."],[1,b.title,"Roll back the app first."]]) {
    const link=chips()[i].querySelector("a");
    expect(link.textContent).toContain(quote);
    expect(link.textContent).not.toContain(name);
  }
  console.log("Two plain quote chips, both source links and the unsent parent draft verified.");
  await page.viewport(1380,555);
  await vi.waitFor(()=>expect(document.getAnimations().some(anim=>anim.id==="t3-assistant-citation-pulse" && anim.currentTime>=980)).toBe(true),{timeout:5500,interval:25});
  await shot("07-walkthrough-compact");
});
it("a writable delegated thread keeps local Cite and leaves the parent alone",async()=>{
  const parent = {...threadWithHistory("checklist",1),title:"Release review · Fixture"};
  const ref=scopeThreadRef(ENVIRONMENT_ID,parent.id);
  const child = {...threadWithHistory("reviewer",1),title:"Compatibility review",
    linkOrigin:{sessionId:"synthetic", label:"Render scenarios",access:"full-access"},
    delegatedFrom:{...ref,title:parent.title}};
  const source=scopeThreadRef(ENVIRONMENT_ID,child.id);
  using _env=installFakeEnvironment([parent,child]);
  await page.viewport(1380,555);
  useComposerDraftStore.getState().setPrompt(ref,"Parent draft.");
  useComposerDraftStore.getState().setPrompt(source,"Review draft.");
  await using app=await openApp('/'+ENVIRONMENT_ID+'/'+child.id);
  const phrase=page.getByText("Answer 0 for reviewer.",{exact:true}).first();
  await expect.element(phrase).toBeVisible();
  await expect.element(page.getByTestId("composer-editor")).toHaveTextContent("Review draft.");
  await vi.waitFor(()=>expect(document.getAnimations().filter(a=>a.playState==="running" && a.effect?.getTiming().iterations!==Infinity)).toHaveLength(0),{timeout:4000});
  const own=page.getByRole("button",{name:"Cite selection in composer"});
  await vi.waitFor(()=>{
    if (window.getSelection()?.toString()!=="Answer") {
      const node=phrase.element().firstChild;
      window.getSelection().setBaseAndExtent(node,0,node,6);
    }
    expect(own.query()).not.toBeNull();
  },{timeout:5500,interval:100});
  await expect.element(own).toBeVisible();
  expect(page.getByRole("button",{name:"Cite in parent chat"}).query()).toBeNull();
  if ("PROOF_PHASE" === "after") await page.screenshot({path:"proof-08-writable-thread.png"});
  await userEvent.click(own);
  await vi.waitFor(()=>{
    const citations=collectAssistantCitations(readComposerDraftPrompt(source));
    expect(citations).toHaveLength(1);
    expect(citations[0].citation).toMatchObject({threadId:child.id,text:"Answer"});
  });
  expect(readComposerDraftPrompt(ref)).toBe("Parent draft.");
  expect(readComposerDraftPrompt(source)).toContain("Review draft.");
  expect(app.router.state.location.pathname).toBe('/'+ENVIRONMENT_ID+'/'+child.id);
  expect(dispatchedCommands().map(c=>c.type)).not.toContain("message.dispatch");
  console.log("Writable thread retained local Cite and left parent draft unchanged.");
});
