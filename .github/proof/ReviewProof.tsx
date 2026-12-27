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
import { act } from "../../test/render";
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
    const pageSet = pages[input.query+"-"+mine];
    if (!pageSet) throw Error("Missing recorded query: "+input.query);
    const start = Math.max(0,pageSet.findIndex(p=>p.match?.entryId === input.start?.entryId));
    const index = input.index ?? (start + (input.offset ?? 0) + pageSet.length) % pageSet.length;
    return Effect.succeed(pageSet[index]);
  });
  await page.viewport(1400,960);
  await using _app = await openApp("/"+ENVIRONMENT_ID+"/"+thread.id);
  await expect.element(page.getByText(conversations[2][1],{exact:true}).first()).toBeVisible();
  const open = async () => {
    await act(()=>openThreadFind(scopedThreadKey(scopeThreadRef(ENVIRONMENT_ID,thread.id))));
    await expect.element(page.getByRole("searchbox",{name:"Find in thread"})).toBeVisible();
  };
  await open();
  const field = page.getByRole("searchbox",{name:"Find in thread"});
  const mine = page.getByRole("button",{name:"My messages only"});
  const states = async (n, active=1) => {
    const bar = page.getByRole("search",{name:"Find in thread"});
    await expect.element(bar).toHaveTextContent(active + "/" + n);
    await expect.element(bar).toHaveAttribute("aria-busy","false");
    await vi.waitFor(()=>{
      const ranges = ["t3-thread-find","t3-thread-find-active"].flatMap(name=>Array.from(CSS.highlights.get(name)??[]));
      expect(ranges.length).toBe(n);
      if (n === 3) expect(ranges.every(r=>conversations.some(pair=>r.startContainer.textContent.includes(pair[0])))).toBe(true);
    });
    await vi.waitFor(()=>expect(document.getAnimations().filter(a=>a.playState==="running" && a.effect?.getTiming().iterations!==Infinity)).toHaveLength(0));
    console.log("Find count and highlight checks passed",active,n);
  };
  await field.fill("Orchid");
  await states(5);
  if (!changed) {
    expect(mine.query()).toBeNull();
    await shot("01-everyone");
    return;
  }
  await expect.element(mine).toHaveAttribute("aria-pressed","false");
  await shot("01-everyone");
  await userEvent.click(mine);
  await states(3);
  await expect.element(mine).toHaveAttribute("aria-pressed","true");
  await shot("02-my-messages");
  await userEvent.click(page.getByRole("button",{name:"Previous match"}));
  await states(3,3);
  await shot("03-wrap");
  await field.fill("smoke");
  await states(0,0);
  await shot("04-reply-only");
  await userEvent.click(page.getByRole("button",{name:"Close find"}));
  await open();
  await expect.element(mine).toHaveAttribute("aria-pressed","false");
});
