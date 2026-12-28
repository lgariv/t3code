// Extend Nitro's existing draft fixture in the disposable Actions checkout. Run the
// very same picker implementation against the real queued-run store on both commits.
import { readFileSync, appendFileSync } from "node:fs";
import { strict as assert } from "node:assert";

const base = "apps/mobile-nitro/src/";
const composer = readFileSync(base + "features/thread/Composer.tsx", "utf8");
const read = (from, to) => {
  const a = composer.indexOf(from);
  const b = composer.indexOf(to, a);
  assert(a >= 0 && b > a, from);
  return composer.slice(a, b);
};
const key = read("const draftKeyOf =", "\n");
const actions = read(
  "export async function insertComposerCitation(",
  "/** The thread's glass composer",
).replace("export ", "");
const old = process.argv[2] === "prior";
const fixture = base + "state/composerDrafts.test.ts";
const body = `
const {isQueuedRunEditSaving} = await import("./threadRun.ts");
const {environmentThreadShells} = await import("./threads.ts");
const {appendAssistantCitation} = await import("@t3tools/client-runtime/composer-editor/assistant-citations");
const {collectAssistantCitations} = await import("@t3tools/shared/assistantCitations");
it.each(["running","queued"])("citation after the destination picker with a %s run",async (status)=>{
  await waitForComposerDraftsLoaded();
  const target={...ref,threadId:ThreadId.make("child-"+status)};
  const parent={...ref,threadId:ThreadId.make("parent-"+status)};
  appAtomRegistry.set(detail,{projection:{runs:[{id:runId,status:"queued"}]}});
  const ordinary=composerDraftKey(target);
  const parentKey=composerDraftKey(parent);
  setComposerDraftText(ordinary,"My own unsent text");
  setComposerDraftText(parentKey,"Parent stays intact");
  beginQueuedRunEdit(target,{
    runId,messageId:MessageId.make("message"),originalText:"Queued text",
    existingAttachments:[],modelSelection:{instanceId:ProviderInstanceId.make("codex"),model:"gpt-5.4"},
    followsThreadSelection:true,
  });
  const editKey=composerDraftKey(target);
  expect(editKey).not.toBe(ordinary);
  expect(readComposerDraft(editKey).text).toBe("Queued text");
  // A full-screen preview has no mounted editor. Platform choices are controlled here.
  const citationInserters=new Map();
  const hasQueuedDictationSend=()=>false;
  const subagentCitationParent=()=>parent;
  const isProviderNativeSubagentThread=()=>false;
  const readEnvironmentScope=()=>true;
  const AuthOrchestrationOperateScope="operate";
  const canReceiveParentCitation=()=>true;
  const msg=s=>s,mNow=s=>s;
  const picker=Promise.withResolvers<number>();
  const alerts=[];
  let offered=0;
  const showAlert=(title,body,choices)=>{
    if(choices){
      expect(choices[2].title).toBe("Cite in this chat");
      offered++;
      return picker.promise;
    }
    alerts.push([title,body]);
    return Promise.resolve(0);
  };
  ${key}
  ${actions}
  const pending=insertComposerCitation(target,{
    version:1,environmentId:target.environmentId,threadId:target.threadId,
    messageId:"finding",text:"No backfill.",start:0,end:12,prefix:"",suffix:""
  });
  expect(offered).toBe(1);
  if(status==="running"){
    appAtomRegistry.set(detail,{projection:{runs:[{id:runId,status:"running"}]}});
    expect(composerDraftKey(target)).toBe(ordinary);
  } else {
    expect(composerDraftKey(target)).toBe(editKey);
  }
  expect(readComposerDraft(ordinary).text).toBe("My own unsent text");
  picker.resolve(2);
  const inserted=await pending;
  const ordinaryAfter=readComposerDraft(ordinary).text;
  const editAfter=readComposerDraft(editKey).text;
  expect(readComposerDraft(parentKey).text).toBe("Parent stays intact");
  if(${old}){
    expect(inserted).toBe(true);
    expect(collectAssistantCitations(ordinaryAfter)).toHaveLength(1);
    expect(collectAssistantCitations(editAfter)).toHaveLength(0);
    console.log("Prior Nitro store wrote into ordinary draft while run was",status);
  } else {
    expect(ordinaryAfter).toBe("My own unsent text");
    expect(inserted).toBe(status==="queued");
    if(status==="running"){
      expect(editAfter).toBe("");
      expect(alerts).toEqual([["Could not add quote","Try again in a moment."]]);
    }else{
      expect(alerts).toEqual([]);
      expect(editAfter.startsWith("Queued text")).toBe(true);
      expect(collectAssistantCitations(editAfter)).toHaveLength(1);
      expect(collectAssistantCitations(editAfter)[0].citation.text).toBe("No backfill.");
    }
    console.log("Verified Nitro store preserved ordinary draft while run was",status);
  }
  if(status==="queued")appAtomRegistry.set(detail,{projection:{runs:[{id:runId,status:"running"}]}});
});
`;
assert(!readFileSync(fixture, "utf8").includes("citation after the destination picker"));
appendFileSync(fixture, body);
