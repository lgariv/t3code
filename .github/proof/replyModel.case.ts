import {
  MessageId,
  NodeId,
  ProviderThreadId,
  ProviderTurnId,
  RunAttemptId,
  RunId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as DateTime from "effect/DateTime";
import { expect, it } from "vite-plus/test";

import { resolveV2ItemSupport } from "./itemSupport.ts";
import { v2Projection } from "./orchestrationV2TestFixtures.ts";
import { resolveReplyModel } from "./replyModel.ts";

const now = DateTime.makeUnsafe("2026-07-28T10:00:00.000Z");
const providerInstanceId = ProviderInstanceId.make("pi");
const provider = {
  driver: ProviderDriverKind.make("pi"),
  models: [{ slug: "router/auto", name: "Auto", isCustom: false, capabilities: null }],
};

type Turn = OrchestrationV2ThreadProjection["providerTurns"][number];

/** One run per report, all requesting Auto. */
function projectionOf(reports: ReadonlyArray<Pick<Turn, "model" | "effort">>) {
  const providerThreadId = ProviderThreadId.make("provider-thread");
  const projection: OrchestrationV2ThreadProjection = {
    ...v2Projection,
    runs: reports.map((_, index) => ({
      id: RunId.make(`run-${index}`),
      threadId: v2Projection.thread.id,
      ordinal: index + 1,
      providerInstanceId,
      modelSelection: { instanceId: providerInstanceId, model: "router/auto" },
      providerThreadId,
      userMessageId: MessageId.make(`message-${index}`),
      rootNodeId: null,
      activeAttemptId: RunAttemptId.make(`attempt-${index}`),
      status: "completed",
      requestedAt: now,
      startedAt: now,
      completedAt: now,
      checkpointId: null,
      contextHandoffId: null,
    })),
    providerTurns: reports.map((report, index) => ({
      id: ProviderTurnId.make(`turn-${index}`),
      providerThreadId,
      nodeId: NodeId.make(`node-${index}`),
      runAttemptId: RunAttemptId.make(`attempt-${index}`),
      nativeTurnRef: null,
      ordinal: index + 1,
      status: "completed",
      startedAt: now,
      completedAt: now,
      ...report,
    })),
    turnItems: reports.map((_, index) => ({
      id: TurnItemId.make(`reply-${index}`),
      threadId: v2Projection.thread.id,
      runId: RunId.make(`run-${index}`),
      nodeId: null,
      providerThreadId: null,
      providerTurnId: ProviderTurnId.make(`turn-${index}`),
      nativeItemRef: null,
      parentItemId: null,
      ordinal: index + 1,
      status: "completed",
      title: null,
      startedAt: now,
      completedAt: now,
      updatedAt: now,
      type: "assistant_message",
      messageId: MessageId.make(`reply-${index}`),
      text: "",
      streaming: false,
    })),
  };
  return {
    ...projection,
    visibleTurnItems: projection.turnItems.map((item,position)=>({
      item,position,sourceItemId:item.id,sourceThreadId:item.threadId,visibility:"local" as const,
    })),
  };
}

function threadOf(reports: ReadonlyArray<Pick<Turn,"model"|"effort">>) {
  const projection = projectionOf(reports);
  return reports.map((_, index) =>
    resolveReplyModel(
      resolveV2ItemSupport(projection, TurnItemId.make(`reply-${index}`)),
      provider,
    ),
  );
}

it("marks a routed reply only where the model or effort changed, across a gap in reports", () => {
  const haiku = { model: "anthropic/claude-haiku-5-5", effort: "low" };
  const [first, same, unreported, afterGap, noEffort, changed] = threadOf([
    haiku,
    haiku,
    {},
    haiku,
    { model: haiku.model },
    { model: "anthropic/claude-opus-5-6" },
  ]);
  expect(first).toMatchObject({ label: "Auto → Claude Haiku 5.5 · low", rerouted: true });
  expect(same?.rerouted).toBe(false);
  // Auto is what was asked for, so it is never shown as what ran.
  expect(unreported).toEqual({
    label: "Requested Auto",
    details: ["The provider did not report which model ran", "Requested router/auto"],
    rerouted: false,
  });
  expect(afterGap?.rerouted).toBe(false);
  expect(noEffort).toEqual({
    label: "Auto → Claude Haiku 5.5",
    details: [
      "Ran on anthropic/claude-haiku-5-5 (reasoning not reported)",
      "Requested router/auto",
    ],
    rerouted: false,
  });
  expect(changed).toEqual({
    label: "Auto → Claude Opus 5.6",
    details: [
      "Ran on anthropic/claude-opus-5-6 (reasoning not reported)",
      "Requested router/auto",
      "Previously ran on anthropic/claude-haiku-5-5",
    ],
    rerouted: true,
  });
});

it("keeps a superseded reply's request and compares through it, even when the provider ordinal restarts",()=>{
  const haiku = { model: "anthropic/claude-haiku-5-5", effort: "low" };
  const opus = { model: "anthropic/claude-opus-5-6", effort: "high" };
  const source=projectionOf([haiku,opus,haiku,haiku]);
  const [first,middle,next,last] = source.runs;
  const [firstTurn,retainedTurn,finalTurn,nextRun] = source.providerTurns;
  const current={...middle, modelSelection: {...middle.modelSelection,model:"router/sonnet"}, activeAttemptId:next.activeAttemptId};
  const old={id:middle.activeAttemptId, runId:current.id, attemptOrdinal:1,status:"superseded",providerInstanceId, supersededModelSelection: middle.modelSelection};
  const after={id:next.activeAttemptId,runId:current.id, attemptOrdinal:2,status:"completed", providerInstanceId};
  const projection={
    ...source,
    runs:[first,current,last],
    attempts:[old,after],
    providerTurns:[firstTurn,{...finalTurn,ordinal:1},{...retainedTurn,status:"interrupted",ordinal:9},nextRun],
    turnItems: source.turnItems.map((r,i)=>i===2 ? {...r,runId:current.id}:r)
  };
  const read=(p,i)=>resolveReplyModel(resolveV2ItemSupport(p,TurnItemId.make("reply-"+i)),provider);
  expect(read(projection,1)).toMatchObject({label:"Auto → Claude Opus 5.6 · high",rerouted:true});
  expect(read(projection,1).details).toContain("Requested router/auto");
  expect(read(projection,1).details.join(" ")).not.toContain("sonnet");
  expect(read(projection,2).details).toContain("Requested router/sonnet");
  expect(read(projection,2).details.join(" ")).toContain("Previously ran on anthropic/claude-opus-5-6");
  expect(read(projection,2).rerouted).toBe(true);
  expect(read(projection,3).rerouted).toBe(false);
  const legacy={...projection,attempts:[{...old,supersededModelSelection:undefined},after]};
  expect(read(legacy,1).details.join(" ")).not.toContain("Requested");
  expect(read(legacy,1).label).toBe("Claude Opus 5.6 · high");
  const rolledBack={...projection,runs:[first,{...current,status:"rolled_back"},last]};
  expect(read(rolledBack,3).rerouted).toBe(false);
  const other={...old,providerInstanceId:"other"};
  expect(read({...projection,attempts:[other,after]},2).rerouted).toBe(false);
});

it("only compares models with previous settled assistant rows, including a superseded attempt",()=>{
  const haiku={model:"anthropic/claude-haiku-5-5",effort:"low"};
  const opus={model:"anthropic/claude-opus-5-6", effort:"high"};
  const p=projectionOf([haiku,opus,opus]);
  const [first,prior,final]=p.runs;
  const current={...prior,activeAttemptId:final.activeAttemptId};
  const [a,b,c]=p.visibleTurnItems;
  const replacement={...c,item:{...c.item,runId:current.id}};
  const projection={
    ...p,
    runs:[first,current],
    turnItems:[a.item,b.item,replacement.item],
    providerTurns:p.providerTurns.map((turn,i)=>i===1?{...turn,status:"interrupted"}:turn),
    attempts:[
      {id:prior.activeAttemptId,runId:current.id,attemptOrdinal:1,status:"superseded",providerInstanceId,supersededModelSelection:current.modelSelection},
      {id:final.activeAttemptId,runId:current.id,attemptOrdinal:2,status:"completed",providerInstanceId}
    ],
    visibleTurnItems:[a,replacement],
  };
  const read=s=>resolveReplyModel(resolveV2ItemSupport(s,TurnItemId.make("reply-2")),provider);
  const expectChange=s=>{
    expect(read(s)?.rerouted).toBe(true);
    expect(read(s)?.details.at(-1)).toBe("Previously ran on anthropic/claude-haiku-5-5 (reasoning: low)");
  };
  expectChange({...projection,turnItems:[a.item,replacement.item]});
  expectChange(projection);
  const shown={...projection,visibleTurnItems:[a,b,replacement]};
  expect(read(shown)?.rerouted).toBe(false);
  expectChange(projection);
  for(const item of [{...b.item,type:"reasoning"},{...b.item,streaming:true}]){
    expectChange({...projection,visibleTurnItems:[a,{...b,item},replacement]});
  }
  for(const hidden of [{contextDeferred:true},{turnTokenUsage:{localCommand:true}},{status:"running"},{status:"pending"}]){
    expectChange({...shown,providerTurns:shown.providerTurns.map((turn,i)=>i===1?{...turn,...hidden}:turn)});
  }
});
