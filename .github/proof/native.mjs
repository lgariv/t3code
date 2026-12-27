import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
const take = (filename, from, to) => {
  const src = readFileSync(filename,"utf8");
  const start=src.indexOf(from);
  const end=src.indexOf(to,start+from.length);
  assert(start>0 && end>start,filename);
  return src.slice(start,end);
};
const nitro="apps/mobile-nitro/src/features/thread/";
const insertion=take(nitro+"Composer.tsx","export async function insertComposerCitation(","function insertLocalCitation(").replace("export ","");
const html=take(nitro+"HtmlRender.tsx","async (text) => {\n                  const inserted","\n              : undefined");
const fn = (src,context) => runInNewContext(stripTypeScriptTypes('('+src+')'),context,{timeout:500});
for (const [choice,ready,full,expectWrite] of [[0,true,false,""],[1,false,false,""],[1,true,true,""],[2,true,false,"child"],[1,true,false,"parent"]]) {
  const menu=Promise.withResolvers();
  const writes=[];
  let returned=false,back=0;
  const api={
    mNow:s=>s,msg:s=>s,showAlert:()=>menu.promise,
    draftKeyOf:ref=>ref.key, hasQueuedDictationSend:()=>false,
    environmentThreadShells:{quietThreadShellAtom:v=>v},appAtomRegistry:{get:v=>v},
    subagentCitationParent:()=>({key:"parent"}),isProviderNativeSubagentThread:()=>false,
    readEnvironmentScope:()=>true,AuthOrchestrationOperateScope:"write",canReceiveParentCitation:()=>true,
    composerDraftsReadyAtom:ready,globalVoiceSession:{getSnapshot:()=>({})},
    readComposerDraft:()=>({text:"draft"}),appendAssistantCitation:()=>full?null:"draft with quote",
    queueComposerDraft:ref=>writes.push(ref.key),insertLocalCitation:k=>{writes.push(k);return true},
  };
  const insertComposerCitation=fn(insertion,api);
  const handle=fn(html,{insertComposerCitation,params:{key:"child",citeItemId:"item"},htmlRenderCitation:()=>({}),navigation:{isFocused:()=>true,goBack:()=>back++}});
  const result=handle("text").then(ok=>{returned=true;return ok});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(returned,false);assert.equal(back,0);assert.deepEqual(writes,[]);
  menu.resolve(choice);
  assert.equal(await result,Boolean(expectWrite));
  assert.equal(back,expectWrite?1:0);assert.deepEqual(writes,expectWrite?[expectWrite]:[]);
}
const local=take("apps/mobile/src/features/files/AttachmentFileScreen.tsx","const citeHere = () => {",";\n                if (!chooseCitation)").replace("const citeHere = ","");
for(const [changed,saving,pending] of [[true,false,false],[false,true,false],[false,false,true],[false,false,false]]) {
  let writes=0,back=0;
  const exec=fn(local,{
    edit:{runId:"run"},threadKey:"child",citeDraft:"edit",citation:{},getQueuedRunEdit:()=>changed?undefined:{runId:"run"},
    isQueuedRunEditSaving:()=>saving,voiceInputAtom:{},appAtomRegistry:{get:()=>({session:{getSnapshot:()=>({pendingSendOwnerKey:pending?"edit":null})}})},
    gt:q=>q[0],Dialog:{alert:()=>{}},insertComposerCitation:()=>{writes++;return true},handleBack:()=>back++
  });
  const ok=!changed&&!saving&&!pending;
  assert.equal(exec(),ok);assert.equal(writes,ok?1:0);assert.equal(back,ok?1:0);
}
console.log("Nine cases passed with the actual Nitro and mobile callbacks and mocked platform dependencies.");
