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

const models = [
  {slug: "router/auto", name: "Auto"},
  {slug: "anthropic/claude-haiku-5-5", name: "Haiku 5.5"},
  {slug: "anthropic/claude-opus-5-6", name: "Opus 5.6"},
];
const pi = {
  ...CODEX_PROVIDER, instanceId: "pi", driver: "pi",
  models: models.map((model) => ({...model, isCustom: false, capabilities: null})),
};
const requested = {instanceId: pi.instanceId, model: models[0].slug};
const haiku = {model: models[1].slug, effort: "low"};
const opus = {model: models[2].slug, effort: "high"};

function makeThread(name, exchanges, reports) {
  const raw = threadWithHistory(name, exchanges.length, requested);
  const providerThreadId = "pi-session";
  const runs = raw.runs.map((run,i)=>({
    ...run, providerThreadId, activeAttemptId: "attempt-"+i
  }));
  return {
    ...raw,title: name, runs,
    reports: reports.map((info,i)=>({
      id: "turn-"+i, providerThreadId, nodeId:"node-"+i,
      runAttemptId:runs[i].activeAttemptId, nativeTurnRef:null, ordinal:i+1,
      status:"completed",startedAt:runs[i].startedAt, completedAt:runs[i].completedAt,
      ...info
    })),
    items:raw.items.map((item,i)=>({
      ...item,text:exchanges[Math.floor(i/2)][i%2],
      ...(i%2 ? {providerTurnId: "turn-"+Math.floor(i/2)} : {})
    }))
  };
}

it("keeps only model changes visible and shows previous execution details on demand", async () => {
  const turns = [
    ["What does the retry helper do?", "It retries transient failures with exponential backoff."],
    ["How many times?", "Three times by default."],
    ["How would you separate policy from execution?", "Move the backoff into its own policy and pass it to the helper."],
    ["Does that change the default?", "The default is unchanged."],
  ];
  const t = makeThread("Retry helper",turns,[haiku,haiku,opus,haiku]);
  using _env = installFakeEnvironment([t],{providers:[pi, CODEX_PROVIDER]});
  await page.viewport(1320,960);
  await using _app = await openApp("/"+ENVIRONMENT_ID+"/"+t.id);
  await expect.element(page.getByText(turns[3][1],{exact:true}).first()).toBeVisible();
  const labels = () => Array.from(document.querySelectorAll("p"))
    .filter((p)=>p.textContent.startsWith("Auto →"));
  await vi.waitFor(()=>expect(labels().length).toBe(changed ? 4 : 0));
  if (changed) {
    await vi.waitFor(()=>expect(labels().map(p=>getComputedStyle(p).opacity))
      .toEqual(["1","0","1","1"]));
    expect(labels()[2].textContent).toContain("Opus 5.6");
    expect(labels()[2].textContent.toLowerCase()).toContain("high");
    console.log("Model labels and opacity at rest",labels().map(p=>[p.textContent,getComputedStyle(p).opacity]));
  }
  await shot("01-history");
  await userEvent.hover(page.getByText(turns[2][1],{exact:true}).first());
  if (changed) {
    await userEvent.hover(labels()[2]);
    await expect.element(page.getByText(/Previously ran on anthropic\/claude-haiku/).first()).toBeVisible();
    await expect.element(page.getByText("Requested router/auto",{exact:true}).first()).toBeVisible();
    await expect.element(page.getByText(/Ran on anthropic\/claude-opus/).first()).toBeVisible();
    await vi.waitFor(()=>expect(document.getAnimations().filter(a=>a.playState==="running" && a.effect?.getTiming().iterations!==Infinity)).toHaveLength(0));
  }
  await shot("02-changed-reply");
  if (changed) {
    await userEvent.hover(page.getByText(turns[1][1],{exact:true}).first());
    await vi.waitFor(()=>expect(getComputedStyle(labels()[1]).opacity).toEqual("1"));
    await userEvent.hover(labels()[1]);
    await expect.element(page.getByText(/Ran on anthropic\/claude-haiku/).first()).toBeVisible();
    await vi.waitFor(()=>expect(document.body.innerText).not.toContain("Previously ran on"));
    await vi.waitFor(()=>expect(document.getAnimations().filter(a=>a.playState==="running" && a.effect?.getTiming().iterations!==Infinity)).toHaveLength(0));
    await vi.waitFor(()=>expect(getComputedStyle(document.querySelector('[data-slot="tooltip-popup"]')).opacity).toBe("1"));
    await shot("03-repeated-route");
    await userEvent.hover(page.getByText(turns[3][1],{exact:true}).first());
    await vi.waitFor(()=>expect(getComputedStyle(labels()[1]).opacity).toBe("0"));
    const label = labels()[1];
    expect(label.tabIndex).toBe(0);
    const focusable = Array.from(document.querySelectorAll("button, a, input, textarea, [tabindex]"))
      .filter(el=>el.tabIndex>=0 && el.getClientRects().length && !el.disabled && !el.closest("[inert]") && getComputedStyle(el).visibility==="visible");
    const i=focusable.indexOf(label);
    expect(i).toBeGreaterThan(0);
    focusable[i-1].focus();
    await userEvent.keyboard("{Tab}");
    await vi.waitFor(()=>expect(document.activeElement).toBe(label));
    await vi.waitFor(()=>expect(getComputedStyle(label).opacity).toBe("1"));
    await vi.waitFor(()=>expect(label.hasAttribute("aria-describedby")).toBe(true));
    await vi.waitFor(()=>expect(document.getElementById(label.getAttribute("aria-describedby")).textContent).toContain("Ran on anthropic/claude-haiku"));
    console.log("A keyboard Tab exposed the repeated route, its focus indicator and accessible details.");
    await shot("05-keyboard");
  }
});

it("never presents the requested model as the one that ran without a report", async () => {
  const reply = "retryWithBackoff says what it does.";
  const t = makeThread("Name the helper",[["What should I name the helper?",reply]],[{}]);
  using _env = installFakeEnvironment([t],{providers:[pi, CODEX_PROVIDER]});
  await page.viewport(1320,720);
  await using _app = await openApp("/"+ENVIRONMENT_ID+"/"+t.id);
  const answer = page.getByText(reply,{exact:true}).first();
  await expect.element(answer).toBeVisible();
  await userEvent.hover(answer);
  if (changed) {
    const label = page.getByText("Requested Auto",{exact:true}).first();
    await expect.element(label).toBeVisible();
    await userEvent.hover(label);
    await expect.element(page.getByText("The provider did not report which model ran").first()).toBeVisible();
    await vi.waitFor(()=>expect(document.getAnimations().filter(a=>a.playState==="running" && a.effect?.getTiming().iterations!==Infinity)).toHaveLength(0));
  }
  await shot("04-no-report");
});
