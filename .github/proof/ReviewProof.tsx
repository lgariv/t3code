import "~/index.css";
import "~/components/ChatView";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { openApp } from "../../test/openApp";
import { installFakeEnvironment, threadWithHistory, ENVIRONMENT_ID, CODEX_PROVIDER, answerRpc } from "../../test/fakeEnvironment";
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

const changed = "PROOF_PHASE" === "after";
const shot = async (name: string) => {
  await document.fonts.ready;
  await page.screenshot({path: "proof-" + name + "-PROOF_PHASE.png"});
};

import * as Effect from "effect/Effect";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { openThreadFind } from "./chat/threadFindStore";
import { conversations, pages } from "./reviewFindProof.json";

it("narrows the active search and the actual highlights and resets when closed", async () => {
  const raw = threadWithHistory("release", conversations.length);
  const thread = {...raw, title:"Release checklist",items:raw.items.map((row,i)=>({
    ...row,text:conversations[Math.floor(i/2)][i%2]
  }))};
  using _env = installFakeEnvironment([thread]);
  using _search = answerRpc("orchestration.searchThread", input => {
    const mine = input.userMessagesOnly === true;
    console.log('Received Find request', input.query, mine, input.start?.entryId, input.offset);
    const pageSet = pages[input.query+"-"+mine];
    if (!pageSet) return Effect.succeed({match:null, totalMatches:0,activeIndex:0});
    const start = Math.max(0,pageSet.findIndex(p=>p.match?.entryId === input.start?.entryId));
    const index = input.index ?? (start + (input.offset ?? 0) + pageSet.length) % pageSet.length;
    return Effect.succeed(pageSet[index]);
  });
  await page.viewport(1400,960);
  await using _app = await openApp("/"+ENVIRONMENT_ID+"/"+thread.id);
  const check = async (name: string, fn: () => void) => {
    try {
      await vi.waitFor(fn,{timeout:6000,interval:50});
      console.log("Found",name);
    } catch(error){
      console.error("Missing",name,document.body.innerText.slice(-450),
        [...document.querySelectorAll('[role=search]')].map(r=>r.outerHTML.slice(0,520)));
      throw error;
    }
  };
  await check("loaded final reply",()=>expect(document.body.innerText).toContain(conversations[2][1]));
  const search = () => document.querySelector('[role=search][aria-label="Find in thread"]')!;
  const scope = () => search().querySelector<HTMLButtonElement>('button[aria-label="My messages only"]');
  const field = () => search().querySelector<HTMLInputElement>('input[type=search]')!;
  const open = async () => {
    openThreadFind(scopedThreadKey(scopeThreadRef(ENVIRONMENT_ID,thread.id)));
    await check("find box",()=>expect(field()).toBeInstanceOf(HTMLInputElement));
  };
  await open();
  const states = async (n, active=1) => {
    await check("search results "+active+"/"+n,()=>{
      const bar=search();
      expect(bar.textContent).toContain(active + "/" + n);
      expect(bar.getAttribute("aria-busy")).toBe("false");
      const ranges = ["t3-thread-find","t3-thread-find-active"].flatMap(name=>Array.from(CSS.highlights.get(name)??[]));
      expect(ranges.length).toBe(n);
      if (n === 3) expect(ranges.every(r=>conversations.some(pair=>r.startContainer.textContent.includes(pair[0])))).toBe(true);
    });
    await vi.waitFor(()=>expect(document.getAnimations().filter(a=>a.playState==="running" && a.effect?.getTiming().iterations!==Infinity)).toHaveLength(0),{timeout:3000});
    console.log("Find count and highlight checks passed",active,n);
  };
  field().focus();
  await userEvent.keyboard("Orchid");
  await states(5);
  if (!changed) {
    expect(scope()).toBeNull();
    await shot("01-everyone");
    return;
  }
  expect(scope()?.getAttribute("aria-pressed")).toBe("false");
  await shot("01-everyone");
  await userEvent.click(scope()!);
  await states(3);
  expect(scope()?.getAttribute("aria-pressed")).toBe("true");
  await shot("02-my-messages");
  await userEvent.click(search().querySelector<HTMLButtonElement>('button[aria-label="Previous match"]')!);
  await states(3,3);
  await shot("03-wrap");
  field().focus();
  field().select();
  await userEvent.keyboard("smoke");
  await states(0,0);
  await shot("04-reply-only");
  await userEvent.click(search().querySelector<HTMLButtonElement>('button[aria-label="Close find"]')!);
  await check("closed",()=>expect(search()).toBeNull());
  await open();
  expect(scope()?.getAttribute("aria-pressed")).toBe("false");
});
